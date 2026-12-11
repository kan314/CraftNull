/**
 * @file server/orderFiles.js
 * @description ไฟล์ 3 มิติต้นฉบับของคำสั่งซื้อ (ให้ร้านโหลดไปสไลซ์เอง)
 * @access Private (User — ต้องล็อกอิน) — ผู้ซื้อหรือร้านของคำสั่งซื้อนั้น
 * @dependencies server/http.js, server/sessions.js, server/showcase.js, server/storage.js
 *               ตาราง: order_files, orders, model_files, order_download_logs
 *
 * POST /api/orders/:code/files?name=a.stl&format=stl   (ผู้ซื้อเจ้าของคำสั่งซื้อ / ไฟล์ดิบ ไม่เกิน 50 MB / ระหว่าง "รอชำระเงิน")
 *      หน้า /checkout อัปโหลดทันทีหลังสร้างคำสั่งซื้อ → ตาราง order_files (Private Storage ไม่มีลิงก์สาธารณะ)
 * GET  /api/orders/:code/download-model[?file=ID]
 *      ได้เฉพาะ "เจ้าของร้านที่รับคำสั่งซื้อนั้น" และคำสั่งซื้อชำระเงินแล้ว (พักเงิน / กำลังพิมพ์ / ส่งแล้ว / สำเร็จ)
 *      ไฟล์เดียว = ส่งไฟล์ต้นฉบับ / หลายไฟล์ = รวมเป็น .zip / ทุกครั้งบันทึก order_download_logs (ใคร ไฟล์ไหน IP เวลา)
 *      ออเดอร์จากผลงานของร้านเอง (file_access = source_shop) ใช้ไฟล์ในตาราง model_files ของผลงานนั้น
 *      ออเดอร์ที่ได้รับอนุญาตจากร้านอื่น (cloud_gcode) ไม่ให้ไฟล์ต้นฉบับ — ไฟล์เป็นลิขสิทธิ์ของร้านเจ้าของแบบ
 * ร้านอื่น ลูกค้า และคนทั่วไป ได้ 404 เหมือนไม่มีคำสั่งซื้อนี้ (ไม่บอกว่ามีอยู่จริง)
 */

import { zipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { HttpError, json, readBody, text } from './http.js';
import { currentUser } from './sessions.js';
import { MAX_MODEL, MODEL_FORMATS, modelOk } from './showcase.js';
import { deleteBlob, putBlob, readBlob } from './storage.js';

export const PAID = ['escrow_held', 'printing_paid_50', 'shipped', 'completed_paid_100'];
export const MAX_FILES = 10;

/* ชื่อไฟล์ที่ปลอดภัยสำหรับ Content-Disposition (ตัดพาธ/อักขระควบคุม) */
export const safeName =n => String(n || 'model').split(/[\\/]/).pop().replace(/[\x00-\x1f"]/g, '').slice(0, 120) || 'model';
const disposition = n => `attachment; filename="${safeName(n).replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(safeName(n))}`;

/* ไฟล์ที่ร้านโหลดได้ของแต่ละคำสั่งซื้อ (ใช้ในคิวงาน /dashboard) — ส่งแค่ชื่อ/ชนิด/ขนาด ไม่ส่งไบต์ไฟล์
   { 'ORD-…': [{ id, name, format, size }] } / ออเดอร์จากผลงานของร้านเอง ใช้ไฟล์ของผลงาน (id = null) */
export async function shopModelFiles(db, shopCode) {
  const { rows } = await db.query(
    `SELECT o.order_code, f.id, f.name, f.format, f.byte_size FROM order_files f JOIN orders o ON o.id = f.order_id
      WHERE o.shop_code = $1 AND o.file_access <> 'cloud_gcode'
     UNION ALL
     SELECT o.order_code, NULL, 'work-' || m.showcase_id || '.' || m.format, m.format, m.byte_size FROM orders o JOIN model_files m ON m.showcase_id = o.portfolio_id
      WHERE o.shop_code = $1 AND o.file_access = 'source_shop' AND NOT EXISTS (SELECT 1 FROM order_files f WHERE f.order_id = o.id)
     ORDER BY 1, 2`, [shopCode]);
  const out = {};
  for (const r of rows) (out[r.order_code] ||= []).push({ id: r.id, name: r.name, format: r.format, size: r.byte_size });
  return out;
}

export async function handleOrderFiles(db, req, res, parts) {
  if (parts[0] !== 'orders' || parts.length !== 3 || !['files', 'download-model'].includes(parts[2])) return false;
  const user = await currentUser(db, req);
  if (!user) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
  const url = new URL(req.url, 'http://x');
  const { rows: [o] } = await db.query(
    `SELECT id, order_code, buyer_id, shop_code, status, file_access, portfolio_id, is_test_order, created_at FROM orders WHERE order_code = $1`, [text(parts[1], 30)]);

  // ---------- ผู้ซื้ออัปโหลดไฟล์ของคำสั่งซื้อ ----------
  if (parts[2] === 'files' && req.method === 'POST') {
    if (!o || o.buyer_id !== user.id) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    // ออเดอร์ทดลองของผู้ดูแลข้ามการชำระเงิน (สถานะพักเงินทันที) จึงแนบไฟล์ได้ภายใน 30 นาทีหลังสร้าง
    const testOk = o.is_test_order && o.status === 'escrow_held' && Date.now() - new Date(o.created_at).getTime() < 30 * 60e3;
    if (o.status !== 'awaiting_payment' && !testOk) throw new HttpError(409, 'แนบไฟล์ได้เฉพาะก่อนชำระเงิน');
    const fmt = MODEL_FORMATS[String(url.searchParams.get('format') || '').toLowerCase()];
    if (!fmt) throw new HttpError(400, 'รองรับเฉพาะไฟล์ .STL .3MF .OBJ หรือ .STEP');
    const name = safeName(url.searchParams.get('name'));
    const body = await readBody(req, MAX_MODEL);
    if (!modelOk(fmt, body)) throw new HttpError(415, `ไฟล์นี้ไม่ใช่ไฟล์ .${fmt.toUpperCase()} ที่ถูกต้อง`);
    const blob = await putBlob('orders', body, fmt);
    let gone = [];
    const f = await db.transaction(async tx => {
      // อัปโหลดชื่อเดิมซ้ำ (เช่น กดลองใหม่) = แทนที่ไฟล์เดิม
      gone = (await tx.query('DELETE FROM order_files WHERE order_id = $1 AND name = $2 RETURNING storage_key', [o.id, name])).rows.map(r => r.storage_key);
      const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM order_files WHERE order_id = $1', [o.id]);
      if (n >= MAX_FILES) throw new HttpError(400, `แนบไฟล์ได้สูงสุด ${MAX_FILES} ไฟล์ต่อคำสั่งซื้อ`);
      const { rows: [r] } = await tx.query(
        'INSERT INTO order_files (order_id, name, format, original, storage_key, byte_size) VALUES ($1,$2,$3,$4,$6,$5) RETURNING id, name, format, byte_size',
        [o.id, name, fmt, blob.bytes, body.length, blob.key]);
      return r;
    }).catch(async e => { await deleteBlob(blob.key); throw e; });   // บันทึกไม่สำเร็จ → ลบไฟล์ที่เพิ่งเขียน
    for (const k of gone) await deleteBlob(k);
    json(res, 201, { id: f.id, name: f.name, format: f.format, size: f.byte_size });
    return true;
  }

  // ---------- ร้านที่รับงานดาวน์โหลดไฟล์ไปสไลซ์ ----------
  if (parts[2] === 'download-model' && req.method === 'GET') {
    if (!o || !user.shop_code || o.shop_code !== user.shop_code) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    if (!PAID.includes(o.status)) throw new HttpError(409, o.status === 'cancelled' ? 'คำสั่งซื้อนี้ถูกยกเลิกแล้ว' : 'ดาวน์โหลดไฟล์ได้หลังลูกค้าชำระเงินเรียบร้อยแล้ว');
    if (o.file_access === 'cloud_gcode') throw new HttpError(403, 'งานนี้ได้รับอนุญาตจากร้านเจ้าของแบบ ไฟล์ต้นฉบับเป็นลิขสิทธิ์ของร้านนั้น จึงดาวน์โหลดไม่ได้');
    const want = Number(url.searchParams.get('file')) || null;
    let { rows: files } = await db.query(
      `SELECT id, name, format, original, storage_key FROM order_files WHERE order_id = $1 ${want ? 'AND id = $2' : ''} ORDER BY id`, want ? [o.id, want] : [o.id]);
    let src = 'order';
    if (!files.length && !want && o.file_access === 'source_shop' && o.portfolio_id) {
      ({ rows: files } = await db.query(
        `SELECT NULL::int AS id, 'work-' || showcase_id || '.' || format AS name, format, original, original_key AS storage_key FROM model_files WHERE showcase_id = $1`, [o.portfolio_id]));
      src = 'portfolio';
    }
    if (!files.length && (await db.query('SELECT 1 FROM orders WHERE id = $1 AND files_purged_at IS NOT NULL', [o.id])).rowCount)
      throw new HttpError(410, 'ไฟล์ 3 มิติของงานนี้ถูกลบตามนโยบายการเก็บไฟล์แล้ว');   // server/file-retention.js
    if (!files.length) throw new HttpError(404, 'คำสั่งซื้อนี้ไม่มีไฟล์ 3 มิติแนบมา');
    for (const f of files) f.original = await readBlob(f.original, f.storage_key);   // ในฐานข้อมูล หรือดิสก์/S3

    let name, bytes;
    if (files.length === 1) { name = files[0].name; bytes = Buffer.from(files[0].original); }
    else {
      const used = new Set(), entries = {};
      for (const f of files) {
        let n = safeName(f.name), i = 2;
        while (used.has(n)) n = n.replace(/(\.\w+)?$/, m => `-${i++}${m}`);
        used.add(n); entries[n] = [new Uint8Array(f.original), { level: 0 }];
      }
      name = `${o.order_code}.zip`; bytes = Buffer.from(zipSync(entries));
    }
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
    await db.query(
      `INSERT INTO order_download_logs (order_id, user_id, shop_code, file_ids, file_name, source, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [o.id, user.id, user.shop_code, files.map(f => f.id).filter(Boolean), name, src, ip.slice(0, 64), String(req.headers['user-agent'] || '').slice(0, 300)]);
    res.statusCode = 200;
    res.setHeader('Content-Type', name.endsWith('.zip') ? 'application/zip' : 'application/octet-stream');
    res.setHeader('Content-Disposition', disposition(name));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', bytes.length);
    res.end(bytes);
    return true;
  }
  return false;
}
