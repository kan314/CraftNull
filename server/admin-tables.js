/**
 * @file server/admin-tables.js
 * @description คอนโซลฐานข้อมูล /admin/database: ตารางที่เปิดให้แก้, คอลัมน์ที่แก้ได้, ค้นหา/กรอง/แบ่งหน้า และแก้ไขทีละแถวพร้อมบันทึกค่าเดิม → ค่าใหม่
 * @access Private (SUPER_ADMIN — ผู้ดูแลระบบสูงสุดเท่านั้น)
 * @dependencies server/http.js, server/admin-guard.js, server/admin-db.js
 *               ตาราง: pg_attribute, pg_constraint
 */
import { HttpError, text } from './http.js';
import { audit, PAGE, requireSudo } from './admin-guard.js';
import { cell } from './admin-db.js';

/* ---------- คอนโซลฐานข้อมูล: ตารางที่เปิดให้ ---------- */
export const TABLES = {
  users:            { label: 'ผู้ใช้', pk: 'id', lock: ['provider', 'provider_id'] },
  shops:            { label: 'ร้านค้า', pk: 'shop_code', lock: ['user_id', 'is_sandbox'] },
  addresses:        { label: 'ที่อยู่', pk: 'id', lock: ['user_id', 'shop_code'] },
  shop_portfolio:   { label: 'ผลงานร้าน', pk: 'showcase_id', base: 'showcase_items', lock: ['shop_code', 'image_id', 'image_path'] },
  shop_products:    { label: 'สินค้าขายหน้าร้าน', pk: 'id', lock: ['shop_code'] },
  orders:           { label: 'คำสั่งซื้อ', pk: 'id', lock: ['order_code', 'buyer_id', 'shop_code', 'is_test_order'] },
  shop_reviews:     { label: 'รีวิวร้าน', pk: 'id', lock: ['order_id', 'shop_code', 'buyer_id'] },
  admin_audit_logs: { label: 'บันทึกผู้ดูแล', pk: 'log_id', readOnly: true },
};
const NEVER = new Set(['created_at', 'password_hash', 'admin_master_pin_hash', 'token_hash', 'bytes']);

async function columnsOf(db, name) {
  const t = TABLES[name];
  const cols = (r) => db.query(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable, a.attgenerated <> '' AS generated
       FROM pg_attribute a WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [r]).then(x => x.rows);
  const [view, base, choices] = await Promise.all([cols(name), t.base ? cols(t.base) : null, checkChoices(db, t.base || name)]);
  const writable = new Map((base || view).map(c => [c.name, c]));
  return view.map(c => {
    const w = writable.get(c.name);
    const editable = !t.readOnly && !!w && !w.generated && c.name !== t.pk && !NEVER.has(c.name) && !(t.lock || []).includes(c.name) && c.type !== 'bytea';
    return { name: c.name, type: c.type, nullable: w ? w.nullable : true, editable, ...(choices[c.name] ? { options: choices[c.name] } : {}) };
  });
}

/* ค่าที่เลือกได้ของคอลัมน์ ดึงจาก CHECK ของตารางเอง (เช่น saas_plan IN ('free','starter','pro_studio'))
   → หน้าคอนโซลแสดงเป็น dropdown ค่าที่ฐานข้อมูลยอมรับจะตรงกับตัวเลือกเสมอ */
async function checkChoices(db, rel) {
  const { rows } = await db.query(
    `SELECT a.attname AS col, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.conrelid = $1::regclass AND c.contype = 'c' AND array_length(c.conkey, 1) = 1`, [rel]);
  const out = {};
  for (const r of rows) {
    const m = /ANY\s*\(\s*\(?ARRAY\[(.*?)\]/.exec(r.def);
    if (!m) continue;
    const vals = [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map(x => x[1].replace(/''/g, "'"));
    if (vals.length) out[r.col] = vals;
  }
  return out;
}
export const qi = n => `"${n.replace(/"/g, '""')}"`;   // ชื่อคอลัมน์มาจาก pg_attribute เท่านั้น — ใส่เครื่องหมายคำพูดกันชื่อแปลก

export async function listTable(db, name, sp) {
  const t = TABLES[name], cols = await columnsOf(db, name);
  const where = [], params = [];
  const q = text(sp.get('q') || '', 100);
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, m => '\\' + m)}%`);
    const searchable = cols.filter(c => c.type !== 'bytea' && !NEVER.has(c.name));
    where.push(`(${searchable.map(c => `${qi(c.name)}::text ILIKE $${params.length}`).join(' OR ')})`);
  }
  const col = text(sp.get('col') || '', 60), val = sp.get('val');
  if (col && val != null && val !== '') {
    const c = cols.find(x => x.name === col);
    if (!c || NEVER.has(c.name)) throw new HttpError(400, 'ไม่มีคอลัมน์นี้');
    params.push(String(val).slice(0, 200));
    where.push(`${qi(c.name)}::text = $${params.length}`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(200, Math.max(1, Number(sp.get('limit')) || PAGE)), offset = Math.max(0, Number(sp.get('offset')) || 0);
  const [{ rows: [{ n }] }, { rows }] = await Promise.all([
    db.query(`SELECT count(*)::int AS n FROM ${qi(name)} ${w}`, params),
    db.query(`SELECT * FROM ${qi(name)} ${w} ORDER BY ${qi(t.pk)} DESC LIMIT ${limit} OFFSET ${offset}`, params),
  ]);
  return { table: name, label: t.label, pk: t.pk, read_only: !!t.readOnly, total: n, offset, limit,
    columns: cols, rows: rows.map(r => Object.fromEntries(cols.map(c => [c.name, cell(c.name, r[c.name])]))) };
}

export async function updateRow(db, req, user, name, id, changes) {
  const t = TABLES[name];
  if (t.readOnly) throw new HttpError(403, 'ตารางนี้อ่านอย่างเดียว');
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new HttpError(400, 'ไม่มีข้อมูลที่จะบันทึก');
  const cols = await columnsOf(db, name);
  const entries = Object.entries(changes);
  if (!entries.length || entries.length > 40) throw new HttpError(400, 'ไม่มีข้อมูลที่จะบันทึก');
  for (const [k, v] of entries) {
    const c = cols.find(x => x.name === k);
    if (!c?.editable) throw new HttpError(400, `แก้ช่อง ${k} ไม่ได้`);
    if (v === null && !c.nullable) throw new HttpError(400, `ช่อง ${k} เว้นว่างไม่ได้`);
    if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') throw new HttpError(400, `ค่าของ ${k} ไม่ถูกต้อง`);
  }
  if (name === 'users' && 'role' in changes) {
    if (changes.role === 'SUPER_ADMIN') throw new HttpError(400, 'ตั้ง Super Admin ได้ทาง .env (SUPER_ADMIN_EMAIL) เท่านั้น');
  }
  const table = t.base || name;
  return db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });   // ใช้สิทธิ์ครั้งนี้ (แก้ไม่สำเร็จ = ย้อนกลับ ได้สิทธิ์คืน)
    const { rows: [old] } = await tx.query(`SELECT * FROM ${qi(table)} WHERE ${qi(t.pk)}::text = $1 FOR UPDATE`, [String(id)]);
    if (!old) throw new HttpError(404, 'ไม่พบแถวนี้');
    if (name === 'users' && old.role === 'SUPER_ADMIN' && 'role' in changes) throw new HttpError(400, 'เปลี่ยนบทบาท Super Admin ได้ทาง .env เท่านั้น');
    const sets = entries.map(([k], i) => `${qi(k)} = CAST($${i + 2}::text AS ${cols.find(c => c.name === k).type})`);
    let row;
    try {
      ({ rows: [row] } = await tx.query(`UPDATE ${qi(table)} SET ${sets.join(', ')} WHERE ${qi(t.pk)}::text = $1 RETURNING *`,
        [String(id), ...entries.map(([, v]) => (v === null ? null : String(v)))]));
    } catch (e) {
      throw new HttpError(400, `บันทึกไม่สำเร็จ: ${String(e.message || e).slice(0, 200)}`);
    }
    const pick = r => Object.fromEntries(entries.map(([k]) => [k, cell(k, r[k])]));
    await audit(tx, req, user.id, 'UPDATE_ROW', name, id, pick(old), pick(row));
    return Object.fromEntries(Object.keys(row).map(k => [k, cell(k, row[k])]));
  });
}
