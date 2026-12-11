/**
 * @file server/backup.js
 * @description สำรองฐานข้อมูล: สร้างไฟล์ .gz / ลบไฟล์เก่า / อัปโหลดสำเนาขึ้น S3 / บอกที่อยู่ฐานข้อมูลแบบปิดบัง
 * @access Internal (เรียกจาก server/admin-backup.js, server/backup-cli.js และ server/db.js ก่อนอัปเดตโครงสร้างฐานข้อมูล)
 * @dependencies server/storage.js (signV4), server/db-export.js (ส่งออกด้วย Node ล้วน — ไม่ต้องมี pg_dump),
 *               server/media-backup.js (คลังไฟล์ STORAGE_ROOT_DIR → BACKUP_DIR/media)
 *
 * ตัวแปรใน .env (ไม่ตั้ง = ค่าเริ่มต้น):
 *   BACKUP_DIR             โฟลเดอร์เก็บไฟล์ (ค่าเริ่มต้น ./backups — บน Pi ใช้ /mnt/hdd2tb/backups)
 *   BACKUP_RETENTION_DAYS  ลบไฟล์ที่เก่ากว่านี้ (30)    BACKUP_KEEP_MIN  เก็บไฟล์ล่าสุดไว้เสมออย่างน้อย (7)
 *   S3_BACKUP_BUCKET       ตั้ง = อัปโหลดสำเนาขึ้นบักเก็ตนี้ด้วย (ใช้ S3_ENDPOINT / S3_ACCESS_KEY / S3_SECRET_KEY / S3_REGION ชุดเดียวกับ storage)
 * ชนิดไฟล์ (PGlite และ PostgreSQL ตัวจริงแบบเดียวกัน):
 *   craftnull_backup_YYYYMMDD_HHMMSS.sql.gz   ข้อมูลทุกตารางเป็น SQL (server/db-export.js) บีบด้วย zlib ของ Node
 *   craftnull_pglite_*.tar.gz                 ไฟล์แบบเก่า (สำเนาโฟลเดอร์ PGlite) — ยังกู้คืนได้ แต่ไม่สร้างใหม่แล้ว
 * [RULE] ไม่เรียกโปรแกรมภายนอก (pg_dump) — เคยทำให้ปุ่มสำรองค้าง/หลุดเมื่อเครื่องไม่มี pg_dump หรือต่อผ่าน pooler
 *        scripts/backup-db.sh (cron) ยังใช้ pg_dump ได้ถ้ามี เพราะได้โครงสร้างตารางครบทั้งไฟล์
 * [RULE] ไฟล์สำรองมีข้อมูลส่วนตัวของผู้ใช้ทั้งหมด: ดาวน์โหลดได้เฉพาะ Super Admin + Sudo และชื่อไฟล์ต้องตรงรูปแบบเท่านั้น
 */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { signV4 } from './storage.js';
import { exportSql } from './db-export.js';
import { backupMedia, pruneOrphanMedia } from './media-backup.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BACKUP_NAME = /^craftnull_(backup|pglite)_\d{8}_\d{6}\.(sql|tar)\.gz$/;
export const backupDir = () => path.resolve(ROOT, process.env.BACKUP_DIR || 'backups');
const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const stamp = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

/** ที่อยู่ฐานข้อมูลแบบปิดบัง เช่น "db.ab***.supabase.co:5432/postgres" — ไม่มีชื่อผู้ใช้/รหัสผ่าน */
export function maskUrl(raw) {
  if (!raw) return null;
  try {
    // [RULE] ปิดบังทุกส่วนของชื่อเครื่อง ยกเว้นโดเมน 2 ส่วนท้าย (เช่น supabase.co) — รหัสโปรเจกต์ไม่หลุดบนจอ
    const u = new URL(raw), labels = u.hostname.split('.');
    const host = labels.map((l, i) => (i < labels.length - 2 && l.length > 3 && !/^d+$/.test(l) ? `${l.slice(0, 2)}***` : l)).join('.');
    return `${host}${u.port ? ':' + u.port : ''}${u.pathname || ''}`;
  } catch { return '(รูปแบบ URL ไม่ถูกต้อง)'; }
}
/** ฐานข้อมูลที่เว็บต่ออยู่ตอนนี้ (ใช้กับแถบสถานะในหน้า /admin/database) */
export function connectionInfo(kind) {
  if (kind === 'pglite') {
    const dir = path.resolve(process.env.PGLITE_DIR || path.join(ROOT, 'server', 'data', 'pgdata-live'));
    return { kind, host: 'PGlite ในเครื่อง', location: dir.startsWith(ROOT) ? path.relative(ROOT, dir).replaceAll('\\', '/') : path.basename(dir) };
  }
  const direct = process.env.DIRECT_URL;
  return { kind, host: maskUrl(process.env.DATABASE_URL), direct_host: direct ? maskUrl(direct) : null,
    direct_differs: !!direct && maskUrl(direct) !== maskUrl(process.env.DATABASE_URL) };
}

/* ข้อมูลทุกตาราง → gzip → ไฟล์ชั่วคราว (เปลี่ยนชื่อเมื่อเสร็จ ไฟล์ครึ่ง ๆ จะไม่มีชื่อจริง) */
async function writeExport(db, file) {
  const gz = createGzip(), done = pipeline(gz, createWriteStream(file));
  const write = t => (gz.write(t) ? undefined : new Promise(r => gz.once('drain', r)));
  try {
    const r = await exportSql(db, write, { kind: db.kind, host: connectionInfo(db.kind).host });
    gz.end(); await done;
    return r;
  } catch (e) { gz.destroy(e); await done.catch(() => {}); throw e; }
}

let running = null;
/**
 * สร้างไฟล์สำรอง 1 ไฟล์ แล้วลบไฟล์เก่าตามกติกา และอัปโหลดสำเนา (ถ้าตั้ง S3_BACKUP_BUCKET)
 * @param {object} db การเชื่อมต่อจาก getDb() (ต้องมี kind + transaction)
 * @param {{reason?: string}} [opt]
 * @returns {Promise<{name:string, size:number, created_at:string, uploaded:boolean, upload_error?:string, pruned:string[]}>}
 */
export function createBackup(db, opt = {}) {
  // [RULE] สำรองทีละครั้ง — กดปุ่มซ้ำระหว่างทำอยู่ได้งานเดิมคืน ไม่ส่งออกซ้อนกัน
  running ??= (async () => {
    const dir = backupDir();
    await mkdir(dir, { recursive: true });
    let name = `craftnull_backup_${stamp()}.sql.gz`;
    // ชื่อไฟล์ละเอียดถึงวินาที — สำรอง 2 ครั้งในวินาทีเดียว (เช่น ก่อนอัปเดตโครงสร้าง แล้วกดปุ่มทันที) รอวินาทีถัดไป ไม่ทับไฟล์เดิม
    while (await stat(path.join(dir, name)).then(() => true, () => false)) {
      await new Promise(r => setTimeout(r, 250));
      name = `craftnull_backup_${stamp()}.sql.gz`;
    }
    const file = path.join(dir, name), tmp = `${file}.part`;
    let exp;
    try {
      exp = await writeExport(db, tmp);
      await rename(tmp, file);
    } catch (e) { await unlink(tmp).catch(() => {}); throw e; }
    const st = await stat(file);
    if (!st.size) throw new Error('ไฟล์สำรองว่างเปล่า');
    const out = { name, size: st.size, created_at: st.mtime.toISOString(), reason: opt.reason || 'manual', uploaded: false,
      tables: exp.tables, row_counts: exp.row_counts };
    if (process.env.S3_BACKUP_BUCKET) {
      try { await uploadBackup(name, await readFile(file)); out.uploaded = true; } catch (e) { out.upload_error = e.message; }
    }
    // [PROCESS] สำรองคลังไฟล์ (โลโก้ / รูปผลงาน) แล้วค่อยกวาดไฟล์ที่ไม่มีใครใช้ — พังก็ไม่ทำให้สำรอง DB ล้ม
    try {
      const m = await backupMedia(dir);
      out.media = { ...m, removed: (await pruneOrphanMedia(db)).length };
    } catch (e) { out.media_error = e.message; }
    out.pruned = await pruneBackups();
    console.log(`[backup] ${name} ${(st.size / 1024).toFixed(1)} KB (${out.reason})${out.uploaded ? ' + S3' : ''}${out.media ? ` + ไฟล์ใหม่ ${out.media.copied}/${out.media.total}` : ''}`);
    return out;
  })().finally(() => { running = null; });
  return running;
}

/** ไฟล์สำรองในโฟลเดอร์ ใหม่สุดก่อน */
export async function listBackups() {
  const dir = backupDir();
  const names = (await readdir(dir).catch(() => [])).filter(n => BACKUP_NAME.test(n));
  const rows = await Promise.all(names.map(async name => { const s = await stat(path.join(dir, name)); return { name, size: s.size, created_at: s.mtime.toISOString(), mtime: s.mtimeMs }; }));
  const ts = n => n.match(/\d{8}_\d{6}/)[0];   // เรียงตามเวลาในชื่อไฟล์ (ไม่เชื่อ mtime — คัดลอกไฟล์มาแล้ว mtime เปลี่ยน)
  return rows.sort((a, b) => (ts(a.name) < ts(b.name) ? 1 : -1));
}

/**
 * [RULE] ลบไฟล์ที่เก่ากว่า BACKUP_RETENTION_DAYS (30) วัน — แต่เก็บไฟล์ใหม่สุด BACKUP_KEEP_MIN (7) ไฟล์ไว้เสมอ
 * @returns {Promise<string[]>} ชื่อไฟล์ที่ลบ
 */
export async function pruneBackups(now = Date.now()) {
  const days = num(process.env.BACKUP_RETENTION_DAYS, 30), keep = num(process.env.BACKUP_KEEP_MIN, 7);
  const old = (await listBackups()).slice(keep).filter(b => now - b.mtime > days * 86400_000);
  for (const b of old) await unlink(path.join(backupDir(), b.name));
  return old.map(b => b.name);
}

/** ที่อยู่ไฟล์สำรองตามชื่อ — [RULE] ชื่อต้องตรงรูปแบบ (กัน ../ หรือไฟล์อื่นในเครื่อง) */
export function backupPath(name) {
  if (!BACKUP_NAME.test(String(name))) return null;
  return path.join(backupDir(), name);
}

/* อัปโหลดสำเนาขึ้น S3-compatible (R2 / AWS) — PUT ครั้งเดียว (ไฟล์ใหญ่มากให้ใช้ scripts/backup-db.sh + aws cli) */
async function uploadBackup(name, buf) {
  const { S3_ENDPOINT: endpoint, S3_BACKUP_BUCKET: bucket, S3_ACCESS_KEY: accessKey, S3_SECRET_KEY: secretKey } = process.env;
  if (!endpoint || !accessKey || !secretKey) throw new Error('อัปโหลดสำเนาต้องตั้ง S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY');
  const u = new URL(endpoint), region = process.env.S3_REGION || 'auto';
  const p = `${u.pathname.replace(/\/$/, '')}/${encodeURIComponent(bucket)}/db-backups/${name}`;
  const payloadHash = createHash('sha256').update(buf).digest('hex');
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const headers = { 'content-type': 'application/gzip', 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  headers.authorization = signV4({ method: 'PUT', host: u.host, path: p, headers, payloadHash, region, accessKey, secretKey, amzDate });
  const r = await fetch(`${u.protocol}//${u.host}${p}`, { method: 'PUT', headers, body: buf, signal: AbortSignal.timeout(300_000) });
  if (!r.ok) throw new Error(`S3 PUT ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
}
