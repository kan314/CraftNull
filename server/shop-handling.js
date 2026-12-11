/**
 * @file server/shop-handling.js
 * @description ตรวจค่า "เวลาเตรียมงานและการจัดส่งต่อ 1 ออเดอร์" ที่ร้านส่งมาใน PATCH /api/seller/shop
 * @access Private (Shop Owner — เรียกจาก server/seller.js หลังตรวจว่าเป็นร้านของตัวเองแล้ว)
 * @dependencies server/http.js, src/lib/ship-date.js
 *
 * { order_handling_hours: 1–168, daily_cutoff_hour: 0–23, working_days: ['MON', ...] อย่างน้อย 1 วัน }
 * [RULE] เปิดให้ทุกแพ็กเกจ (FREE / STARTER / PRO_STUDIO) — ไม่ตรวจสิทธิ์แพ็กเกจ
 */
import { HttpError } from './http.js';
import { DAY_CODES } from '../src/lib/ship-date.js';

/**
 * @param {object} body ค่าที่ร้านส่งมา
 * @returns {{sql: string, vals: any[]} | null} null = ไม่มีค่าในหมวดนี้
 */
export function parseHandling(body) {
  const sets = [], vals = [];
  const put = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  if (body.order_handling_hours !== undefined) {
    const h = Number(body.order_handling_hours);
    if (!Number.isInteger(h) || h < 1 || h > 168) throw new HttpError(400, 'เวลาเตรียมงานต้องเป็นจำนวนเต็ม 1–168 ชั่วโมง');
    put('order_handling_hours', h);
  }
  if (body.daily_cutoff_hour !== undefined) {
    const c = Number(body.daily_cutoff_hour);
    if (!Number.isInteger(c) || c < 0 || c > 23) throw new HttpError(400, 'เวลาตัดรอบต้องอยู่ระหว่าง 0–23 นาฬิกา');
    put('daily_cutoff_hour', c);
  }
  if (body.working_days !== undefined) {
    // [RULE] รับเฉพาะรหัสวันที่รู้จัก ไม่ซ้ำ และต้องมีวันทำการอย่างน้อย 1 วัน
    const d = Array.isArray(body.working_days) ? [...new Set(body.working_days)] : [];
    if (!d.length || d.some(x => !DAY_CODES.includes(x))) throw new HttpError(400, 'เลือกวันทำการอย่างน้อย 1 วัน');
    put('working_days', DAY_CODES.filter(x => d.includes(x)));
  }
  return sets.length ? { sql: sets.join(', '), vals } : null;
}
