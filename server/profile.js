/**
 * @file server/profile.js
 * @description ตั้งค่าโปรไฟล์ของผู้ใช้ที่ล็อกอินอยู่ (เก็บลงตาราง users ถาวร)
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies server/accounts.js, server/http.js, server/sessions.js, src/lib/thai.js
 *               ตาราง: users, addresses
 *
 * GET   /api/profile           โปรไฟล์ของฉัน { name, email, phone, ship_address, provider, login_with, has_password }
 * PATCH /api/profile           { name, email, phone, address } บันทึกลงฐานข้อมูล แล้วตอบ user ใหม่
 *                              address = ที่อยู่จัดส่งแบบละเอียด { address_line, subdistrict_name, district_name, province_code, postal_code }
 *                              → ตาราง addresses (ที่อยู่หลักของผู้ใช้ 1 แถว) + สำเนาข้อความใน users.ship_address
 *                              (ยังรับ ship_address แบบข้อความเดิมได้ ถ้าไม่ส่ง address มา)
 * POST  /api/profile/password  { current, next } เปลี่ยนรหัสผ่าน (เฉพาะบัญชีที่สมัครด้วยอีเมล/เบอร์)
 *
 * ทุกอย่างเขียนลงฐานข้อมูลทันที ไม่มีการเก็บไว้ชั่วคราวในเบราว์เซอร์
 * (เบราว์เซอร์มีแค่สำเนาชื่อไว้โชว์บนเมนู ซึ่งถูกแทนด้วยค่าจากเซิร์ฟเวอร์ทุกครั้ง)
 *
 * บัญชีที่สมัครด้วยอีเมล/เบอร์ (provider = local): ช่องที่ใช้ล็อกอินอยู่ (provider_id) เปลี่ยนตามไปด้วย
 * เช่น ล็อกอินด้วยอีเมล แล้วแก้อีเมล → ครั้งหน้าต้องล็อกอินด้วยอีเมลใหม่ (ห้ามซ้ำกับบัญชีอื่น)
 */

import { checkPassword, hashPassword } from './accounts.js';
import { HttpError, json, readJson, text } from './http.js';
import { requireUser, userById } from './sessions.js';
import { addressText, provinceByCode } from '../src/lib/thai.js';

const ADDR_COLS = 'address_line, subdistrict_name, district_name, province_code, province_name, postal_code, latitude::float8 AS latitude, longitude::float8 AS longitude';

/* ตรวจที่อยู่แบบละเอียด: ว่างทั้งหมด = ลบที่อยู่ / กรอกบางช่อง = บอกว่าขาดช่องไหน */
export function parseAddress(a) {
  const v = { address_line: text(a?.address_line, 200), subdistrict_name: text(a?.subdistrict_name, 60), district_name: text(a?.district_name, 60),
    province_code: text(a?.province_code, 4), postal_code: text(a?.postal_code, 5) };
  if (Object.values(v).every(x => !x)) return null;
  const p = provinceByCode(v.province_code);
  if (v.address_line.length < 3) throw new HttpError(400, 'กรอกบ้านเลขที่ / ซอย / ถนน');
  if (!v.subdistrict_name) throw new HttpError(400, p?.code === '10' ? 'กรอกแขวง' : 'กรอกตำบล');
  if (!v.district_name) throw new HttpError(400, p?.code === '10' ? 'กรอกเขต' : 'กรอกอำเภอ');
  if (!p) throw new HttpError(400, 'เลือกจังหวัด');
  if (!/^[1-9]\d{4}$/.test(v.postal_code)) throw new HttpError(400, 'รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก');
  return { ...v, province_name: p.name, latitude: p.lat, longitude: p.lon };
}

/* แทนที่ที่อยู่จัดส่งหลักของผู้ใช้ (1 คนมีที่อยู่หลักได้แถวเดียว) — เรียกใน transaction เสมอ (ใช้ร่วมกับ server/onboarding.js) */
export async function saveDefaultAddress(tx, userId, a) {
  await tx.query('DELETE FROM addresses WHERE user_id = $1 AND is_default', [userId]);
  await tx.query(
    `INSERT INTO addresses (user_id, address_type, is_default, label, recipient_name, phone, address_line, subdistrict_name, district_name, province_code, province_name, postal_code, latitude, longitude)
     VALUES ($1, 'CUSTOMER_SHIPPING', true, 'บ้าน', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [userId, a.name, a.phone, a.address_line, a.subdistrict_name, a.district_name, a.province_code, a.province_name, a.postal_code, a.latitude, a.longitude]);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function loadProfile(db, id) {
  const { rows: [u] } = await db.query(
    `SELECT name, email, phone, ship_address, provider, provider_id, password_hash IS NOT NULL AS has_password, profile_edited_at
       FROM users WHERE id = $1`, [id]);
  if (!u) throw new HttpError(404, 'ไม่พบบัญชีนี้');
  const { rows: [addr] } = await db.query(`SELECT ${ADDR_COLS} FROM addresses WHERE user_id = $1 AND is_default`, [id]);
  const loginWith = u.provider !== 'local' ? null : u.provider_id === u.email ? 'email' : 'phone';
  return {
    name: u.name, email: u.email || '', phone: u.phone || '', ship_address: u.ship_address || '', address: addr || null,
    provider: u.provider, login_with: loginWith, has_password: u.has_password, updated_at: u.profile_edited_at,
  };
}

export async function handleProfile(db, req, res, parts) {
  if (parts[0] !== 'profile') return false;
  const me = await requireUser(db, req);

  if (req.method === 'GET' && parts.length === 1) {
    json(res, 200, await loadProfile(db, me.id));
    return true;
  }

  if (req.method === 'PATCH' && parts.length === 1) {
    const b = await readJson(req);
    const name = text(b.name, 80);
    const email = text(b.email, 120).toLowerCase();
    const phone = text(b.phone, 20).replace(/[\s-]/g, '');
    const detail = b.address !== undefined ? parseAddress(b.address) : undefined;   // undefined = ไม่ได้ส่งมา (ใช้ข้อความเดิม)
    const address = detail !== undefined ? (detail ? addressText(detail) : '') : text(b.ship_address, 400);
    if (name.length < 2) throw new HttpError(400, 'กรอกชื่ออย่างน้อย 2 ตัวอักษร');
    if (email && !EMAIL.test(email)) throw new HttpError(400, 'รูปแบบอีเมลไม่ถูกต้อง');
    if (phone && !/^0\d{8,9}$/.test(phone)) throw new HttpError(400, 'เบอร์มือถือต้องขึ้นต้นด้วย 0 และมี 9–10 หลัก');

    await db.transaction(async tx => {
      const { rows: [u] } = await tx.query('SELECT provider, provider_id, email FROM users WHERE id = $1 FOR UPDATE', [me.id]);
      let loginKey = u.provider_id;
      if (u.provider === 'local') {
        const byEmail = u.provider_id === u.email;
        loginKey = byEmail ? email : phone;
        if (!loginKey) throw new HttpError(400, byEmail ? 'บัญชีนี้ใช้อีเมลเข้าสู่ระบบ ห้ามเว้นว่าง' : 'บัญชีนี้ใช้เบอร์มือถือเข้าสู่ระบบ ห้ามเว้นว่าง');
        if (loginKey !== u.provider_id) {
          const { rows: [taken] } = await tx.query(`SELECT 1 FROM users WHERE provider = 'local' AND provider_id = $1 AND id <> $2`, [loginKey, me.id]);
          if (taken) throw new HttpError(409, byEmail ? 'อีเมลนี้มีบัญชีอื่นใช้อยู่แล้ว' : 'เบอร์นี้มีบัญชีอื่นใช้อยู่แล้ว');
        }
      }
      await tx.query(
        `UPDATE users SET name = $2, email = NULLIF($3, ''), phone = NULLIF($4, ''), ship_address = $5,
                          provider_id = $6, profile_edited_at = now()
          WHERE id = $1`, [me.id, name, email, phone, address, loginKey]);
      if (detail === null) await tx.query('DELETE FROM addresses WHERE user_id = $1', [me.id]);
      if (detail) await saveDefaultAddress(tx, me.id, { name, phone, ...detail });
    });
    json(res, 200, { user: await userById(db, me.id), profile: await loadProfile(db, me.id) });
    return true;
  }

  if (req.method === 'POST' && parts[1] === 'password' && parts.length === 2) {
    const b = await readJson(req);
    const cur = typeof b.current === 'string' ? b.current : '', next = typeof b.next === 'string' ? b.next : '';
    const { rows: [u] } = await db.query('SELECT provider, password_hash FROM users WHERE id = $1', [me.id]);
    if (u.provider !== 'local') throw new HttpError(400, 'บัญชีนี้เข้าสู่ระบบผ่านบริการภายนอก จึงไม่มีรหัสผ่านให้เปลี่ยน');
    if (!(await checkPassword(cur, u.password_hash))) throw new HttpError(400, 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
    if (next.length < 8 || next.length > 200) throw new HttpError(400, 'รหัสผ่านใหม่ต้องยาว 8 ตัวอักษรขึ้นไป');
    await db.query('UPDATE users SET password_hash = $2, profile_edited_at = now() WHERE id = $1', [me.id, await hashPassword(next)]);
    json(res, 200, { ok: true });
    return true;
  }

  return false;
}
