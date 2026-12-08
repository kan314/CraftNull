/**
 * @file server/admin-backup.js
 * @description /admin/database: แถบสถานะฐานข้อมูล (ที่อยู่แบบปิดบัง + จำนวนผู้ใช้) / รายชื่อผู้ใช้ทุกบัญชี / สำรองฐานข้อมูลทันที + ดาวน์โหลด
 * @access Private (SUPER_ADMIN + Sudo — ทุกเส้นทางเรียกหลัง requireSuper ใน server/admin.js)
 * @dependencies server/backup.js, server/admin-guard.js, server/http.js
 *               ตาราง: users, shops, orders, admin_audit_logs
 *
 *   GET  /api/admin/database/status               ฐานข้อมูลที่ต่ออยู่ + จำนวนแถวสด + ไฟล์สำรองล่าสุด   (Sudo)
 *   GET  /api/admin/database/users?q=&offset=     ผู้ใช้ทุกบัญชี + ร้านที่ผูก                         (Sudo)
 *   POST /api/admin/database/backup               สำรองทันที {download:true} = ได้ไฟล์ .sql.gz กลับมาเลย (Sudo ครั้งเดียว/การกด)
 *   GET  /api/admin/database/backups/<ไฟล์>        ดาวน์โหลดไฟล์สำรอง                               (Sudo ครั้งเดียว/การกด)
 * [RULE] ตอบเป็น JSON เสมอ { ok, message, ... } แม้ผิดพลาด (ยกเว้นตอนส่งไฟล์) — หน้าเว็บไม่เจอ "Failed to fetch" เพราะเซิร์ฟเวอร์ไม่ตอบ
 * [RULE] รายชื่อผู้ใช้ไม่มีตัวกรองซ่อนใคร (ไม่มีร้าน / บัญชีตัวอย่าง / บัญชีระบบ ก็แสดง) — ไม่ส่ง password_hash / PIN ออกไปเด็ดขาด
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { backupDir, backupPath, connectionInfo, createBackup, listBackups } from './backup.js';
import { audit, requireSudo } from './admin-guard.js';
import { HttpError, json, readJson, text } from './http.js';

const PAGE = 100;

async function status(db) {
  const [{ rows: [c] }, { rows: [v] }, backups] = await Promise.all([
    db.query(`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM shops)::int AS shops, (SELECT count(*) FROM orders)::int AS orders,
                     (SELECT count(*) FROM users WHERE created_at > now() - interval '7 days')::int AS users_7d,
                     (SELECT max(created_at) FROM users) AS last_signup`),
    db.query(`SELECT current_database() AS database, split_part(version(), ' ', 2) AS version`),
    listBackups(),
  ]);
  const dir = backupDir(), root = path.resolve('.');
  return {
    connection: { ...connectionInfo(db.kind), database: v.database, version: v.version },
    counts: c,
    backup: {
      latest: backups[0] ? { name: backups[0].name, size: backups[0].size, created_at: backups[0].created_at } : null,
      count: backups.length, dir: dir.startsWith(root) ? path.relative(root, dir).replaceAll('\\', '/') || '.' : dir,
      s3: !!process.env.S3_BACKUP_BUCKET, retention_days: Number(process.env.BACKUP_RETENTION_DAYS) || 30, keep_min: Number(process.env.BACKUP_KEEP_MIN) || 7,
    },
    checked_at: new Date().toISOString(),
  };
}

async function users(db, url) {
  const q = text(url.searchParams.get('q'), 80), off = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0));
  const where = q ? `WHERE u.name ILIKE $1 OR u.email ILIKE $1 OR u.provider_id ILIKE $1 OR u.phone ILIKE $1 OR u.id::text = $2
                       OR EXISTS (SELECT 1 FROM shops s WHERE s.user_id = u.id AND (s.shop_name ILIKE $1 OR s.shop_code ILIKE $1))` : '';
  const p = q ? [`%${q.replace(/[\\%_]/g, m => '\\' + m)}%`, q] : [];
  const [{ rows }, { rows: [n] }, { rows: roles }] = await Promise.all([
    db.query(`SELECT u.id, u.email, u.name, u.role, u.provider, u.phone, u.created_at, u.last_login_at,
                     (SELECT string_agg(s.shop_name || ' (' || s.shop_code || ')', ', ' ORDER BY s.shop_code) FROM shops s WHERE s.user_id = u.id) AS shop_name
                FROM users u ${where} ORDER BY u.id DESC LIMIT ${PAGE} OFFSET ${off}`, p),
    db.query(`SELECT count(*)::int AS n FROM users u ${where}`, p),
    db.query('SELECT role, count(*)::int AS n FROM users GROUP BY role ORDER BY 2 DESC'),
  ]);
  return { users: rows, total: n.n, offset: off, limit: PAGE, roles };
}

/* ส่งไฟล์สำรองให้เบราว์เซอร์บันทึก (ชื่อ/ขนาดอยู่ใน header ให้หน้าเว็บแสดงผล) */
function sendFile(res, file, size, extra = {}) {
  res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Length': size, 'Cache-Control': 'no-store',
    'Content-Disposition': `attachment; filename="${path.basename(file)}"`, 'X-Content-Type-Options': 'nosniff',
    'X-Backup-Name': path.basename(file), 'X-Backup-Size': String(size), ...extra });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

/** @returns {Promise<boolean>} true = จัดการเส้นทางนี้แล้ว */
export async function adminBackup(db, req, res, url, parts, user) {
  try { return await route(db, req, res, url, parts, user); }
  catch (e) {
    if (res.headersSent) { res.destroy(); return true; }
    // [RULE] ผิดพลาดแบบไหนก็ตอบ JSON — 428 = ต้องใส่รหัสใหม่ (หน้าเว็บเปิดหน้าต่างรหัสเอง)
    const status = e.status || 500;
    if (status >= 500) console.error('[admin-backup]', e);
    const message = e.status ? e.message : `สำรองไม่สำเร็จ: ${e.message}`;
    return json(res, status, { ok: false, message, error: message }), true;
  }
}

async function route(db, req, res, url, parts, user) {
  const sub = parts[2];
  if (req.method === 'GET' && sub === 'status' && parts.length === 3) {
    await requireSudo(db, req, user);
    return json(res, 200, await status(db)), true;
  }
  if (req.method === 'GET' && sub === 'users' && parts.length === 3) {
    await requireSudo(db, req, user);
    return json(res, 200, await users(db, url)), true;
  }
  if (req.method === 'POST' && sub === 'backup' && parts.length === 3) {
    // [RULE] ใส่รหัสผู้ดูแลทุกครั้งที่กด + จดลง admin_audit_logs
    const body = await readJson(req).catch(() => ({}));
    await requireSudo(db, req, user, { write: true });
    const b = await createBackup(db, { reason: 'admin' });
    await audit(db, req, user.id, 'DB_BACKUP', 'database', b.name, null, { size: b.size, uploaded: b.uploaded, pruned: b.pruned.length, downloaded: !!body?.download });
    // [PROCESS] {download:true} → ส่งไฟล์กลับในคำขอเดียวกัน (ไม่ต้องใส่รหัสรอบสองเพื่อดาวน์โหลด)
    if (body?.download === true) return sendFile(res, backupPath(b.name), b.size), true;
    return json(res, 200, { ok: true, message: `สำรองแล้ว: ${b.name}`, downloadUrl: `/api/admin/database/backups/${b.name}`, backup: b, status: await status(db) }), true;
  }
  if (req.method === 'GET' && sub === 'backups' && parts.length === 4) {
    const file = backupPath(decodeURIComponent(parts[3]));
    if (!file) throw new HttpError(400, 'ชื่อไฟล์สำรองไม่ถูกต้อง');
    const st = await stat(file).catch(() => null);
    if (!st) throw new HttpError(404, 'ไม่พบไฟล์สำรองนี้');
    // [RULE] ไฟล์มีข้อมูลผู้ใช้ทั้งหมด — ใช้สิทธิ์บันทึก 1 ครั้งต่อการดาวน์โหลด และจดว่าใครโหลด
    await requireSudo(db, req, user, { write: true });
    await audit(db, req, user.id, 'DB_BACKUP_DOWNLOAD', 'database', path.basename(file), null, { size: st.size });
    return sendFile(res, file, st.size), true;
  }
  return false;
}
