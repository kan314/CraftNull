/**
 * @file server/orders-lib.js
 * @description ตัวช่วยคำสั่งซื้อ: รูปแบบเงิน, ยอดที่ร้านได้, แปลงแถวเป็น JSON, โหลดคำสั่งซื้อพร้อมไทม์ไลน์/รายการ, จดเหตุการณ์ และออกเอกสารหลังจ่ายเงิน
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้)
 * @dependencies server/qc.js, server/taxdocs.js
 *               ตาราง: orders, users, shops, order_tax_invoices, shop_reviews, order_qc_logs, order_events, order_items
 */
import { AUTO_RELEASE_DAYS } from '../src/lib/escrow.js';
import { qcRequiredFor } from './qc.js';
import { issueTaxDocs } from './taxdocs.js';

export const fmtTHB = n => '฿' + Math.round(n).toLocaleString('th-TH');
/* ยอดที่ร้านได้จากคำสั่งซื้อ = ยอดลูกค้าจ่าย + ส่วนลดที่แพลตฟอร์มออกให้ (โค้ดของร้านเอง ร้านรับส่วนลดเอง) */
export const shopGross = o => Number(o.total_thb) + (o.promo_funded_by === 'platform' ? Number(o.promo_discount_thb) || 0 : 0);

/* แปลงแถวในฐานข้อมูล → ข้อมูลที่หน้าเว็บใช้ (ชื่อช่องตรงกับที่หน้า MyOrders/Dashboard ใช้อยู่เดิม) */
export function orderOut(r, events = [], { withBuyer = false } = {}, items = []) {
  return {
    order_id: r.order_code, file: r.file_name, shape: r.preview_shape, shop_code: r.shop_code,
    material: r.material, color: r.color_name, color_hex: r.color_hex, quality: r.quality, layer: r.layer_mm, strength: r.strength,
    qty: r.qty, grams: r.grams, time: r.print_time, dims: r.dims, total: Number(r.total_thb), status: r.status,
    carrier: r.carrier, tracking: r.tracking, photos: r.photos, created_at: r.created_at,
    // คำขอใบเสร็จ / ใบกำกับภาษี (server/taxdocs.js): null = ไม่ได้ขอ
    tax_doc: r.tax_type ? { type: r.tax_type, status: r.tax_status, doc_no: r.tax_no, buyer_name: r.tax_name } : null,
    portfolio_id: r.portfolio_id ?? null, file_access: r.file_access || 'customer_file',   // cloud_gcode = ร้านได้แค่ G-code ไม่ได้ไฟล์ต้นฉบับ
    // ข้อมูลผู้รับ: ส่งให้เฉพาะเจ้าของคำสั่งซื้อและร้านที่ต้องจัดส่ง
    ship: { name: r.ship_name, phone: r.ship_phone, address: r.ship_address, detail: r.ship_detail || null },
    // การจัดส่ง: total = ค่าพิมพ์ (print_total) + ค่าส่ง (shipping_fee)
    delivery: { method: r.delivery_method || 'courier', fee: Number(r.shipping_fee_thb) || 0,
      instructions: r.delivery_method === 'dropoff' ? r.dropoff_instructions || '' : '' },
    print_total: Number(r.total_thb) - (Number(r.shipping_fee_thb) || 0), shipping_fee: Number(r.shipping_fee_thb) || 0,
    // โค้ดส่วนลด (หักจากค่าพิมพ์แล้ว) / shop_total = ยอดที่ร้านได้รวม (โค้ดแพลตฟอร์ม = แพลตฟอร์มออกส่วนลดให้)
    promo: r.promo_code ? { code: r.promo_code, discount: Number(r.promo_discount_thb) || 0, funded_by: r.promo_funded_by } : null,
    shop_total: shopGross(r),
    // [RULE] % เงินงวดแรกที่ล็อกไว้ตอนสั่ง (src/lib/escrow.js) — หน้าเว็บใช้แสดงยอดงวดแรก/งวดสอง
    escrow_upfront_pct: Number(r.escrow_upfront_pct) || 50,
    // รีวิวร้านของคำสั่งซื้อนี้ (null = ยังไม่รีวิว) — รีวิวได้หลังยืนยันรับสินค้าแล้ว
    review: r.review_id ? { id: r.review_id, rating: Number(r.review_rating), rating_quality: r.review_q, rating_accuracy: r.review_a,
      rating_on_time: r.review_t, comment: r.review_comment } : null,
    can_review: r.status === 'completed_paid_100' && !r.review_id && !r.is_test_order,
    // ออเดอร์ทดลองระบบของผู้ดูแล: ยอด 0 ไม่ต้องโอนเงิน/ไม่ต้องจัดส่งจริง ไม่นับในยอดขายและบัญชีรับเงินของร้าน
    test: !!r.is_test_order,
    // [RULE] ยืนยันรับสินค้าอัตโนมัติ (server/order-release.js): วันที่ระบบจะยืนยันแทน — null = ไม่มีกำหนด (ยังไม่ส่ง / แจ้งปัญหาแล้ว)
    auto_release_at: autoReleaseAt(r, events),
    // [RULE] Collab (server/collab.js): ลูกค้าอนุญาตให้ร้านโชว์งาน → ได้โค้ดส่วนลด · can = ปุ่มขออนุญาตขึ้นได้
    collab: r.allow_portfolio_showcase ? { name: r.collab_display_name, code: r.collab_reward_code, allow_external_shop_print: !!r.allow_external_shop_print }
      : { can: r.status === 'completed_paid_100' && !r.is_test_order && !r.portfolio_id },
    dispute: r.dispute_opened_at ? { at: r.dispute_opened_at, reason: r.dispute_reason, resolution: r.dispute_resolution || null, note: r.dispute_note || null } : null,
    ...(withBuyer ? { buyer_name: r.buyer_name,
      // AI ตรวจคุณภาพก่อนจัดส่ง (server/qc.js) — เห็นเฉพาะร้าน
      qc_required: qcRequiredFor(r.quality_tier),
      qc: r.qc_status ? { status: r.qc_status, confidence: Number(r.qc_confidence), reason: r.qc_reason, at: r.qc_at,
        diagnostics: r.qc_diag || null, appeal_status: r.qc_appeal, appeal_deadline_at: r.qc_appeal_due, now: r.qc_now } : null,
      shop_tier: r.quality_tier } : {}),
    events: events.map(e => ({ status: e.status, title: e.title, note: e.note, at: e.created_at })),
    // คำสั่งซื้อสินค้าหน้าร้าน (จากตะกร้า): รายการสินค้า + ตัวเลือก + ค่าที่ลูกค้าปรับแต่ง — งานสั่งพิมพ์จากไฟล์ = []
    items: items.map(i => ({ product_id: i.product_id, title: i.title, unit_price: Number(i.unit_price_thb), qty: i.qty, stock_mode: i.stock_mode,
      options: i.options, colors: i.colors, custom: i.custom, image_url: i.image_url })),
  };
}

/* [RULE] วันที่ระบบจะยืนยันรับสินค้าแทนลูกค้า = เวลาแจ้งจัดส่ง + AUTO_RELEASE_DAYS (แถวเก่าใช้เหตุการณ์ shipped ล่าสุด) */
function autoReleaseAt(r, events) {
  if (r.status !== 'shipped' || r.dispute_opened_at) return null;
  const sent = r.shipped_at || events.filter(e => e.status === 'shipped').at(-1)?.created_at;
  return sent ? new Date(new Date(sent).getTime() + AUTO_RELEASE_DAYS * 864e5).toISOString() : null;
}

/* ดึงคำสั่งซื้อหลายใบพร้อมบันทึกเหตุการณ์ของแต่ละใบ (ใช้คำสั่ง SQL แค่ 2 ครั้ง ไม่ว่าจะมีกี่ใบ) */
export async function loadOrders(db, whereSql, params, opts) {
  const { rows } = await db.query(
    `SELECT o.*, u.name AS buyer_name, t.doc_type AS tax_type, t.status AS tax_status, t.doc_no AS tax_no, t.buyer_name AS tax_name,
            rv.id AS review_id, rv.rating AS review_rating, rv.rating_quality AS review_q, rv.rating_accuracy AS review_a,
            rv.rating_on_time AS review_t, rv.comment AS review_comment, sh.dropoff_instructions,
            sh.quality_tier, qc.status AS qc_status, qc.confidence AS qc_confidence, qc.reason AS qc_reason, qc.checked_at AS qc_at,
            qc.diagnostics AS qc_diag, qc.appeal_status AS qc_appeal, qc.appeal_deadline_at AS qc_appeal_due, now() AS qc_now
       FROM orders o JOIN users u ON u.id = o.buyer_id JOIN shops sh ON sh.shop_code = o.shop_code
       LEFT JOIN order_tax_invoices t ON t.order_id = o.id LEFT JOIN shop_reviews rv ON rv.order_id = o.id
       LEFT JOIN LATERAL (SELECT status, confidence, reason, checked_at, diagnostics, appeal_status, appeal_deadline_at FROM order_qc_logs q WHERE q.order_id = o.id
                           ORDER BY q.checked_at DESC, q.id DESC LIMIT 1) qc ON true WHERE ${whereSql} ORDER BY o.created_at DESC, o.id DESC`, params);
  if (!rows.length) return [];
  const { rows: ev } = await db.query(
    'SELECT order_id, status, title, note, created_at FROM order_events WHERE order_id = ANY($1) ORDER BY created_at, id', [rows.map(r => r.id)]);
  const { rows: its } = await db.query('SELECT * FROM order_items WHERE order_id = ANY($1) ORDER BY id', [rows.map(r => r.id)]);
  const byOrder = {}, itemsOf = {};
  for (const e of ev) (byOrder[e.order_id] ??= []).push(e);
  for (const i of its) (itemsOf[i.order_id] ??= []).push(i);
  return rows.map(r => orderOut(r, byOrder[r.id], opts, itemsOf[r.id]));
}

/* จดบันทึกเหตุการณ์ 1 บรรทัด */
export const addEvent = (db, orderId, status, title, note, actorId) =>
  db.query('INSERT INTO order_events (order_id, status, title, note, actor_user_id) VALUES ($1,$2,$3,$4,$5)', [orderId, status, title, note || '', actorId]);
/* จ่ายเงินแล้ว → ออกใบเสร็จ / ใบกำกับภาษีที่ลูกค้าขอไว้ (ถ้ามี) แล้วจดลงไทม์ไลน์ — ใช้ทั้งโหมดทดลองและตรวจสลิปจริง */
export async function docIssued(tx, orderId, actorId) {
  const no = await issueTaxDocs(tx, orderId);
  if (no) await addEvent(tx, orderId, 'escrow_held', `ออก${no.startsWith('TX') ? 'ใบกำกับภาษี' : 'ใบเสร็จรับเงิน'}แล้ว ${no}`, 'ส่งไฟล์เข้าอีเมล และดาวน์โหลดได้ในหน้านี้', actorId);
}
