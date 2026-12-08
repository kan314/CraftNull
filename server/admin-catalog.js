/**
 * @file server/admin-catalog.js
 * @description ราคากลางขั้นต่ำ (Admin Global Cost Baseline) และฐานข้อมูลกลางสเปกเครื่องพิมพ์ (printer_models): อ่าน ตรวจค่า และบันทึก
 * @access Private (SUPER_ADMIN — ผู้ดูแลระบบสูงสุดเท่านั้น)
 * @dependencies server/http.js, server/pricingBaseline.js, server/admin-guard.js
 *               ตาราง: admin_audit_logs, users, pricing_baseline, printer_models, shops
 */
import { HttpError, text } from './http.js';
import { baselineOut, ELEC_HARD_FLOOR, loadPricing, MATERIAL_KEYS, modelOut, pricingCtx } from './pricingBaseline.js';
import { audit } from './admin-guard.js';

/* ---------- ราคากลางขั้นต่ำ (Admin Global Cost Baseline) ---------- */
const numRange = (v, lo, hi, msg) => { const n = Number(v); if (v === '' || v === null || v === undefined || !Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, msg); return Math.round(n * 100) / 100; };
export async function baselineView(db) {
  const c = await loadPricing(db);
  const { rows: logs } = await db.query(
    `SELECT l.created_at, l.action_type, l.target_id, u.name AS admin_name FROM admin_audit_logs l LEFT JOIN users u ON u.id = l.admin_id
      WHERE l.target_table IN ('pricing_baseline', 'printer_models') ORDER BY l.created_at DESC, l.log_id DESC LIMIT 8`);
  return { baseline: c.baseline, models: c.models, history: logs, electricity_floor_thb: ELEC_HARD_FLOOR };
}
export async function saveBaseline(tx, req, user, body) {
  const b = body.baseline || {};
  const floors = {};
  for (const k of MATERIAL_KEYS) floors[k] = numRange(b.material_floor_per_kg?.[k] ?? pricingCtx().baseline.material_floor_per_kg[k] ?? 0, 0, 10000, `ราคาเส้น ${k} ขั้นต่ำต้องอยู่ระหว่าง 0–10,000 บาท/กก.`);
  const next = {
    electricity_default_thb: numRange(b.electricity_default_thb, ELEC_HARD_FLOOR, 20, `ค่าไฟมาตรฐานต้องอยู่ระหว่าง ${ELEC_HARD_FLOOR.toFixed(2)}–20 บาท/หน่วย (ต่ำกว่าเพดานค่าไฟไม่ได้)`),
    labor_rate_per_hr: numRange(b.labor_rate_per_hr, 0, 2000, 'ค่าแรงต้องอยู่ระหว่าง 0–2,000 บาท/ชม.'),
    base_prep_mins: Math.round(numRange(b.base_prep_mins, 0, 240, 'เวลาเตรียมงานต้องอยู่ระหว่าง 0–240 นาที')),
    support_extra_mins: Math.round(numRange(b.support_extra_mins, 0, 240, 'เวลาแกะ Support ต้องอยู่ระหว่าง 0–240 นาที')),
    misc_overhead_per_order: numRange(b.misc_overhead_per_order, 0, 1000, 'ค่าแพ็กเกจจิ้งต้องอยู่ระหว่าง 0–1,000 บาท/ออเดอร์'),
    min_margin_pct: numRange(b.min_margin_pct, 0, 100, 'กำไรขั้นต่ำของระบบต้องอยู่ระหว่าง 0–100%'),
    material_floor_per_kg: floors,
  };
  const { rows: [old] } = await tx.query('SELECT * FROM pricing_baseline WHERE id = 1 FOR UPDATE');
  await tx.query(
    `UPDATE pricing_baseline SET electricity_default_thb = $1, labor_rate_per_hr = $2, base_prep_mins = $3, support_extra_mins = $4,
            misc_overhead_per_order = $5, min_margin_pct = $6, material_floor_per_kg = $7, updated_by = $8, updated_at = now() WHERE id = 1`,
    [next.electricity_default_thb, next.labor_rate_per_hr, next.base_prep_mins, next.support_extra_mins, next.misc_overhead_per_order,
      next.min_margin_pct, JSON.stringify(floors), user.id]);
  const oldOut = baselineOut(old), changed = Object.keys(next).filter(k => JSON.stringify(oldOut[k]) !== JSON.stringify(next[k]));
  if (changed.length) await audit(tx, req, user.id, 'UPDATE_BASELINE', 'pricing_baseline', 1,
    Object.fromEntries(changed.map(k => [k, oldOut[k]])), Object.fromEntries(changed.map(k => [k, next[k]])));

  // รุ่นเครื่องพิมพ์: มี id = แก้ / ไม่มี id = เพิ่มใหม่ (ไม่ลบ ใช้ปิดการใช้งานแทน ร้านที่เลือกไว้จะไม่พัง)
  const models = Array.isArray(body.models) ? body.models : [];
  if (models.length > 1000) throw new HttpError(400, 'รุ่นเครื่องพิมพ์มากเกินไป');
  const names = new Set();
  for (const m of models) {
    const name = text(m.name, 60);
    if (name.length < 2) throw new HttpError(400, 'ตั้งชื่อรุ่นเครื่องพิมพ์อย่างน้อย 2 ตัวอักษร');
    if (names.has(name.toLowerCase())) throw new HttpError(400, `ชื่อรุ่น "${name}" ซ้ำกัน`);
    names.add(name.toLowerCase());
    const row = {
      name,
      power_watts: numRange(m.power_watts, 1, 3000, `${name}: กำลังไฟต้องอยู่ระหว่าง 1–3,000 วัตต์`),
      baseline_price_thb: numRange(m.baseline_price_thb, 1000, 5000000, `${name}: ราคาเครื่องต้องอยู่ระหว่าง 1,000–5,000,000 บาท`),
      lifespan_hours: Math.round(numRange(m.lifespan_hours, 100, 100000, `${name}: อายุคืนทุนต้องอยู่ระหว่าง 100–100,000 ชั่วโมง`)),
      maintenance_per_hr: numRange(m.maintenance_per_hr, 0, 200, `${name}: ค่าสึกหรอต้องอยู่ระหว่าง 0–200 บาท/ชม.`),
      failure_rate_pct: numRange(m.failure_rate_pct, 0, 49, `${name}: อัตราเสี่ยงพิมพ์เสียต้องอยู่ระหว่าง 0–49%`),
      ...Object.fromEntries(['build_x', 'build_y', 'build_z'].map(k => [k, numRange(m[k] ?? 256, 50, 2000, `${name}: ขนาดฐานพิมพ์ต้องอยู่ระหว่าง 50–2,000 mm`)])),
      active: m.active !== false,
    };
    const cols = Object.keys(row), vals = Object.values(row);
    const dup = e => { if (e.code === '23505') throw new HttpError(409, `มีรุ่น "${name}" อยู่แล้ว`); throw e; };
    if (m.id) {
      const { rows: [prev] } = await tx.query('SELECT * FROM printer_models WHERE id = $1 FOR UPDATE', [Number(m.id)]);
      if (!prev) throw new HttpError(404, `ไม่พบรุ่นเครื่องพิมพ์ #${m.id}`);
      const p = modelOut(prev), diff = cols.filter(k => String(p[k]) !== String(row[k]));
      if (!diff.length) continue;
      const sets = cols.map((c, i) => c + ' = $' + (i + 1)).join(', ');
      await tx.query(`UPDATE printer_models SET ${sets}, updated_at = now() WHERE id = $${cols.length + 1}`, [...vals, prev.id]).catch(dup);
      await audit(tx, req, user.id, 'UPDATE_PRINTER_MODEL', 'printer_models', prev.id,
        Object.fromEntries(diff.map(k => [k, p[k]])), Object.fromEntries(diff.map(k => [k, row[k]])));
    } else {
      const ph = cols.map((_, i) => '$' + (i + 1)).join(', ');
      const { rows: [ins] } = await tx.query(`INSERT INTO printer_models (${cols.join(', ')}) VALUES (${ph}) RETURNING id`, vals).catch(dup);
      await audit(tx, req, user.id, 'ADD_PRINTER_MODEL', 'printer_models', ins.id, null, row);
    }
  }
  const { rows: [act] } = await tx.query('SELECT count(*)::int n FROM printer_models WHERE active');
  if (!act.n) throw new HttpError(400, 'ต้องเปิดใช้งานรุ่นเครื่องพิมพ์อย่างน้อย 1 รุ่น');
}

/* ---------- ฐานข้อมูลกลางสเปกเครื่องพิมพ์ (printer_catalog = ตาราง printer_models) /admin/printers ---------- */
const MAT_TOKEN = /^[A-Za-z0-9-]{2,12}$/;
// รหัสรุ่น (seed_key) = id ตามสเปก เช่น bambu-x1c: a-z 0-9 คั่นด้วย - ยาว 2–40
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TECHS = ['FDM', 'SLA', 'SLS'];
const optNum = (v, lo, hi, msg) => (v === '' || v === null || v === undefined ? null : numRange(v, lo, hi, msg));
function cleanCatalog(m) {
  const name = text(m.name, 60), brand = text(m.brand, 30);
  if (name.length < 2) throw new HttpError(400, 'ตั้งชื่อรุ่นเครื่องพิมพ์อย่างน้อย 2 ตัวอักษร');
  if (!brand) throw new HttpError(400, `${name}: ระบุยี่ห้อ`);
  const technology = TECHS.includes(m.technology) ? m.technology : null;
  if (!technology) throw new HttpError(400, `${name}: เทคโนโลยีต้องเป็น FDM, SLA หรือ SLS`);
  // [RULE] รหัสรุ่น: ไม่ส่งมา = ไม่แตะ / ส่งค่าว่าง = ไม่มีรหัส / ต้องเป็น slug ตัวเล็ก
  const seed = m.seed_key === undefined ? undefined : String(m.seed_key ?? '').trim().toLowerCase() || null;
  if (seed && (seed.length < 2 || seed.length > 40 || !SLUG.test(seed))) throw new HttpError(400, `${name}: รหัสรุ่นใช้ได้เฉพาะ a-z 0-9 และขีด (-) ยาว 2–40 ตัว เช่น bambu-x1c`);
  const mats = Array.isArray(m.supported_materials) ? [...new Set(m.supported_materials.map(x => String(x).trim()).filter(Boolean))] : [];
  if (!mats.length || mats.length > 15 || mats.some(x => !MAT_TOKEN.test(x))) throw new HttpError(400, `${name}: ระบุวัสดุที่รองรับ 1–15 ชนิด (ตัวอักษรอังกฤษ/ตัวเลข เช่น PLA, PA-CF)`);
  const fdm = technology === 'FDM';
  return {
    ...(seed !== undefined ? { seed_key: seed } : {}),
    name, brand, technology,
    ...Object.fromEntries(['build_x', 'build_y', 'build_z'].map(k => [k, numRange(m[k], 50, 2000, `${name}: ขนาดฐานพิมพ์ต้องอยู่ระหว่าง 50–2,000 mm`)])),
    hotend_type: text(m.hotend_type, 60),
    default_nozzle_mm: fdm ? optNum(m.default_nozzle_mm, 0.1, 2, `${name}: หัวฉีดต้องอยู่ระหว่าง 0.1–2 mm`) : null,
    max_nozzle_temp_c: fdm ? Math.round(numRange(m.max_nozzle_temp_c, 150, 500, `${name}: อุณหภูมิหัวฉีดสูงสุดต้องอยู่ระหว่าง 150–500°C`)) : null,
    max_bed_temp_c: fdm ? Math.round(numRange(m.max_bed_temp_c, 0, 200, `${name}: อุณหภูมิฐานสูงสุดต้องอยู่ระหว่าง 0–200°C`)) : null,
    // ฮีตเตอร์/อุ่นถังเรซินในตู้: ทุกเทคโนโลยีใส่ได้ (เช่น Formlabs Form 4 อุ่นเรซิน 35°C)
    chamber_temp_c: optNum(m.chamber_temp_c, 0, 150, `${name}: อุณหภูมิตู้ต้องอยู่ระหว่าง 0–150°C`) !== null ? Math.round(Number(m.chamber_temp_c)) : null,
    is_enclosed: m.is_enclosed === true,
    supported_materials: mats,
    power_watts: numRange(m.power_watts, 1, 3000, `${name}: กำลังไฟต้องอยู่ระหว่าง 1–3,000 วัตต์`),
    baseline_price_thb: numRange(m.baseline_price_thb, 1000, 5000000, `${name}: ราคาเครื่องต้องอยู่ระหว่าง 1,000–5,000,000 บาท`),
    lifespan_hours: Math.round(numRange(m.lifespan_hours, 100, 100000, `${name}: อายุคืนทุนต้องอยู่ระหว่าง 100–100,000 ชั่วโมง`)),
    maintenance_per_hr: numRange(m.maintenance_per_hr, 0, 200, `${name}: ค่าซ่อม/สึกหรอต้องอยู่ระหว่าง 0–200 บาท/ชม.`),
    failure_rate_pct: numRange(m.failure_rate_pct, 0, 49, `${name}: ความเสี่ยงพิมพ์เสียต้องอยู่ระหว่าง 0–49%`),
    active: m.active !== false,
  };
}
export async function catalogView(db) {
  const c = await loadPricing(db);
  // จำนวนร้านที่มีเครื่องรุ่นนี้ (shops.printers[].catalog_id)
  const { rows } = await db.query(`SELECT (p->>'catalog_id')::int AS id, count(DISTINCT s.shop_code)::int AS n
      FROM shops s, jsonb_array_elements(CASE WHEN jsonb_typeof(s.printers) = 'array' THEN s.printers ELSE '[]'::jsonb END) p
     WHERE jsonb_typeof(p->'catalog_id') = 'number' AND NOT s.is_sandbox GROUP BY 1`);
  const used = Object.fromEntries(rows.map(r => [r.id, r.n]));
  return { models: c.models.map(m => ({ ...m, shops_using: used[m.id] || 0 })) };
}
export async function saveCatalog(tx, req, user, id, body) {
  const row = cleanCatalog(body);
  const colsVals = () => { const c = Object.keys(row); return [c, c.map(k => (k === 'supported_materials' ? JSON.stringify(row[k]) : row[k]))]; };
  const dup = e => {
    if (e.code !== '23505') throw e;
    throw new HttpError(409, /seed_key/.test(`${e.constraint} ${e.detail} ${e.message}`) ? `รหัสรุ่น "${row.seed_key}" ถูกใช้แล้ว` : `มีรุ่น "${row.name}" อยู่แล้ว`);
  };
  if (id) {
    const { rows: [prev] } = await tx.query('SELECT * FROM printer_models WHERE id = $1 FOR UPDATE', [id]);
    if (!prev) throw new HttpError(404, `ไม่พบรุ่นเครื่องพิมพ์ #${id}`);
    // [RULE] รุ่นที่มีรหัสแล้วเปลี่ยนรหัสไม่ได้ (ระบบใช้รหัสกันใส่รุ่นตั้งต้นซ้ำทุกครั้งที่อัปเดตฐานข้อมูล)
    if (prev.seed_key && row.seed_key !== undefined && row.seed_key !== prev.seed_key) throw new HttpError(400, `รหัสรุ่น "${prev.seed_key}" แก้ไม่ได้`);
    if (prev.seed_key) delete row.seed_key;
    const [cols, vals] = colsVals(), p = modelOut(prev), diff = cols.filter(k => JSON.stringify(p[k]) !== JSON.stringify(row[k]));
    if (!diff.length) return id;
    await tx.query(`UPDATE printer_models SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = now() WHERE id = $${cols.length + 1}`, [...vals, id]).catch(dup);
    await audit(tx, req, user.id, 'UPDATE_PRINTER_MODEL', 'printer_models', id,
      Object.fromEntries(diff.map(k => [k, p[k]])), Object.fromEntries(diff.map(k => [k, row[k]])));
    if (!row.active) {
      const { rows: [act] } = await tx.query('SELECT count(*)::int n FROM printer_models WHERE active');
      if (!act.n) throw new HttpError(400, 'ต้องเปิดใช้งานรุ่นเครื่องพิมพ์อย่างน้อย 1 รุ่น');
    }
    return id;
  }
  const [cols, vals] = colsVals();
  const { rows: [ins] } = await tx.query(`INSERT INTO printer_models (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`, vals).catch(dup);
  await audit(tx, req, user.id, 'ADD_PRINTER_MODEL', 'printer_models', ins.id, null, row);
  return ins.id;
}
