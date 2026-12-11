/**
 * @file server/file-retention.js
 * @description ลบไฟล์ 3D ที่ลูกค้าแนบมากับคำสั่งซื้อ เมื่อปิดงานครบ FILE_RETENTION_DAYS วัน (ตามนโยบายคุ้มครองลิขสิทธิ์ไฟล์ 3D)
 * @access Internal (ตัวตั้งเวลาในโปรเซส) · GET/POST /api/cron/purge-files (ต้องส่ง CRON_SECRET)
 * @dependencies server/storage.js, server/orders-lib.js, server/order-expiration.js (assertCron)
 *               ตาราง: orders (files_purged_at), order_files, order_events
 *
 * [RULE] ไม่ได้ตั้ง FILE_RETENTION_DAYS (หรือ ≤ 0) = ปิด ไม่ลบอะไรเลย — ตั้งค่าให้ตรงกับ fileRetentionDays ใน src/lib/legal-config.js
 * [RULE] "ปิดงาน" = สถานะ completed_paid_100 หรือ cancelled นับจากเหตุการณ์ล่าสุดของคำสั่งซื้อ
 * [RULE] ลบเฉพาะไฟล์ของลูกค้า (order_files) — ไฟล์ผลงานของร้านเอง (model_files) ไม่แตะ
 * [RULE] ไม่ลบแถวคำสั่งซื้อ: ตั้ง files_purged_at + เพิ่มเหตุการณ์ในประวัติ แล้วจึงลบไฟล์ในที่เก็บหลังบันทึกสำเร็จ
 */
import { json } from './http.js';
import { deleteBlob } from './storage.js';
import { addEvent } from './orders-lib.js';
import { assertCron } from './order-expiration.js';

const SWEEP_MS = 60 * 60 * 1000;   // กวาดทุก 1 ชั่วโมง
const BATCH = 100;

/** จำนวนวันที่เก็บไฟล์ (null = ปิดระบบลบอัตโนมัติ) */
export const retentionDays = () => {
  const n = Number(process.env.FILE_RETENTION_DAYS);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/* [PROCESS] ลบไฟล์ของ 1 คำสั่งซื้อในธุรกรรมเดียว → { n จำนวนไฟล์, keys ที่ต้องลบในที่เก็บต่อ } */
async function purgeOrder(db, orderId, days) {
  return db.transaction(async tx => {
    const { rows: [o] } = await tx.query(
      `SELECT id, status FROM orders WHERE id = $1 AND files_purged_at IS NULL
          AND status IN ('completed_paid_100', 'cancelled') FOR UPDATE`, [orderId]);
    if (!o) return null;
    const { rows } = await tx.query('DELETE FROM order_files WHERE order_id = $1 RETURNING storage_key', [o.id]);
    await tx.query('UPDATE orders SET files_purged_at = now() WHERE id = $1', [o.id]);
    if (rows.length) await addEvent(tx, o.id, o.status, 'ลบไฟล์ 3D ตามนโยบายการเก็บไฟล์', `ครบ ${days} วันหลังปิดงาน • ${rows.length} ไฟล์`, null);
    return { n: rows.length, keys: rows.map(r => r.storage_key).filter(Boolean) };   // ไฟล์ที่เก็บในฐานข้อมูลไม่มี storage_key
  });
}

/** [PROCESS] กวาดคำสั่งซื้อที่ปิดงานครบกำหนด (แต่ละแถวมีธุรกรรมของตัวเอง) */
export async function purgeExpiredOrderFiles(db, { days = retentionDays(), limit = BATCH } = {}) {
  if (!days) return { enabled: false, orders: 0, files: 0, failed: 0 };
  const { rows } = await db.query(
    `SELECT o.id FROM orders o
      WHERE o.status IN ('completed_paid_100', 'cancelled') AND o.files_purged_at IS NULL
        AND EXISTS (SELECT 1 FROM order_files f WHERE f.order_id = o.id)
        AND COALESCE((SELECT max(e.created_at) FROM order_events e WHERE e.order_id = o.id), o.updated_at)
            <= now() - make_interval(days => $1)
      ORDER BY o.id LIMIT $2`, [days, limit]);
  let orders = 0, files = 0, failed = 0;
  for (const { id } of rows) {
    try {
      const done = await purgeOrder(db, id, days);
      if (!done) continue;
      orders++; files += done.n;
      for (const k of done.keys) await deleteBlob(k);   // ลบในที่เก็บหลังฐานข้อมูลบันทึกแล้ว (ล้มเหลว = แค่ log ไฟล์ค้าง)
    } catch (e) { failed++; console.error(`[file-retention] order ${id}:`, e.message); }
  }
  return { enabled: true, days, orders, files, failed };
}

/* ตัวตั้งเวลาในโปรเซส (ทำงานเฉพาะเมื่อตั้ง FILE_RETENTION_DAYS) */
let timer = null;
export function startFileRetentionSweep(getDb) {
  if (timer || !retentionDays()) return;
  let running = false;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const r = await purgeExpiredOrderFiles(await getDb());
      if (r.orders || r.failed) console.log(`[file-retention] ลบไฟล์ ${r.files} ไฟล์ จาก ${r.orders} คำสั่งซื้อ / พลาด ${r.failed}`);
    } catch (e) { console.error('[file-retention] sweep:', e.message); }
    finally { running = false; }
  }, SWEEP_MS);
  timer.unref?.();
}

/* GET/POST /api/cron/purge-files — ตัวตั้งเวลาภายนอก (ต้องส่ง CRON_SECRET) */
export async function handleFileRetention(db, req, res, parts) {
  if (parts[0] !== 'cron' || parts[1] !== 'purge-files' || parts.length !== 2 || !['GET', 'POST'].includes(req.method)) return false;
  assertCron(req);
  json(res, 200, { ok: true, ...(await purgeExpiredOrderFiles(db)) });
  return true;
}
