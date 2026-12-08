/**
 * @file server/http.js
 * @description กล่องเครื่องมือเล็ก ๆ ที่ไฟล์ API ทุกไฟล์ใช้ร่วมกัน
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * นึกภาพว่าเว็บเบราว์เซอร์คือ "ลูกค้า" ที่เขียนจดหมาย (request) มาหาเซิร์ฟเวอร์
 * แล้วเซิร์ฟเวอร์ต้องเขียนจดหมายตอบกลับ (response)
 * ไฟล์นี้รวมวิธีเขียนจดหมายตอบแบบต่าง ๆ ไว้ เช่น
 *   - json()      ตอบเป็นข้อมูล JSON (รูปแบบข้อมูลที่ JavaScript อ่านง่าย)
 *   - redirect()  บอกเบราว์เซอร์ให้ "ย้ายไปหน้าอื่น"
 *   - readJson()  อ่านข้อมูลที่เบราว์เซอร์ส่งมา
 *   - cookies()   อ่าน "คุกกี้" ซึ่งเป็นป้ายชื่อเล็ก ๆ ที่เบราว์เซอร์แนบมาทุกครั้ง
 */


/* HttpError = ข้อผิดพลาดที่ "ตั้งใจ" ส่งกลับให้ผู้ใช้เห็น
   เช่น 400 = ส่งข้อมูลมาผิด, 401 = ยังไม่ได้เข้าสู่ระบบ, 403 = ไม่มีสิทธิ์, 404 = ไม่พบ
   ตัวจัดการกลางใน api.js จะจับ error ชนิดนี้แล้วตอบข้อความภาษาไทยกลับไป */
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ตอบกลับเป็น JSON
   status = ตัวเลขผลลัพธ์ (200 = สำเร็จ, 201 = สร้างใหม่สำเร็จ, 4xx = ผิดพลาดจากผู้ใช้)
   Cache-Control: no-store = ห้ามเบราว์เซอร์จำคำตอบไว้ เพราะข้อมูลบัญชี/คำสั่งซื้อเปลี่ยนได้ตลอด */
export function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/* บอกเบราว์เซอร์ให้ไปที่อยู่ใหม่ (รหัส 302 = "ย้ายชั่วคราว") */
export function redirect(res, to) {
  res.statusCode = 302;
  res.setHeader('Location', to);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

/* อ่านข้อมูลดิบที่ส่งมากับคำขอ ทีละก้อน (chunk) จนครบ
   ถ้าใหญ่เกิน limit จะหยุดทันที เพื่อกันคนส่งไฟล์ยักษ์มาถล่มเซิร์ฟเวอร์ */
export function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'ข้อมูลที่ส่งมาใหญ่เกินไป')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/* อ่านข้อมูล JSON ที่หน้าเว็บส่งมา (เช่น ชื่อ อีเมล รหัสผ่าน ที่อยู่)
   ถ้าไม่ใช่ JSON ที่ถูกต้อง จะตอบ 400 กลับไป */
export async function readJson(req, max = 64 * 1024) {
  const raw = await readBody(req, max);   // ฟอร์มธรรมดาไม่ควรเกิน 64 KB (ตะกร้าที่มีรูปโลโก้ของลูกค้าขอได้มากกว่า)
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); }
  catch { throw new HttpError(400, 'รูปแบบข้อมูลไม่ถูกต้อง'); }
}

/* อ่านคุกกี้ทั้งหมดที่เบราว์เซอร์แนบมา แล้วแปลงเป็น object เช่น { cn_session: "abc..." } */
export function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/* เว็บนี้เปิดผ่าน https (มีแม่กุญแจ) หรือเปล่า — ถ้าใช่ คุกกี้ต้องติดป้าย Secure */
export const isHttps = req => (process.env.APP_URL || '').startsWith('https:') || req.headers['x-forwarded-proto'] === 'https';

/* ฝากคุกกี้ไว้ที่เบราว์เซอร์
   HttpOnly  = JavaScript ในหน้าเว็บอ่านคุกกี้นี้ไม่ได้ (กันโค้ดร้ายขโมย)
   SameSite  = เว็บอื่นแอบส่งคำขอพร้อมคุกกี้นี้ไม่ได้ง่าย ๆ
   Max-Age   = อายุคุกกี้เป็นวินาที (ใส่ 0 = ลบทิ้ง) */
export function setCookie(res, req, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (isHttps(req)) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), parts.join('; ')]);
}

/* ด่านกันการปลอมคำขอข้ามเว็บ (CSRF)
   ทุกคำขอที่ "เปลี่ยนข้อมูล" (POST/PATCH/DELETE) ต้อง
     1) ส่งเป็น JSON  — ฟอร์มธรรมดาจากเว็บอื่นส่งแบบนี้ไม่ได้
     2) มาจากเว็บเราเอง — ดูจากหัวจดหมาย Origin
   ถ้าไม่ผ่าน ตอบ 403 (ห้ามเข้า) */
export function assertSameSite(req) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'ต้องส่งข้อมูลเป็น JSON');
  assertOrigin(req);
}

/* ตรวจแค่ "มาจากเว็บเราเอง" (ใช้กับการอัปโหลดไฟล์ เช่น สลิป ที่ส่งเป็นรูปดิบ ไม่ใช่ JSON) */
export function assertOrigin(req) {
  const origin = req.headers.origin;
  let host = null;
  try { host = origin ? new URL(origin).host : null; } catch { /* Origin แปลก ๆ = ไม่ผ่าน */ host = '?'; }
  if (origin && host !== req.headers.host) throw new HttpError(403, 'คำขอนี้ไม่ได้มาจากเว็บ CraftNull');
}

/* ตัดช่องว่างหัวท้ายและจำกัดความยาวข้อความ กันคนส่งข้อความยาวเป็นหมื่นตัวอักษรมา */
export const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
