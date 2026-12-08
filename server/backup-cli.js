/**
 * @file server/backup-cli.js
 * @description คำสั่งสำรอง/กู้คืนฐานข้อมูลจากเทอร์มินัล (ใช้ได้ทั้ง Windows / Mac / Linux ไม่ต้องมี bash)
 * @access Internal (ผู้ดูแลเซิร์ฟเวอร์ — ต้องเข้าเครื่องได้)
 * @dependencies server/backup.js, server/db.js, server/db-export.js, โปรแกรม psql (เฉพาะไฟล์ที่ได้จาก pg_dump ของ cron)
 *
 *   node server/backup-cli.js backup                 สร้างไฟล์สำรอง + ลบไฟล์เก่า (+ อัปโหลด S3 ถ้าตั้งไว้)
 *   node server/backup-cli.js list                   ดูไฟล์สำรองทั้งหมด
 *   node server/backup-cli.js migrate                อัปเดตโครงสร้าง (schema.sql) ทันที — npm run db:migrate สำรองให้ก่อนเสมอ
 *   node server/backup-cli.js restore <ไฟล์> --yes   กู้คืนจากไฟล์ (สำรองของเดิมไว้ก่อนเสมอ) + คืนไฟล์คลังที่หายจาก BACKUP_DIR/media
 *   node server/backup-cli.js media-backup           สำรองคลังไฟล์ → BACKUP_DIR/media + ลบไฟล์ที่ไม่มีใครใช้ (scripts/backup-db.sh เรียกหลัง pg_dump)
 *   node server/backup-cli.js media-restore          คืนไฟล์คลัง (โลโก้ / รูปผลงาน) จาก BACKUP_DIR/media อย่างเดียว
 * [RULE] PGlite: ปิดเว็บ (npm run dev / npm start) ก่อน backup/restore จากคำสั่งนี้ — เปิด 2 โปรแกรมพร้อมกันข้อมูลเสียได้
 *        ระหว่างเว็บเปิดอยู่ให้ใช้ปุ่ม "สำรองฐานข้อมูลทันที" ในหน้า /admin/database แทน
 * [RULE] กู้คืนต้องพิมพ์ --yes เสมอ เพราะข้อมูลปัจจุบันจะถูกแทนที่ด้วยข้อมูลในไฟล์
 */
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { rename, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createGunzip, gunzipSync } from 'node:zlib';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* ไม่มี .env = ใช้ env ของเครื่อง */ }
const { BACKUP_NAME, backupDir, createBackup, listBackups } = await import('./backup.js');
const [cmd, arg] = process.argv.slice(2);
const { restoreMedia } = await import('./media-backup.js');
/* [PROCESS] คืนไฟล์คลังที่หายไป (ไม่ทับไฟล์ที่มีอยู่) */
const putBackMedia = async () => { const m = await restoreMedia(backupDir()); console.log(`คืนไฟล์คลัง ${m.copied} จาก ${m.total} ไฟล์`); };
const kb = n => `${(n / 1024).toFixed(1)} KB`;

async function restore(file) {
  if (!process.argv.includes('--yes')) throw new Error('กู้คืนจะแทนที่ข้อมูลปัจจุบันทั้งหมด — เพิ่ม --yes ถ้าแน่ใจ');
  const full = path.resolve(file && !file.includes('/') && !file.includes('\\') ? path.join(backupDir(), file) : file || '');
  if (!BACKUP_NAME.test(path.basename(full))) throw new Error('ระบุไฟล์ craftnull_backup_*.sql.gz หรือ craftnull_pglite_*.tar.gz');
  await stat(full);
  if (/\.sql\.gz$/.test(full)) {
    const sql = gunzipSync(await readFile(full)).toString('utf8');
    const { EXPORT_MAGIC, restoreSql } = await import('./db-export.js');
    if (sql.startsWith(EXPORT_MAGIC)) {
      // [PROCESS] ไฟล์จากปุ่ม Backup Now / npm run db:backup — กู้ด้วย Node (ไม่ต้องมี psql) ได้ทั้ง PGlite และ PostgreSQL
      const db = await (await import('./db.js')).getDb();   // รัน schema.sql ให้ตารางครบก่อนใส่ข้อมูล
      console.log('สำรองข้อมูลปัจจุบันก่อนกู้คืน:', (await createBackup(db, { reason: 'before-restore' })).name);
      await restoreSql(db, sql);
      const { rows: [n] } = await db.query('SELECT count(*)::int AS users FROM users');
      await db.close();
      console.log(`กู้คืนแล้ว: ผู้ใช้ ${n.users} บัญชี`);
      await putBackMedia();
      return;
    }
  }
  if (process.env.DATABASE_URL) {
    if (!/\.sql\.gz$/.test(full)) throw new Error('PostgreSQL กู้คืนได้จากไฟล์ .sql.gz เท่านั้น');
    const { getDb } = await import('./db.js');
    const db = await getDb();
    console.log('สำรองข้อมูลปัจจุบันก่อนกู้คืน:', (await createBackup(db, { reason: 'before-restore' })).name);
    await db.close();
    const u = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL);
    const env = { ...process.env, PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username),
      PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: decodeURIComponent(u.pathname.slice(1)) };
    if (u.searchParams.get('sslmode')) env.PGSSLMODE = u.searchParams.get('sslmode');
    // [PROCESS] ทั้งไฟล์ใน transaction เดียว — พังกลางทาง = ย้อนกลับทั้งหมด ข้อมูลเดิมไม่เสีย
    await new Promise((resolve, reject) => {
      const p = spawn(process.env.PSQL_BIN || 'psql', ['-v', 'ON_ERROR_STOP=1', '--single-transaction', '-q'], { env, stdio: ['pipe', 'inherit', 'inherit'] });
      p.on('error', e => reject(new Error(e.code === 'ENOENT' ? 'ไม่พบโปรแกรม psql (ติดตั้ง postgresql-client)' : e.message)));
      createReadStream(full).pipe(createGunzip()).pipe(p.stdin);
      p.on('close', c => (c === 0 ? resolve() : reject(new Error(`psql จบด้วย exit ${c}`))));
    });
    await putBackMedia();
    return;
  }
  if (!/\.tar\.gz$/.test(full)) throw new Error('PGlite กู้คืนได้จากไฟล์ craftnull_pglite_*.tar.gz เท่านั้น');
  const { DATA_DIR } = await import('./db.js');
  // [PROCESS] ย้ายโฟลเดอร์เดิมไปเก็บข้าง ๆ (ไม่ลบ) แล้วสร้างโฟลเดอร์ใหม่จากไฟล์สำรอง
  const keep = `${DATA_DIR}.before-restore-${Date.now()}`;
  await rename(DATA_DIR, keep).catch(e => { if (e.code !== 'ENOENT') throw e; });
  const { PGlite } = await import('@electric-sql/pglite');
  const db = await PGlite.create(DATA_DIR, { loadDataDir: new Blob([await readFile(full)]) });
  const { rows: [n] } = await db.query('SELECT count(*)::int AS users FROM users');
  await db.close();
  console.log(`กู้คืนแล้ว: ผู้ใช้ ${n.users} บัญชี / ข้อมูลเดิมย้ายไปไว้ที่ ${keep}`);
  await putBackMedia();
}

try {
  if (cmd === 'backup') {
    const { getDb } = await import('./db.js');
    const db = await getDb();
    const b = await createBackup(db, { reason: 'cli' });
    console.log(`สำรองแล้ว: ${path.join(backupDir(), b.name)} (${kb(b.size)})${b.uploaded ? ' + อัปโหลด S3' : b.upload_error ? ` — อัปโหลด S3 ไม่สำเร็จ: ${b.upload_error}` : ''}`);
    if (b.pruned.length) console.log(`ลบไฟล์เก่า ${b.pruned.length} ไฟล์`);
    if (b.media) console.log(`คลังไฟล์: สำรองใหม่ ${b.media.copied}/${b.media.total} · ลบไฟล์ที่ไม่มีใครใช้ ${b.media.removed}`);
    if (b.media_error) console.log(`คลังไฟล์สำรองไม่สำเร็จ: ${b.media_error}`);
    await db.close();
  } else if (cmd === 'list') {
    const all = await listBackups();
    console.log(all.length ? all.map(b => `${b.created_at}  ${kb(b.size).padStart(12)}  ${b.name}`).join('\n') : `ยังไม่มีไฟล์สำรองใน ${backupDir()}`);
  } else if (cmd === 'migrate') {
    const db = await (await import('./db.js')).getDb();   // getDb() รัน schema.sql (+ สำรองเองถ้าโครงสร้างเปลี่ยน)
    console.log('อัปเดตโครงสร้างฐานข้อมูลแล้ว');
    await db.close();
  } else if (cmd === 'restore') await restore(arg);
  else if (cmd === 'media-restore') await putBackMedia();
  else if (cmd === 'media-backup') {
    const { backupMedia, pruneOrphanMedia } = await import('./media-backup.js');
    const db = await (await import('./db.js')).getDb();
    const m = await backupMedia(backupDir());
    console.log(`คลังไฟล์: สำรองใหม่ ${m.copied}/${m.total} · ลบไฟล์ที่ไม่มีใครใช้ ${(await pruneOrphanMedia(db)).length}`);
    await db.close();
  }
  else { console.log('ใช้: node server/backup-cli.js backup | list | migrate | restore <ไฟล์> --yes | media-backup | media-restore'); process.exitCode = 2; }
} catch (e) { console.error('ไม่สำเร็จ:', e.message); process.exitCode = 1; }
