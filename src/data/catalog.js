/**
 * @file src/data/catalog.js
 * @description ข้อมูลชุดตั้งต้นของเว็บ
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * วัสดุ หมวดหมู่ และฟังก์ชันช่วย — ไม่มีร้านหรือผลงานจำลอง
 *   SHOPS เป็นกล่องว่างที่ src/lib/shops.js เติมด้วยร้านจริงจากฐานข้อมูล
 * มีฟังก์ชันช่วยด้วย: shopBy(รหัส) หาร้าน, fmtTHB(ตัวเลข) จัดรูปเงินบาท, locationText(ร้าน) ข้อความที่ตั้งตามที่ร้านยอมเปิดเผย
 */
export const MATERIALS = {
  PLA:  { density: 1.24, note: 'ใช้ในร่ม งานตั้งโชว์ ราคาประหยัด' },
  PETG: { density: 1.27, note: 'ทนแดดและน้ำ เหนียว รับแรงได้' },
  ABS:  { density: 1.04, note: 'ทนความร้อน ขัดผิวได้ งานอะไหล่รถ' },
  ASA:  { density: 1.07, note: 'ทน UV ใช้กลางแจ้งระยะยาว' },
  TPU:  { density: 1.21, note: 'ยืดหยุ่น งานยาง ซีล ปลอก' },
};
/* what a customer needs to pick a filament: plain-language use, ratings out of 5, and the numbers behind them */
export const MATERIAL_INFO = {
  PLA:  { full: 'Polylactic Acid', desc: 'พลาสติกพิมพ์ง่ายที่สุด ผิวสวย สีให้เลือกเยอะ เหมาะกับงานตั้งโชว์และต้นแบบที่ใช้ในร่ม', tags: ['ตั้งโชว์', 'ผิวสวย', 'ประหยัด'],
    rate: { strength: 3, heat: 1, uv: 1, flex: 1 }, heatC: 55, minWall: 0.8, finish: 'ผิวด้าน ผิวเงา ซิลค์' },
  PETG: { full: 'Polyethylene Terephthalate Glycol', desc: 'เหนียว ไม่เปราะ ไม่ดูดความชื้น ใช้กับงานที่โดนน้ำหรือรับแรง เช่น ขายึด กล่องใส่อุปกรณ์', tags: ['ทนน้ำ', 'เหนียว', 'รับแรง'],
    rate: { strength: 4, heat: 3, uv: 3, flex: 2 }, heatC: 75, minWall: 1.0, finish: 'ผิวมันเงา ใสได้' },
  ABS:  { full: 'Acrylonitrile Butadiene Styrene', desc: 'ทนความร้อนและแรงกระแทก ขัดแต่งผิวได้ เหมาะกับอะไหล่ใกล้ความร้อนและชิ้นส่วนในรถ', tags: ['ทนร้อน', 'ทนกระแทก', 'ขัดผิวได้'],
    rate: { strength: 4, heat: 4, uv: 2, flex: 2 }, heatC: 95, minWall: 1.2, finish: 'ผิวด้าน ขัดเรียบได้' },
  ASA:  { full: 'Acrylonitrile Styrene Acrylate', desc: 'คุณสมบัติคล้าย ABS แต่ทนแดดและ UV ได้นาน สีไม่ซีด เหมาะกับงานกลางแจ้งระยะยาว', tags: ['ทนแดด UV', 'กลางแจ้ง', 'ทนร้อน'],
    rate: { strength: 4, heat: 4, uv: 5, flex: 2 }, heatC: 95, minWall: 1.2, finish: 'ผิวด้าน' },
  TPU:  { full: 'Thermoplastic Polyurethane 95A', desc: 'ยืดหยุ่นคล้ายยาง ดูดซับแรงกระแทก ใช้ทำซีล ปลอก ขาตั้งกันลื่น พิมพ์ช้ากว่าวัสดุอื่น', tags: ['ยืดหยุ่น', 'กันกระแทก', 'กันลื่น'],
    rate: { strength: 3, heat: 2, uv: 3, flex: 5 }, heatC: 60, minWall: 1.2, finish: 'ผิวกึ่งด้าน นุ่มมือ' },
};
/* ฐานข้อมูลวัสดุกลาง (ตาราง materials_catalog): เซิร์ฟเวอร์เติมตอนโหลดราคากลาง / หน้าเว็บเติมจาก GET /api/materials
   ค่าด้านบน 5 ชนิดเป็นค่าตั้งต้นระหว่างรอข้อมูลเท่านั้น — applyMaterials() เขียนทับและเพิ่มวัสดุที่เหลือให้ครบ */
export const TECHS = { FDM: 'FDM (พลาสติกเส้น)', SLA: 'SLA (เรซินละเอียด)', SLS: 'SLS (ผงไนลอน)' };
export const MATERIAL_LIST = [];   // รหัสวัสดุเรียงตามลำดับในฐานข้อมูล
for (const k of Object.keys(MATERIAL_INFO)) Object.assign(MATERIAL_INFO[k], { name: k, technology: 'FDM', needsEnclosure: ['ABS', 'ASA'].includes(k), needsHardened: false });
export function applyMaterials(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  MATERIAL_LIST.length = 0;
  for (const r of rows) {
    MATERIALS[r.code] = { density: Number(r.density), note: r.description };
    MATERIAL_INFO[r.code] = {
      name: r.name, full: r.full_name, technology: r.technology, desc: r.description, guide: r.guide, tags: r.tags || [],
      rate: { strength: r.rate_strength, heat: r.rate_heat, uv: r.rate_uv, flex: r.rate_flex },
      heatC: r.heat_c, minWall: r.min_wall_mm == null ? null : Number(r.min_wall_mm), finish: r.finish,
      needsEnclosure: !!r.needs_enclosure, needsHardened: !!r.needs_hardened, minNozzleC: r.min_nozzle_temp_c,
      nozzleC: r.nozzle_temp_c, bedC: r.bed_temp_c, kg: Number(r.typical_price_per_kg), floorKg: Number(r.floor_price_per_kg), active: r.is_active !== false,
    };
    if (r.is_active !== false) MATERIAL_LIST.push(r.code);
  }
}
export const techOf = code => MATERIAL_INFO[code]?.technology || (code === 'Resin' ? 'SLA' : 'FDM');
/* resin is printed by SLA/MSLA shops: shown in the gallery, not offered in the FDM quote */
export const MATERIAL_NOTE = { ...Object.fromEntries(Object.entries(MATERIALS).map(([k, v]) => [k, v.note])), Resin: 'ผิวเนียน รายละเอียดสูงสุด งานฟิกเกอร์และจิวเวลรี่' };

export const C = { white: '#F4F4F1', black: '#22252B', grey: '#9AA3AE', blue: '#2E5FD8', red: '#D2463C', orange: '#E9803A', yellow: '#E9C33E', green: '#3FA466', teal: '#2C9C9A', wood: '#B88A5A', pink: '#E58FA8', clear: '#C9DCE6', navy: '#22355C' };

/* ร้านพิมพ์ไม่มีข้อมูลฝังในโค้ดแล้ว: SHOPS เริ่มว่างเสมอ แล้ว src/lib/shops.js เติมจาก GET /api/shops
   (ได้เฉพาะร้านที่มีบัญชีผู้ใช้จริงเป็นเจ้าของ — INNER JOIN users) */
export const SHOPS = [];

export const CATEGORIES = ['Smart Home', 'อะไหล่วิศวกรรม', 'Mixed Media', 'โมเดลตั้งโชว์'];
export const CATEGORY_HINT = { 'Mixed Media': '3D + CNC + Laser' };

// ผลงาน (showcase) ไม่อยู่ในไฟล์นี้แล้ว: มาจากฐานข้อมูลเท่านั้น ผ่าน GET /api/showcase (ร้านอัปโหลดเองที่หลังบ้าน)

/* ---------- lookups and formatting ---------- */
export const shopBy = code => SHOPS.find(s => s.shop_code === code);
/* the shop behind a showcase piece: always the owner's shop row that the API joined in (never a local copy) */
export const shopOf = item => item.shop;
export const fmtTHB = n => '฿' + Math.round(n).toLocaleString('th-TH');
/* เงินบาทมีสตางค์ 2 ตำแหน่ง (ส่วนลดโค้ด เช่น -฿12.50) */
export const fmtTHB2 = n => '฿' + Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const PLAN_LABEL = { free: 'Free', starter: 'Starter', pro_studio: 'Pro Studio' };

/* ที่ตั้งร้านตามที่ร้านยอมเปิดเผย (ตรงกับที่ API กรองให้แล้ว)
   ซ่อน → null / แสดงเขต → "เขตพญาไท กรุงเทพฯ" / ที่อยู่เต็ม → "ซ.อารีย์ 2 แขวงสามเสนใน เขตพญาไท กรุงเทพฯ" */
const provShort = p => (p === 'กรุงเทพมหานคร' ? 'กรุงเทพฯ' : p ? 'จ.' + p : '');
const withDistrict = (addr, d) => (d && !(addr || '').includes(d) ? `${addr ? addr + ' ' : ''}${d}` : addr || '');
export function locationText(shop) {
  if (shop.location_visibility === 'hidden' || !shop.province) return null;
  const area = shop.location_visibility === 'full_address' ? withDistrict(shop.full_address, shop.district) : shop.district || '';
  return [area, provShort(shop.province)].filter(Boolean).join(' ');
}
/* คำค้นสำหรับ Google Maps: ระดับเขต (แสดงเขต) หรือระดับที่อยู่ (ที่อยู่เต็ม) / ซ่อนที่ตั้ง → null */
export function mapQuery(shop) {
  if (shop.location_visibility === 'hidden' || !shop.province) return null;
  const area = shop.location_visibility === 'full_address' ? withDistrict(shop.full_address, shop.district) : shop.district || '';
  return [area, shop.province, 'ประเทศไทย'].filter(Boolean).join(' ');
}
export function provinceText(shop) {
  if (shop.location_visibility === 'hidden') return null;
  return shop.province === 'กรุงเทพมหานคร' ? 'กรุงเทพฯ' : shop.province;
}
// ข้อมูลกลางของร้าน วัสดุ หมวดหมู่ เครื่องพิมพ์ ผลงาน ราคา สี และฟังก์ชันค้นหาร้าน
