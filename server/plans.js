/**
 * @file server/plans.js
 * @description กติกาแพ็กเกจของร้าน (Free / Starter / Pro Studio) อยู่ที่เดียว
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/http.js
 *
 * เหมือน "ป้ายราคา + สิทธิ์" ของแต่ละแพ็กเกจ ตรงกับที่เขียนไว้ในหน้า /sell
 * ทุกที่ในระบบ (หลังบ้าน, การตัดสต็อก, ใบปะหน้า, AI, หน้าร้าน) ถามไฟล์นี้ว่า "ร้านนี้ทำ X ได้ไหม"
 *
 * แพ็กเกจที่ "ใช้ได้จริงตอนนี้" (effectivePlan):
 *   - free                                          → free
 *   - starter / pro_studio และยังไม่หมดอายุ           → ตามที่ซื้อ
 *   - starter / pro_studio แต่ plan_expires_at ผ่านไปแล้ว → กลับเป็น free อัตโนมัติ (ไม่ต้องมีใครไปกดลด)
 *   - plan_expires_at = NULL                          → ไม่มีวันหมดอายุ (ร้านตัวอย่าง)
 */

import { HttpError } from './http.js';

export const PLANS = {
  free:       { rank: 0, label: 'Free',       price: 0 },
  starter:    { rank: 1, label: 'Starter',    price: 299 },
  pro_studio: { rank: 2, label: 'Pro Studio', price: 590 },
};
export const PLAN_DAYS = 30;   // ซื้อ 1 ครั้ง ใช้ได้ 30 วัน
export const LABEL_FEE = 45;   // ค่าใบปะหน้าเรทส่ง ต่อกล่อง (หักจากกระเป๋าค่าส่ง)

/* ฟีเจอร์ → แพ็กเกจต่ำสุดที่ใช้ได้ (ฟีเจอร์ที่ไม่อยู่ในรายการนี้ = ทุกแพ็กเกจใช้ได้) */
export const FEATURES = {
  custom_pricing: { min: 'starter',    label: 'ตั้งสูตรต้นทุนและกำไรเองได้อิสระ' },
  auto_stock:     { min: 'starter',    label: 'ตัดสต็อกเส้นอัตโนมัติเมื่อเริ่มพิมพ์' },
  ship_labels:    { min: 'starter',    label: 'ใบปะหน้าพัสดุเรทส่ง (หักจากกระเป๋าค่าส่ง)' },
  shop_link:      { min: 'starter',    label: 'ลิงก์ร้าน.craftnull.com ไม่มีร้านคู่แข่ง' },
  quotation:      { min: 'starter',    label: 'ลูกค้าออกใบเสนอราคา (PDF) เองได้จากหน้าประเมินราคา' },
  promo_codes:    { min: 'starter',    label: 'สร้างโค้ดส่วนลดของร้านเอง' },
  documents:      { min: 'pro_studio', label: 'ใบเสนอราคา ใบวางบิล ใบกำกับภาษี' },
  ai_summary:     { min: 'pro_studio', label: 'AI สรุปยอดขาย สต็อก และงานเสีย' },
  custom_domain:  { min: 'pro_studio', label: 'ผูกโดเมนของร้านเอง' },
};

/* แพ็กเกจที่ใช้ได้จริง ณ ตอนนี้ (row = แถวจากตาราง shops) */
export function effectivePlan(row) {
  if (!PLANS[row.saas_plan] || row.saas_plan === 'free') return 'free';
  if (row.plan_expires_at && new Date(row.plan_expires_at) <= new Date()) return 'free';
  return row.saas_plan;
}

/* SQL เดียวกันสำหรับใช้ใน SELECT (หน้าร้านสาธารณะ) — s = ชื่อย่อของตาราง shops ในคำสั่งนั้น */
export const EFFECTIVE_PLAN_SQL = `CASE WHEN s.saas_plan <> 'free' AND (s.plan_expires_at IS NULL OR s.plan_expires_at > now()) THEN s.saas_plan ELSE 'free' END`;

export const can = (plan, feature) => !FEATURES[feature] || PLANS[plan].rank >= PLANS[FEATURES[feature].min].rank;

/* ใช้ในเซิร์ฟเวอร์: ถ้าแพ็กเกจไม่ถึง ให้ตอบ 403 พร้อมบอกว่าต้องอัปเกรดเป็นอะไร */
export function requireFeature(plan, feature) {
  if (can(plan, feature)) return;
  const f = FEATURES[feature];
  throw new HttpError(403, `${f.label} ใช้ได้ในแพ็กเกจ ${PLANS[f.min].label} ขึ้นไป — อัปเกรดได้ที่เมนู "แพ็กเกจ"`);
}

/* ข้อมูลแพ็กเกจที่ส่งให้หน้าหลังบ้าน */
export function planInfo(row) {
  const plan = effectivePlan(row);
  return {
    plan, label: PLANS[plan].label,
    purchased: row.saas_plan,                                     // ที่ซื้อไว้ (อาจหมดอายุแล้ว)
    expires_at: plan === 'free' ? null : row.plan_expires_at,     // null = ไม่มีวันหมดอายุ
    expired: plan === 'free' && row.saas_plan !== 'free',         // ซื้อไว้แต่หมดอายุแล้ว
    features: Object.fromEntries(Object.keys(FEATURES).map(k => [k, can(plan, k)])),
    catalog: Object.entries(PLANS).map(([key, p]) => ({
      key, label: p.label, price: p.price,
      features: Object.entries(FEATURES).filter(([, f]) => PLANS[f.min].rank <= p.rank).map(([, f]) => f.label),
    })),
  };
}
