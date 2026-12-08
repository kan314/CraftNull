/**
 * @file server/admin-catalog-rows.js
 * @description คอนโซลฐานข้อมูล /admin/database: แก้ไข / เพิ่มแถวในแคตตาล็อกกลาง materials_catalog และ printer_catalog
 *              ตรวจค่าทุกช่องก่อนบันทึก และจดค่าเดิม → ค่าใหม่ลง admin_audit_logs
 * @access Private (SUPER_ADMIN + บัตรผ่าน Sudo ที่ยังไม่หมดอายุ — ตรวจใน server/admin.js)
 * @dependencies server/http.js, server/admin-guard.js, server/admin-catalog.js, server/admin-db.js
 *               ตาราง: materials_catalog, printer_models (printer_catalog เป็น VIEW ของตารางนี้), admin_audit_logs
 *
 * เส้นทาง (ต่อจาก /api/admin/database):
 *   POST  /catalog/materials_catalog            เพิ่มวัสดุใหม่ (code ใหม่ ตัวพิมพ์ใหญ่)
 *   PATCH /catalog/materials_catalog/:code      แก้วัสดุ (แก้ code ไม่ได้)
 *   POST  /catalog/printer_catalog              เพิ่มรุ่นเครื่องพิมพ์
 *   PATCH /catalog/printer_catalog/:id          แก้รุ่นเครื่องพิมพ์ (แก้ id ไม่ได้)
 */
import { HttpError, text } from './http.js';
import { audit } from './admin-guard.js';
import { saveCatalog } from './admin-catalog.js';
import { cell } from './admin-db.js';

export const CATALOGS = ['materials_catalog', 'printer_catalog'];

// [RULE] code ใหม่: ตัวพิมพ์ใหญ่ A-Z 0-9 คั่นด้วย - ยาว 2–12 (เช่น TPU-95A, ASA-CF)
//        ใช้รูปแบบเดียวกับ supported_materials ของเครื่องพิมพ์ เครื่องจึงอ้างวัสดุใหม่ได้ทันที
export const CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,11}$/;
const TECHS = ['FDM', 'SLA', 'SLS'];

const num = (v, lo, hi, msg, round = 3) => {
  const n = Number(v);
  if (v === '' || v === null || v === undefined || typeof v === 'boolean' || !Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, msg);
  return Math.round(n * 10 ** round) / 10 ** round;
};
const optInt = (v, lo, hi, msg) => (v === '' || v === null || v === undefined ? null : Math.round(num(v, lo, hi, msg, 0)));

/* [RULE] tags ต้องเป็น JSON array ของข้อความเท่านั้น (รับทั้ง array หรือข้อความ JSON) ไม่เกิน 10 ป้าย ป้ายละ 1–30 ตัว */
export function cleanTags(v) {
  let arr = v;
  if (typeof v === 'string') {
    try { arr = JSON.parse(v); } catch { throw new HttpError(400, 'tags ต้องเป็น JSON array ของข้อความ เช่น ["ทนร้อน","กลางแจ้ง"]'); }
  }
  if (!Array.isArray(arr) || arr.some(x => typeof x !== 'string')) throw new HttpError(400, 'tags ต้องเป็น JSON array ของข้อความ เช่น ["ทนร้อน","กลางแจ้ง"]');
  const out = [...new Set(arr.map(x => x.trim()).filter(Boolean))];
  if (out.length > 10 || out.some(x => x.length > 30)) throw new HttpError(400, 'tags ได้ไม่เกิน 10 ป้าย ป้ายละไม่เกิน 30 ตัวอักษร');
  return out;
}

/* ตรวจช่องของวัสดุ: ส่งมาเฉพาะช่องที่จะเปลี่ยน (create = ต้องมีช่องบังคับครบ) */
function cleanMaterial(b, create) {
  const out = {};
  const has = k => Object.hasOwn(b, k);
  if (create || has('technology')) {
    if (!TECHS.includes(b.technology)) throw new HttpError(400, 'technology ต้องเป็น FDM, SLA หรือ SLS');
    out.technology = b.technology;
  }
  if (create || has('name')) {
    out.name = text(b.name, 60);
    if (!out.name) throw new HttpError(400, 'ใส่ชื่อวัสดุ (name)');
  }
  for (const [k, max] of [['full_name', 120], ['description', 500], ['guide', 1000], ['finish', 120]]) {
    if (has(k)) out[k] = text(b[k] ?? '', max);
  }
  if (has('tags')) out.tags = cleanTags(b.tags);
  if (create || has('density')) out.density = num(b.density, 0.5, 3, 'ความหนาแน่น (density) ต้องอยู่ระหว่าง 0.5–3 g/cm³');
  if (create || has('typical_price_per_kg')) out.typical_price_per_kg = num(b.typical_price_per_kg, 1, 50000, 'ราคาเริ่มต้นต้องอยู่ระหว่าง 1–50,000 บาท/กก.', 2);
  // สร้างใหม่แล้วเว้นราคาขั้นต่ำว่าง = ใช้ราคาเริ่มต้น
  if (has('floor_price_per_kg') && !(create && b.floor_price_per_kg === '')) out.floor_price_per_kg = num(b.floor_price_per_kg, 0, 50000, 'ราคาขั้นต่ำต้องอยู่ระหว่าง 0–50,000 บาท/กก.', 2);
  for (const k of ['rate_strength', 'rate_heat', 'rate_uv', 'rate_flex']) {
    if (has(k)) out[k] = Math.round(num(b[k], 1, 5, `${k} ต้องอยู่ระหว่าง 1–5`, 0));
  }
  if (has('heat_c')) out.heat_c = optInt(b.heat_c, 0, 500, 'heat_c ต้องอยู่ระหว่าง 0–500°C');
  if (has('nozzle_temp_c')) out.nozzle_temp_c = optInt(b.nozzle_temp_c, 0, 500, 'nozzle_temp_c ต้องอยู่ระหว่าง 0–500°C');
  if (has('bed_temp_c')) out.bed_temp_c = optInt(b.bed_temp_c, 0, 200, 'bed_temp_c ต้องอยู่ระหว่าง 0–200°C');
  for (const k of ['is_active', 'needs_enclosure', 'needs_hardened']) {
    if (has(k)) {
      if (typeof b[k] !== 'boolean') throw new HttpError(400, `${k} ต้องเป็น true หรือ false`);
      out[k] = b[k];
    }
  }
  return out;
}

const rowOut = r => Object.fromEntries(Object.keys(r).map(k => [k, cell(k, r[k])]));
// บันทึก audit: tags เก็บเป็น array จริง (ไม่ใช่ข้อความ JSON) อ่านย้อนหลังง่าย
const forLog = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'tags' && typeof v === 'string' ? JSON.parse(v) : v]));
const sqlVal = (k, v) => (k === 'tags' ? JSON.stringify(v) : v);

/* [PROCESS] แก้ / เพิ่มวัสดุ — เรียกใน transaction เดียวกับการใช้บัตรผ่าน Sudo */
export async function saveMaterial(tx, req, user, code, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'ไม่มีข้อมูลที่จะบันทึก');
  if (code) {
    // [RULE] code คือ Primary Key ที่ shop_materials / cart_items / orders อ้างอยู่ — ห้ามเปลี่ยน
    if (Object.hasOwn(body, 'code') && body.code !== code) throw new HttpError(400, 'แก้รหัสวัสดุ (code) ไม่ได้ เพราะร้านและตะกร้าอ้างรหัสนี้อยู่');
    const ch = cleanMaterial(body, false);
    const { rows: [old] } = await tx.query('SELECT * FROM materials_catalog WHERE code = $1 FOR UPDATE', [code]);
    if (!old) throw new HttpError(404, `ไม่พบวัสดุ ${code}`);
    const prev = rowOut(old);
    // ค่าเดิมจากฐานข้อมูล: numeric อาจมาเป็นข้อความ → แปลงเป็นตัวเลขก่อนเทียบ
    const same = k => {
      const o = old[k], v = ch[k];
      if (k === 'tags') return JSON.stringify(o) === JSON.stringify(v);
      if (typeof v === 'number') return o !== null && Number(o) === v;
      return o === v;
    };
    const diff = Object.keys(ch).filter(k => !same(k));
    if (!diff.length) return { row: prev, changed: 0 };
    const { rows: [row] } = await tx.query(
      `UPDATE materials_catalog SET ${diff.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE code = $1 RETURNING *`,
      [code, ...diff.map(k => sqlVal(k, ch[k]))]);
    if (ch.is_active === false) {
      const { rows: [act] } = await tx.query('SELECT count(*)::int n FROM materials_catalog WHERE is_active');
      if (!act.n) throw new HttpError(400, 'ต้องเปิดใช้งานวัสดุอย่างน้อย 1 ชนิด');
    }
    const next = rowOut(row);
    await audit(tx, req, user.id, 'UPDATE_MATERIAL', 'materials_catalog', code,
      forLog(Object.fromEntries(diff.map(k => [k, prev[k]]))), forLog(Object.fromEntries(diff.map(k => [k, next[k]]))));
    return { row: next, changed: diff.length };
  }
  const newCode = String(body.code ?? '').trim();
  if (!CODE_RE.test(newCode)) throw new HttpError(400, 'รหัสวัสดุใหม่ใช้ได้เฉพาะ A-Z ตัวพิมพ์ใหญ่ 0-9 และขีด (-) ยาว 2–12 ตัว เช่น TPU-95A, ASA-CF');
  const ch = cleanMaterial(body, true);
  // [RULE] กันรหัสซ้ำแบบไม่สนตัวพิมพ์ (Resin กับ RESIN = วัสดุเดียวกันในสายตาคน)
  const { rows: [dup] } = await tx.query('SELECT code FROM materials_catalog WHERE lower(code) = lower($1)', [newCode]);
  if (dup) throw new HttpError(409, `มีรหัสวัสดุ ${dup.code} อยู่แล้ว`);
  const { rows: [{ s }] } = await tx.query('SELECT coalesce(max(sort_order), 0) + 10 AS s FROM materials_catalog');
  const row0 = {
    code: newCode, rate_strength: 3, rate_heat: 3, rate_uv: 3, rate_flex: 3,
    floor_price_per_kg: ch.typical_price_per_kg, tags: [], sort_order: s, ...ch,
  };
  const cols = Object.keys(row0);
  let row;
  try {
    ({ rows: [row] } = await tx.query(`INSERT INTO materials_catalog (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      cols.map(k => sqlVal(k, row0[k]))));
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, `มีรหัสวัสดุ ${newCode} อยู่แล้ว`);
    throw e;
  }
  const next = rowOut(row);
  await audit(tx, req, user.id, 'ADD_MATERIAL', 'materials_catalog', newCode, null, forLog(next));
  return { row: next, changed: cols.length };
}

/* printer_catalog (VIEW) ใช้ชื่อคอลัมน์ตามสเปก → แปลงกลับเป็นชื่อคอลัมน์ของ printer_models */
const VIEW_TO_MODEL = {
  model_name: 'name', build_x_mm: 'build_x', build_y_mm: 'build_y', build_z_mm: 'build_z',
  maintenance_per_hr_thb: 'maintenance_per_hr', base_failure_rate_pct: 'failure_rate_pct', is_active: 'active',
};
const MODEL_KEYS = ['brand', 'technology', 'hotend_type', 'default_nozzle_mm', 'max_nozzle_temp_c', 'max_bed_temp_c', 'chamber_temp_c',
  'is_enclosed', 'supported_materials', 'baseline_price_thb', 'lifespan_hours', 'power_watts'];

/* [PROCESS] แก้ / เพิ่มรุ่นเครื่องพิมพ์ผ่านคอนโซล → ใช้ตัวตรวจ + บันทึกเดียวกับหน้า /admin/printers (saveCatalog) */
export async function savePrinterRow(tx, req, user, id, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'ไม่มีข้อมูลที่จะบันทึก');
  if (id && Object.hasOwn(body, 'id') && Number(body.id) !== id) throw new HttpError(400, 'แก้รหัส (id) ของรุ่นเครื่องพิมพ์ไม่ได้');
  const mapped = {};
  for (const [k, v] of Object.entries(body)) {
    if (VIEW_TO_MODEL[k]) mapped[VIEW_TO_MODEL[k]] = v;
    else if (MODEL_KEYS.includes(k)) mapped[k] = v;
  }
  if (typeof mapped.supported_materials === 'string') {
    try { mapped.supported_materials = JSON.parse(mapped.supported_materials); } catch { throw new HttpError(400, 'supported_materials ต้องเป็น JSON array เช่น ["PLA","PETG"]'); }
  }
  let base = {};
  if (id) {
    const { rows: [prev] } = await tx.query('SELECT * FROM printer_models WHERE id = $1', [id]);
    if (!prev) throw new HttpError(404, `ไม่พบรุ่นเครื่องพิมพ์ #${id}`);
    base = prev;   // ช่องที่ไม่ได้ส่งมา = ค่าเดิม
  }
  const { seed_key: _skip, ...rest } = base;   // ไม่แตะรหัสรุ่นตั้งต้น
  return saveCatalog(tx, req, user, id, { ...rest, ...mapped });
}
