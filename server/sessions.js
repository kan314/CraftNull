/**
 * @file server/sessions.js
 * @description "บัตรผ่าน" ของคนที่ล็อกอินแล้ว
 * @access Public (ล็อกอิน/ออกจากระบบ) / Private (User — ต้องล็อกอิน)
 * @dependencies server/http.js, server/cart.js
 *               ตาราง: sessions, users, shops
 *
 * เปรียบเทียบกับสวนสนุก:
 *   1. ตอนล็อกอินสำเร็จ เซิร์ฟเวอร์ "ออกบัตรผ่าน" (token) เป็นรหัสสุ่มยาว ๆ ให้เบราว์เซอร์
 *      ฝากไว้ในคุกกี้ชื่อ cn_session
 *   2. ในฐานข้อมูลเราจด "ลายนิ้วมือ" ของบัตร (hash) ไว้ ไม่จดตัวบัตรจริง
 *   3. ทุกครั้งที่เบราว์เซอร์ขออะไร มันจะแนบบัตรมาด้วยเอง
 *      เซิร์ฟเวอร์เอาบัตรไปทำลายนิ้วมือ แล้วเทียบกับที่จดไว้ → รู้ว่าเป็นใคร
 *   4. ออกจากระบบ = ฉีกบัตรทิ้ง (ลบแถวในตาราง sessions)
 */

import { createHash, randomBytes } from 'node:crypto';
import { cookies, HttpError, setCookie } from './http.js';
import { clearGuestCart } from './cart.js';

export const SESSION_COOKIE = 'cn_session';
const SESSION_DAYS = 30;   // บัตรผ่านใช้ได้ 30 วัน

/* ทำ "ลายนิ้วมือ" ของข้อความด้วยสูตร SHA-256
   คุณสมบัติ: ข้อความเดิมได้ลายนิ้วมือเดิมเสมอ แต่ย้อนกลับจากลายนิ้วมือไปหาข้อความไม่ได้ */
export const sha256 = s => createHash('sha256').update(s).digest('hex');

/* ออกบัตรผ่านใหม่ให้ผู้ใช้ userId แล้วฝากไว้ในคุกกี้ของเบราว์เซอร์ */
export async function startSession(db, req, res, userId) {
  const token = randomBytes(32).toString('base64url');     // รหัสสุ่ม 32 ไบต์ เดาไม่ได้
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [sha256(token), userId]);
  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
  await db.query('DELETE FROM sessions WHERE expires_at < now()');   // เก็บกวาดบัตรที่หมดอายุแล้ว
  setCookie(res, req, SESSION_COOKIE, token, SESSION_DAYS * 86400);
  // [RULE] ล็อกอินสำเร็จ (รหัสผ่าน / Google / สมัคร / รีเซ็ตรหัส) → ลบตะกร้าผู้เยี่ยมชมในคุกกี้ทิ้งทันที ไม่รวมเข้าบัญชี
  //        เหตุผล: เครื่องสาธารณะ/เครื่องที่ใช้ร่วมกัน ของที่คนก่อนหน้าใส่ตะกร้าไว้ต้องไม่ไหลเข้าบัญชีคนที่ล็อกอินทีหลัง
  //        (กันสั่งซื้อของที่ตัวเองไม่ได้เลือก + กันข้อมูลงานพิมพ์ของคนอื่นรั่วเข้าบัญชีเรา)
  // [PROCESS] ลบทั้งฝั่งเซิร์ฟเวอร์ (Set-Cookie Max-Age=0) และฝั่งหน้าเว็บ (src/lib/cart-storage.js clearGuestStorage) — กันอีกฝั่งพลาด
  clearGuestCart(res);
  // บัญชีที่ตรงกับ SUPER_ADMIN_EMAIL ใน .env ได้สิทธิ์ Super Admin ทันทีที่ล็อกอิน (ไม่ต้องรีสตาร์ทเซิร์ฟเวอร์)
  if (process.env.SUPER_ADMIN_EMAIL) await (await import('./admin-setup.js')).syncSuperAdmin(db);
}

/* ฉีกบัตรผ่าน: ลบออกจากฐานข้อมูล และสั่งเบราว์เซอร์ลบคุกกี้ */
export async function endSession(db, req, res) {
  const token = cookies(req)[SESSION_COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  setCookie(res, req, SESSION_COOKIE, '', 0);
}

/* ดูบัตรผ่านที่แนบมา แล้วบอกว่าเป็นใคร (ถ้าไม่มีบัตรหรือบัตรหมดอายุ → null)
   ผลลัพธ์เป็นข้อมูลที่หน้าเว็บใช้ได้เลย เช่น ชื่อ รูป บทบาท และรหัสร้าน (ถ้าเป็นเจ้าของร้าน) */
export async function currentUser(db, req) {
  const token = cookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const { rows: [s] } = await db.query('SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()', [sha256(token)]);
  return s ? userById(db, s.user_id) : null;
}

/* อ่านข้อมูลผู้ใช้ 1 คนในรูปแบบที่หน้าเว็บใช้ (ไม่มีรหัสผ่านหลุดออกไปแน่นอน เพราะไม่ได้ SELECT มา) */
export async function userById(db, id) {
  const { rows: [u] } = await db.query(
    `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.provider, u.role, u.onboarding_completed, sh.shop_code
       FROM users u
       LEFT JOIN shops sh ON sh.user_id = u.id   -- LEFT JOIN: ถ้าไม่มีร้าน ช่อง shop_code จะเป็น null
      WHERE u.id = $1`, [id]);
  if (!u) return null;
  return {
    id: u.id, name: u.name, contact: u.email || u.phone || '', avatar: u.avatar_url,
    provider: u.provider, role: u.role, onboarding_completed: u.onboarding_completed,   // false = สมาชิกใหม่ ยังไม่ผ่านหน้าต้อนรับ
    // Super Admin ที่ไม่มีร้านของตัวเอง ดูแลคิวร้านทดสอบ ADMIN-SANDBOX ในหน้า /dashboard แทน
    shop_code: u.shop_code || (u.role === 'SUPER_ADMIN' ? 'ADMIN-SANDBOX' : null),
  };
}

/* ด่านตรวจ: ต้องล็อกอินก่อนถึงจะผ่าน (ไม่งั้นตอบ 401)
   ถ้าใส่ role ด้วย เช่น 'seller' ก็ต้องมีบทบาทนั้นด้วย (ไม่งั้นตอบ 403) */
export async function requireUser(db, req, role) {
  const user = await currentUser(db, req);
  if (!user) throw new HttpError(401, 'กรุณาเข้าสู่ระบบก่อน');
  if (role && user.role !== role && user.role !== 'admin' && user.role !== 'SUPER_ADMIN') throw new HttpError(403, 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้');
  return user;
}
