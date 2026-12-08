/**
 * @file server/outage.js
 * @description รับมือตอน "เครื่องหลังบ้าน" ล่ม (PC ลำปาง: ฐานข้อมูล / บริการไฟล์ / AI) ให้เว็บบน Pi 5 ยังตอบได้ ไม่ค้าง ไม่ล่มตาม
 * @access Internal (server/api.js เรียกใช้) / GET /api/health เปิดสาธารณะ (ไม่มีข้อมูลลับ)
 * @dependencies server/db.js, server/storage.js, server/ai-client.js
 *
 *   isServiceDown(e)  error นี้แปลว่า "ต่อเครื่องหลังบ้านไม่ได้" ไหม → api.js ตอบ 503 + MAINT_MESSAGE แทน 500
 *   healthReport()    สถานะแต่ละส่วน { ok, degraded, database, ai, files } — ตรวจด้วยเวลาจำกัด และจำผลไว้ 10 วินาที
 * [RULE] /api/health ตอบ 200 เสมอเมื่อเว็บเองยังทำงาน (degraded = true เมื่อส่วนหลังบ้านล่ม)
 *        Docker healthcheck บน Pi จึงไม่ถือว่าเว็บพังเพราะ PC ดับ / หน้า /quote ใช้แสดงแถบแจ้ง
 * [RULE] ไม่ส่งที่อยู่เครื่อง / ข้อความ error ดิบออกไป — บอกแค่ ok / ไม่ ok
 */
import { getDb } from './db.js';
import { storageDriver } from './storage.js';
import { aiServiceConfigured } from './ai-client.js';

export const MAINT_MESSAGE = 'ระบบคำนวณราคาและ AI กำลังอัปเดตชั่วคราว กรุณารอสักครู่';

// รหัส error ตอนต่อเครื่องอื่นไม่ได้ (Node) + ของ PostgreSQL (57P01 ปิดเครื่อง, 57P03 ยังไม่พร้อม, 08xxx สายหลุด)
const NET = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN', 'ENOTFOUND', 'EPIPE', '57P01', '57P02', '57P03']);
/** error นี้มาจาก "เครื่องหลังบ้านไม่ตอบ" (ไม่ใช่บั๊กของเรา) ไหม */
export function isServiceDown(e) {
  if (!e) return false;
  if (e.serviceDown) return true;
  if (NET.has(e.code) || /^08/.test(String(e.code || ''))) return true;
  return /timeout exceeded when trying to connect|Connection terminated|connect ECONNREFUSED|Client has encountered a connection error/i.test(String(e.message));
}

const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function ping(url, key) {
  const r = await fetch(url, { headers: key ? { 'X-Internal-API-Key': key } : {}, signal: AbortSignal.timeout(3000) });
  return r.ok;
}

let cache = null;
/** สถานะระบบทั้งหมด (จำไว้ 10 วินาที — หน้าเว็บหลายคนเปิดพร้อมกันไม่ยิงเครื่องหลังบ้านรัว ๆ) */
export function healthReport() {
  if (cache && Date.now() - cache.at < 10_000) return cache.p;
  const p = (async () => {
    const [database, ai, files] = await Promise.all([
      within(getDb().then(db => db.query('SELECT 1').then(() => db.kind)), 6000).then(kind => ({ ok: true, kind }), () => ({ ok: false })),
      aiServiceConfigured()
        ? ping(`${process.env.AI_SERVICE_URL.replace(/\/+$/, '')}/health`).then(ok => ({ ok }), () => ({ ok: false }))
        : Promise.resolve({ ok: true, configured: false }),
      storageDriver() === 'remote'
        ? ping(`${String(process.env.FILE_STORAGE_URL).replace(/\/+$/, '')}/health`).then(ok => ({ ok }), () => ({ ok: false }))
        : Promise.resolve({ ok: true, driver: storageDriver() }),
    ]);
    const degraded = !database.ok || !ai.ok || !files.ok;
    return { ok: true, degraded, message: degraded ? MAINT_MESSAGE : null, database, ai, files, checked_at: new Date().toISOString() };
  })();
  cache = { at: Date.now(), p };
  return p;
}
