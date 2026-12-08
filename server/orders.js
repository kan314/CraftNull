/**
 * @file server/orders.js
 * @description คำสั่งซื้อ: จุดที่ "ผู้ซื้อ" กับ "ร้าน (ผู้ขาย)" มาเจอกัน
 * @access Private (User — ต้องล็อกอิน) — ผู้ซื้อ / Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) — ร้านของคำสั่งซื้อ
 * @dependencies server/sessions.js, server/http.js, server/orders-lib.js, server/orders-create.js, server/orders-status.js
 *
 * ชีวิตของคำสั่งซื้อ 1 ใบ (เหมือนพัสดุที่เดินทางผ่านด่านต่าง ๆ):
 *
 *   [ผู้ซื้อ] สร้างคำสั่งซื้อ ──► awaiting_payment     รอชำระเงิน
 *   [ผู้ซื้อ] จ่ายเงิน       ──► escrow_held          เงินพักไว้ที่ CraftNull (ร้านยังไม่ได้เงิน)
 *   [ร้าน]  เริ่มพิมพ์       ──► printing_paid_50     ร้านได้เงินงวดแรก 20–50% (src/lib/escrow.js) + ระบบตัดสต็อกเส้นพลาสติก
 *   [ร้าน]  ส่งของ          ──► shipped              มีเลขพัสดุ
 *   [ผู้ซื้อ] กดรับของ       ──► completed_paid_100   ร้านได้เงินส่วนที่เหลือ จบงาน
 *   [ผู้ซื้อ] ยกเลิก (ได้แค่ก่อนร้านเริ่มพิมพ์) ──► cancelled
 *
 * ทุกครั้งที่สถานะเปลี่ยน เราเขียน "บันทึกเหตุการณ์" ลงตาราง order_events ด้วย
 * หน้า "คำสั่งซื้อของฉัน" เอาบันทึกพวกนี้ไปวาดเป็นไทม์ไลน์
 *
 * เส้นทาง:
 *   GET  /api/orders                     คำสั่งซื้อทั้งหมดของฉัน (ผู้ซื้อ)
 *   POST /api/orders                     สร้างคำสั่งซื้อใหม่จากหน้า Checkout
 *   POST /api/orders/:code/pay           จ่ายเงิน (ต้นแบบ: ยังไม่ได้ตรวจสลิปจริง)
 *   POST /api/orders/:code/cancel        ผู้ซื้อยกเลิก
 *   POST /api/orders/:code/confirm       ผู้ซื้อยืนยันได้รับของ
 *   POST /api/orders/:code/start         ร้านกดเริ่มพิมพ์
 *   POST /api/orders/:code/ship          ร้านกดส่งของ { carrier, tracking }
 */
import { requireUser } from './sessions.js';
import { json, readJson, text } from './http.js';
import { loadOrders } from './orders-lib.js';
import { createOrder } from './orders-create.js';
import { ACTIONS, changeStatus } from './orders-status.js';

// ชื่อที่โมดูลอื่น import จากไฟล์นี้ — ย้ายไปไฟล์ย่อยแล้ว ส่งต่อไว้ให้ใช้ชื่อเดิมได้
export { addEvent, docIssued, fmtTHB, loadOrders } from './orders-lib.js';
export { cleanAddress } from './orders-create.js';

export async function handleOrders(db, req, res, parts) {
  if (parts[0] !== 'orders') return false;

  // GET /api/orders — คำสั่งซื้อทั้งหมดที่ฉันเป็นคนสั่ง
  if (req.method === 'GET' && parts.length === 1) {
    const user = await requireUser(db, req);
    json(res, 200, await loadOrders(db, 'o.buyer_id = $1', [user.id]));
    return true;
  }

  // POST /api/orders — สร้างใหม่
  if (req.method === 'POST' && parts.length === 1) {
    const user = await requireUser(db, req);
    const code = await createOrder(db, user, await readJson(req));
    const [order] = await loadOrders(db, 'o.order_code = $1', [code]);
    json(res, 201, order);
    return true;
  }

  // POST /api/orders/:code/:action — เปลี่ยนสถานะ
  if (req.method === 'POST' && parts.length === 3 && ACTIONS[parts[2]]) {
    const rule = ACTIONS[parts[2]];
    const user = await requireUser(db, req, rule.who === 'seller' ? 'seller' : undefined);
    const body = await readJson(req);
    await changeStatus(db, user, text(parts[1], 30), parts[2], body);
    const [order] = await loadOrders(db, 'o.order_code = $1', [parts[1]], { withBuyer: rule.who === 'seller' });
    json(res, 200, order);
    return true;
  }
  return false;
}
