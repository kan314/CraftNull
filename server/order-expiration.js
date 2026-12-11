/**
 * @file server/order-expiration.js
 * @description ยกเลิกคำสั่งซื้อที่ไม่ชำระเงินภายใน 15 นาที (Soft-Cancel — ไม่ลบแถว) แล้วคืนเศษสตางค์เข้ากองกลางทันที
 * @access Private (User — ผู้ซื้อของคำสั่งซื้อ) POST /api/orders/:code/check-expiration
 *         Internal (ตัวตั้งเวลา — ต้องส่ง CRON_SECRET) GET /api/cron/expire-orders
 * @dependencies server/http.js, server/sessions.js, server/orders-lib.js, server/orders-status.js, server/shop-payment-expiry.js
 *               ตาราง: orders, order_events (+ ตารางที่ releaseOrderHolds คืนของ)
 *
 * ตัวกระตุ้น 2 ทาง (ทางไหนมาก่อนก็ได้ ผลเหมือนกัน ทำซ้ำได้ไม่พัง):
 *   1. หน้าเว็บนับถอยหลังถึง 00:00 → POST /api/orders/:code/check-expiration
 *   2. เซิร์ฟเวอร์กวาดทุก 1 นาทีเอง (startExpirySweep) + GET /api/cron/expire-orders ให้ตัวตั้งเวลาภายนอกเรียก
 *      (เผื่อลูกค้าปิดเบราว์เซอร์ไปแล้ว)
 * [RULE] ห้าม DELETE คำสั่งซื้อ — เปลี่ยนเป็น cancelled + cancel_reason = 'PAYMENT_TIMEOUT'
 * [RULE] ยอดที่ล็อกไว้ย้ายไป last_locked_amount (ไว้ตรวจเมื่อลูกค้าโอนมาช้า) แล้ว locked_amount = NULL (คืนเศษ .01–.99 ทันที)
 */
import { timingSafeEqual } from 'node:crypto';
import { HttpError, json, text } from './http.js';
import { requireUser } from './sessions.js';
import { addEvent } from './orders-lib.js';
import { releaseOrderHolds } from './orders-status.js';
import { expireShopPayments } from './shop-payment-expiry.js';

export const TIMEOUT_REASON = 'PAYMENT_TIMEOUT';
const SWEEP_MS = 60_000;
const SWEEP_BATCH = 200;

/* [PROCESS] ตรวจ + ยกเลิก 1 คำสั่งซื้อ ในธุรกรรมเดียว (ล็อกแถวก่อน กันชนกับการตรวจสลิปที่เข้ามาพร้อมกัน)
   คืนค่า: true = เพิ่งยกเลิกรอบนี้ / false = ยังไม่หมดเวลา หรือไม่ได้รอชำระแล้ว */
export async function expireOrderIfTimedOut(db, orderId) {
  return db.transaction(async tx => {
    const { rows: [o] } = await tx.query(
      `SELECT id, order_code, shop_code, status, is_test_order, locked_amount, qr_expires_at, (qr_expires_at <= now()) AS timed_out
         FROM orders WHERE id = $1 FOR UPDATE`, [orderId]);
    // [RULE] เช็กเวลาด้วยนาฬิกาฐานข้อมูล (now()) ไม่ใช้นาฬิกาเครื่องลูกค้า
    if (!o || o.status !== 'awaiting_payment' || !o.qr_expires_at || !o.timed_out) return false;
    await releaseOrderHolds(tx, o);   // คืนสต็อก / สิทธิ์โค้ดส่วนลด / เอกสารภาษี / คิวเครื่องพิมพ์ — เหมือนกดยกเลิกเอง
    await tx.query(
      `UPDATE orders SET status = 'cancelled', cancel_reason = $2,
              last_locked_amount = COALESCE(locked_amount, last_locked_amount), locked_amount = NULL, updated_at = now()
        WHERE id = $1`, [o.id, TIMEOUT_REASON]);
    await addEvent(tx, o.id, 'cancelled', 'ยกเลิกอัตโนมัติ: ไม่ชำระเงินภายใน 15 นาที',
      o.locked_amount ? `ยอดที่เคยล็อกไว้ ฿${Number(o.locked_amount).toFixed(2)} — ถ้าโอนมาแล้ว ติดต่อแอดมินพร้อมสลิป` : 'ยังไม่ได้ชำระเงิน', null);
    return true;
  });
}

/* ยกเลิกด้วยเลขคำสั่งซื้อ (ใช้ก่อนขอ QR / ตรวจสลิป ให้คำสั่งซื้อที่หมดเวลาแล้วปิดทันที ไม่ต้องรอรอบกวาด) */
export async function expireByCode(db, code) {
  const { rows: [o] } = await db.query(
    `SELECT id FROM orders WHERE order_code = $1 AND status = 'awaiting_payment' AND qr_expires_at <= now()`, [code]);
  return o ? expireOrderIfTimedOut(db, o.id) : false;
}

/* [PROCESS] กวาดทีละชุด: ทุกคำสั่งซื้อที่รอชำระและหมดเวลาแล้ว — แต่ละแถวมีธุรกรรมของตัวเอง (แถวหนึ่งพังไม่ลากทั้งชุด) */
export async function expireTimedOutOrders(db, limit = SWEEP_BATCH) {
  const { rows } = await db.query(
    `SELECT id FROM orders WHERE status = 'awaiting_payment' AND qr_expires_at <= now() ORDER BY qr_expires_at LIMIT $1`, [limit]);
  let cancelled = 0, failed = 0;
  for (const { id } of rows) {
    try { if (await expireOrderIfTimedOut(db, id)) cancelled++; }
    catch (e) { failed++; console.error(`[order-expiration] order ${id}:`, e.message); }
  }
  return { checked: rows.length, cancelled, failed };
}

/* ตัวตั้งเวลาในโปรเซส: กวาดทุก 1 นาที (ปิดได้ด้วย ORDER_EXPIRY_SWEEP=0 เช่น ใช้ตัวตั้งเวลาภายนอกแทน) */
let timer = null;
export function startExpirySweep(getDb) {
  if (timer || process.env.ORDER_EXPIRY_SWEEP === '0') return;
  let running = false;
  timer = setInterval(async () => {
    if (running) return;            // รอบก่อนยังไม่จบ → ข้ามรอบนี้ (ไม่ซ้อนกัน)
    running = true;
    try {
      const r = await expireTimedOutOrders(await getDb());
      if (r.cancelled || r.failed) console.log(`[order-expiration] ยกเลิก ${r.cancelled} / พลาด ${r.failed}`);
      const n = await expireShopPayments(await getDb());   // รายการค่าแพ็กเกจ/กระเป๋า/Boost ที่ค้างเกิน 30 นาที
      if (n) console.log(`[shop-payment] หมดอายุ ${n}`);
    } catch (e) { console.error('[order-expiration] sweep:', e.message); }
    finally { running = false; }
  }, SWEEP_MS);
  timer.unref?.();                  // ไม่ค้างโปรเซสไว้ตอนปิดเซิร์ฟเวอร์
}

/* [RULE] cron ต้องส่ง CRON_SECRET (Authorization: Bearer … หรือ X-Cron-Secret) — ไม่ได้ตั้งค่า = ปิดเส้นทางนี้ (503) */
export function assertCron(req) {
  const want = process.env.CRON_SECRET || '';
  if (!want) throw new HttpError(503, 'ยังไม่ได้ตั้งค่า CRON_SECRET');
  const got = String(req.headers['x-cron-secret'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const a = Buffer.from(got), b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, 'ไม่มีสิทธิ์');
}

export async function handleOrderExpiry(db, req, res, parts) {
  // GET /api/cron/expire-orders — ตัวตั้งเวลาภายนอก (เช่น ทุก 1 นาที)
  if (parts[0] === 'cron' && parts[1] === 'expire-orders' && parts.length === 2 && ['GET', 'POST'].includes(req.method)) {
    assertCron(req);
    json(res, 200, { ok: true, ...(await expireTimedOutOrders(db)) });
    return true;
  }
  // POST /api/orders/:code/check-expiration — หน้าเว็บนับถึง 00:00
  if (parts[0] === 'orders' && parts[2] === 'check-expiration' && parts.length === 3 && req.method === 'POST') {
    const user = await requireUser(db, req);
    const code = text(parts[1], 30);
    const { rows: [o] } = await db.query('SELECT id, buyer_id FROM orders WHERE order_code = $1', [code]);
    if (!o || o.buyer_id !== user.id) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    await expireOrderIfTimedOut(db, o.id);
    const { rows: [r] } = await db.query('SELECT status, cancel_reason, qr_expires_at FROM orders WHERE id = $1', [o.id]);
    json(res, 200, { status: r.status, cancelled: r.status === 'cancelled', cancel_reason: r.cancel_reason, expires_at: r.qr_expires_at });
    return true;
  }
  return false;
}
