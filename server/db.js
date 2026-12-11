/**
 * @file server/db.js
 * @description ประตูเข้าฐานข้อมูล PostgreSQL
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies server/backup.js (สำรองก่อนอัปเดตโครงสร้าง), server/admin-setup.js, server/db-lock.js
 *               ตาราง: th_provinces, jsonb_to_recordset, shops, addresses, craftnull_meta (ค่า hash ของ schema.sql)
 *
 * เปรียบฐานข้อมูลเป็น "ตู้เก็บเอกสาร" ไฟล์นี้คือ "กุญแจตู้" ที่ทั้งเซิร์ฟเวอร์ใช้ร่วมกันดอกเดียว
 * มี 2 แบบ เลือกอัตโนมัติ:
 *   - ตั้ง DATABASE_URL ในไฟล์ .env → ต่อ PostgreSQL ตัวจริง (เช่น บนเซิร์ฟเวอร์เช่า)
 *   - ไม่ได้ตั้ง → ใช้ PGlite = PostgreSQL ฉบับย่อส่วนที่รันในโปรแกรมได้เลย เก็บไฟล์ไว้ที่ server/data/pgdata-live
 *     (นักเรียนเปิดโปรเจกต์ได้ทันที ไม่ต้องติดตั้งฐานข้อมูลเอง) — ใช้คำสั่ง SQL เหมือนกันทุกอย่าง
 * ย้ายฐานข้อมูล (Docker บน Pi 5 → Supabase / Neon / AWS RDS) = แก้ .env อย่างเดียว ไม่ต้องแก้โค้ด:
 *   DATABASE_URL  ที่อยู่สำหรับงานปกติ (ผ่าน connection pooler ได้ เช่น Supabase :6543 / Neon -pooler)
 *   DIRECT_URL    (ไม่บังคับ) ที่อยู่ต่อตรงสำหรับรัน schema.sql — pooler แบบ transaction รันคำสั่งยาว/DDL ไม่ได้
 *   DB_POOL_MAX   (ไม่บังคับ) จำนวนสายสูงสุดต่อเว็บ 1 ตัว ค่าเริ่มต้น 10 (Postgres บน Pi ตั้ง max_connections=100)
 *   คลาวด์ที่บังคับ SSL: ต่อท้าย URL ด้วย ?sslmode=require
 * Workflow:
 *   1. getDb() ถูกเรียกครั้งแรก → เปิดการเชื่อมต่อ → รันไฟล์ schema.sql (สร้างตารางที่ยังไม่มี)
 *   2. ครั้งต่อ ๆ ไป → ได้การเชื่อมต่อเดิมคืน (ไม่เปิดซ้ำ)
 * เครื่องมือที่ได้: query(คำสั่ง SQL, ค่า) / exec(หลายคำสั่ง) / transaction(งานที่ต้อง "สำเร็จทั้งหมดหรือไม่ทำเลย")
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { lockDataDir } from './db-lock.js';

/* One PostgreSQL connection for the whole process.
   DATABASE_URL set   → a real PostgreSQL server through `pg`.
   DATABASE_URL unset → PGlite: PostgreSQL compiled to WebAssembly, stored on disk in server/data/pgdata-live,
                        so the project runs with no database install. Same SQL either way. */
const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.PGLITE_DIR || path.join(here, 'data', 'pgdata-live');

async function open() {
  // แบบที่ 1: PostgreSQL ตัวจริง — Pool = "กลุ่มสายโทรศัพท์" ต่อฐานข้อมูลไว้หลายเส้น (สูงสุด 10) ใช้สลับกันได้
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    // [RULE] ต่อไม่ติดภายใน DB_CONNECT_TIMEOUT_MS (5 วิ) = ยอมแพ้ — ฐานข้อมูลอยู่อีกเครื่อง (PC ลำปาง) ถ้าเครื่องนั้นดับ
    //        คำขอต้องจบเร็วแล้วตอบ "อัปเดตชั่วคราว" (server/outage.js) ไม่ค้างจนเว็บบน Pi ตอบใครไม่ได้
    //        keepAlive = ตรวจสายที่ตายเงียบ ๆ (Tailscale หลุด) ได้เร็วขึ้น
    const conn = { connectionTimeoutMillis: Number(process.env.DB_CONNECT_TIMEOUT_MS) || 5000, keepAlive: true };
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX) || 10, ...conn });
    // สายที่ว่างอยู่หลุด (เช่น ฐานข้อมูลรีสตาร์ท) → แค่ log ไว้ Pool เปิดสายใหม่ให้เอง ไม่ให้ทั้งเว็บล่ม
    pool.on('error', e => console.error('[db] idle client error', e.message));
    return {
      kind: 'postgres',
      // [PROCESS] รัน schema.sql ผ่าน DIRECT_URL ถ้าตั้งไว้ (ไม่ผ่าน pooler) ไม่ตั้ง = ใช้ Pool เดิม
      //   [RULE] ล็อก advisory ก่อนรัน — เว็บหลายตัวเปิดพร้อมกัน (Cloud Run scale) จะรัน schema ทีละตัว ไม่ชนกัน
      async migrate(sql) {
        const c = process.env.DIRECT_URL ? new pg.Client({ connectionString: process.env.DIRECT_URL, ...conn }) : await pool.connect();
        if (process.env.DIRECT_URL) await c.connect();
        try {
          await c.query('SELECT pg_advisory_lock(7277262)');
          try { return await c.query(sql); } finally { await c.query('SELECT pg_advisory_unlock(7277262)').catch(() => {}); }
        } finally { process.env.DIRECT_URL ? await c.end() : c.release(); }
      },
      query: (sql, params) => pool.query(sql, params),
      exec: sql => pool.query(sql),
      // transaction: ต้องใช้ "สายเส้นเดียว" ตั้งแต่ BEGIN ถึง COMMIT ไม่งั้นคำสั่งจะกระจายไปคนละสาย
      // ถ้า fn พังกลางทาง → ROLLBACK = ย้อนทุกอย่างที่ทำไปในรอบนี้ทิ้งทั้งหมด
      async transaction(fn) {   // one client for BEGIN … COMMIT
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const out = await fn({ query: (q, p) => c.query(q, p), exec: q => c.query(q) });
          await c.query('COMMIT');
          return out;
        } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
      },
      close: () => pool.end(),
    };
  }
  // แบบที่ 2: PGlite — ฐานข้อมูลอยู่ในโฟลเดอร์ server/data/pgdata-live
  //   [RULE] ห้ามเปิดจาก 2 โปรแกรมพร้อมกัน — โปรแกรมที่สองจะถูกปฏิเสธ (server/db-lock.js)
  const { PGlite } = await import('@electric-sql/pglite');
  await mkdir(DATA_DIR, { recursive: true });
  const unlock = await lockDataDir(DATA_DIR);
  const db = await PGlite.create(DATA_DIR).catch(e => { unlock(); throw e; });
  return {
    kind: 'pglite',
    query: (sql, params) => db.query(sql, params),
    exec: sql => db.exec(sql),
    transaction: fn => db.transaction(tx => fn({ query: (q, p) => tx.query(q, p), exec: q => tx.exec(q) })),
    close: () => db.close().finally(unlock),
  };
}

/* [RULE] สำรองก่อนอัปเดตโครงสร้างฐานข้อมูล: schema.sql เปลี่ยน (ค่า hash ไม่ตรงกับครั้งก่อน) + มีข้อมูลผู้ใช้แล้ว
   → สร้างไฟล์สำรองก่อนรัน schema.sql เสมอ (ฐานข้อมูลใหม่ว่าง ๆ ไม่ต้องสำรอง)
   BACKUP_BEFORE_MIGRATE=0 ปิด / =required สำรองไม่สำเร็จ = ไม่ยอมอัปเดต (ค่าเริ่มต้น: แจ้งเตือนแล้วอัปเดตต่อ) */
async function backupBeforeMigrate(db, schema) {
  const mode = String(process.env.BACKUP_BEFORE_MIGRATE || 'warn').toLowerCase();
  const hash = createHash('sha256').update(schema).digest('hex');
  await db.query('CREATE TABLE IF NOT EXISTS craftnull_meta (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
  const { rows: [m] } = await db.query(`SELECT value FROM craftnull_meta WHERE key = 'schema_hash'`);
  const { rows: [u] } = await db.query(`SELECT to_regclass('public.users') IS NOT NULL AS has_users`);
  if (mode !== '0' && m?.value !== hash && u.has_users) {
    try { await (await import('./backup.js')).createBackup(db, { reason: 'pre-migrate' }); }
    catch (e) {
      if (mode === 'required') throw new Error(`[db] สำรองก่อนอัปเดตโครงสร้างไม่สำเร็จ จึงไม่อัปเดต: ${e.message}`);
      console.warn(`[db] คำเตือน: สำรองก่อนอัปเดตโครงสร้างไม่สำเร็จ — ${e.message}`);
    }
  }
  return () => db.query(`INSERT INTO craftnull_meta (key, value) VALUES ('schema_hash', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [hash]);
}

/* คัดลอกจังหวัด 77 จังหวัด (src/lib/thai.js) ลงตาราง th_provinces แล้วเติมรหัสจังหวัด/สถิติให้ร้านเดิม
   (ร้านที่สร้างก่อนมีตารางนี้ยังไม่มี province_code) — รันทุกครั้งที่เปิด เขียนซ้ำได้ไม่พัง */
async function syncProvinces(db) {
  const { PROVINCES_TH, PROVINCE_ALIASES } = await import('../src/lib/thai.js');
  const aliases = code => Object.entries(PROVINCE_ALIASES).filter(([, c]) => c === code).map(([a]) => a);
  await db.query(
    `INSERT INTO th_provinces (code, name, region, lat, lon, aliases)
     SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(code text, name text, region text, lat numeric, lon numeric, aliases text[])
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, region = EXCLUDED.region, lat = EXCLUDED.lat, lon = EXCLUDED.lon, aliases = EXCLUDED.aliases`,
    [JSON.stringify(PROVINCES_TH.map(p => ({ ...p, aliases: aliases(p.code) })))]);
  await db.query('UPDATE shops SET province = province WHERE province_code IS NULL OR NOT EXISTS (SELECT 1 FROM addresses a WHERE a.shop_code = shops.shop_code)');
  await db.query('SELECT refresh_shop_stats(shop_code) FROM shops');
}

/* ขอการเชื่อมต่อฐานข้อมูล: เปิดครั้งเดียวแล้วเก็บไว้ใน globalThis (ตัวแปรกลางของทั้งโปรแกรม)
   ทุกครั้งที่เปิด จะรัน schema.sql ซึ่งเขียนแบบ "สร้างถ้ายังไม่มี" จึงรันซ้ำได้ไม่พัง
   ถ้าเปิดไม่สำเร็จ ล้างค่าทิ้ง ให้คำขอถัดไปลองใหม่ */
export function getDb() {
  globalThis.__craftnullDb ??= open().then(async db => {
    const schema = await readFile(path.join(here, 'schema.sql'), 'utf8');
    const markDone = await backupBeforeMigrate(db, schema);
    await (db.migrate ? db.migrate(schema) : db.exec(schema));
    await markDone();
    await syncProvinces(db);
    // ร้านทดสอบ ADMIN-SANDBOX + Super Admin จาก .env (SUPER_ADMIN_EMAIL / SUPER_ADMIN_PIN) — server/admin.js
    await (await import('./admin-setup.js')).ensureAdminSetup(db);
    return db;
  });
  globalThis.__craftnullDb.catch(() => { globalThis.__craftnullDb = null; }); // let the next request retry
  return globalThis.__craftnullDb;
}
