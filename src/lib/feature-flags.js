/**
 * @file src/lib/feature-flags.js
 * @description สวิตช์เปิด/ปิดโมดูล — ไฟล์เดียวใช้ทั้งหน้าเว็บและเซิร์ฟเวอร์
 * @access Public (ไม่ใช่ความลับ ค่าติดไปกับไฟล์หน้าเว็บ)
 * @dependencies vite.config.js (envPrefix: NEXT_PUBLIC_) · ตัวแปรอยู่ใน .env.example
 *
 * [RULE] หน้าเว็บอ่านค่าตอน build เซิร์ฟเวอร์อ่านตอนเริ่ม → แก้ .env แล้วต้อง build ใหม่ + รีสตาร์ท
 * [RULE] โมดูล "เร็วๆ นี้" ปิดเป็นค่าเริ่มต้น ต้องพิมพ์ true ตรงตัวเท่านั้นถึงเปิด
 */
const env = import.meta.env ?? process.env;

// [FEATURE_FLAG] ดีไซเนอร์ / สแกน 3 มิติ (Beta) — เปิดอยู่ เว้นแต่ตั้งเป็น false
export const ENABLE_DESIGNER_BETA = env.NEXT_PUBLIC_ENABLE_DESIGNER_BETA !== 'false';
// [FEATURE_FLAG] API คิดราคา CNC — ปิดอยู่ (หน้า /cnc และฟอร์มลงชื่อใช้ได้เสมอ)
export const ENABLE_CNC_MODULE = env.NEXT_PUBLIC_ENABLE_CNC_MODULE === 'true';
// [FEATURE_FLAG] ร้านจ้างร้าน /api/collab/tasks — ปิดอยู่ (หน้า /alliance และฟอร์มใช้ได้เสมอ)
export const ENABLE_ALLIANCE_HUB = env.NEXT_PUBLIC_ENABLE_ALLIANCE_HUB === 'true';
