/**
 * @file src/lib/designers.js
 * @description ค่ากลางของระบบดีไซเนอร์ / สแกน 3 มิติ (Beta) ใช้ร่วมกันทั้งหน้าเว็บและเซิร์ฟเวอร์: หมวดงาน, ความสามารถ, ช่องทางติดต่อ
 * @access Public
 * @dependencies ไม่มี · ใช้โดย server/designers*.js, server/design-match.js, src/components/designer/*, src/pages/Designers.jsx
 *
 * [RULE] คีย์ต้องตรงกับ CHECK ใน server/schema.sql (designer_profiles, design_requests) — เพิ่มคีย์ใหม่ต้องแก้ทั้งสองที่
 */

/** ความสามารถที่ดีไซเนอร์ติ๊กเลือกได้ในหลังบ้าน */
export const CAPABILITIES = {
  '3D_MODELING': 'ออกแบบโมเดล 3D',
  CAD_PARTS: 'เขียนแบบอะไหล่ CAD',
  '3D_SCANNING': 'รับสแกน 3 มิติจากชิ้นงานจริง',
};

/** หมวดงานที่ลูกค้าเลือก → ความสามารถที่ดีไซเนอร์ต้องมี */
export const CATEGORIES = {
  '3D_MODELING': { label: 'ออกแบบโมเดลใหม่', hint: 'มีแค่ไอเดียหรือรูป', need: '3D_MODELING' },
  CAD_PARTS: { label: 'เขียนแบบอะไหล่ CAD', hint: 'ชิ้นงานที่ต้องพอดีขนาด', need: 'CAD_PARTS' },
  '3D_SCANNING': { label: 'สแกน 3 มิติจากชิ้นงานจริง', hint: 'มีของจริงอยู่แล้ว', need: '3D_SCANNING' },
};

/** ช่องทางติดต่อ 2 ช่อง — ช่องที่ว่างจะไม่แสดงปุ่ม */
export const CHANNELS = [
  { key: 'line', label: 'LINE', field: 'LINE Link / ID', placeholder: '@yourshop หรือ https://lin.ee/…' },
  { key: 'fastwork', label: 'Fastwork', field: 'Fastwork Profile URL', placeholder: 'https://fastwork.co/user/…' },
];

export const MAX_PHOTOS = 3;
export const PROMPT_MAX = 2000;
