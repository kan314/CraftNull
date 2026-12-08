/**
 * @file server/ai-client.js
 * @description ตัวเรียกบริการ AI (Sector 3) จากเว็บ — ทางเดียวที่เว็บคุยกับ AI
 * @access Internal (server/ai.js, server/qc.js เรียกใช้)
 * @dependencies ไม่มี (ใช้ fetch ของ Node)
 *
 * ตั้งค่าใน .env (ย้ายบริการ AI ไป Cloud Run / Modal / RunPod = เปลี่ยน URL อย่างเดียว):
 *   AI_SERVICE_URL       เช่น http://ai:8000 (Docker บน Pi 5) หรือ https://craftnull-ai-xxxx.run.app
 *   AI_INTERNAL_API_KEY  กุญแจเดียวกับที่ตั้งในบริการ AI — ส่งใน header X-Internal-API-Key
 *
 * [RULE] PII-sanitization boundary (ชั้นที่ 1): ผู้เรียกต้องส่งแต่ข้อมูลที่ไม่มีตัวตนลูกค้า
 *        (ตัวเลขร้าน / สเปกงาน / รูปชิ้นงาน) และ shop_id ของร้านเจ้าของข้อมูลเสมอ
 *        ฝั่งบริการ AI ปฏิเสธฟิลด์ที่ไม่รู้จักซ้ำอีกชั้น (extra='forbid')
 */

export class AiServiceError extends Error {
  constructor(message, status = 0) { super(message); this.status = status; }
}

/** ตั้งค่าบริการ AI ครบไหม (ไม่ครบ = ผู้เรียกใช้ทางสำรองของตัวเอง) */
export const aiServiceConfigured = () => Boolean(process.env.AI_SERVICE_URL && process.env.AI_INTERNAL_API_KEY);

/**
 * POST JSON ไปที่บริการ AI
 * @param {string} path เช่น '/v1/shop-summary'
 * @param {{shop_id: string} & object} body ต้องมี shop_id
 * @param {{timeoutMs?: number}} [opt]
 * @returns {Promise<object>} JSON ที่บริการตอบ
 * @throws {AiServiceError} ติดต่อไม่ได้ / ตอบไม่ใช่ 2xx / ตอบไม่ใช่ JSON
 */
export async function callAiService(path, body, { timeoutMs = 60_000 } = {}) {
  if (!aiServiceConfigured()) throw new AiServiceError('AI_SERVICE_URL / AI_INTERNAL_API_KEY ยังไม่ได้ตั้ง');
  // [RULE] ทุกคำขอผูกกับร้านเดียว — ไม่มี shop_id ไม่ส่ง
  if (!body || typeof body.shop_id !== 'string' || !body.shop_id) throw new AiServiceError('ต้องระบุ shop_id');
  const url = `${process.env.AI_SERVICE_URL.replace(/\/+$/, '')}${path}`;
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-API-Key': process.env.AI_INTERNAL_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new AiServiceError(`ติดต่อบริการ AI ไม่ได้ (${e.name})`);
  }
  const out = await r.json().catch(() => null);
  if (!r.ok || !out || typeof out !== 'object') throw new AiServiceError(`บริการ AI ตอบ HTTP ${r.status}`, r.status);
  return out;
}
