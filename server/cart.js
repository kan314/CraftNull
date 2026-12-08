/**
 * @file server/cart.js
 * @description ตะกร้า + รายการที่บันทึกไว้ ของผู้ใช้ที่ล็อกอินแล้ว (ตาราง cart_items / saved_items)
 * @access Private (User — ต้องล็อกอิน) — ตรวจ X-Cart-User ตรงกับ session
 * @dependencies server/http.js, server/sessions.js
 *               ตาราง: cart_items, saved_items
 *
 * กฎแยกที่เก็บ:
 *   ยังไม่ล็อกอิน → ตะกร้าอยู่ในคุกกี้ craftnull_guest_cart ของเบราว์เซอร์ (src/lib/cart.js) ไม่ลงฐานข้อมูล
 *   ล็อกอินแล้ว   → ใช้ตารางนี้เท่านั้น ทุกคำสั่งกรองด้วย user_id ของบัตรผ่านปัจจุบัน
 *   จังหวะล็อกอิน → startSession() สั่งลบคุกกี้ตะกร้าของผู้เยี่ยมชม (ไม่รวมของเข้าบัญชี)
 * Routes (ต้องล็อกอิน):
 *   GET    /api/cart                         → { user_id, cart: [...], prints: [...], saved: [...] }
 *   PUT    /api/cart/items/:key              { item_type, snapshot } ใส่ใหม่ / แทนที่
 *   DELETE /api/cart/items/:key
 *   PUT    /api/cart/saved/:kind/:id         { snapshot }
 *   DELETE /api/cart/saved/:kind/:id
 * (POST /api/cart/checkout สร้างคำสั่งซื้อจากตะกร้า อยู่ที่ server/products.js)
 */

import { HttpError, json, readJson } from './http.js';
import { requireUser } from './sessions.js';

export const GUEST_CART_COOKIE = 'craftnull_guest_cart';
export const GUEST_CART_CHUNKS = 3;   // craftnull_guest_cart, _1, _2 (ข้อมูลยาวแบ่งหลายก้อน)
const MAX_LINES = 100, MAX_SAVED = 200, MAX_LINE_BYTES = 512 * 1024;
const KEY = /^[A-Za-z0-9_-]{1,80}$/;

/* สั่งเบราว์เซอร์ลบคุกกี้ตะกร้าผู้เยี่ยมชมทุกก้อน (เรียกตอนล็อกอินสำเร็จทุกช่องทาง) */
export function clearGuestCart(res) {
  const prev = res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : prev ? [prev] : [];
  for (let i = 0; i < GUEST_CART_CHUNKS; i++) list.push(`${GUEST_CART_COOKIE}${i ? '_' + i : ''}=; Path=/; SameSite=Lax; Max-Age=0`);
  res.setHeader('Set-Cookie', list);
}

const num = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100);

/* หน้าเว็บแนบรหัสผู้ใช้ที่ตะกร้าผูกอยู่ (X-Cart-User) — ถ้าบัตรผ่านเป็นคนอื่นแล้ว (สลับบัญชีในอีกแท็บ) ปฏิเสธ ไม่เขียนข้ามบัญชี */
async function cartUser(db, req) {
  const user = await requireUser(db, req);
  // [RULE] หน้าเว็บแนบรหัสผู้ใช้ที่มันคิดว่าล็อกอินอยู่ (X-Cart-User) — ไม่ตรงกับ session จริง = 409
  //        กันแท็บเก่าที่ค้างบัญชีเดิม เขียนตะกร้าทับลงบัญชีใหม่ที่เพิ่งล็อกอินในแท็บอื่น
  const want = req.headers['x-cart-user'];
  if (want !== undefined && String(want) !== String(user.id)) throw new HttpError(409, 'บัญชีที่ล็อกอินเปลี่ยนไปแล้ว');
  return user;
}

export async function handleCart(db, req, res, parts) {
  if (parts[0] !== 'cart' || parts[1] === 'checkout') return false;
  if (parts.length === 1 && req.method === 'GET') {
    const user = await requireUser(db, req);   // GET ตอบ user_id กลับไปให้หน้าเว็บเทียบเอง
    res.setHeader('Cache-Control', 'no-store');
    const [{ rows: items }, { rows: saved }] = await Promise.all([
      db.query('SELECT line_key, item_type, snapshot FROM cart_items WHERE user_id = $1 ORDER BY created_at', [user.id]),
      db.query('SELECT kind, ref_id, snapshot FROM saved_items WHERE user_id = $1 ORDER BY created_at DESC', [user.id]),
    ]);
    const line = r => ({ ...r.snapshot, key: r.line_key });
    json(res, 200, {
      user_id: user.id,
      cart: items.filter(r => r.item_type === 'SHOP_PRODUCT').map(line),
      prints: items.filter(r => r.item_type === 'CUSTOM_PRINT').map(line).reverse(),   // งานพิมพ์ล่าสุดอยู่บน
      saved: saved.map(r => r.snapshot),
    });
    return true;
  }

  if (parts[1] === 'items' && parts.length === 3) {
    const user = await cartUser(db, req);
    const key = parts[2];
    if (!KEY.test(key)) throw new HttpError(400, 'รหัสรายการไม่ถูกต้อง');
    if (req.method === 'PUT') {
      const b = await readJson(req, MAX_LINE_BYTES + 4096);
      const type = b.item_type;
      if (!['CUSTOM_PRINT', 'SHOP_PRODUCT'].includes(type)) throw new HttpError(400, 'ชนิดรายการไม่ถูกต้อง');
      const s = b.snapshot;
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new HttpError(400, 'ไม่มีข้อมูลรายการ');
      const snap = { ...s }; delete snap.key;
      if (Buffer.byteLength(JSON.stringify(snap)) > MAX_LINE_BYTES) throw new HttpError(413, 'ข้อมูลรายการนี้ใหญ่เกินไป');
      const print = type === 'CUSTOM_PRINT';
      const qty = Math.max(1, Math.min(500, Math.round(Number(print ? snap.quantity : snap.qty) || 1)));
      const unit = num(print ? snap.unit_price_thb : snap.unit_price);
      const total = print ? num(snap.total_price_thb) : unit == null ? null : num(unit * qty);
      const shop = String((print ? snap.shop_id : snap.shop_code) || '').slice(0, 20) || null;
      const pid = !print && Number.isInteger(Number(snap.product_id)) ? Number(snap.product_id) : null;
      await db.transaction(async tx => {
        const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM cart_items WHERE user_id = $1 AND line_key <> $2', [user.id, key]);
        if (n >= MAX_LINES) throw new HttpError(400, `ตะกร้าใส่ได้สูงสุด ${MAX_LINES} รายการ`);
        await tx.query(
          `INSERT INTO cart_items (user_id, line_key, item_type, shop_id, product_id, quantity, unit_price_thb, total_price_thb, snapshot)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (user_id, line_key) DO UPDATE SET item_type = EXCLUDED.item_type, shop_id = EXCLUDED.shop_id, product_id = EXCLUDED.product_id,
             quantity = EXCLUDED.quantity, unit_price_thb = EXCLUDED.unit_price_thb, total_price_thb = EXCLUDED.total_price_thb,
             snapshot = EXCLUDED.snapshot, updated_at = now()`,
          [user.id, key, type, shop, pid, qty, unit, total, JSON.stringify(snap)]);
      });
      json(res, 200, { ok: true });
      return true;
    }
    if (req.method === 'DELETE') {
      await readJson(req);
      await db.query('DELETE FROM cart_items WHERE user_id = $1 AND line_key = $2', [user.id, key]);
      json(res, 200, { ok: true });
      return true;
    }
  }

  if (parts[1] === 'saved' && parts.length === 4) {
    const user = await cartUser(db, req);
    const [, , kind, id] = parts;
    if (!['product', 'work'].includes(kind) || !KEY.test(id)) throw new HttpError(400, 'รายการไม่ถูกต้อง');
    if (req.method === 'PUT') {
      const b = await readJson(req);
      const s = b.snapshot && typeof b.snapshot === 'object' ? b.snapshot : {};
      const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM saved_items WHERE user_id = $1', [user.id]);
      if (n >= MAX_SAVED) throw new HttpError(400, `บันทึกไว้ได้สูงสุด ${MAX_SAVED} รายการ`);
      await db.query(
        `INSERT INTO saved_items (user_id, kind, ref_id, snapshot) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, kind, ref_id) DO UPDATE SET snapshot = EXCLUDED.snapshot`,
        [user.id, kind, id, JSON.stringify({ ...s, kind, id: kind === 'product' ? Number(id) || id : Number(id) || id })]);
      json(res, 200, { ok: true });
      return true;
    }
    if (req.method === 'DELETE') {
      await readJson(req);
      await db.query('DELETE FROM saved_items WHERE user_id = $1 AND kind = $2 AND ref_id = $3', [user.id, kind, id]);
      json(res, 200, { ok: true });
      return true;
    }
  }
  return false;
}
