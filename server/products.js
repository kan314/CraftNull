/**
 * @file server/products.js
 * @description สินค้าขายหน้าร้าน (เอาผลงานมาตั้งขาย) + สั่งซื้อจากตะกร้า
 * @access Public (อ่าน) / Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) (จัดการสินค้า)
 * @dependencies server/products-lib.js, server/http.js, server/sessions.js, server/products-checkout.js, server/orders.js
 *               ตาราง: shops, shop_products
 *
 * สาธารณะ:
 *   GET  /api/shops/:code/products     สินค้าที่เปิดขายของร้าน (การ์ดหน้าร้าน)
 *   GET  /api/products/:id             สินค้า 1 ชิ้น (หน้ารายละเอียดสินค้า)
 * ร้าน (ล็อกอินเป็นผู้ขาย แก้ได้เฉพาะร้านตัวเอง):
 *   GET    /api/seller/products        สินค้าทั้งหมดของร้าน (รวมที่ซ่อน)
 *   POST   /api/seller/products        นำผลงานมาตั้งขาย { portfolio_item_id, title, base_price_thb, ... }
 *   PATCH  /api/seller/products/:id    แก้ไข / เปิด-ปิดการขาย
 *   DELETE /api/seller/products/:id    ลบสินค้า (คำสั่งซื้อเก่ายังเก็บชื่อและราคาไว้ใน order_items)
 * ผู้ซื้อ:
 *   POST /api/cart/checkout            สร้างคำสั่งซื้อจากตะกร้า 1 ใบต่อร้าน (ค่าส่งรอบเดียว) แล้วจ่ายผ่าน QR / พักเงินกลาง เหมือนงานสั่งพิมพ์
 *     { shop_code, items: [{ product_id, qty, options, colors: { base, text }, custom }], delivery, ship, tax_doc }
 *     ราคา สต็อก และสีคิดใหม่ที่เซิร์ฟเวอร์ทั้งหมด ไม่เชื่อตัวเลขจากหน้าเว็บ
 */
import { cleanProduct, loadProduct, PRODUCT_SQL, productOut } from './products-lib.js';
import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { checkout } from './products-checkout.js';
import { loadOrders } from './orders.js';

// ชื่อที่โมดูลอื่น import จากไฟล์นี้ — ย้ายไปไฟล์ย่อยแล้ว ส่งต่อไว้ให้ใช้ชื่อเดิมได้
export { PRODUCT_SQL, productOut } from './products-lib.js';

export async function handleProducts(db, req, res, parts) {
  const M = req.method;
  // ---------- สาธารณะ ----------
  if (M === 'GET' && parts[0] === 'shops' && parts[2] === 'products' && parts.length === 3) {
    const { rows } = await db.query(`${PRODUCT_SQL} JOIN shops s ON s.shop_code = p.shop_code WHERE p.shop_code = $1 AND p.is_active AND NOT s.is_sandbox
      ORDER BY p.sort_order, p.created_at DESC, p.id DESC`, [text(parts[1], 20)]);
    res.setHeader('Cache-Control', 'no-store');
    json(res, 200, rows.map(productOut));
    return true;
  }
  if (M === 'GET' && parts[0] === 'products' && parts.length === 2) {
    const id = Number(parts[1]);
    const p = Number.isInteger(id) && await loadProduct(db, 'p.id = $1 AND p.is_active', [id]);
    if (!p) throw new HttpError(404, 'ไม่พบสินค้านี้ หรือร้านปิดการขายแล้ว');
    json(res, 200, productOut(p));
    return true;
  }
  if (M === 'POST' && parts[0] === 'cart' && parts[1] === 'checkout' && parts.length === 2) {
    const user = await requireUser(db, req);
    const code = await checkout(db, user, await readJson(req, 1024 * 1024));
    const [order] = await loadOrders(db, 'o.order_code = $1', [code]);
    json(res, 201, order);
    return true;
  }

  // ---------- ร้าน ----------
  if (parts[0] !== 'seller' || parts[1] !== 'products') return false;
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
  const shop = user.shop_code, id = parts[2] ? Number(parts[2]) : null;
  if (M === 'GET' && parts.length === 2) {
    const { rows } = await db.query(`${PRODUCT_SQL} WHERE p.shop_code = $1 ORDER BY p.sort_order, p.created_at DESC, p.id DESC`, [shop]);
    json(res, 200, rows.map(productOut));
    return true;
  }
  if (M === 'POST' && parts.length === 2) {
    const b = await readJson(req);
    const f = await cleanProduct(db, shop, { stock_mode: 'MADE_TO_ORDER', material: 'PLA', ...b });
    const cols = Object.keys(f);
    const { rows: [r] } = await db.query(
      `INSERT INTO shop_products (shop_code, ${cols.join(', ')}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`,
      [shop, ...cols.map(k => f[k])]);
    json(res, 201, productOut(await loadProduct(db, 'p.id = $1', [r.id])));
    return true;
  }
  if (id && parts.length === 3 && (M === 'PATCH' || M === 'DELETE')) {
    const { rows: [old] } = await db.query('SELECT * FROM shop_products WHERE id = $1 AND shop_code = $2', [id, shop]);
    if (!old) throw new HttpError(404, 'ไม่พบสินค้านี้ในร้านคุณ');
    if (M === 'DELETE') {
      await db.query('DELETE FROM shop_products WHERE id = $1', [id]);
      json(res, 200, { ok: true });
      return true;
    }
    const f = await cleanProduct(db, shop, await readJson(req), old);
    const cols = Object.keys(f);
    if (cols.length) {
      await db.query(`UPDATE shop_products SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [id, ...cols.map(k => f[k])]);
    }
    json(res, 200, productOut(await loadProduct(db, 'p.id = $1', [id])));
    return true;
  }
  return false;
}
