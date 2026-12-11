/**
 * @file server/qc-appeal.js
 * @description คำร้องโต้แย้งผล AI QC ของร้านระดับ pro (SLA แอดมินตอบภายใน 3 ชม.) + หน้าแอดมินอนุมัติ/ปฏิเสธ
 * @access Private (Shop Owner ระดับ pro — เจ้าของงานเท่านั้น) POST /api/orders/:code/ai-qc/appeal
 *         Private (SUPER_ADMIN) GET /api/admin/qc-appeals / (SUPER_ADMIN + Sudo ทุกครั้ง) POST /api/admin/qc-appeals/:id
 * @dependencies server/http.js, server/sessions.js, server/admin-guard.js
 *               ตาราง: order_qc_logs, orders, shops, order_qc_photos, order_events, admin_audit_logs
 *
 * Workflow:
 *   1. ร้าน pro ได้ผล FAILED → กด "ยื่นเรื่องตรวจสอบ / โต้แย้งผล AI" + เหตุผล
 *        → appeal_status = PENDING, appeal_deadline_at = now() + 3 ชม. (ใช้ได้กับผลล่าสุดที่ FAILED เท่านั้น ค้างได้ทีละ 1)
 *   2. แอดมินเห็นทันทีที่ /admin/qc-appeals (หน้าเว็บดึงรายการใหม่ทุก 30 วินาที + นับเวลาถอยหลัง)
 *        [RULE] ยังไม่มีระบบแจ้งเตือน LINE ใน repo — ไม่ส่ง LINE (ต้องมีบัญชี/กุญแจของเจ้าของก่อน)
 *   3. แอดมินอนุมัติ (APPROVED = ปลดล็อกการจัดส่ง ดู requireQcPassed) หรือปฏิเสธ (REJECTED = ร้านต้องพิมพ์/ตรวจใหม่)
 *        ต้องใส่รหัสผู้ดูแล (Sudo) ทุกครั้ง + จดลง admin_audit_logs ใน transaction เดียวกัน
 */
import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { audit, requireSudo, requireSuper } from './admin-guard.js';

export const APPEAL_HOURS = 3;

/* แถวคำร้องสำหรับหน้าเว็บ (ร้าน/แอดมิน) */
const appealOut = r => ({
  id: r.id, order_code: r.order_code, shop_code: r.shop_code, shop_name: r.shop_name, shop_tier: r.shop_tier,
  qc_status: r.status, confidence: Number(r.confidence), reason: r.reason, diagnostics: r.diagnostics || null,
  appeal_status: r.appeal_status, appeal_reason: r.appeal_reason, appeal_note: r.appeal_note,
  appeal_created_at: r.appeal_created_at, appeal_deadline_at: r.appeal_deadline_at, appeal_decided_at: r.appeal_decided_at,
  overdue: r.appeal_status === 'PENDING' && new Date(r.appeal_deadline_at) < new Date(),
  photos: (r.photo_ids || []).filter(Boolean).map(id => `/api/images/${id}`), now: new Date().toISOString(),
});

/* [PROCESS] ร้านยื่นคำร้อง */
async function fileAppeal(db, req, res, code) {
  const user = await requireUser(db, req);
  const body = await readJson(req);
  const reason = text(body?.reason, 500).trim();
  if (reason.length < 10) throw new HttpError(400, 'อธิบายเหตุผลอย่างน้อย 10 ตัวอักษร เช่น มุมกล้อง/แสง หรือจุดที่ AI ตัดสินผิด');
  const out = await db.transaction(async tx => {
    const { rows: [o] } = await tx.query(
      `SELECT o.id, o.shop_code, o.status, s.quality_tier FROM orders o JOIN shops s ON s.shop_code = o.shop_code
        WHERE o.order_code = $1 FOR UPDATE OF o`, [text(code, 30)]);
    if (!o || !user.shop_code || o.shop_code !== user.shop_code) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    // [RULE] สิทธิ์โต้แย้งผลเฉพาะร้านระดับ pro
    if (o.quality_tier !== 'pro') throw new HttpError(403, 'การโต้แย้งผล AI ใช้ได้เฉพาะร้านระดับ Pro');
    if (o.status !== 'printing_paid_50') throw new HttpError(409, 'โต้แย้งผลได้เฉพาะงานที่กำลังพิมพ์และยังไม่จัดส่ง');
    const { rows: [last] } = await tx.query(
      'SELECT id, status, appeal_status FROM order_qc_logs WHERE order_id = $1 ORDER BY checked_at DESC, id DESC LIMIT 1', [o.id]);
    if (!last || last.status !== 'FAILED') throw new HttpError(409, 'โต้แย้งได้เฉพาะผลตรวจล่าสุดที่ไม่ผ่าน');
    if (last.appeal_status !== 'NONE') throw new HttpError(409, last.appeal_status === 'PENDING' ? 'ยื่นคำร้องไปแล้ว รอแอดมินตรวจสอบ' : 'ผลตรวจนี้เคยยื่นคำร้องแล้ว ตรวจรูปใหม่ก่อนยื่นอีกครั้ง');
    const { rows: [r] } = await tx.query(
      `UPDATE order_qc_logs SET appeal_status = 'PENDING', appeal_reason = $2, appeal_created_at = now(),
              appeal_deadline_at = now() + interval '${APPEAL_HOURS} hours'
        WHERE id = $1 AND appeal_status = 'NONE' RETURNING id, appeal_status, appeal_deadline_at`, [last.id, reason]);
    if (!r) throw new HttpError(409, 'ยื่นคำร้องไปแล้ว รอแอดมินตรวจสอบ');
    return r;
  });
  console.log(`[qc-appeal] คำร้องใหม่ ${code} ครบกำหนด ${new Date(out.appeal_deadline_at).toISOString()}`);   // แอดมินเห็นใน log เซิร์ฟเวอร์ด้วย
  json(res, 200, { ok: true, appeal_status: out.appeal_status, appeal_deadline_at: out.appeal_deadline_at, now: new Date().toISOString() });
}

const LIST_SQL = `
  SELECT q.*, o.order_code, s.shop_name,
         (SELECT array_agg(p.image_id ORDER BY p.angle) FROM order_qc_photos p WHERE p.qc_log_id = q.id) AS photo_ids
    FROM order_qc_logs q JOIN orders o ON o.id = q.order_id JOIN shops s ON s.shop_code = q.shop_code`;

/* แอดมิน: รายการคำร้อง (ค้างก่อน เรียงตามกำหนดเวลา) + คำร้องที่ตัดสินแล้วล่าสุด 30 รายการ */
async function listAppeals(db) {
  const { rows: pending } = await db.query(`${LIST_SQL} WHERE q.appeal_status = 'PENDING' ORDER BY q.appeal_deadline_at`);
  const { rows: done } = await db.query(
    `${LIST_SQL} WHERE q.appeal_status IN ('APPROVED', 'REJECTED') ORDER BY q.appeal_decided_at DESC LIMIT 30`);
  return { pending: pending.map(appealOut), decided: done.map(appealOut), now: new Date().toISOString() };
}

/* [PROCESS] แอดมินตัดสิน: Sudo (ครั้งเดียว) + อัปเดต + audit ใน transaction เดียวกัน */
async function decide(db, req, user, id, body) {
  const decision = String(body?.decision || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(decision)) throw new HttpError(400, 'เลือกอนุมัติหรือปฏิเสธ');
  const note = text(body?.note, 500).trim();
  if (decision === 'REJECTED' && note.length < 5) throw new HttpError(400, 'ใส่เหตุผลที่ปฏิเสธ (ร้านจะเห็นข้อความนี้)');
  return db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });
    const { rows: [old] } = await tx.query('SELECT id, order_id, appeal_status FROM order_qc_logs WHERE id = $1 FOR UPDATE', [id]);
    if (!old) throw new HttpError(404, 'ไม่พบคำร้องนี้');
    if (old.appeal_status !== 'PENDING') throw new HttpError(409, 'คำร้องนี้ตัดสินไปแล้ว');
    await tx.query(
      `UPDATE order_qc_logs SET appeal_status = $2, appeal_note = $3, appeal_decided_by = $4, appeal_decided_at = now() WHERE id = $1`,
      [id, decision, note || null, user.id]);
    await audit(tx, req, user.id, decision === 'APPROVED' ? 'QC_APPEAL_APPROVE' : 'QC_APPEAL_REJECT', 'order_qc_logs', id,
      { appeal_status: 'PENDING' }, { appeal_status: decision, note: note || null });
    if (decision === 'APPROVED') {
      // ลงไทม์ไลน์ (เหมือนตอนผ่าน AI) — ร้านกดส่งของได้ทันที
      const { rows: [o] } = await tx.query('SELECT status FROM orders WHERE id = $1', [old.order_id]);
      await tx.query('INSERT INTO order_events (order_id, status, title, note, actor_user_id) VALUES ($1,$2,$3,$4,$5)',
        [old.order_id, o.status, 'ผ่านการตรวจคุณภาพโดยทีม CraftNull (อนุมัติคำร้องโต้แย้งผล AI)', note, user.id]);
    }
    return decision;
  });
}

export async function handleQcAppeal(db, req, res, parts) {
  if (req.method === 'POST' && parts[0] === 'orders' && parts[2] === 'ai-qc' && parts[3] === 'appeal' && parts.length === 4) {
    await fileAppeal(db, req, res, parts[1]);
    return true;
  }
  if (parts[0] !== 'admin' || parts[1] !== 'qc-appeals' || parts.length > 3) return false;
  const user = await requireSuper(db, req);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && parts.length === 2) return json(res, 200, await listAppeals(db)), true;
  const id = Number(parts[2]);
  if (req.method === 'POST' && Number.isInteger(id) && id > 0) {
    const decision = await decide(db, req, user, id, await readJson(req));
    return json(res, 200, { ok: true, decision, ...(await listAppeals(db)) }), true;
  }
  return false;
}
