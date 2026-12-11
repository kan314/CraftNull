/**
 * @file server/cnc.js
 * @description API งาน CNC (เร็วๆ นี้): ข้อมูลหน้าแนะนำ, รับรายชื่อผู้สนใจ, คิดราคา (ปิดด้วยสวิตช์)
 * @access Public (GET /api/cnc, POST /api/cnc/waitlist) / สวิตช์ ENABLE_CNC_MODULE (POST /api/cnc/estimate) / SUPER_ADMIN + Sudo (ไฟล์แนบ)
 * @dependencies server/cnc-estimate.js, server/media.js, server/rate-limit.js, server/sessions.js, server/admin-guard.js, server/http.js,
 *               src/lib/partners.js, src/lib/feature-flags.js · ตาราง: cnc_machine_classes, cnc_material_baselines, cnc_waitlist_leads
 *
 *   GET  /api/cnc                     ระดับเครื่อง 4 ระดับ + วัสดุ (ไม่มีราคา)
 *   POST /api/cnc/waitlist            { contact, material, notes, file: { name, data } }
 *   GET  /api/cnc/waitlist/:id/file   ทีมงานโหลดไฟล์แนบ
 *   POST /api/cnc/estimate            { material, machine_class, quantity, width_mm, height_mm, cut_length_mm? } หรือ { …, dxf }
 */
import { readFile } from 'node:fs/promises';
import { HttpError, json, readJson, text } from './http.js';
import { currentUser } from './sessions.js';
import { audit, requireSudo, requireSuper } from './admin-guard.js';
import { deleteMedia, privateMediaPath, putMedia } from './media.js';
import { hourlyLimit } from './rate-limit.js';
import { estimateCnc, measureDxf } from './cnc-estimate.js';
import { ENABLE_CNC_MODULE } from '../src/lib/feature-flags.js';
import { CNC_FILE_EXTS, CNC_FILE_MAX_MB, CNC_MATERIALS, NOTES_MAX, validContact } from '../src/lib/partners.js';

const MAX_FILE = CNC_FILE_MAX_MB * 1024 * 1024;
const takeTurn = hourlyLimit(10, 'ส่งข้อมูลบ่อยเกินไป ลองใหม่อีกครั้งใน 1 ชั่วโมง');

/* [RULE] ไม่ส่งราคาต่อชั่วโมง / ราคาแผ่นออกไป — ยังเป็นตัวเลขประมาณที่ไม่ได้ยืนยัน */
async function catalog(db) {
  const [c, m] = await Promise.all([
    db.query('SELECT tier_code, name_th, example_machines, supported_materials FROM cnc_machine_classes ORDER BY tier_code'),
    db.query('SELECT material_code, name_th FROM cnc_material_baselines ORDER BY material_code')]);
  return { classes: c.rows, materials: m.rows };
}

/* [RULE] ดูเนื้อไฟล์ ไม่เชื่อแค่นามสกุล: STEP ขึ้นต้น ISO-10303-21 · DXF มี SECTION หรือหัวไฟล์แบบ binary */
function parseFile(file) {
  if (!file) return null;
  const ext = text(file.name, 200).toLowerCase().split('.').pop(), buf = Buffer.from(typeof file.data === 'string' ? file.data : '', 'base64');
  if (!CNC_FILE_EXTS.includes(ext)) throw new HttpError(415, 'แนบได้เฉพาะไฟล์ .DXF หรือ .STEP');
  if (buf.length > MAX_FILE) throw new HttpError(413, `ไฟล์ใหญ่เกิน ${CNC_FILE_MAX_MB} MB`);
  const head = buf.subarray(0, 4096).toString('latin1');
  if (!(ext === 'dxf' ? /^AutoCAD Binary DXF|(^|[\r\n])\s*SECTION\s*[\r\n]/.test(head) : head.includes('ISO-10303-21'))) throw new HttpError(415, 'เปิดไฟล์นี้ไม่ได้ ตรวจว่าเป็นไฟล์ DXF หรือ STEP จริง');
  return { ext, buf };
}

/* [PROCESS] ตรวจฟอร์ม → เก็บไฟล์ใน private/leads → บันทึกรายชื่อ (บันทึกไม่สำเร็จ ลบไฟล์ทิ้ง) */
async function joinWaitlist(db, req) {
  const body = await readJson(req, Math.ceil(MAX_FILE * 1.4) + 64 * 1024);
  const contact = text(body.contact, 120), notes = text(body.notes, NOTES_MAX), file = parseFile(body.file);
  if (!validContact(contact)) throw new HttpError(400, 'ใส่ LINE ID หรืออีเมลที่ติดต่อกลับได้');
  if (!Object.hasOwn(CNC_MATERIALS, text(body.material, 40))) throw new HttpError(400, 'เลือกวัสดุที่สนใจ');
  takeTurn(req);
  const user = await currentUser(db, req);
  const key = file ? (await putMedia('private/leads', file.buf, file.ext)).key : null;
  try {
    await db.query('INSERT INTO cnc_waitlist_leads (user_id, contact_line_or_email, material_interest, project_notes, attachment_url) VALUES ($1, $2, $3, $4, $5)',
      [user?.id || null, contact, body.material, notes, key]);
  } catch (e) { await deleteMedia([key]); throw e; }
}

const dim = (v, max, label) => { const n = Number(v); if (!(n > 0 && n <= max)) throw new HttpError(400, `${label}ต้องมากกว่า 0 และไม่เกิน ${max} mm`); return n; };

async function estimate(db, req) {
  const body = await readJson(req, 4 * 1024 * 1024);
  const { rows: [mat] } = await db.query(`SELECT material_code, name_th, thickness_mm::float8, sheet_price_per_sqm_thb::float8, feed_rate_mm_per_min, pass_depth_mm::float8
    FROM cnc_material_baselines WHERE material_code = $1`, [text(body.material, 40)]);
  const { rows: [mc] } = await db.query(`SELECT tier_code, name_th, hourly_rate_min_thb::float8, hourly_rate_max_thb::float8, supported_materials
    FROM cnc_machine_classes WHERE tier_code = $1`, [text(body.machine_class, 40)]);
  if (!mat) throw new HttpError(400, 'ไม่รู้จักวัสดุนี้');
  if (!mc) throw new HttpError(400, 'ไม่รู้จักระดับเครื่องนี้');
  if (!mc.supported_materials.includes(mat.material_code)) throw new HttpError(422, `${mc.name_th} ตัด ${mat.name_th} ไม่ได้`);
  const qty = body.quantity === undefined ? 1 : Number(body.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw new HttpError(400, 'จำนวนต้องเป็น 1–1000 ชิ้น');
  // [PROCESS] มีไฟล์เวกเตอร์ → วัดจากไฟล์ · ไม่มี → ใช้กรอบสี่เหลี่ยม ไม่รู้ความยาวตัด = เส้นรอบกรอบ
  const raw = body.dxf ? measureDxf(body.dxf) : { width: body.width_mm, height: body.height_mm, cut: body.cut_length_mm };
  const width = dim(raw.width, 3000, 'ความกว้าง'), height = dim(raw.height, 3000, 'ความยาว');
  const cut = dim(raw.cut ?? 2 * (width + height), 1e6, 'ความยาวเส้นตัด');
  return { status: 'OK', source: body.dxf ? 'vector' : 'bounding_box', material: mat.material_code, machine_class: mc.tier_code, ...estimateCnc({ width, height, cut, qty }, mat, mc) };
}

async function sendFile(db, req, res, id) {
  const user = await requireSuper(db, req);
  await requireSudo(db, req, user);
  const { rows: [r] } = await db.query('SELECT id, attachment_url FROM cnc_waitlist_leads WHERE id::text = $1', [id]);
  const path = r && privateMediaPath(r.attachment_url), buf = path && await readFile(path).catch(() => null);
  if (!buf) throw new HttpError(404, 'ไม่พบไฟล์แนบ');
  await audit(db, req, user.id, 'CNC_LEAD_FILE', 'cnc_waitlist_leads', r.id);
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `attachment; filename="cnc-${r.id.slice(0, 8)}.${r.attachment_url.split('.').pop()}"` });
  res.end(buf);
}

export async function handleCnc(db, req, res, parts) {
  if (parts[0] !== 'cnc') return false;
  const path = parts.slice(1).join('/');
  if (req.method === 'GET' && path === '') return json(res, 200, await catalog(db)), true;
  if (req.method === 'POST' && path === 'waitlist') { await joinWaitlist(db, req); return json(res, 201, { ok: true }), true; }
  if (req.method === 'GET' && parts[1] === 'waitlist' && parts[3] === 'file' && parts.length === 4) { await sendFile(db, req, res, parts[2]); return true; }
  if (req.method === 'POST' && path === 'estimate') {
    // [FEATURE_FLAG] ปิดอยู่ = ลูกค้าทั่วไปยังคิดราคาไม่ได้
    if (!ENABLE_CNC_MODULE) return json(res, 503, { status: 'COMING_SOON', message: 'ระบบคำนวณราคา CNC อัตโนมัติกำลังเตรียมเปิดให้บริการ' }), true;
    return json(res, 200, await estimate(db, req)), true;
  }
  return false;
}
