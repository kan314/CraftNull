/**
 * @file src/lib/shipping.js
 * @description ค่าจัดส่ง 2 แบบ (ใช้สูตรเดียวกันทั้งหน้าเว็บและเซิร์ฟเวอร์)
 * @access Public
 * @dependencies src/lib/thai.js
 *
 * 1) ส่งผ่านขนส่ง (courier): คิดตามโซน (ร้าน → ลูกค้า) + น้ำหนักพัสดุ แล้วลดตามแพ็กเกจร้าน
 *      โซน    ในจังหวัดเดียวกัน / ภาคเดียวกัน / ข้ามภาค (ภาคจาก src/lib/thai.js)
 *      น้ำหนัก ชิ้นงาน + กล่อง/กันกระแทก (10% + 100 g) ปัดขึ้นเป็นกิโล — กิโลแรกราคาเริ่มต้น กิโลถัดไปบวกเพิ่ม
 *      ส่วนลด  Pro Studio 30% / Starter 15% / Free ราคาปกติ (ร้านแพ็กเกจสูงได้เรทขนส่งสัญญารายเดือน)
 * 2) นัดรับ / Drop-off: ราคาที่ร้านตั้งเอง shop.dropoff_fee_thb (เริ่มต้น 0 บาท) + จุดนัดรับ dropoff_instructions
 */
import { findProvince } from './thai.js';

export const ZONES = {
  local:  { label: 'ในจังหวัดเดียวกัน', first: 35, extra: 8 },
  region: { label: 'ภาคเดียวกัน',      first: 45, extra: 12 },
  cross:  { label: 'ข้ามภาค',          first: 55, extra: 15 },
};
export const PLAN_SHIP_DISCOUNT = { pro_studio: 0.30, starter: 0.15, free: 0 };
export const PLAN_LABEL_TH = { pro_studio: 'Pro Studio', starter: 'Starter', free: 'Free' };

export const parcelKg = grams => Math.max(1, Math.ceil((grams * 1.1 + 100) / 1000));

/* from/to = { province_code?, province_name? } ของร้าน / ลูกค้า — ไม่รู้จังหวัดฝั่งใด = คิดแบบข้ามภาค */
export function courierFee({ from, to, grams, plan }) {
  const a = findProvince(from?.province_code, from?.province_name), b = findProvince(to?.province_code, to?.province_name);
  const zone = a && b ? (a.code === b.code ? 'local' : a.region === b.region ? 'region' : 'cross') : 'cross';
  const kg = parcelKg(Math.max(0, Number(grams) || 0));
  const z = ZONES[zone], base = z.first + (kg - 1) * z.extra;
  const rate = PLAN_SHIP_DISCOUNT[plan] ?? 0, discount = Math.round(base * rate);
  return { method: 'courier', zone, zone_label: z.label, kg, base, discount, discount_rate: rate, fee: base - discount };
}

/* ตัวเลือกจัดส่งที่ร้านเปิดให้ + ราคา (shop ต้องมี allow_courier_delivery / allow_dropoff_pickup / dropoff_fee_thb) */
export function deliveryOptions(shop, to, grams) {
  const out = {};
  if (shop.allow_courier_delivery !== false) out.courier = courierFee({ from: { province_code: shop.province_code, province_name: shop.province_name || shop.province }, to, grams, plan: shop.saas_plan });
  if (shop.allow_dropoff_pickup) out.dropoff = { method: 'dropoff', fee: Math.max(0, Number(shop.dropoff_fee_thb) || 0), instructions: shop.dropoff_instructions || '' };
  return out;
}
