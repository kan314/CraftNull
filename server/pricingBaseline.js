/**
 * @file server/pricingBaseline.js
 * @description ราคากลางขั้นต่ำของทั้งระบบ (Admin Global Cost Baseline)
 * @access Public (ราคากลาง) / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN) (แก้ไข)
 * @dependencies server/http.js, src/data/catalog.js
 *               ตาราง: pricing_baseline, materials_catalog, printer_models, shop_machine_nozzles
 *
 * แหล่งข้อมูล (schema.sql):
 *   printer_models    ค่ากลางต่อรุ่นเครื่องพิมพ์
 *   pricing_baseline  ค่าแรง เวลาเตรียมงาน ค่าแพ็กเกจจิ้ง ค่าไฟเริ่มต้น กำไรขั้นต่ำ ราคาเส้นขั้นต่ำ/กก.
 *   shops.pricing_model_id + shops.pricing  รุ่นที่ร้านเลือก + ค่าที่ร้านตั้งเอง
 *
 * resolveCost(shopRow) → ต้นทุนที่ใช้คิดราคาจริงของร้าน (ส่งให้ src/lib/pricing.js priceFor)
 *   ทุกค่า "ไม่ต่ำกว่าเกณฑ์" เสมอ: ถ้า Admin ขึ้นเกณฑ์ ร้านที่ตั้งต่ำกว่าจะถูกยกขึ้นตามอัตโนมัติ
 *     Free         ตั้งเองได้ 3 ช่อง: ค่าไฟ (≥ 3.00 บาท/หน่วย) ค่าแรง (≥ ค่าแรงขั้นต่ำ) เผื่อพิมพ์เสีย (≥ ค่าของรุ่นเครื่อง)
 *                  ที่เหลือ (ค่าเสื่อม ค่าบำรุงรักษา ค่าแพ็กเกจจิ้ง) ใช้ค่ากลางของรุ่นเครื่อง + Admin
 *                  กำไรเลือกได้ 3 ระดับ: ประหยัด 20% / มาตรฐาน 35% / เร่งด่วน 50%
 *     Starter/Pro  ตั้งเองได้ทุกช่อง แต่ต่ำกว่าเกณฑ์ไม่ได้ (เกณฑ์ = ค่ากลางรุ่นเครื่อง / Admin)
 *
 * ค่าทั้งหมดเก็บไว้ในหน่วยความจำ (โหลดครั้งแรกที่มีคำขอเข้ามา) และโหลดใหม่ทันทีที่ Admin บันทึก
 */
import { HttpError } from './http.js';
import { applyMaterials } from '../src/data/catalog.js';

// [RULE] ค่าไฟต่ำสุดที่ทุกร้านตั้งได้ = 3.00 บาท/หน่วย (kWh) — ล็อกตายตัว แก้ผ่านหน้าแอดมินก็ต่ำกว่านี้ไม่ได้
//        เหตุผล: ค่าไฟจริงของไทยไม่มีต่ำกว่านี้ ร้านที่ตั้งต่ำกว่าคือ "ขายขาดทุนแอบแฝง" เพื่อดึงลูกค้า
//        → ทำลายราคาตลาดของร้านอื่น และร้านเองอยู่ไม่ได้ระยะยาว (งานค้าง/ทิ้งงาน = ลูกค้าเสียหาย)
export const ELEC_HARD_FLOOR = 3.00;
// [RULE] Support หนักเกิน 10% ของชิ้นงาน → บวกเวลาแกะ Support (งานแกะ/ขัดรอยเพิ่มจริง ร้านต้องได้ค่าแรงส่วนนี้)
export const SUPPORT_RATIO_TRIGGER = 0.10;
export const FREE_MARGINS = {
  economy:  { pct: 20, label: 'ประหยัด' },
  standard: { pct: 35, label: 'มาตรฐาน' },
  rush:     { pct: 50, label: 'เร่งด่วน' },
};
// รหัสวัสดุทั้งหมดจาก materials_catalog (เติมตอน loadPricing — ค่าตั้งต้นใช้ระหว่างที่ยังไม่โหลด)
export const MATERIAL_KEYS = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'Resin'];
let materialRows = [];
export const materialsOut = () => materialRows;
const PAID_DEFAULT_MARGIN = 35;

let ctx = null, loading = null;
const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const r2 = n => Math.round(n * 100) / 100;

export const modelOut = m => ({
  id: m.id, seed_key: m.seed_key || null, name: m.name, power_watts: Number(m.power_watts), baseline_price_thb: Number(m.baseline_price_thb),
  lifespan_hours: Number(m.lifespan_hours), maintenance_per_hr: Number(m.maintenance_per_hr), failure_rate_pct: Number(m.failure_rate_pct),
  depr_per_hr: r2(Number(m.baseline_price_thb) / Number(m.lifespan_hours)), active: !!m.active,
  build_x: Number(m.build_x) || 256, build_y: Number(m.build_y) || 256, build_z: Number(m.build_z) || 256,   // ขนาดฐานพิมพ์มาตรฐาน (mm)
  // สเปกวิศวกรรม (ฐานข้อมูลกลาง printer_catalog)
  brand: m.brand || 'อื่น ๆ', technology: m.technology || 'FDM', hotend_type: m.hotend_type || '',
  default_nozzle_mm: num(m.default_nozzle_mm), max_nozzle_temp_c: num(m.max_nozzle_temp_c), max_bed_temp_c: num(m.max_bed_temp_c),
  chamber_temp_c: num(m.chamber_temp_c), is_enclosed: !!m.is_enclosed,
  supported_materials: Array.isArray(m.supported_materials) ? m.supported_materials : [],
});
export const baselineOut = b => ({
  electricity_default_thb: Number(b.electricity_default_thb), electricity_floor_thb: ELEC_HARD_FLOOR,
  labor_rate_per_hr: Number(b.labor_rate_per_hr), base_prep_mins: Number(b.base_prep_mins), support_extra_mins: Number(b.support_extra_mins),
  misc_overhead_per_order: Number(b.misc_overhead_per_order), min_margin_pct: Number(b.min_margin_pct),
  material_floor_per_kg: Object.fromEntries(MATERIAL_KEYS.map(k => [k, Number(b.material_floor_per_kg?.[k]) || 0])),
  support_ratio_trigger: SUPPORT_RATIO_TRIGGER, updated_at: b.updated_at,
});

/* โหลดค่ากลางเข้าหน่วยความจำ (force = โหลดใหม่หลัง Admin บันทึก) */
export async function loadPricing(db, force = false) {
  if (ctx && !force) return ctx;
  if (loading && !force) return loading;
  loading = (async () => {
    const [{ rows: [b] }, { rows: mats }, { rows: ms }] = await Promise.all([
      db.query('SELECT * FROM pricing_baseline WHERE id = 1'),
      db.query(`SELECT code, technology, name, full_name, description, guide, tags, density::float8 AS density, rate_strength, rate_heat, rate_uv, rate_flex,
                       heat_c, min_wall_mm::float8 AS min_wall_mm, finish, needs_enclosure, needs_hardened, min_nozzle_temp_c, nozzle_temp_c, bed_temp_c,
                       typical_price_per_kg::float8 AS typical_price_per_kg, floor_price_per_kg::float8 AS floor_price_per_kg, is_active
                  FROM materials_catalog ORDER BY sort_order, code`),
      // ยี่ห้อยอดนิยมในไทยขึ้นก่อน แล้วเรียงชื่อรุ่น
      db.query(`SELECT * FROM printer_models
                 ORDER BY array_position(ARRAY['Bambu Lab','Anycubic','Elegoo','Creality','Flashforge','Prusa','Voron','Qidi','Sovol'], brand) NULLS LAST, brand, name`),
    ]);
    const models = ms.map(modelOut);
    if (mats.length) {   // วัสดุทั้งระบบ: สูตรราคา (src/lib/pricing.js) + รายการวัสดุที่ร้านเพิ่มสต็อกได้
      materialRows = mats;
      applyMaterials(mats);
      MATERIAL_KEYS.splice(0, MATERIAL_KEYS.length, ...mats.map(m => m.code));
    }
    ctx = { baseline: baselineOut(b), models, byId: new Map(models.map(m => [m.id, m])) };
    loading = null;
    return ctx;
  })();
  return loading;
}
export const pricingCtx = () => {
  if (!ctx) throw new Error('pricing baseline not loaded — call loadPricing(db) first');
  return ctx;
};

/* รุ่นเครื่องที่ร้านใช้คิดราคา (ไม่ได้เลือก / ถูกปิด = รุ่นแรกที่ยังเปิดอยู่) */
export function modelFor(modelId) {
  const c = pricingCtx();
  return c.byId.get(Number(modelId)) || c.models.find(m => m.active) || c.models[0];
}

/* รุ่นในฐานข้อมูลกลางของเครื่องร้าน 1 เครื่อง: catalog_id ก่อน ไม่มีค่อยเทียบชื่อรุ่น (เครื่องที่สร้างก่อนมี catalog_id) */
export function catalogFor(p) {
  const c = pricingCtx();
  if (p?.catalog_id != null) return c.byId.get(Number(p.catalog_id)) || null;
  const name = String(p?.model || '').trim().toLowerCase();
  return (name && c.models.find(m => m.name.toLowerCase() === name)) || null;
}
/* เครื่องทุกเครื่องของร้าน + สเปกจากฐานข้อมูลกลาง + ต้นทุนที่ใช้คิดราคาของเครื่องนั้น
   เครื่องรุ่นที่ไม่มีในฐานข้อมูล (พิมพ์ชื่อเอง) = ใช้รุ่นที่ร้านตั้งในแท็บต้นทุน / ไม่รู้ว่าตู้ปิดไหม (null) */
export function machinesOut({ plan, printers, pricingModelId, pricing, nozzles }) {
  return (Array.isArray(printers) ? printers : []).map(p => {
    const m = catalogFor(p), tech = m ? m.technology : 'FDM';
    // หัวฉีดที่เครื่องนี้มี (shop_machine_nozzles) — เครื่องเรซินไม่มีหัวฉีด / ยังไม่มีข้อมูล = หัว 0.4 ตามสเปกรุ่น (src/lib/pricing.js machineNozzle)
    const nz = tech === 'FDM' ? (Array.isArray(nozzles) ? nozzles : []).filter(n => n.machine_id === p.id)
      .map(n => ({ d: Number(n.d), material: n.material, is_default: !!n.is_default, extra_risk_pct: Number(n.extra_risk_pct) || 0 })).sort((a, b) => a.d - b.d) : [];
    return {
      nozzles: nz,
      id: p.id, name: p.name, model: m ? m.name : p.model, catalog_id: m ? m.id : null, x: p.x, y: p.y, z: p.z,
      brand: m ? m.brand : null, technology: m ? m.technology : 'FDM', hotend_type: m ? m.hotend_type : '',
      max_nozzle_temp_c: m ? m.max_nozzle_temp_c : null, max_bed_temp_c: m ? m.max_bed_temp_c : null, chamber_temp_c: m ? m.chamber_temp_c : null,
      is_enclosed: m ? m.is_enclosed : null, supported_materials: m ? m.supported_materials : null,
      cost: resolveCost({ plan, modelId: m ? m.id : pricingModelId, pricing }),
    };
  });
}

/* เกณฑ์ขั้นต่ำของแต่ละช่อง สำหรับรุ่นเครื่องนี้ */
export function floorsFor(model) {
  const b = pricingCtx().baseline;
  return {
    electricity_rate_thb: ELEC_HARD_FLOOR, labor_rate_per_hr: b.labor_rate_per_hr, depr_per_hr: model.depr_per_hr,
    maintenance_per_hr: model.maintenance_per_hr, failure_rate_pct: model.failure_rate_pct,
    misc_per_order_thb: b.misc_overhead_per_order, margin_pct: b.min_margin_pct,
  };
}

/* ต้นทุนจริงที่ใช้คิดราคา — plan = แพ็กเกจที่ใช้ได้จริง (free / starter / pro_studio) */
export function resolveCost({ plan, modelId, pricing }) {
  const { baseline: b } = pricingCtx(), m = modelFor(modelId), f = floorsFor(m), p = pricing || {};
  const free = plan === 'free' || !plan;
  // [RULE] ร้าน Free ใช้ค่าเกณฑ์กลาง (f) ในช่องที่แพ็กเกจไม่ให้ปรับ / ช่องที่ปรับได้ ตั้งสูงกว่าเกณฑ์ได้ แต่ "ต่ำกว่าเกณฑ์ไม่ได้" (Math.max)
  const pick = (k, dflt) => (free && !FREE_FIELDS.includes(k) ? f[k] : Math.max(f[k], num(p[k]) ?? dflt ?? f[k]));
  const level = FREE_MARGINS[p.margin_level] ? p.margin_level : 'standard';
  return {
    model: m.name, model_id: m.id, watts: m.power_watts,
    elec_rate: Math.max(ELEC_HARD_FLOOR, num(p.electricity_rate_thb) ?? b.electricity_default_thb),
    depr_per_hr: pick('depr_per_hr'), maint_per_hr: pick('maintenance_per_hr'), fail_pct: pick('failure_rate_pct'),
    labor_rate: pick('labor_rate_per_hr'), misc_per_order: pick('misc_per_order_thb'),
    prep_mins: b.base_prep_mins, support_mins: b.support_extra_mins, support_trigger: SUPPORT_RATIO_TRIGGER,
    margin_pct: free ? Math.max(b.min_margin_pct, FREE_MARGINS[level].pct) : Math.max(b.min_margin_pct, num(p.margin_pct) ?? PAID_DEFAULT_MARGIN),
    margin_level: free ? level : null,
    min_margin_pct: b.min_margin_pct, mat_floor_kg: b.material_floor_per_kg,
  };
}

/* หัวฉีดทุกหัวของร้าน (alias ร้าน = s) → ส่งให้ machinesOut({ nozzles }) */
export const NOZZLES_SQL = `(SELECT coalesce(jsonb_agg(jsonb_build_object('machine_id', n.shop_machine_id, 'd', n.nozzle_diameter_mm, 'material', n.nozzle_material,
  'is_default', n.is_default, 'extra_risk_pct', n.extra_risk_pct) ORDER BY n.nozzle_diameter_mm), '[]'::jsonb) FROM shop_machine_nozzles n WHERE n.shop_code = s.shop_code)`;

/* ต้นทุนมาตรฐานต่อเทคโนโลยี (ราคาประเมินของวัสดุที่ยังไม่มีร้านรับ): รุ่นแรกที่เปิดใช้ของเทคโนโลยีนั้น แบบร้าน Free
   SLS ยังไม่มีรุ่นในฐานข้อมูล → เครื่อง SLS ตั้งโต๊ะ (Formlabs Fuse 1+ ราว ฿1.1 ล้าน อายุ 10,000 ชม.) */
export function estimateCosts() {
  const { models } = pricingCtx(), pick = t => models.find(m => m.active && m.technology === t);
  const fdm = resolveCost({ plan: 'free', modelId: pick('FDM')?.id }), sla = pick('SLA');
  return {
    FDM: fdm,
    SLA: sla ? resolveCost({ plan: 'free', modelId: sla.id }) : fdm,
    SLS: { ...fdm, model: 'เครื่อง SLS ตั้งโต๊ะ (มาตรฐาน)', model_id: null, watts: 2500, depr_per_hr: 110, maint_per_hr: 25, fail_pct: 8, support_mins: 0 },
  };
}

/* ราคาเส้นต่อกรัมขั้นต่ำของวัสดุนี้ */
export const materialFloorPerGram = type => (pricingCtx().baseline.material_floor_per_kg[type] || 0) / 1000;

/* ตรวจค่าที่ร้านส่งมาตั้งเอง — ต่ำกว่าเกณฑ์ = 400 บอกตัวเลขขั้นต่ำ */
const FIELD_LABEL = {
  electricity_rate_thb: ['ค่าไฟฟ้า', 'บาท/หน่วย'], labor_rate_per_hr: ['ค่าแรง', 'บาท/ชม.'], depr_per_hr: ['ค่าเสื่อมเครื่อง', 'บาท/ชม.'],
  maintenance_per_hr: ['ค่าบำรุงรักษา/หัวฉีด', 'บาท/ชม.'], failure_rate_pct: ['เผื่อพิมพ์เสีย', '%'],
  misc_per_order_thb: ['ค่าแพ็กเกจจิ้งและวัสดุสิ้นเปลือง', 'บาท/ออเดอร์'], margin_pct: ['กำไรร้าน', '%'],
};
const MAX = { electricity_rate_thb: 20, labor_rate_per_hr: 2000, depr_per_hr: 500, maintenance_per_hr: 200, failure_rate_pct: 49, misc_per_order_thb: 1000, margin_pct: 300 };
export const PAID_FIELDS = Object.keys(FIELD_LABEL);
/* ช่องที่ร้าน Free ตั้งเองได้ (ไม่ต่ำกว่าเกณฑ์) — ช่องอื่นต้องอัปเกรดเป็น Starter */
export const FREE_FIELDS = ['electricity_rate_thb', 'labor_rate_per_hr', 'failure_rate_pct'];

export function cleanShopPricing(body, plan, current) {
  const free = plan === 'free';
  const modelId = body.model_id === undefined ? current.model_id : Number(body.model_id);
  const c = pricingCtx(), model = c.byId.get(modelId);
  if (!model || !model.active) throw new HttpError(400, 'เลือกรุ่นเครื่องพิมพ์จากรายการ');
  const f = floorsFor(model), out = {};
  const allowed = free ? FREE_FIELDS : PAID_FIELDS;
  const blocked = PAID_FIELDS.filter(k => !allowed.includes(k) && body[k] !== undefined && body[k] !== null && body[k] !== '');
  if (blocked.length) throw new HttpError(403, 'ร้าน Free ปรับได้เฉพาะค่าไฟฟ้า ค่าแรง เผื่อพิมพ์เสีย และระดับกำไร อัปเกรดเป็น Starter เพื่อปรับค่าเสื่อม ค่าบำรุงรักษา และค่าแพ็กเกจจิ้งเอง');
  for (const k of allowed) {
    const v = num(body[k]);
    if (v === null) continue;
    const [label, unit] = FIELD_LABEL[k];
    if (!Number.isFinite(v)) throw new HttpError(400, `${label}ต้องเป็นตัวเลข`);
    if (v < f[k]) throw new HttpError(400, `${label}ต้องไม่ต่ำกว่า ${f[k].toFixed(2)} ${unit} (เกณฑ์ขั้นต่ำของระบบ)`);
    if (v > MAX[k]) throw new HttpError(400, `${label}สูงเกินไป (ไม่เกิน ${MAX[k]} ${unit})`);
    out[k] = r2(v);
  }
  if (free) {
    const level = body.margin_level ?? current.margin_level ?? 'standard';
    if (!FREE_MARGINS[level]) throw new HttpError(400, 'เลือกระดับกำไร: ประหยัด / มาตรฐาน / เร่งด่วน');
    out.margin_level = level;
  }
  return { modelId, pricing: out };
}
