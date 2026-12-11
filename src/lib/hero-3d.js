/**
 * @file src/lib/hero-3d.js
 * @description ค่าตั้งต้นของโมเดล 3D หน้าแรก (Hero 3D Showcase) ใช้ร่วมกันทั้งหน้าเว็บและเซิร์ฟเวอร์ (server/site-hero.js)
 * @access Public
 * @dependencies ไม่มี
 */

/* [RULE] วัสดุที่เลือกเป็นค่าเริ่มต้นได้ — ต้องตรงกับชื่อใน MATS ของ src/lib/preview-scene.js */
export const HERO_MATERIALS = ['PLA Matte', 'PETG', 'Resin'];

/* [RULE] ยังไม่มีการตั้งค่า / รีเซ็ตแล้ว = เคสเซ็นเซอร์ที่วาดจากโค้ด (model_url = null) */
export const HERO_DEFAULT = Object.freeze({
  model_url: null, display_file_name: 'smart_sensor_housing_v3.step',
  dim_x_mm: 84, dim_y_mm: 62, dim_z_mm: 38, default_material: 'PETG', updated_at: null,
});

/* "84 × 62 × 38 มม." — ปัดเป็นจำนวนเต็มเหมือนหัวการ์ดเดิม */
export const fmtDims = c => `${Math.round(c.dim_x_mm)} × ${Math.round(c.dim_y_mm)} × ${Math.round(c.dim_z_mm)} มม.`;
