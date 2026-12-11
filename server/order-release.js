/**
 * @file server/order-release.js
 * @description ยืนยันรับสินค้าอัตโนมัติ (ปล่อยเงินงวดสองให้ร้าน) เมื่อร้านแจ้งจัดส่งครบ AUTO_RELEASE_DAYS วัน
 *              และปุ่ม "แจ้งปัญหา" ของลูกค้าที่ระงับการยืนยันอัตโนมัติไว้ให้แอดมินตรวจ
 * @access Private (User — ผู้ซื้อของคำสั่งซื้อ) POST /api/orders/:code/dispute
 *         Internal (ตัวตั้งเวลาในโปรเซส) · GET/POST /api/cron/release-escrow (ต้องส่ง CRON_SECRET)
 * @dependencies server/http.js, server/sessions.js, server/orders-status.js, server/orders-lib.js, server/order-expiration.js,
 *               src/lib/escrow.js — ตาราง: orders (shipped_at, dispute_opened_at, dispute_reason), order_events
 *
 * [RULE] นับจาก orders.shipped_at (เวลาที่ร้านกดแจ้งจัดส่ง — แถวเก่าใช้เวลาเหตุการณ์ shipped ล่าสุดแทน) — ระบบยังไม่ได้รับสถานะนำจ่ายจากบริษัทขนส่ง
 * [RULE] ลูกค้ากด "แจ้งปัญหา" แล้ว = ไม่ยืนยันอัตโนมัติ เงินงวดสองพักไว้จนแอดมินตัดสิน (ลูกค้ายังกดยืนยันรับเองได้)
 * [RULE] ใช้ขั้นตอนเดียวกับลูกค้ากดยืนยันเอง (changeStatus 'confirm') — สถานะ เงิน และประวัติเหมือนกันทุกอย่าง
 */
import { handleDisputes } from './disputes.js';
import { expirePendingCollabs, handleCollab } from './collab.js';
import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { changeStatus } from './orders-status.js';
import { addEvent, loadOrders } from './orders-lib.js';
import { assertCron } from './order-expiration.js';
import { AUTO_RELEASE_DAYS } from '../src/lib/escrow.js';

const SWEEP_MS = 60 * 60 * 1000;   // กวาดทุก 1 ชั่วโมง
const BATCH = 200;

/** [PROCESS] ยืนยันรับสินค้าแทนลูกค้า ทุกคำสั่งซื้อที่ส่งแล้วครบกำหนดและไม่มีการแจ้งปัญหา (แต่ละใบมีธุรกรรมของตัวเอง) */
export async function releaseDueOrders(db, { days = AUTO_RELEASE_DAYS, limit = BATCH } = {}) {
  const { rows } = await db.query(
    `SELECT order_code FROM (
       SELECT o.order_code, COALESCE(o.shipped_at,   -- ข้อมูลเก่าที่ไม่มี shipped_at: ใช้เวลาของเหตุการณ์ "ส่งแล้ว" ล่าสุด
              (SELECT max(e.created_at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'shipped')) AS sent
         FROM orders o WHERE o.status = 'shipped' AND o.dispute_opened_at IS NULL) x
      WHERE sent IS NOT NULL AND sent <= now() - make_interval(days => $1)
      ORDER BY sent LIMIT $2`, [days, limit]);
  let released = 0, failed = 0;
  for (const { order_code } of rows) {
    try { await changeStatus(db, null, order_code, 'confirm', {}, { auto: true, days }); released++; }
    catch (e) { failed++; console.error(`[order-release] ${order_code}:`, e.message); }
  }
  return { days, checked: rows.length, released, failed };
}

/* ตัวตั้งเวลาในโปรเซส (ปิดได้ด้วย ORDER_RELEASE_SWEEP=0 เมื่อใช้ตัวตั้งเวลาภายนอกแทน) */
let timer = null;
export function startReleaseSweep(getDb) {
  if (timer || process.env.ORDER_RELEASE_SWEEP === '0') return;
  let running = false;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const r = await releaseDueOrders(await getDb());
      if (r.released || r.failed) console.log(`[order-release] ยืนยันอัตโนมัติ ${r.released} / พลาด ${r.failed}`);
      await expirePendingCollabs(await getDb());   // คำขอ Collab ที่ร้านไม่กดรับใน 7 วัน (ไม่แตะงานที่เผยแพร่แล้ว)
    } catch (e) { console.error('[order-release] sweep:', e.message); }
    finally { running = false; }
  }, SWEEP_MS);
  timer.unref?.();
}

/* [PROCESS] ลูกค้าแจ้งปัญหา: ล็อกแถว → ตรวจเจ้าของ/สถานะ → บันทึกเหตุผล + ประวัติ (แจ้งได้ครั้งเดียว) */
async function openDispute(db, user, code, reason) {
  return db.transaction(async tx => {
    const { rows: [o] } = await tx.query('SELECT id, status, buyer_id, dispute_opened_at FROM orders WHERE order_code = $1 FOR UPDATE', [code]);
    if (!o || o.buyer_id !== user.id) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    if (o.status !== 'shipped') throw new HttpError(409, 'แจ้งปัญหาได้เฉพาะคำสั่งซื้อที่ร้านจัดส่งแล้ว และยังไม่ยืนยันรับสินค้า');
    if (o.dispute_opened_at) throw new HttpError(409, 'แจ้งปัญหาของคำสั่งซื้อนี้ไว้แล้ว ทีมงานกำลังตรวจสอบ');
    await tx.query('UPDATE orders SET dispute_opened_at = now(), dispute_reason = $2, updated_at = now() WHERE id = $1', [o.id, reason]);
    await addEvent(tx, o.id, o.status, 'ลูกค้าแจ้งปัญหา ระงับการยืนยันรับสินค้าอัตโนมัติ', reason, user.id);
  });
}

export async function handleOrderRelease(db, req, res, parts) {
  if (parts[0] === 'admin') return handleDisputes(db, req, res, parts);   // แอดมินตัดสินเรื่องแจ้งปัญหา (server/disputes.js)
  if (await handleCollab(db, req, res, parts)) return true;              // Collab: ลูกค้ายินยอม / ร้านเผยแพร่ (server/collab.js)
  // GET/POST /api/cron/release-escrow — ตัวตั้งเวลาภายนอก
  if (parts[0] === 'cron' && parts[1] === 'release-escrow' && parts.length === 2 && ['GET', 'POST'].includes(req.method)) {
    assertCron(req);
    json(res, 200, { ok: true, ...(await releaseDueOrders(db)) });
    return true;
  }
  // POST /api/orders/:code/dispute { reason }
  if (parts[0] === 'orders' && parts[2] === 'dispute' && parts.length === 3 && req.method === 'POST') {
    const user = await requireUser(db, req);
    const code = text(parts[1], 30);
    const reason = text((await readJson(req)).reason, 500);
    if (reason.length < 5) throw new HttpError(400, 'เล่าปัญหาสั้น ๆ อย่างน้อย 5 ตัวอักษร');
    await openDispute(db, user, code, reason);
    console.warn(`[dispute] ${code} ลูกค้าแจ้งปัญหา — ระงับการปล่อยเงินงวดสอง รอแอดมินตรวจ`);
    const [order] = await loadOrders(db, 'o.order_code = $1', [code]);
    json(res, 200, order);
    return true;
  }
  return false;
}
