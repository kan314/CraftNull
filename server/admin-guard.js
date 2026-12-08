/**
 * @file server/admin-guard.js
 * @description ด่านสิทธิ์ของหลังบ้านผู้ดูแล: ตรวจ role SUPER_ADMIN, ตรวจบัตรผ่าน Sudo (คุกกี้อายุ 15 นาที) และเขียนบันทึก admin_audit_logs
 * @access Private (SUPER_ADMIN — ผู้ดูแลระบบสูงสุดเท่านั้น)
 * @dependencies server/sessions.js, server/http.js
 *               ตาราง: admin_audit_logs, admin_sudo_tokens
 */
import { requireUser, sha256 } from './sessions.js';
import { cookies, HttpError } from './http.js';

export const SANDBOX = 'ADMIN-SANDBOX';
export const SUDO_COOKIE = 'craftnull_sudo_token', SUDO_SEC = 15 * 60, MAX_FAILS = 5;
export const PAGE = 50;
/* ---------- ด่านสิทธิ์ ---------- */
export const isSuper = u => u?.role === 'SUPER_ADMIN';
const ipOf = req => ((req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '').slice(0, 64);

export const audit = (db, req, adminId, action, table = null, id = null, oldData = null, newData = null) => db.query(
  `INSERT INTO admin_audit_logs (admin_id, action_type, target_table, target_id, old_data, new_data, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
  [adminId, action, table, id == null ? null : String(id), oldData && JSON.stringify(oldData), newData && JSON.stringify(newData), ipOf(req)]);

export async function requireSuper(db, req) {
  const user = await requireUser(db, req);
  if (!isSuper(user)) throw new HttpError(403, 'เฉพาะผู้ดูแลระบบสูงสุด (Super Admin)');
  return user;
}

/* มีสิทธิ์ Sudo อยู่ไหม — write = ใช้สิทธิ์แก้ข้อมูล (ครั้งเดียว) ต้องเรียกใน transaction เดียวกับการแก้ จะได้คืนสิทธิ์ถ้าแก้ไม่สำเร็จ */
export async function requireSudo(q, req, user, { write = false } = {}) {
  const tok = cookies(req)[SUDO_COOKIE];
  const need = write ? 'ใส่รหัสผ่านผู้ดูแลเพื่อยืนยันการบันทึก' : 'ใส่รหัสผ่านผู้ดูแลเพื่อเข้าใช้งาน';
  if (!tok) throw new HttpError(428, need);
  const { rows } = write
    ? await q.query(`UPDATE admin_sudo_tokens SET write_used_at = now()
                      WHERE token_hash = $1 AND admin_id = $2 AND expires_at > now() AND write_used_at IS NULL RETURNING expires_at`, [sha256(tok), user.id])
    : await q.query('SELECT expires_at FROM admin_sudo_tokens WHERE token_hash = $1 AND admin_id = $2 AND expires_at > now()', [sha256(tok), user.id]);
  if (!rows.length) throw new HttpError(428, need);
}
