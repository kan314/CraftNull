/**
 * @file server/explore-ranker.js
 * @description คิดคะแนน "สำหรับคุณ" ของฟีด /explore (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล ไม่เรียก AI ภายนอก จึงไม่มีค่าใช้จ่ายต่อครั้ง)
 * @access Internal (server/explore.js เรียกใช้)
 * @dependencies src/lib/interests.js, src/lib/thai.js (พิกัดจังหวัด)
 *
 * คะแนน 0–100 = ความสนใจ 45 + ร้านใกล้บ้าน 30 + คุณภาพและความใหม่ 25
 */
import { interestBy, interestsOf } from '../src/lib/interests.js';
import { kmBetween, provinceByCode } from '../src/lib/thai.js';

export const WEIGHTS = { interest: 45, local: 30, quality: 25 };
const DAY = 86400000, FRESH_DAYS = 30;

/** [RULE] หมวดที่ลูกค้าเลือกเอง (0.75) มีน้ำหนักกว่าที่ระบบเรียนรู้จากการดู (สูงสุด 0.6) · วัสดุที่เคยใส่ตะกร้าเพิ่มอีก 0.05 */
export function interestScore(item, me) {
  const top = Math.max(1, ...Object.values(me.affinity));   // หารด้วยหมวดที่สนใจที่สุด → 0–1
  const best = interestsOf(item).reduce((m, c) => {
    const learned = (me.affinity[c] || 0) / top, picked = me.categories.includes(c);
    return Math.max(m, picked ? 0.75 + learned * 0.25 : learned * 0.6);
  }, 0);
  return Math.min(1, best + (me.materials.includes(item.material_used) ? 0.05 : 0));
}

/** จังหวัดเดียวกัน = 1 · ห่างไม่เกิน 100 กม. = 0.6 · 250 กม. = 0.3
 *  [RULE] ใช้จังหวัดที่ร้านยอมเปิดเผยเท่านั้น (shopOut ตัดของร้านที่ซ่อนที่ตั้งแล้ว) — ไม่ให้เดาที่ตั้งร้านจากลำดับฟีด */
export function localScore(shop, provinceCode) {
  if (!provinceCode || !shop?.province_code) return 0;
  if (shop.province_code === provinceCode) return 1;
  const km = kmBetween(provinceByCode(shop.province_code), provinceByCode(provinceCode));
  return km == null ? 0 : km <= 100 ? 0.6 : km <= 250 ? 0.3 : 0;
}

/** Verified Pro 0.4 + ดาว 0.35 (ยังไม่มีรีวิว = ครึ่งหนึ่ง ร้านใหม่ไม่เสียเปรียบเกินไป) + ความใหม่ 0.25 (ลดลงจนหมดใน 30 วัน) */
export function qualityScore(item, now) {
  const s = item.shop, stars = s.rating_count > 0 ? (s.rating_avg || 0) / 5 : 0.5;
  const age = (now - new Date(item.created_at || 0).getTime()) / DAY;
  return (s.quality_tier === 'pro' ? 0.4 : 0) + stars * 0.35 + Math.max(0, Math.min(1, 1 - age / FRESH_DAYS)) * 0.25;
}

/**
 * @param {Array} items รายการจากฟีดปกติ (ลำดับเดิม = ตัวตัดสินเมื่อคะแนนเท่ากัน)
 * @param {{categories:string[], materials:string[], affinity:object, province_code:?string, province_name:?string}} me
 * @returns {{order:string[], categories:string[], province:?string}|null} null = ยังไม่รู้จักลูกค้าพอ (ไม่มีทั้งความสนใจและที่อยู่)
 */
export function personalFeed(items, me, now = Date.now()) {
  const known = new Set([...me.categories, ...Object.keys(me.affinity)]);
  if (!known.size && !me.province_code) return null;
  const order = items
    .map((it, i) => [it.key, i, WEIGHTS.interest * interestScore(it, me) + WEIGHTS.local * localScore(it.shop, me.province_code) + WEIGHTS.quality * qualityScore(it, now)])
    .sort((a, b) => b[2] - a[2] || a[1] - b[1]).map(x => x[0]);
  // หมวดเด่น 2 อันดับไว้แสดงในแถบแนะนำ: ที่เลือกเองมาก่อน แล้วตามน้ำหนักที่เรียนรู้
  const rank = c => (me.categories.includes(c) ? 100 : 0) + (me.affinity[c] || 0);
  const categories = [...known].filter(c => interestBy[c]).sort((a, b) => rank(b) - rank(a)).slice(0, 2).map(c => interestBy[c].short);
  return { order, categories, province: me.province_name || null };
}
