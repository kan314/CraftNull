/**
 * @file server/boost-lib.js
 * @description ค่าคงที่และตัวเพิ่มเครดิตของ Boost (แยกจาก server/boost.js เพื่อให้ระบบจ่ายเงินเรียกใช้ได้โดยไม่วนกัน)
 * @access Internal (server/boost.js, server/payments-core.js, server/payments.js)
 * @dependencies server/http.js — ตาราง: shops (boost_credits), boost_transactions
 */
import { text } from './http.js';

/** แพ็กเครดิตที่ซื้อเพิ่มได้ (key = purpose ของ shop_payments) */
export const BOOST_PACKS = {
  boost_50: { thb: 50, credits: 100 },
  boost_199: { thb: 199, credits: 450 },
  boost_499: { thb: 499, credits: 1200 },
};
/** [RULE] เครดิตที่ได้ทุกครั้งที่จ่ายค่าแพ็กเกจ 30 วัน: Free 0 / Starter 150 / Pro Studio 400 */
export const PLAN_BOOST_GRANT = { free: 0, starter: 150, pro_studio: 400 };

/** เพิ่มเครดิต + บันทึกรายการ (เรียกในธุรกรรมเดียวกับการจ่ายเงิน) */
export async function addBoostCredits(tx, shopCode, type, credits, amountThb, source) {
  if (!(credits > 0)) return;
  await tx.query('UPDATE shops SET boost_credits = boost_credits + $1 WHERE shop_code = $2', [credits, shopCode]);
  await tx.query(`INSERT INTO boost_transactions (shop_id, type, credits_delta, amount_thb, source) VALUES ($1, $2, $3, $4, $5)`,
    [shopCode, type, credits, amountThb || 0, text(source, 60)]);
}
