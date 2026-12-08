/**
 * @file server/admin-db.js
 * @description ส่องฐานข้อมูลแบบอ่านอย่างเดียว (ใช้ในหน้า /admin/database ของ Super Admin)
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies server/http.js
 *               ตาราง: information_schema, orders
 *
 * เปรียบฐานข้อมูลเป็นตู้เอกสาร ไฟล์นี้คือ "กระจกหน้าตู้" — มองเห็นทุกลิ้นชัก แต่ยื่นมือเข้าไปแก้ไม่ได้
 * (เดิมเป็นหน้า /admin/db แยก ตอนนี้รวมเข้าคอนโซล /admin/database แล้ว — เส้นทาง API อยู่ใน server/admin.js)
 *
 *   GET  /api/admin/database/all-tables        รายชื่อทุกตาราง + จำนวนแถว + ชื่อคอลัมน์   → viewerTables()
 *   GET  /api/admin/database/raw/:name         ข้อมูลในตาราง (ทีละ 100 แถว, ?offset=100)   → viewerTable()
 *   POST /api/admin/database/query  {sql}      รันคำสั่ง SQL เอง (อ่านอย่างเดียว)           → viewerQuery()
 *
 * ด่านความปลอดภัย:
 *   1. ใครเข้าได้: Super Admin ที่ใส่รหัสผู้ดูแล (Sudo) แล้วเท่านั้น — ตรวจใน server/admin.js
 *   2. อ่านอย่างเดียว: ทุกคำสั่งรันใน "transaction แบบ READ ONLY" แล้วย้อนกลับ (ROLLBACK) ทุกครั้ง
 *      ต่อให้พิมพ์ DELETE / UPDATE / DROP มา PostgreSQL เองจะปฏิเสธ ข้อมูลจริงไม่เปลี่ยนแน่นอน
 *      และส่งได้ทีละ 1 คำสั่ง (คั่นด้วย ; หลายคำสั่งไม่ได้)
 *   3. ซ่อนค่าลับ: คอลัมน์รหัสผ่าน/PIN (hash) และรหัสบัตรผ่าน แสดงเป็น •••• / ไฟล์รูปแสดงแค่ขนาด
 */

import { HttpError } from './http.js';

const PAGE = 100;        // แสดงทีละกี่แถว
const MAX_ROWS = 500;    // คำสั่ง SQL เอง แสดงได้มากสุดกี่แถว
const HIDDEN = new Set(['password_hash', 'admin_master_pin_hash', 'token_hash', 'code_verifier', 'state']);   // คอลัมน์ลับ   // คอลัมน์ที่ไม่ควรโชว์ค่าจริง

/* ด่านที่ 3: แปลงค่าแต่ละช่องให้แสดงบนหน้าเว็บได้ปลอดภัย */
export function cell(col, v) {
  if (v === null || v === undefined) return null;
  if (HIDDEN.has(col)) return '••••••';
  if (v instanceof Uint8Array) return `[ไฟล์ ${v.length.toLocaleString('en-US')} ไบต์]`;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}
const shape = (fields, rows) => {
  const cols = fields.map(f => f.name);
  return { columns: cols, rows: rows.map(r => cols.map(c => cell(c, r[c]))) };
};

/* ด่านที่ 2: รันใน transaction แบบอ่านอย่างเดียว แล้วโยน "ROLLBACK" ทิ้งทุกครั้ง */
const ROLLBACK = Symbol('rollback');
async function readOnly(db, sql, params) {
  let out;
  try {
    await db.transaction(async tx => {
      await tx.query('SET TRANSACTION READ ONLY');
      out = await tx.query(sql, params);
      throw ROLLBACK;   // ไม่ต้องบันทึกอะไร ย้อนกลับเสมอ
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  return out;
}

async function tableList(db) {
  const { rows } = await db.query(`SELECT table_name, column_name, data_type FROM information_schema.columns
    WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`);
  const by = new Map();
  for (const r of rows) (by.get(r.table_name) ?? by.set(r.table_name, []).get(r.table_name)).push({ name: r.column_name, type: r.data_type });
  const out = [];
  for (const [name, columns] of by) {
    const { rows: [c] } = await db.query(`SELECT count(*)::int AS n FROM "${name.replace(/"/g, '""')}"`);
    out.push({ name, rows: c.n, columns });
  }
  return out;
}

/* แปลงข้อผิดพลาดของ PostgreSQL เป็นภาษาคน */
function sqlError(e) {
  const m = e.message || String(e);
  if (/read-only transaction/i.test(m)) return 'หน้านี้อ่านข้อมูลได้อย่างเดียว คำสั่งแก้ไข/ลบข้อมูลถูกปฏิเสธ (ข้อมูลไม่เปลี่ยน)';
  if (/multiple commands/i.test(m)) return 'ส่งได้ทีละ 1 คำสั่ง ลบเครื่องหมาย ; ที่คั่นคำสั่งอื่นออก';
  return `SQL ผิดพลาด: ${m}`;
}

/* รายชื่อทุกตาราง */
export async function viewerTables(db) {
  return { database: db.kind, tables: await tableList(db) };
}

/* ข้อมูลในตาราง 1 ตาราง (ทีละ 100 แถว) — รับเฉพาะชื่อตารางที่มีจริง (กันการแอบใส่คำสั่ง SQL มากับชื่อ) */
export async function viewerTable(db, name, offset = 0) {
  const t = (await tableList(db)).find(x => x.name === name);
  if (!t) throw new HttpError(404, 'ไม่พบตารางนี้');
  const off = Math.max(0, Number(offset) || 0);
  const first = t.columns[0].name.replace(/"/g, '""');
  const r = await readOnly(db, `SELECT * FROM "${name.replace(/"/g, '""')}" ORDER BY "${first}" DESC LIMIT ${PAGE} OFFSET ${off}`);
  return { table: name, total: t.rows, offset: off, page: PAGE, ...shape(r.fields, r.rows) };
}

/* คำสั่ง SQL ที่พิมพ์เอง (อ่านอย่างเดียว) */
export async function viewerQuery(db, sql) {
  const q = String(sql || '').trim().replace(/;\s*$/, '');
  if (!q) throw new HttpError(400, 'พิมพ์คำสั่ง SQL ก่อน เช่น SELECT * FROM orders');
  if (q.length > 5000) throw new HttpError(400, 'คำสั่งยาวเกินไป');
  // รับเฉพาะคำสั่งประเภท "อ่าน" (ด่านเสริม นอกจาก READ ONLY) — ข้ามคอมเมนต์ -- และ /* */ ที่อยู่ข้างหน้า
  const first = q.replace(/^(\s|--[^\n]*\n?|\/\*[\s\S]*?\*\/)+/, '').split(/[\s(]/)[0].toUpperCase();
  if (!['SELECT', 'WITH', 'EXPLAIN', 'SHOW', 'TABLE', 'VALUES'].includes(first)) {
    throw new HttpError(400, 'อ่านข้อมูลได้อย่างเดียว ใช้ได้เฉพาะคำสั่ง SELECT, WITH, EXPLAIN, SHOW, TABLE, VALUES (แก้ข้อมูลใช้แท็บ "แก้ไขข้อมูล")');
  }
  const t0 = Date.now();
  let r;
  try { r = await readOnly(db, q, []); }
  catch (e) { throw new HttpError(400, sqlError(e)); }
  const out = shape(r.fields || [], (r.rows || []).slice(0, MAX_ROWS));
  return { ...out, count: (r.rows || []).length, truncated: (r.rows || []).length > MAX_ROWS, ms: Date.now() - t0 };
}
