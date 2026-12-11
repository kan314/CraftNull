/**
 * @file server/admin-row-actions.js
 * @description คอนโซลฐานข้อมูล /admin/database: ลบแถว (ดูผลกระทบก่อนลบ) และตั้งรหัสผ่านใหม่ให้ผู้ใช้แบบไม่เห็นรหัสเดิม
 * @access Private (SUPER_ADMIN + Sudo — ลบ/ตั้งรหัสผ่านใส่รหัสผู้ดูแลทุกครั้ง) — เส้นทางอยู่ใน server/admin.js
 *   GET    /api/admin/database/table/:name/:id/impact            แถวในตารางอื่นที่จะโดนลบตาม / ถูกตั้งเป็น NULL / ขวางการลบ
 *   DELETE /api/admin/database/table/:name/:id                   ลบแถว → admin_audit_logs (DELETE_ROW + ภาพข้อมูลก่อนลบ ซ่อนค่าลับ)
 *   POST   /api/admin/database/users/:id/reset-password { new_password, confirm_password }
 * @dependencies server/http.js, server/admin-guard.js, server/admin-tables.js, server/admin-db.js, server/accounts.js
 *               ตาราง: users, sessions, password_resets, ตารางใน TABLES, pg_constraint, admin_audit_logs
 *
 * [RULE] ห้ามลบ: บัญชีตัวเอง, บัญชี Super Admin, บัญชีระบบ system:admin-sandbox, ร้าน ADMIN-SANDBOX / ร้าน is_sandbox, ตารางอ่านอย่างเดียว
 * [RULE] รหัสผ่าน: เก็บแบบทางเดียว (scrypt เหมือนตอนสมัคร — server/accounts.js) · audit จดแค่ { password_updated } ไม่จดรหัสหรือ hash
 * [RULE] ตั้งรหัสใหม่แล้วตัดทุกเซสชันของผู้ใช้นั้น + ยกเลิกลิงก์ลืมรหัสผ่านที่ค้าง (คนที่ถือรหัสเดิมหลุดทันที)
 */
import { HttpError } from './http.js';
import { audit, requireSudo, SANDBOX } from './admin-guard.js';
import { qi, TABLES } from './admin-tables.js';
import { cell } from './admin-db.js';
import { hashPassword } from './accounts.js';

export const SANDBOX_USER = 'system:admin-sandbox';
const ON_DELETE = { c: 'cascade', n: 'set_null', d: 'set_default', r: 'restrict', a: 'restrict' };

/* [RULE] เหตุผลที่ห้ามลบแถวนี้ (null = ลบได้) — หน้าเว็บใช้ข้อความเดียวกันเป็น tooltip */
export function protectedReason(name, row, user) {
  if (TABLES[name]?.readOnly) return 'ตารางนี้อ่านอย่างเดียว';
  if (name === 'users' && (Number(row.id) === user.id || row.provider_id === SANDBOX_USER || row.role === 'SUPER_ADMIN')) return 'ไม่สามารถลบบัญชีระบบหลักได้';
  if (name === 'shops' && (row.shop_code === SANDBOX || row.is_sandbox === true)) return 'ไม่สามารถลบบัญชีระบบหลักได้';
  return null;
}

async function lockRow(q, name, id, lock = false) {
  const t = TABLES[name];
  if (!t) throw new HttpError(404, 'ไม่พบตารางนี้');
  const { rows: [row] } = await q.query(`SELECT * FROM ${qi(t.base || name)} WHERE ${qi(t.pk)}::text = $1${lock ? ' FOR UPDATE' : ''}`, [String(id)]);
  if (!row) throw new HttpError(404, 'ไม่พบแถวนี้');
  return row;
}

/* [PROCESS] ผลกระทบ: ไล่ foreign key ทุกตัวที่ชี้มาตารางนี้ (คอลัมน์เดียว) แล้วนับแถวลูกที่อ้างถึงแถวนี้ */
export async function rowImpact(q, name, row) {
  const table = TABLES[name].base || name;
  const { rows: fks } = await q.query(
    `SELECT c.conrelid::regclass::text AS child, a.attname AS child_col, pa.attname AS parent_col, c.confdeltype AS del
       FROM pg_constraint c
       JOIN pg_attribute a  ON a.attrelid = c.conrelid  AND a.attnum = c.conkey[1]
       JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
      WHERE c.contype = 'f' AND c.confrelid = $1::regclass AND array_length(c.conkey, 1) = 1`, [table]);
  const out = [];
  for (const f of fks) {
    if (row[f.parent_col] == null) continue;
    const { rows: [{ n }] } = await q.query(`SELECT count(*)::int AS n FROM ${f.child.split('.').map(qi).join('.')} WHERE ${qi(f.child_col)} = $1`, [row[f.parent_col]]);
    if (n) out.push({ table: f.child.replace(/^public\./, '').replace(/"/g, ''), column: f.child_col, rows: n, on_delete: ON_DELETE[f.del] || 'restrict' });
  }
  return out.sort((x, y) => x.table.localeCompare(y.table));
}

export async function impactOf(db, user, name, id) {
  const row = await lockRow(db, name, id);
  const impact = await rowImpact(db, name, row);
  return { table: name, id: String(id), blocked: protectedReason(name, row, user), impact, restricted: impact.some(x => x.on_delete === 'restrict') };
}

/* [PROCESS] ลบแถว: Sudo → ล็อกแถว → ตรวจข้อห้าม → จดผลกระทบ → DELETE → audit (ธุรกรรมเดียว พังกลางทาง = ไม่มีอะไรถูกลบ) */
export async function deleteRow(db, req, user, name, id) {
  return db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });
    const row = await lockRow(tx, name, id, true);
    const why = protectedReason(name, row, user);
    if (why) throw new HttpError(403, why);
    const impact = await rowImpact(tx, name, row);
    const t = TABLES[name];
    const stops = impact.filter(x => x.on_delete === 'restrict').map(x => x.table);
    const blocked = list => new HttpError(409, `ลบไม่ได้: ยังมีข้อมูลในตารางอื่นอ้างถึงแถวนี้ (${list || 'ตารางที่ผูกไว้'}) ลบหรือย้ายข้อมูลนั้นก่อน`);
    if (stops.length) throw blocked(stops.join(', '));
    try {
      await tx.query(`DELETE FROM ${qi(t.base || name)} WHERE ${qi(t.pk)}::text = $1`, [String(id)]);
    } catch (e) {
      if (e.code === '23503' || e.code === '23001') throw blocked(String(e.message || '').match(/on table "([^"]+)"/)?.[1]);   // foreign_key / restrict violation (FK หลายคอลัมน์ที่ไม่ได้นับไว้)
      throw new HttpError(400, `ลบไม่สำเร็จ: ${String(e.message || e).slice(0, 200)}`);
    }
    // [RULE] ภาพข้อมูลก่อนลบผ่าน cell() — รหัสผ่าน/PIN/โทเคนเป็น •••• ไฟล์เป็น [ไฟล์ n ไบต์]
    const snapshot = Object.fromEntries(Object.keys(row).map(k => [k, cell(k, row[k])]));
    await audit(tx, req, user.id, 'DELETE_ROW', name, String(id), snapshot, { deleted: true, affected: impact });
    return { ok: true, table: name, id: String(id), affected: impact };
  });
}

/* [PROCESS] ตั้งรหัสผ่านใหม่ (ไม่ต้องรู้รหัสเดิม): ตรวจรหัส → Sudo → hash → ตัดเซสชัน + ลิงก์รีเซ็ตค้าง → audit แบบไม่มีรหัส */
export async function resetUserPassword(db, req, user, id, body) {
  const pw = typeof body?.new_password === 'string' ? body.new_password : '';
  if (pw.length < 8 || pw.length > 200) throw new HttpError(400, 'รหัสผ่านใหม่ต้องยาว 8–200 ตัวอักษร');
  if (pw !== body?.confirm_password) throw new HttpError(400, 'ยืนยันรหัสผ่านไม่ตรงกัน');
  const uid = Number(id);
  if (!Number.isInteger(uid) || uid <= 0) throw new HttpError(404, 'ไม่พบผู้ใช้นี้');
  const hash = await hashPassword(pw);   // บดก่อนเปิดธุรกรรม (scrypt ใช้เวลา ไม่ถือล็อกแถวไว้นาน)
  return db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });
    const { rows: [u] } = await tx.query('SELECT id, provider, provider_id FROM users WHERE id = $1 FOR UPDATE', [uid]);
    if (!u) throw new HttpError(404, 'ไม่พบผู้ใช้นี้');
    if (u.provider !== 'local' || u.provider_id === SANDBOX_USER) throw new HttpError(400, 'บัญชีนี้ไม่ได้ล็อกอินด้วยรหัสผ่าน (เข้าผ่าน Google/LINE หรือเป็นบัญชีระบบ) — ตั้งรหัสผ่านไม่ได้');
    await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [uid, hash]);
    // ตั้งรหัสให้ตัวเอง: ไม่ตัดเซสชัน (ไม่งั้นผู้ดูแลหลุดกลางทาง) / คนอื่น: ตัดทุกเครื่อง
    const { rowCount: sessions } = uid === user.id ? { rowCount: 0 } : await tx.query('DELETE FROM sessions WHERE user_id = $1', [uid]);
    await tx.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [uid]);
    await audit(tx, req, user.id, 'RESET_USER_PASSWORD', 'users', String(uid), { password_updated: false }, { password_updated: true, sessions_revoked: sessions });
    return { ok: true, id: uid, sessions_revoked: sessions };
  });
}
