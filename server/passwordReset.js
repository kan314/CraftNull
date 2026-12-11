/**
 * @file server/passwordReset.js
 * @description ลืมรหัสผ่าน → ส่งลิงก์ตั้งรหัสใหม่ไปที่อีเมล
 * @access Public
 * @dependencies server/accounts.js, server/http.js, server/mail.js, server/sessions.js
 *               ตาราง: password_resets, users, sessions
 *
 * POST /api/auth/forgot        { email }            ขอลิงก์ (ตอบข้อความเดิมเสมอ ไม่บอกว่ามีบัญชีไหม)
 * POST /api/auth/reset-check   { token }            เช็กว่าลิงก์ยังใช้ได้ไหม (หน้า /reset-password ใช้)
 * POST /api/auth/reset         { token, password }  ตั้งรหัสใหม่ แล้วล็อกอินให้เลย
 *
 * ความปลอดภัย:
 *   - รหัสในลิงก์สุ่ม 32 ไบต์ ในฐานข้อมูลเก็บแค่ sha256 ของมัน (ฐานข้อมูลหลุดก็เอาไปใช้ไม่ได้)
 *   - ใช้ได้ครั้งเดียว อายุ 30 นาที ขอใหม่แล้วลิงก์เก่าที่ยังไม่ใช้จะถูกยกเลิก
 *   - ตั้งรหัสใหม่แล้ว "เตะออก" ทุกเครื่องที่ล็อกอินค้างไว้ (ลบ sessions ทั้งหมดของบัญชีนั้น)
 *   - ขอได้ไม่เกิน 3 ครั้ง/ชม. ต่ออีเมล และ 10 ครั้ง/ชม. ต่อ IP (กันใช้ระบบเราส่งสแปม)
 *   - ส่งอีเมลแบบไม่รอผล เวลาตอบจึงเท่ากันทั้งมีและไม่มีบัญชี
 */
import { randomBytes } from 'node:crypto';
import { hashPassword } from './accounts.js';
import { HttpError, isHttps, json, readJson, text } from './http.js';
import { sendMail } from './mail.js';
import { sha256, startSession, userById } from './sessions.js';

const TTL_MIN = 30;
const HOUR = 60 * 60 * 1000;
const hits = new Map();   // key → [เวลาที่ขอ...]
function limited(key, max) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < HOUR);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}

/* ที่อยู่เว็บสำหรับใส่ในลิงก์ — บนเว็บจริงต้องตั้ง APP_URL (ไม่เชื่อ Host header ที่ใครก็ปลอมได้) */
function siteUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  if (process.env.NODE_ENV === 'production') return null;
  return `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`;
}

const mask = email => email.replace(/^(.)(.*)(@.*)$/, (_, a, b, d) => a + '*'.repeat(Math.min(b.length, 6)) + d);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function resetMail(name, link) {
  const text = `สวัสดีคุณ ${name}\n\nมีคนขอตั้งรหัสผ่านใหม่ให้บัญชี CraftNull ของคุณ กดลิงก์นี้ภายใน ${TTL_MIN} นาทีเพื่อตั้งรหัสใหม่:\n${link}\n\nถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้ตามปกติ\n\n— CraftNull`;
  const html = `<div style="font-family:'IBM Plex Sans Thai',Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0F172A;line-height:1.65">
  <p style="font-size:18px;font-weight:600;margin:0 0 12px">ตั้งรหัสผ่านใหม่</p>
  <p>สวัสดีคุณ ${esc(name)}<br>มีคนขอตั้งรหัสผ่านใหม่ให้บัญชี CraftNull ของคุณ กดปุ่มด้านล่างภายใน ${TTL_MIN} นาที</p>
  <p style="margin:24px 0"><a href="${esc(link)}" style="background:#1D4ED8;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600">ตั้งรหัสผ่านใหม่</a></p>
  <p style="font-size:13px;color:#52525B">ถ้าปุ่มกดไม่ได้ คัดลอกลิงก์นี้ไปเปิด:<br><span style="word-break:break-all">${esc(link)}</span></p>
  <p style="font-size:13px;color:#52525B">ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้ตามปกติ</p></div>`;
  return { subject: 'ตั้งรหัสผ่านใหม่ — CraftNull', text, html };
}

/* บัญชีที่สมัครด้วย Google/LINE ไม่มีรหัสผ่านให้ตั้ง → ส่งอีเมลบอกวิธีเข้าแทน */
function socialMail(name, provider, site) {
  const via = provider === 'google' ? 'Google' : 'LINE';
  const text = `สวัสดีคุณ ${name}\n\nบัญชี CraftNull ของคุณเข้าสู่ระบบด้วย ${via} จึงไม่มีรหัสผ่านแยกให้ตั้งใหม่\nกดปุ่ม "ดำเนินการต่อด้วย ${via}" ที่หน้าเข้าสู่ระบบได้เลย: ${site}/login\n\n— CraftNull`;
  return { subject: 'วิธีเข้าสู่ระบบ CraftNull', text, html: `<div style="font-family:Arial,sans-serif;line-height:1.65;color:#0F172A">${esc(text).replace(/\n/g, '<br>')}</div>` };
}

/* [RULE] ปุ่ม Facebook เลิกใช้แล้ว บัญชีเก่าที่มีอีเมลให้ตั้งรหัสผ่านทางอีเมล แล้วย้ายเป็นบัญชีอีเมล (ข้อมูลเดิมอยู่ครบ) */
const RESETTABLE = `('local', 'facebook')`;

async function findToken(db, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const { rows: [r] } = await db.query(
    `SELECT r.user_id, u.email, u.name FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.provider IN ${RESETTABLE}`,
    [sha256(token)]);
  return r || null;
}

const BAD_LINK = 'ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่ได้ที่หน้า "ลืมรหัสผ่าน"';

export async function handlePasswordReset(db, req, res, parts) {
  if (parts[0] !== 'auth' || req.method !== 'POST' || parts.length !== 2) return false;
  const action = parts[1];
  if (!['forgot', 'reset-check', 'reset'].includes(action)) return false;
  const body = await readJson(req);

  // ---------- ขอลิงก์ ----------
  if (action === 'forgot') {
    const email = text(body.email, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'กรอกอีเมลที่ใช้สมัครให้ถูกต้อง');
    const ipOver = limited(`ip|${req.socket.remoteAddress}`, 10);
    const mailOver = limited(`mail|${email}`, 3);
    const site = siteUrl(req);
    if (!ipOver && !mailOver && site) {
      const { rows: [u] } = await db.query(
        `SELECT id, name, provider FROM users WHERE lower(email) = $1 AND provider IN ('local', 'google', 'line', 'facebook')
          ORDER BY (provider = 'local') DESC, (provider = 'facebook'), id LIMIT 1`, [email]);
      if (u?.provider === 'local' || u?.provider === 'facebook') {
        const token = randomBytes(32).toString('base64url');
        await db.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [u.id]);
        await db.query(`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${TTL_MIN} minutes')`, [sha256(token), u.id]);
        sendMail({ to: email, ...resetMail(u.name, `${site}/reset-password?token=${token}`) }).catch(e => console.error('[mail] ส่งไม่สำเร็จ:', e.message));
      } else if (u) {
        sendMail({ to: email, ...socialMail(u.name, u.provider, site) }).catch(e => console.error('[mail] ส่งไม่สำเร็จ:', e.message));
      }
    }
    if (!site) console.error('[forgot] ตั้ง APP_URL ใน .env ก่อน จึงจะส่งลิงก์ตั้งรหัสใหม่บนเว็บจริงได้');
    json(res, 200, { ok: true });
    return true;
  }

  const r = await findToken(db, body.token);

  // ---------- เช็กลิงก์ ----------
  if (action === 'reset-check') {
    if (!r) throw new HttpError(410, BAD_LINK);
    json(res, 200, { ok: true, email: mask(r.email || '') });
    return true;
  }

  // ---------- ตั้งรหัสใหม่ ----------
  const pw = typeof body.password === 'string' ? body.password : '';
  if (pw.length < 8 || pw.length > 200) throw new HttpError(400, 'รหัสผ่านต้องยาว 8 ตัวอักษรขึ้นไป');
  if (!r) throw new HttpError(410, BAD_LINK);
  // ใช้ลิงก์ (กันกดซ้ำพร้อมกัน: มีแค่คำขอเดียวที่เปลี่ยน used_at ได้)
  const { rowCount } = await db.query('UPDATE password_resets SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL', [sha256(body.token)]);
  if (!rowCount) throw new HttpError(410, BAD_LINK);
  const hash = await hashPassword(pw);
  await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, r.user_id]);
  // [PROCESS] ย้ายบัญชี Facebook เก่า → บัญชีอีเมล (ข้ามถ้ามีคนสมัครด้วยอีเมลนี้ไปแล้ว)
  const { rows: [left] } = await db.query(
    `UPDATE users u SET provider = 'local', provider_id = lower(u.email)
      WHERE u.id = $1 AND u.provider = 'facebook' AND NOT EXISTS (SELECT 1 FROM users x WHERE x.provider = 'local' AND x.provider_id = lower(u.email))
      RETURNING u.id`, [r.user_id]);
  if (left) console.log(`[reset] ย้ายบัญชีผู้ใช้ #${left.id} จาก Facebook เป็นอีเมล`);
  await db.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [r.user_id]);
  await db.query('DELETE FROM sessions WHERE user_id = $1', [r.user_id]);   // เตะออกทุกเครื่อง
  await startSession(db, req, res, r.user_id);
  json(res, 200, { user: await userById(db, r.user_id) });
  return true;
}
