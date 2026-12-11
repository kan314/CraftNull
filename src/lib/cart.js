/**
 * @file src/lib/cart.js
 * @description Store กลางของตะกร้าสินค้า + รายการที่บันทึกไว้ (Wishlist) + งานพิมพ์จากไฟล์ 3D
 *              แยกที่เก็บตามสิทธิ์ผู้ใช้ และซิงก์ระหว่างแท็บด้วย BroadcastChannel
 * @access Public (Guest: เก็บในเบราว์เซอร์ / User: เก็บในฐานข้อมูลของบัญชีตัวเอง)
 * @dependencies GET/PUT/DELETE /api/cart (server/cart.js, WHERE user_id = ผู้ใช้ปัจจุบัน),
 *               src/lib/cart-storage.js (คุกกี้ + IndexedDB ของผู้เยี่ยมชม), src/lib/cart-format.js (ฟังก์ชันล้วน)
 *
 * กฎแยกที่เก็บ (ห้ามปนกัน):
 *   [RULE] ยังไม่ล็อกอิน (guest) → คุกกี้ craftnull_guest_cart + IndexedDB ของเครื่องนี้ (ดู cart-storage.js)
 *   [RULE] ล็อกอินแล้ว (user) → ฐานข้อมูลเท่านั้น ไม่อ่าน/เขียนคุกกี้ตะกร้าเลย
 *          ทุกคำขอแนบหัว X-Cart-User = รหัสผู้ใช้ที่หน้าจอคิดว่าล็อกอินอยู่ → เซิร์ฟเวอร์ตอบ 409 ถ้าไม่ตรงกับ session จริง
 *          (กันกรณีล็อกอินบัญชีอื่นในแท็บอื่น แล้วแท็บเก่าเขียนตะกร้าทับผิดบัญชี)
 *   [PROCESS] จังหวะล็อกอิน → ลบตะกร้าผู้เยี่ยมชมทิ้งทันที (ไม่รวมเข้าบัญชี) แล้วโหลดตะกร้าของบัญชีนั้น
 *   [PROCESS] เปลี่ยนบัญชี / ออกจากระบบ → ล้าง state แล้วโหลดจากแหล่งของผู้ใช้คนใหม่ (App เรียก setCartUser ทุกครั้งที่ user เปลี่ยน)
 *
 * โครงสร้าง state:
 *   cart   [{ key, product_id, shop_code, title, image, unit_price, qty, options, colors, custom, material, grams, stock_mode, cz }]
 *   saved  [{ kind: 'product' | 'work', id, shop_code, title, image, price }]
 *   prints งานพิมพ์จากไฟล์ 3D (หน้า /quote "ใส่ตะกร้าไว้ก่อน") = Snapshot การตั้งค่าทั้งหมด ณ ตอนนั้น
 *          { key, file_name, files, model_dimensions_mm, shop_id, material_code, advanced_settings, quantity, total_price_thb, state, order, ... }
 *   mode 'loading' | 'guest' | 'user' / ready = โหลดตะกร้าของผู้ใช้ปัจจุบันเสร็จแล้ว
 */
import { useSyncExternalStore } from 'react';
import { clearGuestStorage, readGuest, writeGuest } from './cart-storage.js';
import { isSaved, sameLine } from './cart-format.js';
import { trackInterest } from './personal.js';   // ใส่ตะกร้า → ฟีด /explore เรียนรู้ความสนใจ

export { badgeCount, cartCount, checkoutPayload, isSaved, lineSummary, printSummary } from './cart-format.js';

let state = { cart: [], saved: [], prints: [], open: false, tab: 'cart', mode: 'loading', ready: false, uid: null };
const subs = new Set();
const emit = () => subs.forEach(f => f());
const errSubs = new Set();
const cartError = msg => errSubs.forEach(f => f(msg));
/** แจ้งข้อผิดพลาดของตะกร้า (เช่น ตะกร้าผู้เยี่ยมชมเต็ม / บันทึกลงบัญชีไม่สำเร็จ) → App แสดง toast */
export const onCartError = fn => { errSubs.add(fn); return () => errSubs.delete(fn); };

const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('cn_cart') : null;

/* ---------- ฐานข้อมูล (ผู้ใช้ที่ล็อกอินเท่านั้น) ---------- */
const call = (method, path, uid, body) => fetch(path, {
  method, credentials: 'same-origin',
  headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Cart-User': String(uid) },
  body: body === undefined ? undefined : JSON.stringify(body),
}).then(async r => { const d = await r.json().catch(() => null); if (!r.ok) { const e = new Error(d?.error || 'บันทึกตะกร้าไม่สำเร็จ'); e.status = r.status; throw e; } return d; });

let queue = Promise.resolve();   // [PROCESS] เขียนทีละคำขอตามลำดับ — กันคำขอเก่ามาถึงทีหลังแล้วทับค่าใหม่
/** เทียบ state ก่อน/หลัง แล้วส่งเฉพาะรายการที่เปลี่ยน (PUT) หรือถูกลบ (DELETE) */
function syncUser(prev, next) {
  const uid = state.uid, ops = [];
  const diff = (a, b, type) => {
    const before = new Map(a.map(l => [l.key, l])), after = new Set(b.map(l => l.key));
    b.forEach(l => { if (before.get(l.key) !== l) { const { key, ...snapshot } = l; ops.push(['PUT', `/api/cart/items/${encodeURIComponent(key)}`, { item_type: type, snapshot }]); } });
    a.forEach(l => { if (!after.has(l.key)) ops.push(['DELETE', `/api/cart/items/${encodeURIComponent(l.key)}`, {}]); });
  };
  diff(prev.cart, next.cart, 'SHOP_PRODUCT');
  diff(prev.prints, next.prints, 'CUSTOM_PRINT');
  const sk = x => `${x.kind}/${encodeURIComponent(x.id)}`;
  const sb = new Map(prev.saved.map(x => [sk(x), x])), sa = new Set(next.saved.map(sk));
  next.saved.forEach(x => { if (sb.get(sk(x)) !== x) ops.push(['PUT', `/api/cart/saved/${sk(x)}`, { snapshot: x }]); });
  prev.saved.forEach(x => { if (!sa.has(sk(x))) ops.push(['DELETE', `/api/cart/saved/${sk(x)}`, {}]); });
  if (!ops.length) return;
  queue = queue.then(async () => {
    try {
      // [RULE] ผู้ใช้เปลี่ยนระหว่างส่ง → หยุดทันที ไม่เขียนของบัญชีเก่าลงบัญชีใหม่
      for (const [m, p, b] of ops) { if (state.uid !== uid) return; await call(m, p, uid, b); }
      chan?.postMessage({ uid });   // บอกแท็บอื่นของบัญชีเดียวกันให้โหลดใหม่
    } catch (e) {
      if (state.uid !== uid) return;
      cartError(e.status === 409 ? 'บัญชีที่ล็อกอินเปลี่ยนไปแล้ว กำลังโหลดตะกร้าของบัญชีปัจจุบัน' : `บันทึกตะกร้าไม่สำเร็จ: ${e.message}`);
      await loadUser(uid);   // [PROCESS] บันทึกพลาด → กลับไปใช้ข้อมูลจริงในฐานข้อมูล
    }
  });
}
async function loadUser(uid) {
  try {
    const d = await call('GET', '/api/cart', uid);
    if (state.uid !== uid || state.mode !== 'user') return;
    if (d.user_id !== uid) { cartError('บัญชีที่ล็อกอินเปลี่ยนไปแล้ว รีเฟรชหน้าเพื่อโหลดตะกร้าของบัญชีปัจจุบัน'); return; }
    state = { ...state, cart: d.cart, prints: d.prints, saved: d.saved, ready: true };
  } catch (e) {
    if (state.uid !== uid) return;
    state = { ...state, ready: true };
    if (e.status !== 401) cartError(`โหลดตะกร้าไม่สำเร็จ: ${e.message}`);   // 401 = session หมดอายุ (App พาไปล็อกอินเอง)
  }
  emit();
}
async function loadGuest() {
  const g = await readGuest();
  if (state.mode !== 'guest') return;
  state = { ...state, ...g, ready: true };
  emit();
}

/* ---------- ผู้ใช้ปัจจุบัน (เรียกจาก App ทุกครั้งที่ user / ready เปลี่ยน) ---------- */
let bound;   // undefined = ยังไม่รู้ / null = ผู้เยี่ยมชม / ตัวเลข = รหัสผู้ใช้
export async function setCartUser(user, authReady) {
  if (!authReady) return;
  const uid = user?.id ?? null;
  if (uid === bound) return;
  bound = uid;
  // [PROCESS] ล้างของบัญชีก่อนหน้าออกจากหน้าจอทันที แล้วโหลดจากแหล่งของผู้ใช้คนใหม่
  state = { ...state, cart: [], saved: [], prints: [], mode: uid ? 'user' : 'guest', ready: false, uid };
  emit();
  if (uid) {
    await clearGuestStorage();   // [RULE] ล็อกอินแล้ว: ทิ้งตะกร้าผู้เยี่ยมชม ไม่รวมเข้าบัญชี
    await loadUser(uid);
  } else await loadGuest();
}
/** แท็บอื่นแก้ตะกร้าของผู้ใช้คนเดียวกัน / กลับมาที่แท็บนี้ → โหลดใหม่ */
export function reloadCart() {
  if (state.mode === 'user' && state.uid) return loadUser(state.uid);
  if (state.mode === 'guest') return loadGuest();
}
chan?.addEventListener('message', e => { if ((e.data?.uid ?? null) === state.uid && state.mode !== 'loading') reloadCart(); });

/** รอให้ตะกร้าของผู้ใช้ปัจจุบันโหลดเสร็จ (หน้า /quote ใช้ตอนเปิด "แก้ไขสเปก") */
export const whenCartReady = () => (state.ready ? Promise.resolve() : new Promise(res => {
  const f = () => { if (state.ready) { subs.delete(f); res(); } };
  subs.add(f);
}));

let guestPrev = null;   // ตะกร้าก่อนการเปลี่ยนที่ยังเขียนไม่สำเร็จ (ไว้ย้อนกลับ)
/** เปลี่ยน state → แจ้งหน้าจอ → บันทึกไปยังที่เก็บของผู้ใช้ปัจจุบัน */
function set(next) {
  const prev = state;
  state = { ...state, ...next };
  emit();
  const changed = ['cart', 'saved', 'prints'].some(k => k in next && next[k] !== prev[k]);
  if (!changed) return;
  if (state.mode === 'user') syncUser(prev, state);
  else if (state.mode === 'guest') {
    guestPrev ||= prev;
    const snap = state;
    queue = queue.then(async () => {
      const ok = await writeGuest(snap).catch(() => false);
      if (ok) { guestPrev = null; chan?.postMessage({ uid: null }); return; }
      // [RULE] ใหญ่เกินคุกกี้: ย้อนกลับเป็นตะกร้าก่อนหน้า แล้วชวนลูกค้าล็อกอิน (ไม่ทิ้งของเงียบ ๆ)
      if (state.mode === 'guest' && guestPrev) {
        state = { ...state, cart: guestPrev.cart, saved: guestPrev.saved, prints: guestPrev.prints };
        guestPrev = null; emit();
        await writeGuest(state).catch(() => {});
      }
      cartError('ตะกร้าของผู้เยี่ยมชมเต็มแล้ว (เก็บในเบราว์เซอร์ได้จำกัด) เข้าสู่ระบบเพื่อเก็บตะกร้าในบัญชีได้มากขึ้น');
    });
  }
}

export const useCart = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
export const openCart = (tab = 'cart') => set({ open: true, tab });
/** เปิดแท็บที่มีของ (ตะกร้าว่างแต่มีที่บันทึกไว้ → เปิดแท็บบันทึกไว้) */
export const openCartSmart = s => openCart(s.cart.length || s.prints?.length || !s.saved.length ? 'cart' : 'saved');
export const closeCart = () => set({ open: false });
export const setCartTab = tab => set({ tab });

/* ---------- งานพิมพ์จากไฟล์ 3D ---------- */
export const printByKey = key => state.prints.find(p => p.key === key) || null;
/** ใส่ใหม่ หรือแทนที่รายการเดิม (กด "อัปเดตตะกร้า" หลังแก้ไขสเปก) — รายการใหม่อยู่บนสุด */
export function putPrint(line) {
  const key = line.key || 'pr-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const item = { ...line, key, updated_at: new Date().toISOString() };
  if (!line.key) trackInterest('work', line.source?.portfolio_id, 'cart');
  delete item.incomplete;   // บันทึกใหม่ครบแล้ว ไม่ต้องติดป้าย "ข้อมูลไม่ครบ"
  set({ prints: state.prints.some(p => p.key === key) ? state.prints.map(p => (p.key === key ? item : p)) : [item, ...state.prints] });
  return key;
}
export const removePrint = key => set({ prints: state.prints.filter(p => p.key !== key) });

/* ---------- สินค้าพร้อมขาย ---------- */
/** @returns {string} key ของบรรทัดที่ใส่/รวม */
export function addToCart(line) {
  const item = { ...line, key: line.key || `${line.product_id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` };
  const hit = state.cart.find(i => sameLine(i, item));
  trackInterest('product', item.product_id, 'cart');
  // [RULE] จำนวนต่อบรรทัด 1–500 ชิ้น (เพดานเดียวกับเซิร์ฟเวอร์)
  set({ cart: hit ? state.cart.map(i => (i === hit ? { ...i, qty: Math.min(500, i.qty + item.qty) } : i)) : [...state.cart, item] });
  return hit ? hit.key : item.key;
}
export const updateQty = (key, qty) => set({ cart: state.cart.map(i => (i.key === key ? { ...i, qty: Math.max(1, Math.min(500, qty)) } : i)) });
export const removeFromCart = key => set({ cart: state.cart.filter(i => i.key !== key) });
export const removeKeys = keys => set({ cart: state.cart.filter(i => !keys.includes(i.key)) });

/* ---------- รายการที่บันทึกไว้ ---------- */
/** @returns {boolean} true = บันทึกแล้ว / false = เอาออกแล้ว */
export function toggleSaved(entry) {
  const on = isSaved(state, entry.kind, entry.id);
  set({ saved: on ? state.saved.filter(x => !(x.kind === entry.kind && x.id === entry.id)) : [{ ...entry, at: Date.now() }, ...state.saved] });
  return !on;
}
export const unsave = (kind, id) => set({ saved: state.saved.filter(x => !(x.kind === kind && x.id === id)) });
/** ย้ายจากตะกร้าไปบันทึกไว้ (บันทึกซ้ำไม่ได้ — มีอยู่แล้วแค่เอาออกจากตะกร้า) */
export function saveForLater(key) {
  const i = state.cart.find(x => x.key === key);
  if (!i) return;
  const saved = isSaved(state, 'product', i.product_id) ? state.saved
    : [{ kind: 'product', id: i.product_id, shop_code: i.shop_code, title: i.title, image: i.image, price: i.unit_price, at: Date.now() }, ...state.saved];
  set({ cart: state.cart.filter(x => x.key !== key), saved });
}
