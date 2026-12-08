/**
 * @file server/cartFiles.js
 * @description ไฟล์ 3D ของงานพิมพ์ที่ "ใส่ตะกร้าไว้ก่อน" (ลูกค้าที่ล็อกอิน)
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies server/http.js, server/orderFiles.js, server/sessions.js, server/showcase.js, server/storage.js
 *               ตาราง: cart_files, order_files
 *
 * หน้า /quote กด "ใส่ตะกร้าไว้ก่อน":
 *   ล็อกอินแล้ว → อัปโหลดไฟล์ขึ้นมาเก็บที่ตาราง cart_files ทันที (ได้ token ไว้ในรายการตะกร้า)
 *   ยังไม่ล็อกอิน → เก็บไฟล์ใน IndexedDB ของเบราว์เซอร์ (src/lib/files.js CartFileStore) ไม่ผ่านที่นี่
 * กด "แก้ไขสเปก" → GET ไฟล์กลับไปเปิดในหน้า /quote
 * สั่งซื้อแล้ว → attachCartFiles คัดลอกเข้า order_files ของคำสั่งซื้อนั้น แล้วลบออกจากตะกร้า
 *
 *   POST   /api/cart-files?name=a.stl&format=stl   ไฟล์ดิบ ไม่เกิน 50 MB → { token, name, format, size }
 *   GET    /api/cart-files/:token                   ไฟล์ (เฉพาะเจ้าของ)
 *   DELETE /api/cart-files/:token                   ลบ (เอาออกจากตะกร้า)
 */
import { randomBytes } from 'node:crypto';
import { HttpError, json, readBody, text } from './http.js';
import { MAX_FILES, safeName } from './orderFiles.js';
import { requireUser } from './sessions.js';
import { MAX_MODEL, MODEL_FORMATS, modelOk } from './showcase.js';
import { deleteBlob, putBlob, readBlob } from './storage.js';

const MAX_PER_USER = 60;   // ไฟล์ค้างในตะกร้าได้ไม่เกินนี้ต่อบัญชี

/* คัดลอกไฟล์จากตะกร้าเข้าคำสั่งซื้อ (ใน transaction เดียวกับการสร้างคำสั่งซื้อ) — คืนจำนวนไฟล์ที่แนบ */
export async function attachCartFiles(tx, userId, orderId, tokens) {
  const list = [...new Set((Array.isArray(tokens) ? tokens : []).map(t => text(t, 64)).filter(Boolean))].slice(0, MAX_FILES);
  if (!list.length) return 0;
  const { rows } = await tx.query('SELECT id FROM cart_files WHERE user_id = $1 AND token = ANY($2::text[])', [userId, list]);
  if (rows.length !== list.length) throw new HttpError(409, 'ไฟล์งานในตะกร้าหายไปบางไฟล์ กด "แก้ไขสเปก" แล้วใส่ไฟล์ใหม่อีกครั้ง');
  await tx.query(
    // [RULE] ไฟล์นอกฐานข้อมูลใช้ key เดิมร่วมกัน (ไม่คัดลอกไฟล์ซ้ำ) — จึงห้ามลบไฟล์จริงตอนลบแถวตะกร้าตรงนี้
    `INSERT INTO order_files (order_id, name, format, original, storage_key, byte_size)
     SELECT $1, name, format, original, storage_key, byte_size FROM cart_files WHERE user_id = $2 AND token = ANY($3::text[]) ORDER BY id`, [orderId, userId, list]);
  await tx.query('DELETE FROM cart_files WHERE user_id = $1 AND token = ANY($2::text[])', [userId, list]);
  return list.length;
}

export async function handleCartFiles(db, req, res, parts) {
  if (parts[0] !== 'cart-files' || parts.length > 2) return false;
  const user = await requireUser(db, req);

  if (req.method === 'POST' && parts.length === 1) {
    const url = new URL(req.url, 'http://x');
    const fmt = MODEL_FORMATS[String(url.searchParams.get('format') || '').toLowerCase()];
    if (!fmt) throw new HttpError(400, 'รองรับเฉพาะไฟล์ .STL .3MF .OBJ หรือ .STEP');
    const name = safeName(url.searchParams.get('name'));
    const body = await readBody(req, MAX_MODEL);
    if (!modelOk(fmt, body)) throw new HttpError(415, `ไฟล์นี้ไม่ใช่ไฟล์ .${fmt.toUpperCase()} ที่ถูกต้อง`);
    const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM cart_files WHERE user_id = $1', [user.id]);
    if (n >= MAX_PER_USER) throw new HttpError(400, `ไฟล์ในตะกร้าเต็มแล้ว (สูงสุด ${MAX_PER_USER} ไฟล์) ลบงานเก่าในตะกร้าก่อน`);
    const token = randomBytes(18).toString('base64url');
    const blob = await putBlob('cart', body, fmt);
    await db.query('INSERT INTO cart_files (user_id, token, name, format, original, storage_key, byte_size) VALUES ($1,$2,$3,$4,$5,$7,$6)',
      [user.id, token, name, fmt, blob.bytes, body.length, blob.key]);
    json(res, 201, { token, name, format: fmt, size: body.length });
    return true;
  }

  const token = text(parts[1], 64);
  if (req.method === 'GET' && token) {
    const { rows: [f] } = await db.query('SELECT name, format, original, storage_key FROM cart_files WHERE user_id = $1 AND token = $2', [user.id, token]);
    if (!f) throw new HttpError(404, 'ไม่พบไฟล์นี้ในตะกร้า');
    const bytes = await readBlob(f.original, f.storage_key);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'private, no-store',
      'X-File-Name': encodeURIComponent(f.name) });
    res.end(bytes);
    return true;
  }
  if (req.method === 'DELETE' && token) {
    const { rows: [gone] } = await db.query('DELETE FROM cart_files WHERE user_id = $1 AND token = $2 RETURNING storage_key', [user.id, token]);
    await deleteBlob(gone?.storage_key);   // แถวตะกร้าที่ยังไม่ได้สั่งซื้อ = ไม่มีใครใช้ไฟล์นี้แล้ว
    json(res, 200, { ok: true });
    return true;
  }
  throw new HttpError(405, 'ไม่รองรับคำขอนี้');
}
