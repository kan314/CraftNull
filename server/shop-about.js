/**
 * @file server/shop-about.js
 * @description ข้อมูลแท็บ "เกี่ยวกับเรา" ของหน้าร้าน: ประวัติ/ประสบการณ์ งานที่ถนัด มาตรฐาน QC การรับประกัน นโยบายจัดส่ง
 * @access Internal (server/storefront.js ใช้ตรวจค่าที่ร้านส่งมา และแปลงค่าก่อนส่งออกหน้าเว็บ)
 * @dependencies server/http.js
 *               ตาราง: shops (คอลัมน์ about jsonb)
 *
 * [RULE] เก็บเฉพาะช่องที่ประกาศไว้ใน ABOUT_LIMITS — ช่องอื่นที่ส่งมาถูกทิ้ง ไม่ลงฐานข้อมูล
 * [RULE] ข้อความทุกช่องตัดช่องว่างหัวท้าย / ยาวเกินกำหนด = 400 (ไม่ตัดทิ้งเงียบ ๆ ร้านจะได้รู้ว่าข้อความหาย)
 * รายชื่อเครื่องพิมพ์และขนาดพิมพ์ ไม่ต้องกรอก — หน้าเว็บดึงจากเครื่องพิมพ์จริงของร้าน (shops.printers)
 */
import { HttpError, text } from './http.js';

/** ช่องข้อความ → [ชื่อที่แสดงในข้อความแจ้งเตือน, จำนวนตัวอักษรสูงสุด] */
export const ABOUT_LIMITS = {
  story: ['ประวัติและประสบการณ์ของร้าน', 1200],
  experience: ['ประสบการณ์ (สั้น ๆ)', 120],
  qc_standard: ['มาตรฐานการตรวจคุณภาพ (QC)', 600],
  warranty: ['การรับประกันงาน', 600],
  shipping_policy: ['นโยบายการจัดส่ง', 600],
};
export const MAX_SPECIALTIES = 8, MAX_SPECIALTY_LEN = 40;

const clean = v => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** ค่าที่ส่งออกหน้าเว็บ (ช่องว่าง = '' / ไม่มี = []) */
export function aboutOut(raw) {
  const a = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = Object.fromEntries(Object.keys(ABOUT_LIMITS).map(k => [k, typeof a[k] === 'string' ? a[k] : '']));
  out.specialties = Array.isArray(a.specialties) ? a.specialties.filter(s => typeof s === 'string' && s).slice(0, MAX_SPECIALTIES) : [];
  return out;
}

/**
 * ตรวจค่าที่ร้านส่งมาใน PATCH /api/seller/storefront { about: {...} }
 * @returns {object} ค่าที่พร้อมบันทึกลง shops.about
 * @throws {HttpError} 400 รูปแบบผิด / ยาวเกิน
 */
export function parseAbout(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'ข้อมูล "เกี่ยวกับเรา" ไม่ถูกต้อง');
  const out = {};
  for (const [k, [label, max]] of Object.entries(ABOUT_LIMITS)) {
    const s = clean(text(v[k], max * 2));
    if (s.length > max) throw new HttpError(400, `${label} ยาวได้ไม่เกิน ${max} ตัวอักษร`);
    out[k] = s;
  }
  const list = Array.isArray(v.specialties) ? v.specialties : [];
  const specs = [...new Set(list.map(s => clean(text(s, MAX_SPECIALTY_LEN * 2)).replace(/\s+/g, ' ')).filter(Boolean))];
  if (specs.length > MAX_SPECIALTIES) throw new HttpError(400, `งานที่ร้านถนัดใส่ได้ไม่เกิน ${MAX_SPECIALTIES} หัวข้อ`);
  if (specs.some(s => s.length > MAX_SPECIALTY_LEN)) throw new HttpError(400, `งานที่ร้านถนัดแต่ละหัวข้อยาวได้ไม่เกิน ${MAX_SPECIALTY_LEN} ตัวอักษร`);
  out.specialties = specs;
  return out;
}
