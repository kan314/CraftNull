/**
 * @file server/showcase.js
 * @description ผลงานในหน้า "สำรวจผลงาน" (มาจากผู้ใช้จริงเท่านั้น)
 * @access Public (อ่าน) / Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) (จัดการผลงาน)
 * @dependencies server/sessions.js, server/http.js, server/showcase-lib.js, server/blobs.js, server/storage.js, server/media.js (รูปผลงาน)
 *               ตาราง: users, showcase_items, model_files, shops
 *
 * ทุกผลงานต้องมีเจ้าของ: showcase_items.user_id → users (ลบผู้ใช้ = ลบผลงาน)
 *                        showcase_items.shop_code → shops (ลบร้าน = ลบผลงาน)
 * หน้าเว็บสาธารณะใช้ ITEM_SQL ซึ่ง INNER JOIN users และ shops (ต้องเป็นร้านของเจ้าของผลงานคนนั้น)
 * และเอาเฉพาะ is_public = true ไม่มีข้อมูลตัวอย่างฝังในโค้ดอีกแล้ว
 *
 * เส้นทางของร้าน (ต้องล็อกอินเป็นผู้ขายที่มีร้าน — ใช้ร้านของตัวเองเท่านั้น):
 *   GET    /api/seller/works              ผลงานของร้านฉัน (รวมที่ซ่อนอยู่)
 *   POST   /api/seller/works              เพิ่มผลงาน { title, category, material_used, layer_height_mm, color_hex, is_public }
 *   PATCH  /api/seller/works/:id          แก้ชื่อ / เปิด-ปิดการเผยแพร่
 *   DELETE /api/seller/works/:id          ลบผลงาน (รูปถูกลบตาม)
 *   POST   /api/seller/works/:id/image    อัปโหลดรูปจริง (JPEG / PNG / WebP ส่งเป็นไฟล์ดิบ ไม่เกิน 5 MB)
 *   POST   /api/seller/works/:id/model?format=stl   ไฟล์โมเดล 3 มิติต้นฉบับ (ไฟล์ดิบ ไม่เกิน 50 MB) → model_files (Private Storage)
 *   POST   /api/seller/works/:id/mesh     เมชแสดงผล (CNM1) ที่หน้าเว็บแปลงจากไฟล์ต้นฉบับ ไว้ให้ลูกค้าหมุนดู
 *   GET    /api/seller/works/:id/model    เจ้าของร้านดาวน์โหลดไฟล์ต้นฉบับของตัวเอง (คนอื่นไม่มีทางโหลด)
 *   DELETE /api/seller/works/:id/model    เอาไฟล์ 3 มิติออก
 *
 * เส้นทางสาธารณะ:
 *   GET    /api/showcase/:id/mesh         เมชแสดงผลของผลงานที่เผยแพร่ (ไม่ใช่ไฟล์ต้นฉบับ ไม่มีชื่อไฟล์ ไม่มีปุ่มดาวน์โหลด)
 * ★ Zero Raw File Access: ไฟล์ต้นฉบับไม่มี URL สาธารณะ — model_file_url เป็นแค่ที่เก็บภายใน (private://...)
 */
import { requireUser } from './sessions.js';
import { HttpError, json, readBody, readJson, text } from './http.js';
import { resolveCategory } from './categories.js';
import { clientDraft, BGS, COLLAB_LIVE, ITEM_COLS, ITEM_FROM, itemOut, MAX_MESH, MAX_MODEL, MAX_PHOTO, MAX_WORKS, meshOk, MODEL_FORMATS, modelOk, num, SHAPES, sniff, WORK_MATERIALS } from './showcase-lib.js';
import { deleteBlobs, dropImages } from './blobs.js';
import { putBlob, readBlob } from './storage.js';
import { deleteMedia, mediaKeyOf, putMedia } from './media.js';

// ชื่อที่โมดูลอื่น import จากไฟล์นี้ — ย้ายไปไฟล์ย่อยแล้ว ส่งต่อไว้ให้ใช้ชื่อเดิมได้
export { ITEM_SQL, itemOut, MAX_MODEL, MODEL_FORMATS, modelOk, SHOP_COLS, shopOut, sniff } from './showcase-lib.js';

/* ข้อมูลร้านที่หน้าร้านสาธารณะแสดงได้: ที่อยู่เต็มจะซ่อนไว้ ยกเว้นร้านเลือกเปิดเผยเอง */

async function myShop(db, req) {
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน เปิดร้านก่อนจึงอัปโหลดผลงานได้');
  return user;
}

async function ownWork(db, user, id) {
  if (!Number.isInteger(id)) throw new HttpError(400, 'รหัสผลงานไม่ถูกต้อง');
  const { rows: [w] } = await db.query('SELECT showcase_id, image_id, image_path, is_customer_collab FROM showcase_items WHERE showcase_id = $1 AND user_id = $2 AND shop_code = $3', [id, user.id, user.shop_code]);
  if (!w) throw new HttpError(404, 'ไม่พบผลงานนี้ในร้านของคุณ');
  return w;
}

const mine = async (db, user, extra = '', params = []) => db.query(
  `SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE i.user_id = $1 AND i.shop_code = $2${extra} ORDER BY i.created_at DESC, i.showcase_id DESC`,
  [user.id, user.shop_code, ...params]).then(r => r.rows.map(x => ({ ...itemOut(x), client_draft: clientDraft(x) })));

export async function handleWorks(db, req, res, url, parts) {
  if (parts[0] !== 'seller' || parts[1] !== 'works') return false;
  const user = await myShop(db, req);
  const id = parts[2] !== undefined ? Number(parts[2]) : null;

  if (req.method === 'GET' && parts.length === 2) {
    json(res, 200, await mine(db, user));
    return true;
  }

  if (req.method === 'POST' && parts.length === 2) {
    const b = await readJson(req);
    const title = text(b.title, 120), category = await resolveCategory(db, text(b.category, 40)), material = text(b.material_used, 20);
    const layer = Number(b.layer_height_mm), color = text(b.color_hex, 7);
    if (title.length < 3) throw new HttpError(400, 'ตั้งชื่อผลงานอย่างน้อย 3 ตัวอักษร');
    if (!category) throw new HttpError(400, 'เลือกหมวดหมู่ (หรือเพิ่มหมวดใหม่ก่อน)');
    if (!WORK_MATERIALS.includes(material)) throw new HttpError(400, 'เลือกวัสดุ');
    if (!(layer >= 0.01 && layer <= 1)) throw new HttpError(400, 'ความละเอียดชั้นต้องอยู่ระหว่าง 0.01–1 มม.');
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new HttpError(400, 'เลือกสีของชิ้นงาน');
    const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM showcase_items WHERE shop_code = $1', [user.shop_code]);
    if (n >= MAX_WORKS) throw new HttpError(409, `ร้านหนึ่งโพสต์ผลงานได้ไม่เกิน ${MAX_WORKS} ชิ้น ลบชิ้นเก่าก่อน`);
    const { rows: [w] } = await db.query(
      `INSERT INTO showcase_items (user_id, shop_code, title, category, material_used, layer_height_mm, color_hex, shape, ratio, bg_hex, is_public, allow_external_print)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$9,$10,$11) RETURNING showcase_id`,
      [user.id, user.shop_code, title, category, material, layer, color.toUpperCase(), SHAPES[category] || 'box', BGS[n % BGS.length], b.is_public !== false, b.allow_external_print === true]);
    json(res, 201, (await mine(db, user, ' AND i.showcase_id = $3', [w.showcase_id]))[0]);
    return true;
  }

  if (req.method === 'PATCH' && parts.length === 3) {
    const own = await ownWork(db, user, id);
    const b = await readJson(req);
    // [RULE] งาน Collab: สิทธิ์ให้ร้านอื่นพิมพ์เป็นของลูกค้า (เลือกตอนยินยอม — server/collab.js) ร้านเปลี่ยนไม่ได้
    if (own.is_customer_collab && 'allow_external_print' in b) throw new HttpError(403, 'สิทธิ์ให้ร้านอื่นพิมพ์งานนี้ลูกค้าเป็นผู้กำหนด ร้านเปลี่ยนไม่ได้');
    const sets = [], params = [id];
    if (typeof b.is_public === 'boolean') {
      params.push(b.is_public); sets.push(`is_public = $${params.length}`);
      // [RULE] Collab: ซ่อน = HIDDEN / เปิดอีกครั้ง = PUBLISHED (ไม่มีวันหมดอายุ)
      sets.push(`showcase_status = CASE WHEN NOT is_customer_collab THEN showcase_status WHEN $${params.length} THEN 'PUBLISHED' ELSE 'HIDDEN' END`);
    }
    if (typeof b.allow_external_print === 'boolean') { params.push(b.allow_external_print); sets.push(`allow_external_print = $${params.length}`); }
    if (b.title !== undefined) {
      const title = text(b.title, 120);
      if (title.length < 3) throw new HttpError(400, 'ตั้งชื่อผลงานอย่างน้อย 3 ตัวอักษร');
      params.push(title); sets.push(`title = $${params.length}`);
    }
    if (!sets.length) throw new HttpError(400, 'ไม่มีอะไรให้แก้');
    await db.query(`UPDATE showcase_items SET ${sets.join(', ')} WHERE showcase_id = $1`, params);
    json(res, 200, (await mine(db, user, ' AND i.showcase_id = $3', [id]))[0]);
    return true;
  }

  if (req.method === 'DELETE' && parts.length === 3) {
    const w = await ownWork(db, user, id);
    let gone = [];
    await db.transaction(async tx => {
      // ไฟล์โมเดลถูกลบตาม (ON DELETE CASCADE) → เก็บ key ไว้ลบไฟล์จริงหลัง COMMIT
      const { rows: [mf] } = await tx.query('SELECT original_key, preview_key FROM model_files WHERE showcase_id = $1', [id]);
      await tx.query('DELETE FROM showcase_items WHERE showcase_id = $1', [id]);
      gone = [...(await dropImages(tx, [w.image_id])), mf?.original_key, mf?.preview_key];
    });
    await deleteBlobs(gone);
    await deleteMedia([mediaKeyOf(w.image_path)]);
    json(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && parts[3] === 'image' && parts.length === 4) {
    const w = await ownWork(db, user, id);
    const body = await readBody(req, MAX_PHOTO);
    const mime = sniff(body);
    if (!mime) throw new HttpError(415, 'รองรับเฉพาะรูป JPEG, PNG หรือ WebP');
    const width = Number(url.searchParams.get('width')) || null, height = Number(url.searchParams.get('height')) || null;
    // [PROCESS] เขียนรูปลงคลังไฟล์ public/portfolio ก่อน → DB เก็บแค่ URL → COMMIT แล้วค่อยลบรูปเก่า
    const saved = await putMedia('public/portfolio', body, mime);
    let gone = [];
    try {
      await db.transaction(async tx => {
        await tx.query('UPDATE showcase_items SET image_path = $1, image_id = NULL, ratio = COALESCE($2, ratio) WHERE showcase_id = $3',
          [saved.url, width && height ? Math.min(2, Math.max(.5, Math.round(height / width * 100) / 100)) : null, id]);
        gone = await dropImages(tx, [w.image_id]);
      });
    } catch (e) { await deleteMedia([saved.key]); throw e; }   // DB ไม่ผ่าน = ไม่ทิ้งไฟล์กำพร้า
    await deleteBlobs(gone);
    await deleteMedia([mediaKeyOf(w.image_path)]);
    json(res, 200, (await mine(db, user, ' AND i.showcase_id = $3', [id]))[0]);
    return true;
  }

  // ไฟล์โมเดลต้นฉบับ → Private Storage (ตาราง model_files) ไม่มี URL สาธารณะ
  if (req.method === 'POST' && parts[3] === 'model' && parts.length === 4) {
    await ownWork(db, user, id);
    const fmt = MODEL_FORMATS[String(url.searchParams.get('format') || '').toLowerCase()];
    if (!fmt) throw new HttpError(400, 'รองรับเฉพาะไฟล์ .STL .3MF .OBJ หรือ .STEP');
    const body = await readBody(req, MAX_MODEL);
    if (!modelOk(fmt, body)) throw new HttpError(415, `ไฟล์นี้ไม่ใช่ไฟล์ .${fmt.toUpperCase()} ที่ถูกต้อง`);
    const blob = await putBlob('works', body, fmt);   // ไฟล์ต้นฉบับ → ฐานข้อมูล / ดิสก์ / S3 ตาม STORAGE_DRIVER
    let gone = [];
    await db.transaction(async tx => {
      const { rows: [old] } = await tx.query('SELECT original_key, preview_key FROM model_files WHERE showcase_id = $1 FOR UPDATE', [id]);
      gone = [old?.original_key, old?.preview_key];
      await tx.query(`INSERT INTO model_files (showcase_id, format, original, original_key, byte_size) VALUES ($1,$2,$3,$5,$4)
        ON CONFLICT (showcase_id) DO UPDATE SET format = $2, original = $3, original_key = $5, byte_size = $4,
          preview = NULL, preview_key = NULL, preview_size = NULL, metrics = NULL, created_at = now()`,
        [id, fmt, blob.bytes, body.length, blob.key]);
      await tx.query('UPDATE showcase_items SET model_file_url = $2, model_file_format = $3 WHERE showcase_id = $1', [id, `private://model-files/${id}`, fmt]);
    });
    await deleteBlobs(gone);
    json(res, 200, (await mine(db, user, ' AND i.showcase_id = $3', [id]))[0]);
    return true;
  }

  // เมชแสดงผล (หน้าเว็บร้านแปลงจากไฟล์ต้นฉบับ) + ขนาด/ปริมาตรที่วัดได้ ส่งมาใน query string
  if (req.method === 'POST' && parts[3] === 'mesh' && parts.length === 4) {
    await ownWork(db, user, id);
    const body = await readBody(req, MAX_MESH);
    const m = meshOk(body);
    if (!m) throw new HttpError(415, 'ข้อมูลเมชไม่ถูกต้อง');
    const q = k => num(url.searchParams.get(k));
    const metrics = { dims: { x: q('x') ?? m.size[0], y: q('y') ?? m.size[2], z: q('z') ?? m.size[1] }, volume: q('volume'), area: q('area'), tris: m.ni / 3 };
    const { rows: [cur] } = await db.query('SELECT preview_key FROM model_files WHERE showcase_id = $1', [id]);
    if (!cur) throw new HttpError(409, 'อัปโหลดไฟล์โมเดลก่อน แล้วจึงส่งเมชแสดงผล');
    const blob = await putBlob('meshes', body, 'cnm');
    const { rowCount } = await db.query('UPDATE model_files SET preview = $2, preview_key = $5, preview_size = $3, metrics = $4 WHERE showcase_id = $1',
      [id, blob.bytes, body.length, metrics, blob.key]);
    if (!rowCount) { await deleteBlobs([blob.key]); throw new HttpError(409, 'อัปโหลดไฟล์โมเดลก่อน แล้วจึงส่งเมชแสดงผล'); }
    await deleteBlobs([cur.preview_key]);
    json(res, 200, (await mine(db, user, ' AND i.showcase_id = $3', [id]))[0]);
    return true;
  }

  // เจ้าของร้านเท่านั้นที่โหลดไฟล์ต้นฉบับของตัวเองคืนได้
  if (req.method === 'GET' && parts[3] === 'model' && parts.length === 4) {
    await ownWork(db, user, id);
    const { rows: [f] } = await db.query('SELECT format, original, original_key FROM model_files WHERE showcase_id = $1', [id]);
    if (!f) throw new HttpError(404, 'ผลงานนี้ไม่มีไฟล์ 3 มิติ');
    const bytes = await readBlob(f.original, f.original_key);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="work-${id}.${f.format}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Length', bytes.length);
    res.end(bytes);
    return true;
  }

  if (req.method === 'DELETE' && parts[3] === 'model' && parts.length === 4) {
    await ownWork(db, user, id);
    let gone = [];
    await db.transaction(async tx => {
      const { rows: [mf] } = await tx.query('DELETE FROM model_files WHERE showcase_id = $1 RETURNING original_key, preview_key', [id]);
      gone = [mf?.original_key, mf?.preview_key];
      await tx.query('UPDATE showcase_items SET model_file_url = NULL, model_file_format = NULL WHERE showcase_id = $1', [id]);
    });
    await deleteBlobs(gone);
    json(res, 200, (await mine(db, user, ' AND i.showcase_id = $3', [id]))[0]);
    return true;
  }

  return false;
}

/* เมชแสดงผลของผลงานที่เผยแพร่อยู่ — ไม่ใช่ไฟล์ต้นฉบับ (จุดถูกปัดเป็นตาราง 16 บิต ไม่มีชื่อไฟล์/หน่วย/ข้อมูล CAD) */
export async function handleMesh(db, req, res, parts) {
  if (req.method !== 'GET' || parts[0] !== 'showcase' || parts[2] !== 'mesh' || parts.length !== 3) return false;
  const id = Number(parts[1]);
  if (!Number.isInteger(id)) throw new HttpError(400, 'รหัสผลงานไม่ถูกต้อง');
  const { rows: [m] } = await db.query(`SELECT mf.preview, mf.preview_key FROM model_files mf
     JOIN showcase_items i ON i.showcase_id = mf.showcase_id AND i.is_public = true AND ${COLLAB_LIVE}
     JOIN shops s ON s.shop_code = i.shop_code AND s.user_id = i.user_id
    WHERE mf.showcase_id = $1 AND (mf.preview IS NOT NULL OR mf.preview_key IS NOT NULL)`, [id]);
  if (!m) throw new HttpError(404, 'ผลงานนี้ไม่มีโมเดล 3 มิติ');
  const bytes = await readBlob(m.preview, m.preview_key);
  res.setHeader('Content-Type', 'application/x-craftnull-mesh');
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', bytes.length);
  res.end(bytes);
  return true;
}

