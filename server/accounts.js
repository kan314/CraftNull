/**
 * @file server/accounts.js
 * @description สมัครสมาชิก / เข้าสู่ระบบด้วยอีเมลหรือเบอร์โทร + รหัสผ่าน
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies server/http.js, server/sessions.js
 *               ตาราง: users
 *
 * POST /api/auth/register  { name, contact, password }  สมัครใหม่ (ได้บทบาท "ผู้ซื้อ")
 * POST /api/auth/login     { contact, password }        เข้าสู่ระบบ
 * POST /api/auth/demo      { role: 'buyer' | 'seller' } ลองใช้ด้วยบัญชีตัวอย่าง (ไม่ต้องใช้รหัสผ่าน)
 *
 * เรื่องรหัสผ่าน (สำคัญมาก):
 *   เรา "ไม่เคยเก็บรหัสผ่านจริง" ไว้ในฐานข้อมูล
 *   เราเก็บผลลัพธ์จากสูตร scrypt ซึ่งเหมือน "เครื่องบดเนื้อ"
 *     - ใส่รหัสผ่านเดิม + เกลือ (salt สุ่ม) เดิม → ได้เนื้อบดหน้าตาเดิมเสมอ
 *     - แต่เอาเนื้อบดกลับไปเป็นรหัสผ่านไม่ได้
 *   ตอนล็อกอินเราจึงบดรหัสที่พิมพ์มาใหม่ แล้วเทียบว่าตรงกับที่เก็บไว้ไหม
 */

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError, json, readJson, text } from './http.js';
import { startSession, userById } from './sessions.js';

const scrypt = promisify(scryptCb);

/* บดรหัสผ่าน → ข้อความรูปแบบ "scrypt$เกลือ$ผลลัพธ์" */
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

/* เทียบรหัสผ่านที่พิมพ์มากับที่เก็บไว้
   timingSafeEqual = เทียบแบบใช้เวลาเท่ากันทุกครั้ง คนร้ายจึงจับเวลาเพื่อเดารหัสไม่ได้ */
export async function checkPassword(pw, stored) {
  const [kind, salt, hash] = (stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), want.length);
  return timingSafeEqual(got, want);
}

/* แยกว่าสิ่งที่พิมพ์มาเป็นอีเมลหรือเบอร์โทรไทย แล้วจัดให้อยู่รูปแบบเดียวกัน
   เช่น "081-234-5678" → "0812345678",  "A@B.com" → "a@b.com" */
export function parseContact(raw) {
  const v = text(raw, 120);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { key: v.toLowerCase(), email: v.toLowerCase(), phone: null };
  const digits = v.replace(/[\s-]/g, '');
  if (/^0\d{8,9}$/.test(digits)) return { key: digits, email: null, phone: digits };
  throw new HttpError(400, 'กรอกอีเมลหรือเบอร์มือถือให้ถูกต้อง');
}

/* ด่านกันเดารหัสผ่าน: คนเดิม (IP + บัญชีเดิม) ผิดได้ไม่เกิน 5 ครั้งใน 15 นาที
   เก็บไว้ในหน่วยความจำ (รีสตาร์ตเซิร์ฟเวอร์แล้วนับใหม่) ซึ่งพอสำหรับเซิร์ฟเวอร์เครื่องเดียว */
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000, MAX_FAILS = 5;
function tooMany(key) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > WINDOW_MS) { attempts.delete(key); return false; }
  return a.n >= MAX_FAILS;
}
function noteFail(key) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > WINDOW_MS) attempts.set(key, { n: 1, first: Date.now() });
  else a.n++;
}

/* บัญชีตัวอย่างใช้ได้ตอนพัฒนาเว็บ แต่ปิดอัตโนมัติบนเว็บจริง (NODE_ENV=production)
   เว้นแต่ตั้ง ALLOW_DEMO=1 ไว้เอง เช่น ตอนเปิดเว็บสาธิต */
export const demoAllowed = () => process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO === '1';

export async function handleAccounts(db, req, res, parts) {
  if (parts[0] !== 'auth' || req.method !== 'POST' || parts.length !== 2) return false;
  const action = parts[1];
  if (!['register', 'login', 'demo'].includes(action)) return false;
  const body = await readJson(req);

  // ---------- สมัครสมาชิก ----------
  if (action === 'register') {
    const name = text(body.name, 80);
    const c = parseContact(body.contact);
    const pw = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2) throw new HttpError(400, 'กรอกชื่ออย่างน้อย 2 ตัวอักษร');
    if (pw.length < 8 || pw.length > 200) throw new HttpError(400, 'รหัสผ่านต้องยาว 8 ตัวอักษรขึ้นไป');
    const { rows: [u] } = await db.query(
      `INSERT INTO users (provider, provider_id, email, phone, name, password_hash) VALUES ('local', $1, $2, $3, $4, $5)
       ON CONFLICT (provider, provider_id) DO NOTHING RETURNING id`,
      [c.key, c.email, c.phone, name, await hashPassword(pw)]);
    if (!u) throw new HttpError(409, 'อีเมลหรือเบอร์นี้สมัครไว้แล้ว ลองเข้าสู่ระบบแทน');
    await startSession(db, req, res, u.id);
    json(res, 201, { user: await userById(db, u.id) });
    return true;
  }

  // ---------- เข้าสู่ระบบ ----------
  if (action === 'login') {
    const c = parseContact(body.contact);
    const pw = typeof body.password === 'string' ? body.password : '';
    const key = `${req.socket.remoteAddress}|${c.key}`;
    if (tooMany(key)) throw new HttpError(429, 'ลองผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');
    const { rows: [u] } = await db.query(`SELECT id, password_hash FROM users WHERE provider = 'local' AND provider_id = $1`, [c.key]);
    // ข้อความเดียวกันทั้ง "ไม่มีบัญชี" และ "รหัสผิด" เพื่อไม่บอกใบ้คนร้ายว่ามีบัญชีนี้อยู่จริง
    if (!u || !(await checkPassword(pw, u.password_hash))) { noteFail(key); throw new HttpError(401, 'อีเมล/เบอร์โทร หรือรหัสผ่านไม่ถูกต้อง'); }
    attempts.delete(key);
    await startSession(db, req, res, u.id);
    json(res, 200, { user: await userById(db, u.id) });
    return true;
  }

  // ---------- บัญชีตัวอย่าง ----------
  if (!demoAllowed()) throw new HttpError(403, 'ปิดบัญชีตัวอย่างบนเว็บจริงแล้ว');
  const role = body.role === 'seller' ? 'seller' : 'buyer';
  const { rows: [u] } = await db.query(`SELECT id FROM users WHERE provider = 'demo' AND provider_id = $1`, [role]);
  if (!u) throw new HttpError(503, 'ยังไม่ได้เตรียมบัญชีตัวอย่าง ลองรีสตาร์ตเซิร์ฟเวอร์');
  await startSession(db, req, res, u.id);
  json(res, 200, { user: await userById(db, u.id) });
  return true;
}
