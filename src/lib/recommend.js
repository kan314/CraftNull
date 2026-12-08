/**
 * @file src/lib/recommend.js
 * @description คะแนนคัดเลือก "ร้านแนะนำ" (Weight Score รวม 100 คะแนน) — ให้ร้านเล็ก/คิวว่างมีโอกาสขึ้นอันดับ 1
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * คิวว่าง / ทำไว      25%  รอคิว ≤ 2 ชม. = 100 • 2–24 ชม. ลดลง 3 คะแนน/ชม. (ต่ำสุด 25) • เกิน 24 ชม. = 10–20
 * ความใกล้บ้าน        25%  อำเภอ/เขตเดียวกัน 100 • จังหวัดเดียวกัน 88 • ต่างจังหวัดลดตามระยะทาง (ต่ำสุด 10)
 * ราคาถูกที่สุด        20%  ราคารวมสุทธิ (ค่าพิมพ์ + ค่าส่ง) ถูกสุด = 100 • แพงสุด = 30 • ระหว่างกลางไล่ตามสัดส่วน
 * คุณภาพและดาว        15%  ดาวแบบ Bayesian 60% + ส่งตรงเวลา 25% + พิมพ์เสียต่ำ 15%
 * มาตรฐานร้าน         15%  แพ็กเกจ (pro_studio 55 / starter 40 / free 15) + ระดับร้าน (pro 45 / amateur 15)
 * โบนัส (บวกเพิ่ม แต่รวมแล้วไม่เกิน 100):
 *   ร้านใหม่/ร้านเล็ก   +5   ทำงานเสร็จ < 10 งาน หรือเปิดร้านไม่เกิน 60 วัน
 *   Boost              +7   ร้านเปิดสวิตช์ Boost และมีเครดิตพอหัก (server/boost.js)
 * ใช้ที่เซิร์ฟเวอร์ (POST /api/shops/recommend → server/recommend.js) — สูตรอยู่ที่นี่ที่เดียว
 */
export const WEIGHTS = { queue: 25, proximity: 25, price: 20, quality: 15, standard: 15 };
export const BONUS = { incubator: 5, boost: 7 };
export const BOOST_CLICK_COST = 2;          // เครดิตที่หักเมื่อลูกค้ากดเลือกร้านที่ Boost
export const INCUBATOR = { maxJobs: 10, maxDays: 60 };
const PLAN_PTS = { pro_studio: 55, starter: 40, free: 15 }, TIER_PTS = { pro: 45, amateur: 15 };
// Bayesian: ร้านที่ยังไม่มีรีวิวเริ่มที่ 4.5 ดาว (เหมือนมีรีวิว 4.5 อยู่ก่อนแล้ว 3 รีวิว) — ไม่ใช่ 0 ดาว
export const PRIOR = { mean: 4.5, weight: 3 };

/** [RULE] คิวว่างได้เต็ม / คิวยาวเกินวันถูกลดหนัก — ร้านใหญ่คิวล้นไม่ผูกขาดอันดับ 1 */
export function queueScore(hours) {
  const h = hours == null || hours === '' ? NaN : Number(hours);
  if (!Number.isFinite(h)) return 60;                 // ไม่รู้คิว = ค่ากลาง
  if (h <= 2) return 100;
  if (h <= 24) return Math.max(25, Math.round(100 - h * 3));
  return Math.max(10, Math.round(20 - (h - 24) / 12)); // 24 ชม. = 20 → 6 วันขึ้นไป = 10
}

export function proximityScore({ sameDistrict, sameProvince, km }) {
  if (sameProvince && sameDistrict) return 100;
  if (sameProvince) return 88;
  if (km == null) return 40;   // ร้านไม่เปิดเผยที่ตั้ง / ไม่รู้ที่อยู่ลูกค้า
  return Math.max(10, Math.round(80 - km / 12));   // 120 กม. ≈ 70 • 600 กม. ≈ 30 • 840 กม.ขึ้นไป = 10
}

/** ถูกสุด = 100 / แพงสุด = 30 / มีร้านเดียวหรือราคาเท่ากันหมด = 100 */
export function priceScore(total, min, max) {
  if (!(max > min)) return 100;
  return Math.round((100 - 70 * (total - min) / (max - min)) * 10) / 10;
}

export const standardScore = (plan, tier) => (PLAN_PTS[plan] ?? 15) + (TIER_PTS[tier] ?? 15);
export const bayesStars = (avg, n) => (PRIOR.mean * PRIOR.weight + (Number(avg) || 0) * (n || 0)) / (PRIOR.weight + (n || 0));

export function qualityScore({ rating_avg, rating_count, on_time_rate, defect_rate }) {
  const stars = bayesStars(rating_avg, rating_count);
  const starPts = (stars - 1) / 4 * 100;
  const onTime = on_time_rate == null ? 80 : Number(on_time_rate);              // ยังไม่มีข้อมูล = ค่ากลาง 80%
  const defect = Math.max(0, 100 - (defect_rate == null ? 4 : Number(defect_rate)) * 5);   // เสีย 20% ขึ้นไป = 0
  return Math.round((starPts * 0.6 + onTime * 0.25 + defect * 0.15) * 10) / 10;
}

/** ร้านใหม่ / ร้านเล็ก ได้โบนัสเปิดตัว */
export function isIncubator({ jobs_done, created_at }, now = Date.now()) {
  if ((Number(jobs_done) || 0) < INCUBATOR.maxJobs) return true;
  return created_at != null && now - new Date(created_at).getTime() <= INCUBATOR.maxDays * 86400000;
}
export const boostOn = r => Boolean(r.boost_active) && (Number(r.boost_credits) || 0) >= BOOST_CLICK_COST;

/**
 * ร้านนี้ "ชนะเพราะอะไร" → ใช้ทำป้ายบนการ์ด
 * [RULE] ลำดับ: คิวว่างพร้อมพิมพ์ (≤ 2 ชม.) → ใกล้บ้าน (จังหวัดเดียวกัน) → ราคาดีที่สุด → คะแนนรวม
 */
export function highlightOf(r, parts) {
  if (Number(r.queue_hours) <= 2) return 'queue';
  if (parts.proximity >= 88) return 'near';
  if (parts.price >= 100) return 'price';
  return 'score';
}

/* rows: [{ shop_code, plan, tier, sameDistrict, sameProvince, km, queue_hours, rating_avg, rating_count, on_time_rate, defect_rate,
            jobs_done, created_at, boost_active, boost_credits, total }]
   total = ราคารวมสุทธิ (ค่าพิมพ์ + ค่าส่ง) ของร้านที่พิมพ์งานนี้ได้ → คืนรายการเรียงคะแนนมากไปน้อย พร้อมคะแนนแต่ละด้าน */
export function rankShops(rows, now = Date.now()) {
  const ok = rows.filter(r => r.total > 0);
  const totals = ok.map(r => r.total), min = Math.min(...totals), max = Math.max(...totals);
  return ok.map(r => {
    const parts = {
      queue: queueScore(r.queue_hours),
      proximity: proximityScore(r),
      price: priceScore(r.total, min, max),
      quality: qualityScore(r),
      standard: standardScore(r.plan, r.tier),
    };
    const base = Object.entries(WEIGHTS).reduce((s, [k, w]) => s + parts[k] * w / 100, 0);
    const bonus = { incubator: isIncubator(r, now) ? BONUS.incubator : 0, boost: boostOn(r) ? BONUS.boost : 0 };
    const score = Math.min(100, base + bonus.incubator + bonus.boost);
    return { ...r, parts, bonus, boosted: bonus.boost > 0, highlight: highlightOf(r, parts), score: Math.round(score * 10) / 10 };
  }).sort((a, b) => b.score - a.score || a.total - b.total).map((r, i) => ({ ...r, rank: i + 1 }));
}
