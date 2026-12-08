/**
 * @file server/escrow.js
 * @description หา % เงินงวดแรกของร้าน ณ ตอนสร้างคำสั่งซื้อ (ล็อกลง orders.escrow_upfront_pct)
 * @access Internal (orders-create.js, products-checkout.js, admin-test-order.js, demo.js เรียกใช้)
 * @dependencies src/lib/escrow.js
 *               ตาราง: shops
 *
 * [RULE] สูตรอยู่ที่ src/lib/escrow.js ที่เดียว (หน้าเว็บใช้สูตรเดียวกันแสดงข้อความในหน้า /quote)
 * [RULE] คิดจากข้อมูลร้าน "ในฐานข้อมูล ณ ตอนสั่ง" — ไม่รับค่าจากหน้าเว็บ ลูกค้า/ร้านแก้ % เองไม่ได้
 */
import { calculateEscrowSplit } from '../src/lib/escrow.js';

export { calculateEscrowSplit, splitAmount } from '../src/lib/escrow.js';

/**
 * @param {{query: Function}} q db หรือ tx
 * @param {string} shopCode
 * @returns {Promise<number>} % งวดแรก (20–50)
 */
export async function escrowUpfrontFor(q, shopCode) {
  const { rows: [s] } = await q.query(
    'SELECT quality_tier, jobs_done, rating_avg::float8 AS rating_avg, rating_count FROM shops WHERE shop_code = $1', [shopCode]);
  return calculateEscrowSplit(s || {}).upfrontPct;
}
