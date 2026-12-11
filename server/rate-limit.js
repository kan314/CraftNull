/**
 * @file server/rate-limit.js
 * @description จำกัดจำนวนครั้งต่อ IP สำหรับฟอร์มที่ไม่ต้องล็อกอิน (เก็บในหน่วยความจำ รีสตาร์ทแล้วเริ่มนับใหม่)
 * @access Internal (server/design-match.js, server/cnc.js, server/alliance.js)
 * @dependencies server/http.js
 */
import { HttpError } from './http.js';

const ipOf = req => (req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '').slice(0, 64);

/** สร้างตัวนับ 1 ชุด → เรียก limiter(req) ก่อนบันทึก เกินโควตา = 429 */
export function hourlyLimit(max, message) {
  const WINDOW_MS = 60 * 60 * 1000, hits = new Map();
  return req => {
    const ip = ipOf(req), now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (now - v.first > WINDOW_MS) hits.delete(k);
    const h = hits.get(ip);
    if (!h || now - h.first > WINDOW_MS) return void hits.set(ip, { n: 1, first: now });
    if (++h.n > max) throw new HttpError(429, message);
  };
}
