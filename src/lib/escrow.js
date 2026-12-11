/**
 * @file src/lib/escrow.js
 * @description สัดส่วนเงินพักกลาง (Escrow) ต่อร้าน: งวดแรกตอนร้านเริ่มพิมพ์ 20%–50% / ส่วนที่เหลือตอนลูกค้ารับของ 50%–80%
 * @access Public (ใช้ร่วมกันทั้งหน้าเว็บและเซิร์ฟเวอร์ — สูตรชุดเดียว ตัวเลขตรงกันเสมอ)
 * @dependencies ไม่มี
 *
 * [RULE] ระดับความน่าเชื่อถือของร้าน → % ที่ปล่อยให้ร้านตอนเริ่มพิมพ์ (upfrontPct)
 *   ยังไม่ยืนยันตัวตน (KYC = ยังไม่เป็น Verified Pro)        → 20 / 80   (พักไว้ 80% กันร้านไม่ส่งของ)
 *   ยืนยันตัวตนแล้ว แต่ประวัติยังน้อย (Trust Score < 40)    → 30 / 70
 *   ยืนยันตัวตนแล้ว มีประวัติพอสมควร (Trust Score 40–84)    → 40 / 60
 *   ยืนยันตัวตน + ประวัติดี + รีวิวดี (Trust Score ≥ 85)     → 50 / 50   (สูงสุด)
 * [RULE] Trust Score (0–100) คิดเฉพาะร้านที่ยืนยันตัวตนแล้ว:
 *   งานที่ลูกค้ายืนยันรับของแล้ว (jobs_done) สูงสุด 50 คะแนน — ครบ 20 งาน = 50
 *   คะแนนรีวิวเฉลี่ย สูงสุด 50 คะแนน — นับเมื่อมีรีวิว ≥ 3 รายการ: 3.0★ = 0, 5.0★ = 50
 * [RULE] สัดส่วนถูก "ล็อกไว้ในคำสั่งซื้อตอนสั่ง" (orders.escrow_upfront_pct) — ร้านเลื่อนระดับทีหลัง งานเดิมไม่เปลี่ยน
 */

export const ESCROW_MIN_UPFRONT = 20;
/** [RULE] ร้านแจ้งจัดส่งครบกี่วัน แล้วลูกค้าไม่กด "แจ้งปัญหา" → ระบบยืนยันรับสินค้าแทน + ปล่อยงวดสอง (server/order-release.js) */
export const AUTO_RELEASE_DAYS = 7;
export const ESCROW_MAX_UPFRONT = 50;
const FULL_JOBS = 20, MIN_REVIEWS = 3;

/** ร้านยืนยันตัวตนแล้วหรือยัง (KYC) — ร้าน Verified Pro ผ่านการตรวจตัวตนและเครื่องพิมพ์โดยทีม CraftNull แล้ว */
export const isKycVerified = shop => shop?.quality_tier === 'pro';

/** Trust Score 0–100 (ร้านที่ยังไม่ยืนยันตัวตน = 0) */
export function trustScore(shop) {
  if (!isKycVerified(shop)) return 0;
  const jobs = Number(shop.jobs_done ?? shop.stats?.done) || 0;
  const reviews = Number(shop.rating_count ?? shop.stats?.reviews) || 0;
  const rating = Number(shop.rating_avg ?? shop.stats?.rating) || 0;
  const jobPts = Math.min(jobs, FULL_JOBS) / FULL_JOBS * 50;
  const revPts = reviews >= MIN_REVIEWS ? Math.max(0, Math.min(1, (rating - 3) / 2)) * 50 : 0;
  return Math.round(jobPts + revPts);
}

/**
 * คิดสัดส่วนเงินพักของร้าน
 * @param {object} shop ต้องมี quality_tier, jobs_done (หรือ stats.done), rating_avg, rating_count
 * @returns {{upfrontPct:number, holdPct:number, tier:'trusted'|'verified'|'unverified', trustScore:number}}
 */
export function calculateEscrowSplit(shop) {
  const score = trustScore(shop);
  // [PROCESS] ไม่ยืนยันตัวตน = 20% เสมอ / ยืนยันแล้ว = ไล่ระดับตาม Trust Score
  const upfrontPct = !isKycVerified(shop) ? ESCROW_MIN_UPFRONT : score >= 85 ? 50 : score >= 40 ? 40 : 30;
  const tier = !isKycVerified(shop) ? 'unverified' : upfrontPct === ESCROW_MAX_UPFRONT ? 'trusted' : 'verified';
  return { upfrontPct, holdPct: 100 - upfrontPct, tier, trustScore: score };
}

/** ใช้ค่าที่เซิร์ฟเวอร์ส่งมา (shop.escrow) ก่อน ไม่มีค่อยคิดเอง */
export const escrowOf = shop => shop?.escrow || calculateEscrowSplit(shop || {});

/** ตรวจ/ปรับ % ให้อยู่ในช่วงที่ระบบยอมรับ (ข้อมูลเก่าที่ไม่มีค่า = 50 แบบเดิม) */
export const clampUpfront = pct => {
  const n = Math.round(Number(pct));
  return Number.isFinite(n) ? Math.max(ESCROW_MIN_UPFRONT, Math.min(ESCROW_MAX_UPFRONT, n)) : ESCROW_MAX_UPFRONT;
};

/**
 * [RULE] แบ่งเงินเป็น 2 งวดตาม % งวดแรก: งวดแรกปัดลงเป็นบาท งวดสองได้ส่วนที่เหลือ (รวมกันได้ยอดเต็มพอดี ไม่มีสตางค์หาย)
 * @returns {[number, number]} [งวดแรกตอนเริ่มพิมพ์, งวดสองตอนลูกค้ารับของ]
 */
export function splitAmount(total, upfrontPct = ESCROW_MAX_UPFRONT) {
  const t = Number(total) || 0;
  const first = Math.floor(t * clampUpfront(upfrontPct) / 100);
  return [first, t - first];
}
