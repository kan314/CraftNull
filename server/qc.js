/**
 * @file server/qc.js
 * @description AI ตรวจคุณภาพงานก่อนจัดส่ง (AI QC Gatekeeper) — บังคับทั้งร้าน pro และ amateur
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/http.js, server/sessions.js, server/showcase.js, server/blobs.js, server/qc-providers.js
 *               ตาราง: shops, order_qc_logs, orders, order_qc_photos, order_events, images
 *
 * POST /api/orders/:code/ai-qc   multipart/form-data
 *      front / angle45 / base  รูปชิ้นงาน 1–3 รูป (JPEG/PNG/WebP ไม่เกินรูปละ 5 MB) — มุมตรง / มุมเฉียง 45° / มุมฐานพิมพ์
 *      demo = 'PASSED' | 'FAILED'  (ใช้ได้เฉพาะโหมดสาธิต: เลือกผลที่ต้องการจำลอง)
 *      → { status, confidence, reason, checkedAt, provider, issues[], diagnostics, shop_tier, can_appeal, appeal_status }
 *      ร้านเจ้าของงานเท่านั้น / งานต้องอยู่สถานะ "กำลังพิมพ์" (printing_paid_50)
 *      รูปเก็บในตาราง images ผลเก็บใน order_qc_logs (ตรวจซ้ำได้ ใช้ผลล่าสุด)
 * ผู้วิเคราะห์ภาพ: ดู server/qc-providers.js
 * คำร้องโต้แย้งผล (ร้าน pro): ดู server/qc-appeal.js
 *
 * ด่านจัดส่ง: orders-status.js action 'ship' เรียก requireQcPassed()
 *   [RULE] ทุกร้าน (pro + amateur) ต้องมีผลล่าสุด = PASSED หรือ FAILED ที่แอดมินอนุมัติคำร้องแล้ว — ไม่งั้น 403
 */
import { HttpError, json, readBody, text } from './http.js';
import { requireUser } from './sessions.js';
import { sniff } from './showcase.js';
import { insertImage } from './blobs.js';
import { analyze } from './qc-providers.js';

const ANGLES = [['front', 'มุมตรง'], ['angle45', 'มุมเฉียง 45°'], ['base', 'มุมฐานพิมพ์']];
const MAX_PHOTO = 5 * 1024 * 1024;
export const QC_REQUIRED_MSG = 'ต้องผ่านการตรวจคุณภาพด้วย AI ก่อนจัดส่ง';
export const TIER_WEIGHT = { pro: 2.0, amateur: 1.0 };   // ต้องตรงกับ ai-service/qc_engine/dataset_writer.py

/* [RULE] ร้านทุกระดับต้องผ่าน AI QC ก่อนส่ง (pro + amateur) */
export const qcRequiredFor = tier => tier === 'pro' || tier === 'amateur' || process.env.FORCE_AI_QC === '1';

/* ใช้ใน transaction ของการกดส่งของ: ผลล่าสุดต้อง PASSED หรือคำร้องโต้แย้งได้รับอนุมัติ */
export async function requireQcPassed(tx, order) {
  const { rows: [s] } = await tx.query('SELECT quality_tier FROM shops WHERE shop_code = $1', [order.shop_code]);
  if (!qcRequiredFor(s?.quality_tier)) return;
  const { rows: [last] } = await tx.query(
    'SELECT status, appeal_status FROM order_qc_logs WHERE order_id = $1 ORDER BY checked_at DESC, id DESC LIMIT 1', [order.id]);
  if (last?.status === 'PASSED' || last?.appeal_status === 'APPROVED') return;
  throw new HttpError(403, last?.appeal_status === 'PENDING' ? 'คำร้องโต้แย้งผล AI กำลังรอแอดมินตรวจสอบ' : QC_REQUIRED_MSG);
}

/* อ่านรูปจาก multipart (ตรวจชนิดไฟล์จากไบต์จริง ไม่เชื่อนามสกุล) */
async function readPhotos(req) {
  const type = String(req.headers['content-type'] || '');
  if (!type.startsWith('multipart/form-data')) throw new HttpError(415, 'ส่งรูปแบบ multipart/form-data');
  const raw = await readBody(req, 3 * MAX_PHOTO + 512 * 1024);
  let form;
  try { form = await new Request('http://qc.local/', { method: 'POST', headers: { 'content-type': type }, body: raw }).formData(); }
  catch { throw new HttpError(400, 'อ่านไฟล์รูปไม่ได้ ลองเลือกรูปใหม่'); }
  const photos = [];
  for (const [angle, label] of ANGLES) {
    const f = form.get(angle);
    if (!f || typeof f === 'string') continue;
    if (f.size > MAX_PHOTO) throw new HttpError(413, `รูป${label}ใหญ่เกิน 5 MB`);
    const bytes = Buffer.from(await f.arrayBuffer());
    const mime = sniff(bytes);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new HttpError(415, `รูป${label}ต้องเป็นไฟล์ JPG, PNG หรือ WebP`);
    photos.push({ angle, label, bytes, mime });
  }
  if (!photos.length) throw new HttpError(400, 'อัปโหลดรูปชิ้นงานอย่างน้อย 1 รูป');
  return { photos, demo: form.get('demo') };
}

export async function handleQc(db, req, res, parts) {
  if (!(req.method === 'POST' && parts[0] === 'orders' && parts[2] === 'ai-qc' && parts.length === 3)) return false;
  const user = await requireUser(db, req);
  const { rows: [o] } = await db.query(
    `SELECT o.id, o.order_code, o.shop_code, o.status, o.preview_shape, o.material, o.dims, o.portfolio_id, s.quality_tier
       FROM orders o JOIN shops s ON s.shop_code = o.shop_code WHERE o.order_code = $1`, [text(parts[1], 30)]);
  if (!o || !user.shop_code || o.shop_code !== user.shop_code) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
  if (o.status !== 'printing_paid_50') throw new HttpError(409, 'ตรวจคุณภาพได้เฉพาะงานที่กำลังพิมพ์และยังไม่จัดส่ง');
  // [RULE] มีคำร้องค้างอยู่ → รอแอดมินก่อน (ตรวจใหม่ระหว่างนี้จะทำให้คำร้องไม่ตรงกับผลล่าสุด)
  const { rowCount: pending } = await db.query(`SELECT 1 FROM order_qc_logs WHERE order_id = $1 AND appeal_status = 'PENDING'`, [o.id]);
  if (pending) throw new HttpError(409, 'มีคำร้องโต้แย้งผล AI รอแอดมินตรวจสอบอยู่ (ภายใน 3 ชม.) รอผลก่อนตรวจใหม่');

  const shopTier = o.quality_tier === 'pro' ? 'pro' : 'amateur';
  const { photos, demo } = await readPhotos(req);
  const { result, keys } = await analyze(db, o, photos, { shopTier, demo });

  const log = await db.transaction(async tx => {
    const { rows: [l] } = await tx.query(
      `INSERT INTO order_qc_logs (order_id, shop_code, status, confidence, reason, provider, photo_count, checked_by, shop_tier, dataset_weight, diagnostics)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, checked_at`,
      [o.id, o.shop_code, result.status, result.confidence, result.reason, result.provider, photos.length, user.id,
        shopTier, TIER_WEIGHT[shopTier], result.diagnostics ? JSON.stringify({ ...result.diagnostics, issues_th: result.issues }) : null]);
    for (const [i, p] of photos.entries()) {
      const alt = `รูปตรวจคุณภาพ ${o.order_code} (${p.label})`;
      // เครื่องตรวจในเครื่องเก็บรูปลงดิสก์ไปแล้ว → ผูกแถว images กับ key เดิม (ไม่เขียนไฟล์ซ้ำ)
      const imgId = keys[i]
        ? (await tx.query('INSERT INTO images (mime_type, storage_key, byte_size, alt) VALUES ($1,$2,$3,$4) RETURNING id',
          [p.mime, keys[i], p.bytes.length, alt])).rows[0].id
        : await insertImage(tx, { mime: p.mime, buf: p.bytes, alt, prefix: 'qc' });
      await tx.query('INSERT INTO order_qc_photos (qc_log_id, image_id, angle) VALUES ($1,$2,$3)', [l.id, imgId, p.angle]);
    }
    // ลงไทม์ไลน์ของคำสั่งซื้อเฉพาะตอนผ่าน (ผลไม่ผ่านเป็นเรื่องภายในร้าน ร้านพิมพ์ใหม่ก่อนส่ง)
    if (result.status === 'PASSED') await tx.query('INSERT INTO order_events (order_id, status, title, note, actor_user_id) VALUES ($1,$2,$3,$4,$5)',
      [o.id, o.status, `ผ่านการตรวจคุณภาพด้วย AI (ความสมบูรณ์โครงสร้าง ${Number(result.confidence)}%)`, result.reason, user.id]);
    return l;
  });

  json(res, 200, { status: result.status, confidence: Number(result.confidence), reason: result.reason,
    checkedAt: log.checked_at, provider: result.provider, issues: result.issues || [], diagnostics: result.diagnostics,
    shop_tier: shopTier, appeal_status: 'NONE', can_appeal: shopTier === 'pro' && result.status === 'FAILED' });
  return true;
}
