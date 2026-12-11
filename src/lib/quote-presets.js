/**
 * @file src/lib/quote-presets.js
 * @description ปุ่ม "คุณภาพงานพิมพ์" 3 แบบในหน้า /quote: รวมความละเอียด + infill + ผนัง ไว้ในปุ่มเดียว
 * @access Public
 * @dependencies src/lib/pricing.js (QUALITY / STRENGTH — สูตรราคาเดิม ไม่ได้แก้)
 */
/* [RULE] quality = ชั้นพิมพ์ตาม QUALITY (หัว 0.4: 0.20 / 0.12 mm) / strength = ชื่อที่ส่งไปกับคำสั่งซื้อ */
export const PRINT_PRESETS = {
  standard: { label: 'มาตรฐาน', tag: 'แนะนำ', quality: 'standard', strength: 'display', infill: 20, walls: 2 },
  fine: { label: 'ละเอียดโชว์ผิว', quality: 'fine', strength: 'display', infill: 20, walls: 2 },
  strong: { label: 'เน้นแข็งแรงรับแรง', quality: 'standard', strength: 'functional', infill: 40, walls: 4 },
};

/** ค่าที่ต้องตั้งเมื่อกดปุ่ม (ไม่แตะหัวฉีด ลายไส้ใน และ Support ที่ลูกค้าเลือกไว้) */
export const presetPatch = k => { const { quality, strength, infill, walls } = PRINT_PRESETS[k]; return { quality, strength, infill, walls, layer: null }; };

/** ปุ่มที่ตรงกับค่าปัจจุบัน / null = ลูกค้าปรับเองใน "ปรับแต่งเพิ่มเติม" */
export const presetOf = (S, qualityOn) => Object.keys(PRINT_PRESETS).find(k => { const p = PRINT_PRESETS[k]; return p.quality === qualityOn && p.infill === S.infill && p.walls === S.walls; }) || null;
