/**
 * @file server/design-match.js
 * @description รับบรีฟงานออกแบบ / สแกน → บันทึก design_requests → AI สรุปงาน → จับคู่ดีไซเนอร์ 3 อันดับ
 * @access Public (ไม่ต้องล็อกอิน — จำกัดจำนวนครั้งต่อ IP)
 * @dependencies server/design-classify.js, server/designers-lib.js, server/ai-client.js (POST /v1/design-brief ใน ai-service), server/media.js, server/showcase-lib.js (sniff),
 *               server/sessions.js, server/http.js, server/pricingBaseline.js, src/lib/designers.js, src/lib/thai.js · ตาราง: design_requests
 *
 * [RULE] รูปอ้างอิงของลูกค้าเก็บใน private/briefs — ไม่มีลิงก์สาธารณะ เก็บแค่ key ใน reference_image_urls
 * [RULE] ข้อความที่ส่งให้ AI ตัดอีเมล / เบอร์โทร / LINE ID ออกก่อน และไม่ส่งข้อมูลบัญชีผู้ใช้
 * [RULE] serviceCategory "AUTO" → AI (หรือคำสำคัญ) เลือกประเภทให้ · ส่ง request_id กลับมา = ลูกค้าเปลี่ยนประเภทเอง จัดอันดับใหม่โดยไม่เรียก AI ซ้ำ
 * [RULE] AI ล่มหรือยังไม่ได้ตั้งค่า → ใช้สรุปจากกติกา (source: 'rules') ลูกค้ายังได้รายชื่อดีไซเนอร์ตามปกติ
 */
import { HttpError, json, readJson, text } from './http.js';
import { currentUser } from './sessions.js';
import { aiServiceConfigured, callAiService } from './ai-client.js';
import { deleteMedia, putMedia } from './media.js';
import { sniff } from './showcase-lib.js';
import { hourlyLimit } from './rate-limit.js';
import { classifyBrief } from './design-classify.js';
import { activeDesigners, rankDesigners } from './designers-lib.js';
import { CATEGORIES, MAX_PHOTOS, PROMPT_MAX } from '../src/lib/designers.js';
import { MATERIAL_KEYS } from './pricingBaseline.js';
import { provinceByName } from '../src/lib/thai.js';

const MAX_IMAGE = 2 * 1024 * 1024;                 // ต่อรูป (หน้าเว็บย่อรูปให้ก่อนส่งแล้ว)
const MAX_JSON = MAX_PHOTOS * 3 * 1024 * 1024;     // base64 ใหญ่กว่าไฟล์จริงราว 1/3
const AI_TIMEOUT_MS = 25_000;

// [RULE] จำกัดจำนวนครั้งต่อ IP กันสแปมและค่าใช้จ่าย AI
const takeTurn = hourlyLimit(10, 'ส่งบรีฟบ่อยเกินไป ลองใหม่อีกครั้งใน 1 ชั่วโมง');
const takeSwitch = hourlyLimit(120, 'เปลี่ยนประเภทงานบ่อยเกินไป ลองใหม่อีกครั้งใน 1 ชั่วโมง');   // ไม่มีค่า AI จึงให้มากกว่า

/* สรุปสำรองเมื่อไม่มี AI */
const RULES = {
  '3D_MODELING': ['งานออกแบบโมเดล 3 มิติใหม่ แนะนำพิมพ์ต้นแบบด้วย PLA ก่อน แล้วค่อยเลือกวัสดุจริงกับดีไซเนอร์', ['PLA']],
  CAD_PARTS: ['งานเขียนแบบอะไหล่ ควรแจ้งขนาดจริงเป็นมิลลิเมตรให้ดีไซเนอร์ แนะนำพิมพ์ด้วย PETG หรือ ASA', ['PETG', 'ASA']],
  '3D_SCANNING': ['งานสแกนและสร้างไฟล์จากชิ้นงานจริง ต้องส่งหรือนำชิ้นงานไปให้ดีไซเนอร์สแกน แนะนำพิมพ์ด้วย PETG หรือ ASA', ['PETG', 'ASA']],
};
const byRules = category => ({ source: 'rules', category, summary: RULES[category][0], materials: RULES[category][1] });

/** ตัดข้อมูลติดต่อออกจากข้อความก่อนส่งให้ AI */
export const scrubPii = s => s
  .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[อีเมล]')
  .replace(/(?<!\d)(?:\+?66|0)[\s-]?\d(?:[\s-]?\d){7,8}(?!\d)/g, '[เบอร์โทร]')
  .replace(/@[a-z0-9._-]{3,}/gi, '[LINE]')
  .replace(/(\bline|ไลน์|ไอดีไลน์)(\s*(?:id|ไอดี)\s*[:=]?\s*|\s*[:=]\s*)[a-z0-9._-]{3,}/gi, '$1$2[LINE]');

/* [PROCESS] ส่งข้อความ + รูปให้บริการ AI → สรุปไทย 1–2 ประโยค + วัสดุที่มีจริงในระบบ */
async function analyse({ auto, category, prompt, dims, images }) {
  if (!aiServiceConfigured()) return byRules(category);
  try {
    // shop_id = ขอบเขตของคำขอ บรีฟยังไม่ผูกกับร้านไหน จึงใช้ PLATFORM
    const out = await callAiService('/v1/design-brief', { shop_id: 'PLATFORM', category: auto ? 'AUTO' : category, prompt: scrubPii(prompt), dims: scrubPii(dims),
      images: images.map(i => ({ mime: i.mime, data_b64: i.buf.toString('base64') })) }, { timeoutMs: AI_TIMEOUT_MS });
    const summary = text(out.summary, 400);
    if (!summary) throw new Error('empty answer');
    const names = Array.isArray(out.materials) ? out.materials.map(m => String(m).toLowerCase()) : [];
    // [RULE] ลูกค้าเลือกประเภทเองแล้ว → AI เปลี่ยนให้ไม่ได้ · AI ตอบประเภทที่ไม่รู้จัก → ใช้ผลจากคำสำคัญ
    const picked = auto && Object.hasOwn(CATEGORIES, out.category) ? out.category : category;
    return { source: 'ai', category: picked, summary, materials: MATERIAL_KEYS.filter(k => names.includes(k.toLowerCase())).slice(0, 3),
      complexity: ['EASY', 'MEDIUM', 'HARD'].includes(out.complexity) ? out.complexity : null, model: text(out.model, 80) };
  } catch (e) { console.error('[design-match] ai', e.message); return byRules(category); }
}

const categoryOf = v => { if (!Object.hasOwn(CATEGORIES, v)) throw new HttpError(400, 'เลือกประเภทงานก่อน'); return v; };
const provinceOf = v => {
  const p = v ? provinceByName(text(v, 60)) : null;
  if (v && !p) throw new HttpError(400, 'จังหวัดไม่ถูกต้อง');
  return p?.name || null;
};

/* ตรวจข้อมูลที่ลูกค้าส่งมา */
function parse(body) {
  const asked = text(body.serviceCategory ?? body.category, 40), auto = asked === 'AUTO';
  const prompt = text(body.prompt, PROMPT_MAX);
  if (prompt.length < 5) throw new HttpError(400, 'เล่ารายละเอียดงานสั้น ๆ อย่างน้อย 5 ตัวอักษร');
  const category = auto ? classifyBrief(prompt) : categoryOf(asked);
  const province = provinceOf(body.province);
  const budget = body.budget === undefined || body.budget === null || body.budget === '' ? null : Number(body.budget);
  if (budget !== null && !(budget >= 0 && budget <= 10_000_000)) throw new HttpError(400, 'งบประมาณไม่ถูกต้อง');
  const list = Array.isArray(body.images) ? body.images : [];
  if (list.length > MAX_PHOTOS) throw new HttpError(400, `แนบรูปได้ไม่เกิน ${MAX_PHOTOS} รูป`);
  const images = list.map(b64 => {
    const buf = Buffer.from(typeof b64 === 'string' ? b64 : '', 'base64');
    if (buf.length > MAX_IMAGE) throw new HttpError(413, 'รูปใหญ่เกินไป');
    const mime = buf.length ? sniff(buf) : null;   // [RULE] ดูชนิดจากเนื้อไฟล์ ไม่เชื่อนามสกุล
    if (!mime) throw new HttpError(415, 'รองรับเฉพาะรูป JPEG, PNG หรือ WebP');
    return { buf, mime };
  });
  return { auto, category, prompt, province, budget, dims: text(body.dimensions, 80), images };
}

const answer = (id, ai, matches) => ({ request_id: id, category: ai.category, ai: { source: ai.source, summary: ai.summary, materials: ai.materials }, matches });

/**
 * [PROCESS] ลูกค้าเปลี่ยนประเภทงาน / ใส่จังหวัดหลังเห็นผล → จัดอันดับใหม่จากบรีฟเดิม
 * [RULE] แก้ได้เฉพาะบรีฟของตัวเอง (บรีฟของผู้เยี่ยมชมใช้ request_id ที่สุ่มไว้) ภายใน 24 ชม. และยังไม่เริ่มงาน
 */
async function rerank(db, user, body) {
  const id = text(body.request_id, 40), category = categoryOf(text(body.serviceCategory, 40)), province = provinceOf(body.province);
  const { rows: [r] } = /^[0-9a-f-]{36}$/i.test(id) ? await db.query(`SELECT ai_analysis_json AS ai FROM design_requests
    WHERE id = $1 AND (customer_id IS NULL OR customer_id = $2) AND status IN ('OPEN', 'MATCHED') AND created_at > now() - interval '1 day'`, [id, user?.id || null]) : { rows: [] };
  if (!r) throw new HttpError(404, 'ไม่พบบรีฟนี้แล้ว กดแก้บรีฟแล้วส่งใหม่');
  // สรุปของ AI พูดถึงตัวงาน ใช้ต่อได้ · สรุปจากกติกาผูกกับประเภท ต้องเปลี่ยนตาม
  const ai = r.ai?.source === 'ai' ? { ...r.ai, category } : { ...byRules(category), detected: r.ai?.detected };
  const matches = rankDesigners(await activeDesigners(db), { category, province });
  await db.query(`UPDATE design_requests SET service_category = $2, ai_analysis_json = $3, matched_designer_ids = $4::uuid[], status = $5, updated_at = now(),
      optional_specs_json = COALESCE(optional_specs_json, '{}'::jsonb) || jsonb_build_object('provinceName', $6::text) WHERE id = $1`,
  [id, category, JSON.stringify(ai), matches.map(m => m.id), matches.length ? 'MATCHED' : 'OPEN', province]);
  return answer(id, ai, matches);
}

export async function handleDesignMatch(db, req, res) {
  const body = await readJson(req, MAX_JSON);
  if (body.request_id) { takeSwitch(req); return json(res, 200, await rerank(db, await currentUser(db, req), body)), true; }
  const brief = parse(body);
  takeTurn(req);
  const user = await currentUser(db, req);

  // [PROCESS] 1) เก็บรูป + บันทึกบรีฟก่อน → AI ช้าหรือล่มก็ไม่หาย
  const keys = [];
  let id;
  try {
    for (const i of brief.images) keys.push((await putMedia('private/briefs', i.buf, i.mime)).key);
    const specs = { dimensionsMm: brief.dims || null, provinceName: brief.province, budgetThb: brief.budget };
    ({ rows: [{ id }] } = await db.query(`INSERT INTO design_requests (customer_id, service_category, prompt_text, reference_image_urls, optional_specs_json)
      VALUES ($1, $2, $3, $4, $5) RETURNING id`, [user?.id || null, brief.category, brief.prompt, keys, JSON.stringify(specs)]));
  } catch (e) { await deleteMedia(keys); throw e; }

  // [PROCESS] 2) AI สรุป + จับคู่ดีไซเนอร์พร้อมกัน → 3) บันทึกผลกลับแถวเดิม
  const [ai, all] = await Promise.all([analyse(brief), activeDesigners(db)]);
  if (brief.auto) ai.detected = ai.category;   // เก็บประเภทที่ระบบเลือกไว้ เทียบกับที่ลูกค้าเปลี่ยนทีหลังได้
  const matches = rankDesigners(all, { ...brief, category: ai.category });
  await db.query(`UPDATE design_requests SET ai_analysis_json = $2, matched_designer_ids = $3::uuid[], status = $4, service_category = $5, updated_at = now() WHERE id = $1`,
    [id, JSON.stringify(ai), matches.map(m => m.id), matches.length ? 'MATCHED' : 'OPEN', ai.category]);
  json(res, 201, answer(id, ai, matches));
  return true;
}
