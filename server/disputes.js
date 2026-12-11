/**
 * @file server/disputes.js
 * @description แอดมินตัดสินเรื่องที่ลูกค้ากด "แจ้งปัญหา" (server/order-release.js): ปล่อยเงินงวดสองให้ร้าน หรือคืนเงินส่วนที่พักไว้ให้ลูกค้า
 * @access Private (SUPER_ADMIN) GET /api/admin/disputes · (SUPER_ADMIN + Sudo ทุกครั้ง) POST /api/admin/disputes/:code { decision, note }
 * @dependencies server/http.js, server/admin-guard.js, server/orders-lib.js, server/escrow.js
 *               ตาราง: orders (dispute_*), order_events, shops, users, admin_audit_logs
 *
 * [RULE] RELEASE = ยืนยันรับสินค้าแทนลูกค้า → completed_paid_100 (ร้านได้งวดสอง) เหมือนลูกค้ากดยืนยันเอง
 * [RULE] REFUND  = ยกเลิกคำสั่งซื้อ (cancel_reason = DISPUTE_REFUND) → คืนเงินส่วนที่แพลตฟอร์มยังพักไว้ให้ลูกค้า
 *        ระบบไม่มีช่องทางโอนเงินอัตโนมัติ — แอดมินโอนคืนเองตามยอดที่หน้าเว็บแสดง · งวดแรกที่ร้านได้ไปแล้วไม่ถูกดึงคืนอัตโนมัติ
 * [RULE] ตัดสินได้ครั้งเดียว ต้องใส่ Sudo + เขียน admin_audit_logs ใน transaction เดียวกับการเปลี่ยนสถานะ
 */
import { HttpError, json, readJson, text } from './http.js';
import { audit, requireSudo, requireSuper } from './admin-guard.js';
import { addEvent, fmtTHB, shopGross } from './orders-lib.js';
import { splitAmount } from './escrow.js';

export const REFUND_REASON = 'DISPUTE_REFUND';

/* [RULE] ยอดของคำสั่งซื้อ: งวดแรก (ร้านได้แล้ว) / งวดสอง (รอปล่อย) / คืนลูกค้าได้ = ยอดที่ลูกค้าจ่าย − งวดแรก */
function money(r) {
  const [first, second] = splitAmount(shopGross(r), Number(r.escrow_upfront_pct) || 50);
  return { first, second, refund: Math.max(0, Math.round((Number(r.total_thb) - first) * 100) / 100) };
}

const disputeOut = r => ({
  order_code: r.order_code, status: r.status, shop_code: r.shop_code, shop_name: r.shop_name, shop_tier: r.quality_tier,
  buyer_name: r.buyer_name, ship_name: r.ship_name, ship_phone: r.ship_phone, file: r.file_name, total: Number(r.total_thb),
  escrow_upfront_pct: Number(r.escrow_upfront_pct) || 50, ...money(r), carrier: r.carrier, tracking: r.tracking, shipped_at: r.sent_at,
  opened_at: r.dispute_opened_at, reason: r.dispute_reason,
  resolution: r.dispute_resolution, resolved_at: r.dispute_resolved_at, resolved_by: r.resolver_name || null, note: r.dispute_note,
});

const LIST_SQL = `
  SELECT o.*, s.shop_name, s.quality_tier, u.name AS buyer_name, a.name AS resolver_name,
         COALESCE(o.shipped_at, (SELECT max(e.created_at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'shipped')) AS sent_at
    FROM orders o JOIN shops s ON s.shop_code = o.shop_code JOIN users u ON u.id = o.buyer_id
    LEFT JOIN users a ON a.id = o.dispute_resolved_by
   WHERE o.dispute_opened_at IS NOT NULL`;

/* รายการ: ค้างตัดสิน (เก่าสุดก่อน) + ตัดสินแล้วล่าสุด 30 รายการ */
export async function listDisputes(db) {
  const { rows: open } = await db.query(`${LIST_SQL} AND o.dispute_resolution IS NULL AND o.status = 'shipped' ORDER BY o.dispute_opened_at`);
  const { rows: done } = await db.query(`${LIST_SQL} AND (o.dispute_resolution IS NOT NULL OR o.status <> 'shipped') ORDER BY COALESCE(o.dispute_resolved_at, o.updated_at) DESC LIMIT 30`);
  return { open: open.map(disputeOut), resolved: done.map(disputeOut), now: new Date().toISOString() };
}

/* [PROCESS] ตัดสิน: Sudo → ล็อกแถว → เปลี่ยนสถานะ + บันทึกผล + ประวัติ + audit (ธุรกรรมเดียว) */
async function decide(db, req, user, code, body) {
  const decision = String(body?.decision || '').toUpperCase();
  if (!['RELEASE', 'REFUND'].includes(decision)) throw new HttpError(400, 'เลือกปล่อยเงินให้ร้าน หรือคืนเงินลูกค้า');
  const note = text(body?.note, 500).trim();
  if (note.length < 5) throw new HttpError(400, 'ใส่เหตุผลการตัดสิน (ลูกค้าและร้านจะเห็นในประวัติคำสั่งซื้อ)');
  return db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });
    const { rows: [o] } = await tx.query('SELECT * FROM orders WHERE order_code = $1 FOR UPDATE', [code]);
    if (!o || !o.dispute_opened_at) throw new HttpError(404, 'ไม่พบเรื่องแจ้งปัญหาของคำสั่งซื้อนี้');
    if (o.dispute_resolution) throw new HttpError(409, 'เรื่องนี้ตัดสินไปแล้ว');
    if (o.status !== 'shipped') throw new HttpError(409, 'คำสั่งซื้อนี้ปิดไปแล้ว (ลูกค้ายืนยันรับสินค้าเองหรือถูกยกเลิก) รีเฟรชหน้า');
    const m = money(o);
    const to = decision === 'RELEASE' ? 'completed_paid_100' : 'cancelled';
    await tx.query(
      `UPDATE orders SET status = $2, cancel_reason = CASE WHEN $2 = 'cancelled' THEN $3 ELSE cancel_reason END,
              dispute_resolution = $4, dispute_resolved_at = now(), dispute_resolved_by = $5, dispute_note = $6, updated_at = now()
        WHERE id = $1`, [o.id, to, REFUND_REASON, decision, user.id, note]);
    await addEvent(tx, o.id, to,
      decision === 'RELEASE' ? `ทีมงานตัดสินเรื่องแจ้งปัญหา: โอนงวดที่สองให้ร้าน ${fmtTHB(m.second)}` : `ทีมงานตัดสินเรื่องแจ้งปัญหา: คืนเงินลูกค้า ${fmtTHB(m.refund)}`,
      note, user.id);
    await audit(tx, req, user.id, decision === 'RELEASE' ? 'DISPUTE_RELEASE' : 'DISPUTE_REFUND', 'orders', o.id,
      { status: o.status, dispute_resolution: null }, { status: to, dispute_resolution: decision, note, refund_thb: decision === 'REFUND' ? m.refund : 0 });
    return { decision, ...m };
  });
}

export async function handleDisputes(db, req, res, parts) {
  if (parts[0] !== 'admin' || parts[1] !== 'disputes' || parts.length > 3) return false;
  const user = await requireSuper(db, req);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && parts.length === 2) return json(res, 200, await listDisputes(db)), true;
  if (req.method === 'POST' && parts.length === 3) {
    const out = await decide(db, req, user, text(parts[2], 30), await readJson(req));
    return json(res, 200, { ok: true, ...out, ...(await listDisputes(db)) }), true;
  }
  return false;
}
