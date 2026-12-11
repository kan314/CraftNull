/**
 * @file server/shop-payment-expiry.js
 * @description ปิดรายการชำระเงินของร้านที่ค้างอยู่ (แพ็กเกจ / กระเป๋าค่าส่ง / Boost): ร้านกดยกเลิกเอง หรือค้างเกิน 30 นาที
 * @access Private (Shop Owner — ยกเลิกรายการของร้านตัวเอง ผ่าน server/payments.js) / Internal (กวาดทุก 1 นาที server/order-expiration.js)
 * @dependencies server/promos.js (คืนสิทธิ์โค้ดที่จองไว้) — ตาราง: shop_payments
 *
 * [RULE] ไม่ลบแถว: ยกเลิกเอง = cancelled · หมดเวลา = expired
 * [RULE] ครบ 30 นาที = ไม่แจ้งเตือนอีกทันที แต่ถ้า QR ยังใช้ได้ รอ QR หมดก่อนจึงปิด (+5 นาทีให้อัปโหลดสลิป) กันร้านโอนเงินแล้วรายการถูกปิด
 */
import { releasePromo } from './promos.js';

export const PENDING_MINUTES = 30;
const SLIP_GRACE_MINUTES = 5;

/** เงื่อนไข SQL: รายการรอชำระที่ยังแจ้งเตือนได้ (อายุไม่เกิน 30 นาที ตามนาฬิกาฐานข้อมูล) */
export const FRESH_SQL = `status = 'pending' AND created_at > now() - interval '${PENDING_MINUTES} minutes'`;
const STALE_SQL = `status = 'pending' AND created_at <= now() - interval '${PENDING_MINUTES} minutes'
  AND (qr_expires_at IS NULL OR qr_expires_at <= now() - interval '${SLIP_GRACE_MINUTES} minutes')`;

/** [PROCESS] ปิดรายการเดียวที่ล็อกแถวไว้แล้ว → คืนเศษสตางค์ + คืนสิทธิ์โค้ดส่วนลด */
export async function cancelShopPayment(tx, row) {
  await tx.query(`UPDATE shop_payments SET status = 'cancelled', locked_amount = NULL WHERE id = $1`, [row.id]);
  await releasePromo(tx, { shopPaymentIds: [row.id] });
}

/**
 * [PROCESS] ปิดรายการที่หมดเวลา (ทำซ้ำได้ ไม่พัง)
 * @param {object} db
 * @param {{shopCode?: string, code?: string}} [only] จำกัดเฉพาะร้าน / รายการเดียว — ไม่ใส่ = ทั้งระบบ
 * @returns {Promise<number>} จำนวนที่ปิดรอบนี้
 */
export function expireShopPayments(db, { shopCode = null, code = null } = {}) {
  return db.transaction(async tx => {
    const { rows } = await tx.query(
      `UPDATE shop_payments SET status = 'expired', locked_amount = NULL
        WHERE ${STALE_SQL} AND ($1::text IS NULL OR shop_code = $1) AND ($2::text IS NULL OR payment_code = $2) RETURNING id`, [shopCode, code]);
    if (rows.length) await releasePromo(tx, { shopPaymentIds: rows.map(r => r.id) });
    return rows.length;
  });
}
