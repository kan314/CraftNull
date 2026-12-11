/**
 * @file src/lib/ship-date.js
 * @description วันพร้อมส่ง / วันถึงมือลูกค้า จากเวลาเตรียมงานต่อออเดอร์ + เวลาตัดรอบส่งพัสดุ + วันทำการของร้าน
 *              ใช้ร่วมกันทั้งหน้าเว็บ (/quote, หน้าตั้งค่าร้าน) และเซิร์ฟเวอร์ (POST /api/shops/recommend)
 * @access Public (โค้ดฝั่งเบราว์เซอร์ + เซิร์ฟเวอร์)
 * @dependencies ไม่มี
 *
 * [PROCESS] เสร็จพร้อมแพ็ก = ตอนนี้ + รอคิว + เวลาพิมพ์ + เวลาเตรียมงานของร้าน (order_handling_hours)
 *           เสร็จก่อนเวลาตัดรอบในวันทำการ = ส่งวันนั้น / ไม่ทัน หรือวันหยุด = เลื่อนไปวันทำการถัดไป
 *           ถึงมือ = วันส่ง + 1 วัน (จังหวัดเดียวกัน) / + 2 วัน (ข้ามจังหวัด) / นัดรับ = วันส่ง
 * [RULE] คิดเวลาตามเวลาไทย (UTC+7) เสมอ ไม่ว่าเครื่องลูกค้า/เซิร์ฟเวอร์ตั้งโซนเวลาอะไร
 */

export const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const DAY_TH = { MON: 'จ.', TUE: 'อ.', WED: 'พ.', THU: 'พฤ.', FRI: 'ศ.', SAT: 'ส.', SUN: 'อา.' };
export const HANDLING_PRESETS = [[2, '2 ชม.'], [6, '6 ชม.'], [12, '12 ชม.'], [24, '24 ชม. (1 วัน - แนะนำ)'], [48, '48 ชม. (2 วัน)']];
export const CUTOFF_OPTIONS = [12, 14, 16, 18];
export const HANDLING_DEFAULT = { order_handling_hours: 24, daily_cutoff_hour: 14, working_days: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] };

const TZ = 7 * 36e5, DAY = 864e5;

/* ค่าของร้าน → ค่าที่ใช้ได้แน่นอน (ไม่มี / ผิดช่วง = ค่าเริ่มต้น) */
export function handlingOf(s = {}) {
  // null / '' ต้องได้ค่าเริ่มต้น (Number(null) = 0 จะกลายเป็นตัดรอบเที่ยงคืน)
  const num = v => (v == null || v === '' ? NaN : Number(v));
  const h = num(s.order_handling_hours), c = num(s.daily_cutoff_hour);
  const days = Array.isArray(s.working_days) ? s.working_days.filter(d => DAY_CODES.includes(d)) : [];
  return {
    order_handling_hours: Number.isInteger(h) && h >= 1 && h <= 168 ? h : HANDLING_DEFAULT.order_handling_hours,
    daily_cutoff_hour: Number.isInteger(c) && c >= 0 && c <= 23 ? c : HANDLING_DEFAULT.daily_cutoff_hour,
    working_days: days.length ? days : HANDLING_DEFAULT.working_days,
  };
}

/**
 * วันที่ร้านส่งพัสดุได้จริง
 * @param {{waitH?:number, printH?:number, shop?:object, now?:number}} o waitH = ชม.รอคิว, printH = ชม.พิมพ์ทั้งออเดอร์
 * @returns {{done: Date, ship: Date}} done = เตรียมงานเสร็จ, ship = เวลาตัดรอบของวันที่ส่งได้
 */
export function shipPlan({ waitH = 0, printH = 0, shop, now = Date.now() } = {}) {
  const h = handlingOf(shop);
  const doneMs = now + (Number(waitH) + Number(printH) + h.order_handling_hours) * 36e5;
  const work = new Set(h.working_days);
  const local = new Date(doneMs + TZ);   // อ่านค่าเวลาไทยผ่าน getUTC*
  let day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  // [RULE] ส่งวันเดียวกันได้เมื่อเป็นวันทำการ และเตรียมงานเสร็จก่อนเวลาตัดรอบ
  const sameDay = work.has(DAY_CODES[local.getUTCDay()]) && local.getUTCHours() < h.daily_cutoff_hour;
  if (!sameDay) {
    for (let i = 0; i < 7; i++) {
      day += DAY;
      if (work.has(DAY_CODES[new Date(day).getUTCDay()])) break;
    }
  }
  return { done: new Date(doneMs), ship: new Date(day + h.daily_cutoff_hour * 36e5 - TZ) };
}

/* วันขนส่ง: จังหวัดเดียวกัน 1 วัน / ข้ามจังหวัด 2 วัน / ไม่รู้จังหวัด (ร้านซ่อนที่ตั้ง) = 2 วัน */
export const transitDays = sameProvince => (sameProvince === true ? 1 : 2);

/** วันถึงมือลูกค้า — นัดรับ = วันที่ร้านส่งได้ */
export const arriveAt = (ship, method, sameProvince) => new Date(ship.getTime() + (method === 'dropoff' ? 0 : transitDays(sameProvince)) * DAY);
