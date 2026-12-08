/**
 * @file server/admin-test-order.js
 * @description สร้างออเดอร์ทดลองของผู้ดูแลในร้าน ADMIN-SANDBOX (ไม่ตัดสต็อก ไม่โอนเงินจริง) ไว้ทดสอบขั้นตอนทั้งหมด
 * @access Private (SUPER_ADMIN — ผู้ดูแลระบบสูงสุดเท่านั้น)
 * @dependencies server/http.js, server/admin-guard.js
 *               ตาราง: shops, shop_materials, orders, order_events
 */
import { HttpError, text } from './http.js';
import { audit, requireSudo, SANDBOX } from './admin-guard.js';
import { escrowUpfrontFor } from './escrow.js';

/* ---------- ออเดอร์ทดลอง ---------- */
export async function createTestOrder(db, req, user, b) {
  const target = b.target === 'shop' ? text(b.shop_code, 30) : SANDBOX;
  const qty = Math.min(500, Math.max(1, Math.floor(Number(b.qty)) || 1));
  const grams = Math.min(200000, Math.max(0, Math.round(Number(b.grams)) || 0));
  const file = text(b.file, 120);
  if (!file) throw new HttpError(400, 'อัปโหลดไฟล์ 3D ก่อนสั่งพิมพ์ทดลอง');
  const { rows: [shop] } = await db.query('SELECT shop_code, shop_name, is_sandbox FROM shops WHERE shop_code = $1', [target]);
  if (!shop) throw new HttpError(404, 'ไม่พบร้านปลายทาง');
  if (b.target === 'shop' && shop.is_sandbox) throw new HttpError(400, 'เลือกร้านค้าจริงในระบบ หรือใช้ตัวเลือกร้านทดสอบของ Admin');
  // วัสดุ/สี: ตรงกับที่เลือก > วัสดุเดียวกันสีอื่น > วัสดุแรกของร้าน (ทดสอบได้แม้ร้านปลายทางไม่มีสีนั้น)
  const { rows: mats } = await db.query(
    'SELECT material_type, color_name, color_hex FROM shop_materials WHERE shop_code = $1 ORDER BY stock_remaining_grams > 0 DESC, id', [shop.shop_code]);
  const m = mats.find(x => x.material_type === b.material && x.color_hex.toLowerCase() === String(b.color_hex || '').toLowerCase())
    || mats.find(x => x.material_type === b.material) || mats[0];
  if (!m) throw new HttpError(409, 'ร้านปลายทางยังไม่มีวัสดุในสต็อก');
  const quality = text(b.quality, 60);

  return db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });
    const { rows: [o] } = await tx.query(
      `INSERT INTO orders (buyer_id, shop_code, file_name, preview_shape, material, color_name, color_hex, quality, layer_mm, strength,
                           qty, grams, print_time, dims, total_thb, status, paid_amount, paid_at, ship_name, ship_phone, ship_address,
                           delivery_method, shipping_fee_thb, is_test_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0,'escrow_held',0,now(),$15,'',$16,'dropoff',0,true) RETURNING id`,
      [user.id, shop.shop_code, file, text(b.shape, 20) || 'box', m.material_type, m.color_name, m.color_hex, quality,
        (quality.match(/\d\.\d+/) || ['0.20'])[0], text(b.strength, 40), qty, grams, text(b.time, 40), text(b.dims, 60),
        `${user.name} (ผู้ดูแลระบบ)`, 'ออเดอร์ทดลองระบบ — ไม่ต้องจัดส่งจริง']);
    const { rows: [{ order_code }] } = await tx.query(
      `UPDATE orders SET order_code = 'TST-' || to_char(created_at, 'YYYYMM') || '-' || lpad(id::text, 4, '0'), escrow_upfront_pct = $2
        WHERE id = $1 RETURNING order_code`, [o.id, await escrowUpfrontFor(tx, shop.shop_code)]);
    await tx.query('INSERT INTO order_events (order_id, status, title, note, actor_user_id) VALUES ($1,$2,$3,$4,$5)',
      [o.id, 'escrow_held', 'ออเดอร์ทดลองระบบ (Bypass Payment) ส่งเข้าคิวร้านแล้ว',
        `สร้างโดยผู้ดูแลระบบ ยอด ฿0 ไม่ต้องโอนเงิน/ไม่ต้องจัดส่งจริง • ร้าน ${shop.shop_name}`, user.id]);
    await audit(tx, req, user.id, 'TEST_ORDER', 'orders', o.id, null,
      { order_code, shop_code: shop.shop_code, file, material: m.material_type, color: m.color_name, qty, grams });
    return { order_code, shop_code: shop.shop_code, shop_name: shop.shop_name, material: m.material_type, color: m.color_name,
      substituted: m.material_type !== b.material || m.color_hex.toLowerCase() !== String(b.color_hex || '').toLowerCase() };
  });
}
