/**
 * @file src/lib/cart-storage.js
 * @description ที่เก็บตะกร้าของ "ผู้เยี่ยมชม" (ยังไม่ล็อกอิน) ในเบราว์เซอร์: คุกกี้ (รายการแบบย่อ บีบอัด) + IndexedDB (ข้อมูลเต็ม)
 *              เข้ารหัส/ถอดรหัส แบ่งคุกกี้เป็นก้อน และล้างทิ้งทั้งหมดตอนล็อกอิน
 * @access Public (Guest)
 * @dependencies src/lib/files.js (FileStore = IndexedDB 'craftnull' store 'f', CartFiles = ไฟล์ 3D ในเบราว์เซอร์),
 *               CompressionStream (ถ้าเบราว์เซอร์รองรับ)
 *
 * [RULE] คุกกี้ craftnull_guest_cart (Path=/, SameSite=Lax, อายุ 7 วัน) เป็นตัว "กำหนดว่ามีรายการอะไรบ้าง"
 *        คุกกี้หมดอายุ = ตะกร้าว่าง แม้ IndexedDB ยังมีข้อมูลค้าง
 * [RULE] คุกกี้แบ่งได้ 2 ก้อน ก้อนละไม่เกิน 3,500 ตัวอักษร (รวม ~7 KB) — เบราว์เซอร์จำกัด ~4 KB ต่อคุกกี้
 *        ส่วนที่ใหญ่ (รูปโลโก้ ค่าตัวปรับแต่ง ค่าหน้า /quote) เก็บใน IndexedDB ตามรหัสรายการ
 */
import { CartFiles, FileStore } from './files.js';

const COOKIE = 'craftnull_guest_cart', CHUNKS = 2, CHUNK_MAX = 3500, AGE = 7 * 86400;
const IDB_KEY = 'guest-cart';   // ส่วนใหญ่ของรายการผู้เยี่ยมชม (ใน IndexedDB 'craftnull' store 'f')
try { localStorage.removeItem('cn_cart_v1'); } catch { /* [PROCESS] ตะกร้าแบบเก่าที่เก็บรวมทุกบัญชีในเครื่อง: เลิกใช้ ลบทิ้ง */ }

/* ---------- คุกกี้ ---------- */
const readCookie = name => {
  const hit = document.cookie.split('; ').find(c => c.startsWith(name + '='));
  return hit ? hit.slice(name.length + 1) : '';
};
const writeCookie = (name, value, age) => {
  document.cookie = `${name}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
};
const chunkName = i => (i ? `${COOKIE}_${i}` : COOKIE);
/** ลบคุกกี้ตะกร้าทุกก้อน (เผื่อก้อนที่ 3 จากเวอร์ชันเก่า) */
function clearGuestCookie() { for (let i = 0; i < 3; i++) writeCookie(chunkName(i), '', 0); }

/* ---------- เข้ารหัส: JSON → (deflate) → base64url  ขึ้นต้น z1. = บีบอัด / b1. = ไม่บีบอัด ---------- */
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const zip = typeof CompressionStream !== 'undefined';
async function encode(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (!zip) return 'b1.' + b64(raw);
  const out = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  return 'z1.' + b64(new Uint8Array(out));
}
async function decode(s) {
  const bytes = unb64(s.slice(3));
  if (s.startsWith('b1.')) return JSON.parse(new TextDecoder().decode(bytes));
  if (s.startsWith('z1.') && zip) return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
  return null;
}

/* ---------- ตัดส่วนที่ใหญ่ออก เหลือแค่ที่คุกกี้ควรเก็บ (ส่วนที่เหลืออยู่ใน IndexedDB) ---------- */
// [RULE] รูปเก็บในคุกกี้ได้เฉพาะ URL สั้น (< 300 ตัวอักษร) — รูป data: เก็บใน IndexedDB เท่านั้น
const small = img => (typeof img === 'string' && !img.startsWith('data:') && img.length < 300 ? img : null);
const slimProduct = ({ cz, custom, image, ...l }) => ({ ...l, image: small(image),
  custom: custom ? { ...custom, image: undefined, has_image: !!custom.image || custom.has_image || undefined } : custom, ...(cz ? { has_cz: 1 } : {}) });
const slimPrint = ({ state: _s, order, updated_at: _u, files, ...p }) => ({ ...p, files: (files || []).map(({ file_url: _f, ...f }) => f), ...(order ? { has_order: 1 } : {}) });
const slimSaved = x => ({ ...x, image: small(x.image) });

/**
 * บันทึกตะกร้าผู้เยี่ยมชม
 * @param {{cart:Array, prints:Array, saved:Array}} s
 * @returns {Promise<boolean>} false = ใหญ่เกินคุกกี้ (ผู้เรียกต้องย้อนกลับเป็นตะกร้าก่อนหน้า)
 */
export async function writeGuest(s) {
  const value = await encode({ v: 1, cart: s.cart.map(slimProduct), prints: s.prints.map(slimPrint), saved: s.saved.map(slimSaved) });
  if (value.length > CHUNK_MAX * CHUNKS) return false;
  for (let i = 0; i < CHUNKS; i++) {
    const part = value.slice(i * CHUNK_MAX, (i + 1) * CHUNK_MAX);
    writeCookie(chunkName(i), part, part ? AGE : 0);
  }
  await FileStore.db().then(db => new Promise(res => {
    const tx = db.transaction('f', 'readwrite');
    tx.objectStore('f').put({ cart: s.cart, prints: s.prints, saved: s.saved }, IDB_KEY);
    tx.oncomplete = res; tx.onerror = res;
  })).catch(() => {});
  return true;
}

/**
 * อ่านตะกร้าผู้เยี่ยมชม: รายการจากคุกกี้ แล้วเติมส่วนใหญ่จาก IndexedDB
 * [RULE] IndexedDB ไม่มีข้อมูลเต็มของรายการที่ต้องใช้ (รูปโลโก้ / ค่าหน้า /quote) → ติดป้าย incomplete
 *        ให้ลูกค้าแก้สเปกหรือใส่ตะกร้าใหม่ แทนการสั่งซื้อด้วยข้อมูลไม่ครบ
 * @returns {Promise<{cart:Array, prints:Array, saved:Array}>}
 */
export async function readGuest() {
  let value = '';
  for (let i = 0; i < CHUNKS; i++) value += readCookie(chunkName(i));
  let c = null;
  try { c = value ? await decode(value) : null; } catch { c = null; }
  const full = await FileStore.db().then(db => new Promise(res => {
    const r = db.transaction('f').objectStore('f').get(IDB_KEY); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null);
  })).catch(() => null);
  if (!c) return { cart: [], prints: [], saved: [] };
  const byKey = list => new Map((list || []).map(l => [l.key, l]));
  const fc = byKey(full?.cart), fp = byKey(full?.prints);
  const fs = new Map((full?.saved || []).map(x => [`${x.kind}:${x.id}`, x]));
  return {
    cart: (c.cart || []).map(l => { const f = fc.get(l.key); const { has_cz: hz, ...rest } = l;
      return f ? { ...f, ...rest, custom: f.custom, image: f.image ?? rest.image } : { ...rest, ...((rest.custom?.has_image || hz) ? { incomplete: true } : {}) }; }),
    prints: (c.prints || []).map(p => { const f = fp.get(p.key); const { has_order: ho, ...rest } = p;
      return f ? { ...f, ...rest, files: f.files || rest.files, state: f.state, order: f.order } : { ...rest, ...(ho ? { incomplete: true } : {}) }; }),
    saved: (c.saved || []).map(x => ({ ...(fs.get(`${x.kind}:${x.id}`) || {}), ...x, image: x.image || fs.get(`${x.kind}:${x.id}`)?.image || null })),
  };
}

/**
 * ล้างทุกอย่างของผู้เยี่ยมชมในเครื่องนี้ (คุกกี้ + ส่วนใหญ่ใน IndexedDB + ไฟล์ 3D ที่เก็บไว้ในเบราว์เซอร์)
 * [RULE] เรียกตอนล็อกอิน: ไม่รวมตะกร้าผู้เยี่ยมชมเข้าบัญชี — เครื่องสาธารณะ/เครื่องที่ใช้ร่วมกัน
 *        ของที่คนก่อนหน้าใส่ไว้ต้องไม่ไหลเข้าบัญชีของคนที่ล็อกอินทีหลัง (เซิร์ฟเวอร์ลบคุกกี้ซ้ำอีกชั้นใน server/sessions.js)
 */
export async function clearGuestStorage() {
  clearGuestCookie();
  await FileStore.db().then(db => new Promise(res => {
    const tx = db.transaction('f', 'readwrite'); tx.objectStore('f').delete(IDB_KEY); tx.oncomplete = res; tx.onerror = res;
  })).catch(() => {});
  await CartFiles.clearBrowser().catch(() => {});
}
