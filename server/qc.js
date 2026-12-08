/**
 * @file server/qc.js
 * @description AI ตรวจคุณภาพงานก่อนจัดส่ง (AI QC Gatekeeper)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) / Private (User — ต้องล็อกอิน) (ผู้ซื้อดูผล QC)
 * @dependencies server/http.js, server/sessions.js, server/showcase.js, server/accounts.js, server/blobs.js
 *               ตาราง: shops, order_qc_logs, orders, order_qc_photos, order_events
 *
 * POST /api/orders/:code/ai-qc   multipart/form-data
 *      front / angle45 / base  รูปชิ้นงาน 1–3 รูป (JPEG/PNG/WebP ไม่เกินรูปละ 5 MB) — มุมตรง / มุมเฉียง 45° / มุมฐานพิมพ์
 *      demo = 'PASSED' | 'FAILED'  (ใช้ได้เฉพาะโหมดสาธิต: เลือกผลที่ต้องการจำลอง)
 *      → { status: 'PASSED'|'FAILED', confidence, reason, checkedAt, provider }
 *      ร้านเจ้าของงานเท่านั้น / งานต้องอยู่สถานะ "กำลังพิมพ์" (printing_paid_50)
 *      รูปเก็บในตาราง images ผลเก็บใน order_qc_logs (ตรวจซ้ำได้ ใช้ผลล่าสุด)
 *
 * ผู้วิเคราะห์ภาพ:
 *   AI_SERVICE_URL ตั้งไว้ → ส่ง JSON ไปที่บริการ AI (Sector 3) /v1/qc พร้อม X-Internal-API-Key  ← ทางหลัก
 *                            [RULE] PII-sanitization boundary: ส่งแค่ shop_id, เลขงาน, รูปทรง/วัสดุ/ขนาด และรูปชิ้นงาน
 *                            (ไม่มีชื่อ/ที่อยู่/เบอร์ลูกค้า และไม่มีชื่อไฟล์ของลูกค้า) — provider = 'vision'
 *   VISION_QC_URL ตั้งไว้  → (ทางเดิม) ส่งรูปต่อไปยังบริการ Vision AI แบบ multipart
 *                            บริการต้องตอบ JSON { status: 'PASSED'|'FAILED', confidence: 0–100, reason }
 *                            VISION_QC_TOKEN (ถ้ามี) ส่งเป็น Authorization: Bearer
 *   ไม่ได้ตั้ง + เครื่องนักพัฒนา (demoAllowed) → ผลจำลอง provider = 'demo'
 *   ไม่ได้ตั้ง + production → 503 (ไม่ปล่อยผ่านโดยไม่ได้ตรวจจริง)
 *
 * ด่านจัดส่ง: orders.js action 'ship' เรียก requireQcPassed() — ร้านระดับ amateur ต้องมีผลล่าสุด = PASSED
 */

import { HttpError, json, readBody, text } from './http.js';
import { requireUser } from './sessions.js';
import { sniff } from './showcase.js';
import { demoAllowed } from './accounts.js';
import { insertImage } from './blobs.js';
import { aiServiceConfigured, callAiService } from './ai-client.js';

const ANGLES = [['front', 'มุมตรง'], ['angle45', 'มุมเฉียง 45°'], ['base', 'มุมฐานพิมพ์']];
const MAX_PHOTO = 5 * 1024 * 1024;
const VISION_TIMEOUT_MS = 30_000;
export const QC_REQUIRED_MSG = 'ต้องผ่านการตรวจคุณภาพด้วย AI ก่อนจัดส่ง';

const DEMO = {
  PASSED: { confidence: 96, reason: 'รูปทรงตรงตามแบบ 3D ต้นฉบับ ไม่พบเส้นพลาสติกพันกันหรือฐานบิดงอ พร้อมสำหรับการแพ็กจัดส่ง' },
  FAILED: { confidence: 41, reason: 'ตรวจพบการบิดงอที่มุมฐานพิมพ์ (Warping) และเส้นพลาสติกไม่เรียบติดกันบริเวณส่วนบน' },
};

/* ร้านระดับไหนต้องผ่าน AI QC ก่อนส่ง */
export const qcRequiredFor = tier => tier === 'amateur';

/* ใช้ใน transaction ของการกดส่งของ: ร้าน amateur ต้องมีผลตรวจล่าสุด = PASSED */
export async function requireQcPassed(tx, order) {
  const { rows: [s] } = await tx.query('SELECT quality_tier FROM shops WHERE shop_code = $1', [order.shop_code]);
  if (!qcRequiredFor(s?.quality_tier)) return;
  const { rows: [last] } = await tx.query(
    'SELECT status FROM order_qc_logs WHERE order_id = $1 ORDER BY checked_at DESC, id DESC LIMIT 1', [order.id]);
  if (last?.status !== 'PASSED') throw new HttpError(409, QC_REQUIRED_MSG);
}

/* ตรวจรูปแบบคำตอบจาก AI — ผิดรูปแบบ = 502 (ไม่ปล่อยผ่านเด็ดขาด) */
function qcResult(out, ok) {
  const status = String(out?.status || '').toUpperCase();
  const confidence = Number(out?.confidence);
  if (!ok || !['PASSED', 'FAILED'].includes(status) || !Number.isFinite(confidence)) {
    throw new HttpError(502, 'ระบบ AI ตรวจคุณภาพตอบกลับผิดรูปแบบ ลองใหม่อีกครั้ง');
  }
  return { status, confidence: Math.max(0, Math.min(100, confidence)), reason: text(out.reason, 500), provider: 'vision' };
}

/* ทางหลัก: บริการ AI (Sector 3) — JSON + รูป base64 */
async function askAiService(order, photos) {
  let out;
  try {
    out = await callAiService('/v1/qc', {
      shop_id: order.shop_code, order_id: order.order_code,
      shape: order.preview_shape || '', material: order.material || '', dims: order.dims || '',
      images: photos.map(p => ({ angle: p.angle, mime: p.mime, data_b64: p.bytes.toString('base64') })),
    }, { timeoutMs: VISION_TIMEOUT_MS * 2 });
  } catch (e) {
    console.error('[qc] ai service', e.message);
    throw new HttpError(502, 'ติดต่อระบบ AI ตรวจคุณภาพไม่ได้ ลองใหม่อีกครั้ง');
  }
  return qcResult(out, true);
}

/* ทางเดิม: ส่งรูปต่อให้บริการ Vision AI (multipart) แล้วตรวจรูปแบบคำตอบ */
async function askVision(url, order, photos) {
  const fd = new FormData();
  fd.set('order_id', order.order_code);
  fd.set('shape', order.preview_shape || '');
  fd.set('material', order.material || '');
  fd.set('dims', order.dims || '');
  for (const p of photos) fd.append('images', new Blob([p.bytes], { type: p.mime }), `${p.angle}.${p.mime.split('/')[1]}`);
  const headers = process.env.VISION_QC_TOKEN ? { authorization: `Bearer ${process.env.VISION_QC_TOKEN}` } : {};
  let r;
  try {
    r = await fetch(url, { method: 'POST', body: fd, headers, signal: AbortSignal.timeout(VISION_TIMEOUT_MS) });
  } catch {
    throw new HttpError(502, 'ติดต่อระบบ AI ตรวจคุณภาพไม่ได้ ลองใหม่อีกครั้ง');
  }
  return qcResult(await r.json().catch(() => null), r.ok);
}

export async function handleQc(db, req, res, parts) {
  if (!(req.method === 'POST' && parts[0] === 'orders' && parts[2] === 'ai-qc' && parts.length === 3)) return false;
  const user = await requireUser(db, req);
  const { rows: [o] } = await db.query(
    'SELECT id, order_code, shop_code, status, preview_shape, material, dims FROM orders WHERE order_code = $1', [text(parts[1], 30)]);
  if (!o || !user.shop_code || o.shop_code !== user.shop_code) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
  if (o.status !== 'printing_paid_50') throw new HttpError(409, 'ตรวจคุณภาพได้เฉพาะงานที่กำลังพิมพ์และยังไม่จัดส่ง');

  // อ่าน multipart ด้วยตัวแยกของ Node (Request.formData) — รวมทุกไฟล์ไม่เกิน ~16 MB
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

  let result;
  if (aiServiceConfigured()) result = await askAiService(o, photos);
  else if (process.env.VISION_QC_URL) result = await askVision(process.env.VISION_QC_URL, o, photos);
  else if (demoAllowed()) {
    const want = String(form.get('demo') || '').toUpperCase() === 'FAILED' ? 'FAILED' : 'PASSED';
    result = { status: want, ...DEMO[want], provider: 'demo' };
  } else throw new HttpError(503, 'ระบบ AI ตรวจคุณภาพยังไม่พร้อมใช้งาน ติดต่อทีม CraftNull');

  const log = await db.transaction(async tx => {
    const { rows: [l] } = await tx.query(
      `INSERT INTO order_qc_logs (order_id, shop_code, status, confidence, reason, provider, photo_count, checked_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, checked_at`,
      [o.id, o.shop_code, result.status, result.confidence, result.reason, result.provider, photos.length, user.id]);
    for (const p of photos) {
      const imgId = await insertImage(tx, { mime: p.mime, buf: p.bytes, alt: `รูปตรวจคุณภาพ ${o.order_code} (${p.label})`, prefix: 'qc' });
      await tx.query('INSERT INTO order_qc_photos (qc_log_id, image_id, angle) VALUES ($1,$2,$3)', [l.id, imgId, p.angle]);
    }
    // ลงไทม์ไลน์ของคำสั่งซื้อเฉพาะตอนผ่าน (ผลไม่ผ่านเป็นเรื่องภายในร้าน ร้านพิมพ์ใหม่ก่อนส่ง)
    if (result.status === 'PASSED') await tx.query('INSERT INTO order_events (order_id, status, title, note, actor_user_id) VALUES ($1,$2,$3,$4,$5)',
      [o.id, o.status, `ผ่านการตรวจคุณภาพด้วย AI (ความสมบูรณ์โครงสร้าง ${Number(result.confidence)}%)`, result.reason, user.id]);
    return l;
  });

  json(res, 200, { status: result.status, confidence: Number(result.confidence), reason: result.reason,
    checkedAt: log.checked_at, provider: result.provider });
  return true;
}
