/**
 * @file src/lib/spool-spec.js
 * @description ค่าเริ่มต้นของสต็อกเส้นพลาสติก: ราคาม้วนทั่วไป อุณหภูมิมาตรฐาน ยี่ห้อ สี น้ำหนักม้วน เหตุผลการตัดสต็อก และคำนวณต้นทุนต่อกรัม
 * @access Private (Shop Owner — แพ็กเกจที่มีระบบสต็อก)
 * @dependencies src/data/catalog.js
 */
import { MATERIAL_INFO } from '../data/catalog.js';

/* ราคาม้วนทั่วไป (บาท/กก.) และอุณหภูมิมาตรฐาน — ใช้เป็นค่าเริ่มต้นเมื่อเลือกวัสดุ */
export const MATS = {
  PLA:   { kg: 450,  nozzle: 210, bed: 60 },
  PETG:  { kg: 550,  nozzle: 240, bed: 80 },
  ABS:   { kg: 550,  nozzle: 250, bed: 100 },
  ASA:   { kg: 750,  nozzle: 255, bed: 100 },
  TPU:   { kg: 900,  nozzle: 225, bed: 50 },
  Resin: { kg: 1200 },   // เรซินไม่มีหัวฉีด/ฐานร้อน
};
/* ค่าเริ่มต้นของวัสดุ: จากฐานข้อมูลวัสดุกลาง (materials_catalog) ก่อน ยังไม่โหลด = ค่าในไฟล์นี้ */
export const matSpec = t => { const i = MATERIAL_INFO[t]; return i?.kg ? { kg: i.kg, nozzle: i.nozzleC ?? undefined, bed: i.bedC ?? undefined } : MATS[t] || { kg: 500 }; };
export const BRANDS = ['Bambu Lab', 'eSUN', 'Elegoo', 'Polymaker', 'SUNLU'];
export const SWATCHES = [
  ['ขาว', '#F8FAFC'], ['ดำ', '#1E293B'], ['เทา', '#64748B'], ['แดง', '#EF4444'], ['น้ำเงิน', '#2563EB'],
  ['เหลือง', '#EAB308'], ['เขียว', '#22C55E'], ['ส้ม', '#F97316'], ['เงิน', '#CBD5E1'], ['ใส', '#E2E8F0', true],
];
export const WEIGHTS = [[1000, '1,000g (1 ม้วน)'], [2000, '2,000g'], [500, '500g']];
export const DEDUCT_REASONS = [['พิมพ์เสีย', true], ['แบ่งใช้เอง', false], ['ทดสอบ/คาลิเบรตเครื่อง', false], ['อื่นๆ', false]];

export const nf = n => Number(n || 0).toLocaleString('en-US');
export const perGram = (price, grams) => (grams > 0 ? Math.ceil((price / grams) * 1000 - 1e-6) / 1000 : 0);
export const unitOf = m => Number(m.details?.spools?.at(-1)?.grams) || 1000;   // น้ำหนักม้วนล่าสุดของเส้นนี้
