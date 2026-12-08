/**
 * @file src/lib/pricing.js
 * @description สูตรคิดราคางานพิมพ์ 3D
 * @access Public
 * @dependencies src/data/catalog.js
 *
 * ราคา 1 ชิ้น = ค่าเส้น + ค่าไฟ + ค่าเสื่อม + ค่าบำรุงรักษา + เผื่อพิมพ์เสีย + ค่าแรง + ค่าแพ็กเกจจิ้ง + กำไรร้าน
 * (ไม่ต่ำกว่าราคาพื้นของระบบ และไม่ต่ำกว่า ฿60) — รายละเอียดสูตรดู costBreakdown() ด้านล่าง
 * Workflow:
 *   1. physical()  ปริมาตรโมเดล → น้ำหนักพลาสติก (กรัม) และเวลาพิมพ์ (ชั่วโมง)
 *        - ผนังด้านนอกพิมพ์ทึบ ข้างในพิมพ์เป็นตาข่าย (infill %) จึงเบากว่าก้อนตัน
 *        - คุณภาพละเอียด = ชั้นบาง = พิมพ์ช้าลง
 *   2. priceFor()  ต้นทุนวิศวกรรม 7 หมวด (ต้นทุนของร้านมาจากรุ่นเครื่อง + ราคากลางของ Admin)
 *        - ร้านไม่มีวัสดุ / ปิดรับงาน / ชิ้นงานใหญ่เกินเครื่อง → ไม่คิดราคา บอกเหตุผลแทน
 *        - สั่ง 10 ชิ้นขึ้นไปกับร้านแพ็กเกจเสียเงิน ลด 8% / ปัดยอดเป็นหลัก 5 บาท
 * หน้า /quote ใช้สูตรนี้กับทุกร้านพร้อมกัน แล้วเลือก "ถูกที่สุด" กับ "แนะนำ" มาให้ลูกค้า
 */
/* Engineering cost engine — the same formula the shop dashboard uses.
   spec = { model: {volume, area, dims}, mat, colorHex, quality, infill, walls, supports, qty, shop } */
import { MATERIAL_INFO, MATERIALS, techOf } from '../data/catalog.js';

export const QUALITY = {
  fast: { label: 'เน้นไว', lh: '0.28', gph: 40 },
  standard: { label: 'มาตรฐาน', lh: '0.20', gph: 27 },
  fine: { label: 'ละเอียด', lh: '0.12', gph: 15 },
};
export const STRENGTH = {
  display: { label: 'ตั้งโชว์', infill: 15, walls: 2 },
  functional: { label: 'รับแรง', infill: 40, walls: 4 },
};

/* ---------- หัวฉีด (shop_machine_nozzles) และความสูงชั้นที่พิมพ์ได้ ----------
   ชั้นพิมพ์ต้องอยู่ราว 20–75% ของขนาดหัวฉีด: หัว 0.6 mm พิมพ์ 0.12 mm ไม่ได้ แต่ได้ 0.30 / 0.40 mm */
export const NOZZLE_SIZES = [0.2, 0.4, 0.6, 0.8, 1.0];
export const NOZZLE_MATS = { Brass: 'ทองเหลือง', 'Hardened Steel': 'เหล็กแข็ง (Hardened Steel)', 'Stainless Steel': 'สเตนเลส' };
export const NOZZLE_RISK = { '0.2': 5, '0.4': 0, '0.6': 0, '0.8': 1, '1.0': 2 };   // % เผื่อพิมพ์เสียที่บวกเพิ่ม (หัวเล็กตันง่าย)
export const NOZZLE_USE = { '0.2': 'งานจิ๋วละเอียด', '0.4': 'มาตรฐาน', '0.6': 'งานใหญ่/ผสมคาร์บอน', '0.8': 'งานใหญ่ พิมพ์ไว', '1.0': 'งานใหญ่มาก' };
export const LAYERS = {
  '0.2': ['0.06', '0.08', '0.10', '0.12'],
  '0.4': ['0.08', '0.12', '0.16', '0.20', '0.24', '0.28', '0.32'],
  '0.6': ['0.16', '0.20', '0.24', '0.30', '0.36', '0.40'],
  '0.8': ['0.24', '0.32', '0.40', '0.48', '0.56'],
  '1.0': ['0.30', '0.40', '0.50', '0.60'],
};
export const nKey = d => Number(d).toFixed(1);
export const layersFor = d => LAYERS[nKey(d)] || LAYERS['0.4'];
export const nearestLayer = (d, lh) => layersFor(d).reduce((b, x) => (Math.abs(x - lh) < Math.abs(b - lh) - 1e-9 ? x : b));
/* ปุ่มความละเอียด (เน้นไว/มาตรฐาน/ละเอียด) กับหัวขนาดอื่น = ชั้นที่ใกล้สัดส่วนเดียวกันที่สุด (หัว 0.4 = 0.28 / 0.20 / 0.12 เท่าเดิม) */
export const presetLayer = (d, q) => (nKey(d) === '0.4' ? QUALITY[q].lh : nearestLayer(d, QUALITY[q].lh * (Number(d) / 0.4)));
export const INFILL_PATTERNS = { grid: { label: 'Grid', time: 1 }, gyroid: { label: 'Gyroid', time: 1.08 }, cubic: { label: 'Cubic', time: 1.03 } };
export const INFILL_STEPS = [10, 15, 20, 40, 60, 100];
export const WALL_OPTS = [[2, '2 ชั้น', 'มาตรฐาน'], [3, '3 ชั้น', 'แข็งแรง'], [4, '4+ ชั้น', 'งานรับแรง/เจาะรู']];
export const nozzleOf = spec => Number(spec.nozzle) || 0.4;
export const layerOf = spec => Number(spec.layer) || Number(presetLayer(nozzleOf(spec), QUALITY[spec.quality] ? spec.quality : 'standard'));
/* ข้อความสเปกที่ส่งไปกับคำสั่งซื้อ เช่น "มาตรฐาน 0.20 mm" / "หัว 0.6 mm ชั้น 0.30 mm" (เซิร์ฟเวอร์อ่านตัวเลขแรก = ความสูงชั้น) */
export function qualityText(spec) {
  const tech = techOf(spec.mat);
  if (tech !== 'FDM') return tech === 'SLA' ? 'เรซิน 0.05 mm' : 'SLS 0.10 mm';
  const lh = layerOf(spec).toFixed(2), d = nozzleOf(spec), q = Object.values(QUALITY).find(v => v.lh === lh);
  const pat = INFILL_PATTERNS[spec.pattern] && spec.pattern !== 'grid' ? ` • ${INFILL_PATTERNS[spec.pattern].label}` : '';
  return `${q && nKey(d) === '0.4' ? q.label : 'ชั้น'} ${lh} mm${nKey(d) !== '0.4' ? ` • หัว ${nKey(d)} mm` : ''}${pat}`;
}

/* เครื่องทุกเครื่องของร้าน (server/pricingBaseline.js machinesOut: สเปกจาก printer_catalog + ต้นทุนต่อเครื่อง)
   ข้อมูลร้านแบบเก่าที่ไม่มี machines = ใช้เครื่องหลัก + ต้นทุนรวมของร้าน */
export const machinesOf = shop => (shop.machines?.length ? shop.machines
  : [{ id: null, name: '', model: shop.printer?.model || '', ...shop.printer, supported_materials: null, is_enclosed: null, cost: shop.cost }]);
/* กล่องชิ้นงาน d ใส่ฐานพิมพ์ p ได้ไหม (ลองหมุน 90° บนฐานด้วย เผื่อวางขวางแล้วพอดี) */
export const fitsBox = (d, p) => d.z <= p.z && ((d.x <= p.x && d.y <= p.y) || (d.y <= p.x && d.x <= p.y));
/* ชิ้นงานใส่เครื่องใดเครื่องหนึ่งของร้านได้ไหม */
export const fitsIn = (model, shop) => machinesOf(shop).some(m => fitsBox(model.dims, m));
/* เครื่องนี้พิมพ์วัสดุนี้ได้ไหม (ตาม supported_materials ใน printer_catalog — เครื่องตู้เปิดไม่มี ABS/ASA)
   รุ่นที่ร้านพิมพ์ชื่อเอง (ไม่รู้สเปก) = ถือว่าพิมพ์เส้น FDM ได้ทุกชนิด (ยกเว้นวัสดุที่ต้องหัวเหล็กแข็ง)
   วัสดุที่ไม่อยู่ในรายการของรุ่น ตัดสินจากสเปก: ต้องตู้ปิด / หัวพิมพ์ร้อนพอ / ต้องหัวเหล็กแข็ง (materials_catalog)
   เทคโนโลยีต้องตรงกัน: เรซินทุกชนิดพิมพ์ได้บนเครื่องเรซิน / SLS ต้องเครื่อง SLS */
export const isHardened = n => n && n.material !== 'Brass';
export const hasHardened = m => (m.nozzles?.length ? m.nozzles.some(isHardened) : /hardened/i.test(m.hotend_type || ''));
export function machineCan(m, mat) {
  const info = MATERIAL_INFO[mat], tech = techOf(mat);
  if ((m.technology || 'FDM') !== tech) return false;
  if (tech !== 'FDM') return true;
  if (info?.needsHardened && !hasHardened(m)) return false;
  if (!Array.isArray(m.supported_materials) || m.supported_materials.includes(mat)) return true;
  if (!info) return false;
  if (info.needsEnclosure && !m.is_enclosed) return false;
  return !(info.minNozzleC && m.max_nozzle_temp_c && m.max_nozzle_temp_c < info.minNozzleC);
}
export const needsEnclosure = mat => !!MATERIAL_INFO[mat]?.needsEnclosure;
export const NEEDS_ENCLOSURE = ['ABS', 'ASA'];
/* หัวฉีดขนาด d ของเครื่องนี้ (ไม่มีข้อมูลหัวฉีด = ถือว่ามีหัว 0.4 mm ตามสเปกรุ่น) */
export function machineNozzle(m, d) {
  const list = m.nozzles?.length ? m.nozzles : [{ d: 0.4, material: /hardened/i.test(m.hotend_type || '') ? 'Hardened Steel' : 'Brass', extra_risk_pct: 0, is_default: true }];
  return list.find(n => nKey(n.d) === nKey(d)) || null;
}
/* ขนาดหัวฉีดที่ร้านมี (เฉพาะเครื่องที่พิมพ์วัสดุนี้ได้) → { '0.4': true, ... } */
export function shopNozzles(shop, mat) {
  const out = {};
  for (const m of machinesOf(shop)) {
    if (mat && !machineCan(m, mat)) continue;
    for (const d of NOZZLE_SIZES) { const n = machineNozzle(m, d); if (n && (!MATERIAL_INFO[mat]?.needsHardened || isHardened(n))) out[nKey(d)] = true; }
  }
  return out;
}

/* weight (g) and print time (h) for one piece: shell + infill, flow rate per quality
   supportG = น้ำหนักตัวค้ำ (Support) โดยประมาณ: ติ๊ก "เผื่อซัพพอร์ต" = 12% ของเนื้อชิ้นงาน (ระบบยังไม่วิเคราะห์ส่วนยื่นจากไฟล์จริง) */
export const SUPPORT_EST = 0.12;
export function physical(spec) {
  const m = spec.model, V = m.volume / 1000, tech = techOf(spec.mat);
  const density = MATERIALS[spec.mat]?.density;
  if (!density) throw new Error(`ไม่รู้จักวัสดุ ${spec.mat}`);
  // เรซิน (SLA): ชิ้นงานทึบ + ตัวค้ำราว 10% / เวลาขึ้นกับความสูง (ชั้น 0.05 mm ชั้นละ ~7 วินาที) ไม่ขึ้นกับจำนวนชิ้นบนฐาน
  if (tech === 'SLA') {
    const partG = V * density, supportG = spec.supports ? partG * 0.10 : 0, grams = partG + supportG;
    return { grams, hours: (m.dims.z / 0.05) * 7 / 3600 + 0.3, supportG, supportRatio: grams ? supportG / grams : 0 };
  }
  // ผงไนลอน (SLS): ไม่ต้องตัวค้ำ ชิ้นงานทึบ / ชั้น 0.1 mm ชั้นละ ~9 วินาที + อุ่น/เย็นเครื่อง (เฉลี่ยต่องาน) 1.5 ชม.
  if (tech === 'SLS') return { grams: V * density, hours: (m.dims.z / 0.1) * 9 / 3600 + 1.5, supportG: 0, supportRatio: 0 };
  // FDM: wall = ความหนาผนัง (จำนวนเส้น × ความกว้างเส้น 0.42 mm ต่อหัว 0.4), V = ปริมาตรทั้งก้อน (cm³), shellV = ผนังที่พิมพ์ทึบ
  const d = nozzleOf(spec), wall = spec.walls * 0.42 * (d / 0.4), shellV = Math.min(V, (m.area * wall) / 1000);
  // เนื้อพลาสติกจริง = ผนังทึบ + ไส้ในตามเปอร์เซ็นต์ infill (เช่น 15% = เป็นตาข่ายโปร่ง ๆ)
  const solid = shellV + (V - shellV) * (spec.infill / 100);
  // กรัม = ปริมาตร × ความหนาแน่นของวัสดุ (+ตัวค้ำ ถ้าต้องพิมพ์ Support)
  const partG = solid * density, supportG = spec.supports ? partG * SUPPORT_EST : 0;
  const grams = partG + supportG;
  // ความเร็ว (กรัม/ชม.): หัว 0.4 กับชั้นมาตรฐาน = ค่าเดิมของแต่ละคุณภาพ / อื่น ๆ = ตามสัดส่วนชั้นและขนาดหัว (หัวใหญ่ไหลได้มากกว่า)
  const lh = layerOf(spec), preset = nKey(d) === '0.4' && Object.values(QUALITY).find(v => Math.abs(v.lh - lh) < 1e-9);
  const gph = preset ? preset.gph : 27 * (lh / 0.2) * (d / 0.4) ** 0.8;
  // ชั่วโมง = กรัม ÷ ความเร็ว × ลายไส้ใน (Gyroid ช้ากว่า Grid เล็กน้อย) + 9 นาทีอุ่นเครื่อง
  const hours = (grams / gph) * (INFILL_PATTERNS[spec.pattern]?.time || 1) + 0.15;
  return { grams, hours, supportG, supportRatio: grams ? supportG / grams : 0 };
}

/* =============================================================================
   สูตรต้นทุนวิศวกรรม (ต่อ 1 ชิ้น) — c = ต้นทุนของร้านจากเซิร์ฟเวอร์ (server/pricingBaseline.js resolveCost)
     1. ค่าเส้น        (กรัม ÷ 1000) × ราคาต่อกก. (ไม่ต่ำกว่าราคาขั้นต่ำของวัสดุจาก Admin)
     2. ค่าไฟ          (วัตต์ ÷ 1000) × ชั่วโมง × ค่าไฟต่อหน่วย (≥ 3.00)
     3. ค่าเสื่อมเครื่อง  ค่าเสื่อมต่อชั่วโมง (ราคาเครื่อง ÷ อายุคืนทุน) × ชั่วโมง
     4. ค่าบำรุงรักษา    ค่าสึกหรอหัวฉีด/อะไหล่ต่อชั่วโมง × ชั่วโมง
     5. เผื่อพิมพ์เสีย    (1–4) × f ÷ (100 − f)
     6. ค่าแรง          (เตรียมงาน + แกะ Support ถ้า Support > 10%) ÷ 60 × ค่าแรงต่อชั่วโมง
     7. ค่าอื่น ๆ        ค่ากล่อง กันกระแทก กาว ต่อออเดอร์ (เฉลี่ยลงแต่ละชิ้น)
     8. ราคาพื้น (floor) = (1–7) × (1 + กำไรขั้นต่ำของระบบ) — ราคาขายจะไม่ต่ำกว่านี้เด็ดขาด
     ราคาขาย = (1–7) × (1 + กำไรร้าน) แล้วไม่ต่ำกว่า ฿60 และไม่ต่ำกว่าราคาพื้น
   ============================================================================= */
export function costBreakdown(c, { mat, grams, hours, supportRatio = 0, ppg = 0, qty = 1 }) {
  const floorKg = c.mat_floor_kg?.[mat] || 0;
  const perKg = Math.max(ppg * 1000, floorKg);
  const material = (grams / 1000) * perKg;
  // [RULE] c.elec_rate ผ่านเพดานล่าง 3.00 บาท/หน่วยมาแล้วที่เซิร์ฟเวอร์ (server/pricingBaseline.js ELEC_HARD_FLOOR)
  const elec = (c.watts / 1000) * hours * c.elec_rate;
  const depr = c.depr_per_hr * hours;
  const maint = c.maint_per_hr * hours;
  const machine = material + elec + depr + maint;
  const risk = c.fail_pct > 0 ? machine * (c.fail_pct / (100 - c.fail_pct)) : 0;
  const supportAdd = supportRatio > (c.support_trigger ?? 0.1);
  const laborMins = c.prep_mins + (supportAdd ? c.support_mins : 0);
  const labor = (laborMins / 60) * c.labor_rate;
  const misc = c.misc_per_order / Math.max(1, qty);
  const cost = machine + risk + labor + misc;
  const floor = cost * (1 + c.min_margin_pct / 100);
  const margin = cost * (c.margin_pct / 100);
  const unit = Math.max(60, floor, cost + margin);
  return { material, perKg, ppgUsed: perKg / 1000, elec, depr, maint, risk, labor, laborMins, supportAdd, misc, cost, floor, margin: unit - cost, unit };
}

export function priceFor(shop, spec) {
  // ด่านตรวจ 3 ข้อ: มีวัสดุในสต็อกไหม / ร้านเปิดรับงานไหม / ชิ้นงานใส่เครื่องได้ไหม
  const mats = shop.materials.filter(m => m.material_type === spec.mat && m.is_in_stock);
  if (!mats.length) return { why: `ไม่มี ${spec.mat} ในสต็อก` };
  if (!shop.accepting) return { why: 'ปิดรับงานชั่วคราว' };
  // เลือกเครื่องของร้าน: ใส่ชิ้นงานได้ + รองรับวัสดุ (ABS/ASA ต้องตู้ปิด) แล้วใช้เครื่องที่ต้นทุนต่ำสุด
  const all = machinesOf(shop), fit = all.filter(m => fitsBox(spec.model.dims, m));
  if (!fit.length) return { why: 'ชิ้นงานใหญ่เกินเครื่อง' };
  const capable = fit.filter(m => machineCan(m, spec.mat));
  if (!capable.length) return { why: all.some(m => machineCan(m, spec.mat)) ? `เครื่องที่พิมพ์ ${spec.mat} ได้เล็กเกินชิ้นงาน`
    : `เครื่องของร้านไม่รองรับ ${spec.mat}${needsEnclosure(spec.mat) ? ' (ต้องใช้เครื่องตู้ปิด)' : MATERIAL_INFO[spec.mat]?.needsHardened ? ' (ต้องหัวฉีดเหล็กแข็ง)' : ''}` };
  // FDM: ต้องมีหัวฉีดขนาดที่เลือก (วัสดุผสมเส้นใยต้องเป็นหัวเหล็กแข็ง) — หัวเล็กบวก % เผื่อพิมพ์เสียของหัวนั้น
  const fdm = techOf(spec.mat) === 'FDM', d = nozzleOf(spec), hard = MATERIAL_INFO[spec.mat]?.needsHardened;
  const able = fdm ? capable.filter(m => { const n = machineNozzle(m, d); return n && (!hard || isHardened(n)); }) : capable;
  if (!able.length) return { why: `ร้านไม่มีหัวฉีด${hard ? 'เหล็กแข็ง' : ''}ขนาด ${nKey(d)} mm` };
  const costed = able.filter(m => m.cost?.watts);
  if (!costed.length) return { why: 'ร้านยังไม่ได้ตั้งค่าต้นทุน' };
  const chosen = (shop.shop_code === spec.shop && mats.find(m => m.color_hex === spec.colorHex)) || mats[0];
  const { grams, hours, supportRatio } = physical(spec);
  const costOf = m => { const n = fdm ? machineNozzle(m, d) : null, extra = Number(n?.extra_risk_pct) || 0;
    return extra ? { ...m.cost, fail_pct: Math.min(49, m.cost.fail_pct + extra), nozzle_risk: extra } : m.cost; };
  const [{ m: machine, c, b }] = costed.map(m => { const c = costOf(m); return { m, c, b: costBreakdown(c, { mat: spec.mat, grams, hours, supportRatio, ppg: chosen.price_per_gram_thb, qty: spec.qty }) }; })
    .sort((x, y) => x.b.unit - y.b.unit);
  const batch = spec.qty >= 10 && shop.saas_plan !== 'free' ? 0.08 : 0;    // สั่ง 10+ ชิ้น กับร้านแพ็กเกจเสียเงิน ลด 8% (แต่ไม่ต่ำกว่าราคาพื้น)
  // [RULE] ส่วนลดหลายชิ้นต้องไม่ดันราคาต่ำกว่า "ราคาพื้น" (ต้นทุน + กำไรขั้นต่ำ) — ร้านไม่ขาดทุนจากส่วนลด
  const unitAfter = Math.max(b.floor, b.unit * (1 - batch));
  const total = Math.ceil((unitAfter * spec.qty) / 5) * 5;                 // ปัดขึ้นเป็นหลัก 5 บาท
  return { grams, hours, supportRatio, ...b, ppg: b.ppgUsed, batch: unitAfter < b.unit ? batch : 0, floorTotal: b.floor * spec.qty, total, mat: chosen, machine, c };
}

/* ราคาประเมินเบื้องต้นของวัสดุที่ยังไม่มีร้านรับ: ต้นทุนมาตรฐานของเทคโนโลยีนั้น (GET /api/materials → estimate) + ราคาเส้นขั้นต่ำ */
export function estimateFor(c, spec) {
  if (!c || !spec.model) return null;
  const { grams, hours, supportRatio } = physical(spec);
  const b = costBreakdown(c, { mat: spec.mat, grams, hours, supportRatio, ppg: 0, qty: spec.qty });
  return { grams, hours, total: Math.ceil((b.unit * spec.qty) / 5) * 5 };
}

export const fmtTime = h => {
  const m = Math.round(h * 60);
  return m >= 60 ? `${Math.floor(m / 60)} ชม. ${m % 60} นาที` : `${m} นาที`;
};
// เครื่องคำนวณราคา: รวมต้นทุนวัสดุ เวลาเครื่อง คุณภาพ ความแข็งแรง และจำนวนชิ้น
