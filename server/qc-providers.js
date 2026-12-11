/**
 * @file server/qc-providers.js
 * @description ผู้วิเคราะห์ภาพของ AI QC (เลือกตาม .env): เครื่องตรวจในเครื่อง /ai/qc/inspect → LLM /v1/qc → Vision เดิม → ผลจำลอง
 * @access Internal (server/qc.js เรียก)
 * @dependencies server/http.js, server/accounts.js, server/storage.js, server/ai-client.js
 *               ตาราง: order_files, model_files (หาไฟล์ 3D ต้นฉบับ)
 *
 * ผลทุกทางมีรูปแบบเดียวกัน: { status, confidence, reason, provider, issues[], diagnostics }
 *   diagnostics = { structural_match_score, required_threshold, defect_score, surface_integrity_score,
 *                   detected_issues[], image_quality{brightness_score,is_low_light,is_blurry}, remediation_th[] } | null
 *
 *   AI_SERVICE_URL + AI_QC_ENGINE=inspect → POST /ai/qc/inspect (YOLO + เทียบโมเดล 3D) ← แม่นสุด
 *        เก็บรูปลงที่เก็บไฟล์ก่อน (key qc/ปี/เดือน/uuid.ext) ส่งแค่ key รูป + key ไฟล์ 3D + shop_tier
 *        บริการ AI อ่านไฟล์จากดิสก์เดียวกัน (QC_FILES_DIR) — ต้องใช้ STORAGE_DRIVER ที่ไม่ใช่ db
 *   AI_SERVICE_URL ตั้งไว้ → POST /v1/qc (LLM ดูรูป) — ไม่มีตัวเลขวินิจฉัยละเอียด
 *        [RULE] PII-sanitization boundary: ส่งแค่ shop_id, เลขงาน, รูปทรง/วัสดุ/ขนาด และรูปชิ้นงาน
 *   VISION_QC_URL ตั้งไว้  → (ทางเดิม) multipart ไปบริการ Vision AI
 *   ไม่ได้ตั้ง + เครื่องนักพัฒนา (demoAllowed) → ผลจำลอง provider = 'demo' (มีตัวเลขวินิจฉัยตัวอย่าง ไว้ทดสอบหน้าจอ)
 *   ไม่ได้ตั้ง + production → 503 (ไม่ปล่อยผ่านโดยไม่ได้ตรวจจริง)
 */
import { HttpError, text } from './http.js';
import { demoAllowed } from './accounts.js';
import { deleteBlob, putBlob } from './storage.js';
import { aiServiceConfigured, callAiService } from './ai-client.js';

const VISION_TIMEOUT_MS = 30_000;
const ENGINE_TIMEOUT_MS = 180_000;   // ครั้งแรกบริการ AI ต้องโหลดโมเดลขึ้น GPU — ช้ากว่าปกติ
const useEngine = () => aiServiceConfigured() && process.env.AI_QC_ENGINE === 'inspect';

const DEMO = {
  PASSED: { confidence: 96, reason: 'รูปทรงตรงตามแบบ 3D ต้นฉบับ ไม่พบเส้นพลาสติกพันกันหรือฐานบิดงอ พร้อมสำหรับการแพ็กจัดส่ง',
    diagnostics: { structural_match_score: 96, required_threshold: 78, defect_score: 4, surface_integrity_score: 96, detected_issues: [],
      image_quality: { brightness_score: 72, is_low_light: false, is_blurry: false }, remediation_th: [] } },
  FAILED: { confidence: 41, reason: 'ตรวจพบการบิดงอที่มุมฐานพิมพ์ (Warping) และเส้นพลาสติกไม่เรียบติดกันบริเวณส่วนบน',
    diagnostics: { structural_match_score: 41, required_threshold: 78, defect_score: 83, surface_integrity_score: 17,
      detected_issues: [{ class: 'warping', confidence: 0.83, view_index: 2 }],
      image_quality: { brightness_score: 28, is_low_light: true, is_blurry: false },
      remediation_th: [
        'แสงสว่างไม่เพียงพอหรือภาพเบลอ กรุณาเปิดไฟเพิ่มและถ่ายใหม่ให้เห็นขอบชิ้นงานชัดเจน',
        'รูปทรง/สัดส่วนไม่ตรงตามแบบ 3D (ได้ 41% / เกณฑ์ 78%) กรุณาจัดมุมกล้องให้ตรงกับเส้นโครงร่างอ้างอิง หรือตรวจสอบว่าชิ้นงานพิมพ์ครบทุกส่วน',
        'ไม่ได้มาตรฐานผิวงาน ตรวจพบ ชิ้นงานบิดงอ (Warping) — แนะนำให้ทำความสะอาดฐานพิมพ์ ปรับอุณหภูมิ/Support และพิมพ์ใหม่'] } },
};

/* ตรวจรูปแบบคำตอบจาก AI — ผิดรูปแบบ = 502 (ไม่ปล่อยผ่านเด็ดขาด) */
export function qcResult(out, ok) {
  const status = String(out?.status || '').toUpperCase();
  const confidence = Number(out?.confidence);
  if (!ok || !['PASSED', 'FAILED'].includes(status) || !Number.isFinite(confidence)) {
    throw new HttpError(502, 'ระบบ AI ตรวจคุณภาพตอบกลับผิดรูปแบบ ลองใหม่อีกครั้ง');
  }
  return { status, confidence: Math.max(0, Math.min(100, confidence)), reason: text(out.reason, 500), provider: 'vision', issues: [], diagnostics: null };
}

const num = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Math.round(Number(v)))) : null);
const strs = (a, n, len) => (Array.isArray(a) ? a : []).slice(0, n).map(s => text(s, len)).filter(Boolean);

/* [RULE] คัดเฉพาะช่องที่รู้จักจากคำตอบบริการ AI ก่อนเก็บลงฐานข้อมูล/ส่งให้หน้าเว็บ (ไม่ส่งต่อทั้งก้อน) */
export function pickDiagnostics(out) {
  const iq = out?.image_quality || {};
  return {
    structural_match_score: num(out?.structural_match_score), required_threshold: num(out?.required_threshold),
    defect_score: num(out?.defect_score), surface_integrity_score: num(out?.surface_integrity_score),
    detected_issues: (Array.isArray(out?.detected_issues) ? out.detected_issues : []).slice(0, 10)
      .filter(d => ['spaghetti', 'warping', 'layer_shift'].includes(d?.class))
      .map(d => ({ class: d.class, confidence: Number(d.confidence) || 0, view_index: Number(d.view_index) || 0 })),
    image_quality: { brightness_score: num(iq.brightness_score), is_low_light: !!iq.is_low_light, is_blurry: !!iq.is_blurry },
    remediation_th: strs(out?.remediation_th, 6, 400),
  };
}

/* [PROCESS] เครื่องตรวจในเครื่อง: หาไฟล์ 3D ต้นฉบับ → เก็บรูปลงดิสก์ → ส่ง key ไป /ai/qc/inspect → แปลงผล
   คืน { result, keys } (keys = รูปที่เก็บแล้ว ให้ผูกกับ order_qc_photos) / พังกลางทาง = ลบรูปที่เพิ่งเก็บทิ้ง */
async function askEngine(db, order, photos, shopTier) {
  const { rows: [m] } = await db.query(
    `SELECT storage_key FROM order_files WHERE order_id = $1 AND format IN ('stl', '3mf', 'obj') AND storage_key IS NOT NULL
     UNION ALL
     SELECT original_key FROM model_files WHERE showcase_id = $2 AND format IN ('stl', '3mf', 'obj') AND original_key IS NOT NULL
     LIMIT 1`, [order.id, order.portfolio_id]);
  if (!m) throw new HttpError(409, 'ไม่พบไฟล์ 3D ต้นฉบับ (.stl/.3mf/.obj) บนที่เก็บไฟล์ ใช้ AI เทียบโครงสร้างไม่ได้');
  const keys = [];
  try {
    for (const p of photos) {
      const { key } = await putBlob('qc', p.bytes, p.mime);
      if (!key) throw new HttpError(503, 'AI_QC_ENGINE=inspect ต้องเก็บไฟล์บนดิสก์ (STORAGE_DRIVER ที่ไม่ใช่ db)');
      keys.push(key);
    }
    let out;
    try {
      out = await callAiService('/ai/qc/inspect',
        { shop_id: order.shop_code, order_id: order.id, model_file_path: m.storage_key, photo_paths: keys, shop_tier: shopTier },
        { timeoutMs: ENGINE_TIMEOUT_MS });
    } catch (e) {
      console.error('[qc] engine', e.message);
      throw new HttpError(502, e.status === 503 ? 'เครื่องตรวจ AI ยังไม่พร้อม (โมเดล/ไฟล์ยังไม่ครบ) ติดต่อทีม CraftNull' : 'ติดต่อระบบ AI ตรวจคุณภาพไม่ได้ ลองใหม่อีกครั้ง');
    }
    const result = qcResult({ status: out.status, confidence: out.log?.confidence, reason: out.summary_th }, true);
    result.issues = strs(out.issues_th, 10, 300);
    result.diagnostics = pickDiagnostics(out);
    return { result, keys };
  } catch (e) {
    await Promise.all(keys.map(k => deleteBlob(k).catch(() => {})));
    throw e;
  }
}

/* LLM ดูรูป (บริการ AI /v1/qc) — JSON + รูป base64 */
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

/* ทางเดิม: ส่งรูปต่อให้บริการ Vision AI (multipart) */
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

/* [PROCESS] เลือกผู้วิเคราะห์ตาม .env → { result, keys } */
export async function analyze(db, order, photos, { shopTier, demo }) {
  if (useEngine()) return askEngine(db, order, photos, shopTier);
  if (aiServiceConfigured()) return { result: await askAiService(order, photos), keys: [] };
  if (process.env.VISION_QC_URL) return { result: await askVision(process.env.VISION_QC_URL, order, photos), keys: [] };
  if (demoAllowed()) {
    const want = String(demo || '').toUpperCase() === 'FAILED' ? 'FAILED' : 'PASSED';
    const d = DEMO[want];
    return { result: { status: want, confidence: d.confidence, reason: d.reason, provider: 'demo', issues: [], diagnostics: d.diagnostics }, keys: [] };
  }
  throw new HttpError(503, 'ระบบ AI ตรวจคุณภาพยังไม่พร้อมใช้งาน ติดต่อทีม CraftNull');
}
