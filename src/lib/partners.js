/**
 * @file src/lib/partners.js
 * @description ค่ากลางของโมดูล CNC และเครือข่ายพันธมิตร (เร็วๆ นี้) ใช้ร่วมกันทั้งหน้าเว็บและเซิร์ฟเวอร์
 * @access Public
 * @dependencies ไม่มี · ใช้โดย server/cnc.js, server/alliance.js, src/components/cnc/*, src/pages/Alliance.jsx
 *
 * [RULE] คีย์ต้องตรงกับ CHECK ใน server/schema.sql
 */
export const CNC_MATERIALS = { ACRYLIC: 'อะคริลิก', HARDWOOD: 'ไม้ / ไม้อัด', ALUMINUM_6061: 'อะลูมิเนียม 6061', POM_DELRIN: 'POM (Delrin)', OTHER: 'อื่น ๆ / ยังไม่แน่ใจ' };
export const CNC_FILE_EXTS = ['dxf', 'step', 'stp'];
export const CNC_FILE_MAX_MB = 8;

export const PARTNER_TYPES = { FREELANCE_PLATFORM: 'แพลตฟอร์มฟรีแลนซ์', CNC_WORKSHOP: 'โรงงาน / ร้าน CNC', '3D_SCAN_STUDIO': 'สตูดิโอสแกน 3 มิติ', MATERIAL_SUPPLIER: 'ผู้จำหน่ายวัสดุ' };
export const TASK_TYPES = { '3D_SCAN_TO_CAD': 'สแกน 3 มิติเป็นไฟล์ CAD', CNC_SUBPART: 'ชิ้นส่วน CNC', OVERFLOW_PRINT: 'ช่วยพิมพ์งานล้นคิว', LASER_CUT: 'ตัดเลเซอร์' };
export const TASK_STATUS = { DRAFT: 'ฉบับร่าง', REQUESTED: 'รอตอบรับ', IN_PROGRESS: 'กำลังทำ', DELIVERED: 'ส่งงานแล้ว', COMPLETED: 'เสร็จสิ้น' };
export const NOTES_MAX = 2000;

/** ติดต่อกลับได้จริง: อีเมล หรือ LINE ID (มี @ นำหน้าหรือไม่ก็ได้) */
export const validContact = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || /^@?[a-zA-Z0-9._-]{3,40}$/.test(v);
