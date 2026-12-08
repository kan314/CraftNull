/**
 * @file server/auth.js
 * @description เข้าสู่ระบบด้วย Google หรือ Facebook
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies server/http.js, server/sessions.js
 *               ตาราง: oauth_states, users
 *
 * ขั้นตอน (Workflow) แบบเล่าเป็นเรื่อง:
 *   1. ผู้ใช้กดปุ่ม "เข้าสู่ระบบด้วย Google" บนหน้า /login
 *      → เบราว์เซอร์มาที่  GET /api/auth/google/start
 *   2. เซิร์ฟเวอร์สร้าง "รหัสลับชั่วคราว" (state) จดไว้ในฐานข้อมูล + ฝากในคุกกี้
 *      แล้วส่งผู้ใช้ไปหน้าของ Google
 *   3. ผู้ใช้กดยอมรับที่ Google → Google ส่งกลับมาที่  GET /api/auth/google/callback
 *      พร้อม "รหัสแลก" (code) และ state เดิม
 *   4. เซิร์ฟเวอร์เช็กว่า state ตรงกับที่จดไว้ (กันคนปลอม) แล้วเอา code ไปแลกข้อมูลโปรไฟล์จาก Google
 *   5. บันทึก/อัปเดตผู้ใช้ในตาราง users → ออกบัตรผ่าน (session) → พากลับหน้าที่ผู้ใช้อยู่ก่อนหน้า
 *
 * เส้นทางอื่นในไฟล์นี้:
 *   GET  /api/auth/providers   บอกหน้าเว็บว่าปุ่มไหนใช้ได้ (ตั้งค่ากุญแจไว้แล้วหรือยัง)
 *   GET  /api/auth/me          ตอนนี้ใครล็อกอินอยู่ (ไม่มี = { user: null })
 *   POST /api/auth/logout      ออกจากระบบ
 *
 * กุญแจมาจากไฟล์ .env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, FACEBOOK_APP_ID, FACEBOOK_APP_SECRET
 */

import { createHash, randomBytes } from 'node:crypto';
import { cookies, isHttps, json, redirect, setCookie } from './http.js';
import { currentUser, endSession, startSession } from './sessions.js';

const STATE_COOKIE = 'cn_oauth';
const STATE_MINUTES = 10;   // ต้องกลับมาจาก Google/Facebook ภายใน 10 นาที

/* ข้อมูลของแต่ละผู้ให้บริการ: ไปหน้าไหน ขอสิทธิ์อะไร และแลกโปรไฟล์อย่างไร */
const PROVIDERS = {
  google: {
    id: () => process.env.GOOGLE_CLIENT_ID, secret: () => process.env.GOOGLE_CLIENT_SECRET,
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    scope: 'openid email profile',              // ขอแค่ ชื่อ อีเมล รูป
    extra: { prompt: 'select_account' },        // ให้เลือกบัญชีทุกครั้ง
    async profile(code, redirectUri, verifier) {
      const tok = await postForm('https://oauth2.googleapis.com/token', {
        code, client_id: this.id(), client_secret: this.secret(), redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier,
      });
      const p = await getJson('https://openidconnect.googleapis.com/v1/userinfo', tok.access_token);
      return { provider_id: p.sub, email: p.email_verified ? p.email : null, name: p.name || p.email || 'ผู้ใช้ Google', avatar_url: p.picture || null };
    },
  },
  facebook: {
    id: () => process.env.FACEBOOK_APP_ID, secret: () => process.env.FACEBOOK_APP_SECRET,
    authorize: 'https://www.facebook.com/v21.0/dialog/oauth',
    scope: 'public_profile,email',
    extra: {},
    async profile(code, redirectUri, verifier) {
      const tok = await postForm('https://graph.facebook.com/v21.0/oauth/access_token', {
        code, client_id: this.id(), client_secret: this.secret(), redirect_uri: redirectUri, code_verifier: verifier,
      });
      const p = await getJson('https://graph.facebook.com/v21.0/me?fields=id,name,email,picture.type(large)', tok.access_token);
      return { provider_id: p.id, email: p.email || null, name: p.name || 'ผู้ใช้ Facebook', avatar_url: p.picture?.data?.url || null };
    },
  },
};
/* ผู้ให้บริการนี้ใส่กุญแจครบหรือยัง */
const configured = name => Boolean(PROVIDERS[name]?.id() && PROVIDERS[name]?.secret());

/* ส่งฟอร์มไปขอ "บัตรเข้าใช้" (access token) จาก Google/Facebook — รอไม่เกิน 10 วินาที */
async function postForm(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`token exchange failed (${r.status}) ${j.error?.message || j.error || ''}`);
  return j;
}
/* ใช้บัตรเข้าใช้ไปอ่านโปรไฟล์ผู้ใช้ */
async function getJson(url, token) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`profile request failed (${r.status})`);
  return r.json();
}

const b64url = buf => buf.toString('base64url');
/* ที่อยู่เว็บของเรา และที่อยู่ที่ Google/Facebook ต้องส่งผู้ใช้กลับมา */
const appUrl = req => (process.env.APP_URL || `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`).replace(/\/$/, '');
const callbackUrl = (req, name) => `${appUrl(req)}/api/auth/${name}/callback`;
/* ยอมพากลับเฉพาะหน้าในเว็บเราเอง (ขึ้นต้นด้วย / ตัวเดียว) กันโดนหลอกให้เด้งไปเว็บอื่น */
export const safeNext = n => (typeof n === 'string' && /^\/(?!\/)[^\\]*$/.test(n) ? n : '/');

/* ตัวจัดการกลาง: ถ้าคำขอเป็นเรื่องของไฟล์นี้จะทำแล้วตอบ true, ถ้าไม่ใช่ตอบ false ให้คนอื่นทำต่อ */
export async function handleAuth(db, req, res, url, parts) {
  if (parts[0] !== 'auth') return false;
  const [, a, b] = parts;

  if (req.method === 'GET' && a === 'providers') {
    json(res, 200, { google: configured('google'), facebook: configured('facebook') });
    return true;
  }

  if (req.method === 'GET' && a === 'me') {
    json(res, 200, { user: await currentUser(db, req) });
    return true;
  }

  if (req.method === 'POST' && a === 'logout') {
    await endSession(db, req, res);
    json(res, 200, { ok: true });
    return true;
  }

  const p = PROVIDERS[a];
  if (!p || req.method !== 'GET' || !['start', 'callback'].includes(b)) return false;
  const next = safeNext(url.searchParams.get('next'));

  // ---- ขั้นที่ 1–2: ส่งผู้ใช้ไปหน้า Google/Facebook ----
  if (b === 'start') {
    if (!configured(a)) { redirect(res, `/login?error=${a}_not_configured&next=${encodeURIComponent(next)}`); return true; }
    const state = b64url(randomBytes(24));        // รหัสลับชั่วคราว ใช้เช็กขากลับ
    const verifier = b64url(randomBytes(48));     // PKCE: รหัสพิสูจน์ว่าเราเป็นคนเริ่มเรื่องนี้จริง
    await db.query(`DELETE FROM oauth_states WHERE created_at < now() - interval '${STATE_MINUTES} minutes'`);
    await db.query('INSERT INTO oauth_states (state, provider, code_verifier, next_path) VALUES ($1,$2,$3,$4)', [state, a, verifier, next]);
    setCookie(res, req, STATE_COOKIE, state, STATE_MINUTES * 60);
    const q = new URLSearchParams({
      client_id: p.id(), redirect_uri: callbackUrl(req, a), response_type: 'code', scope: p.scope, state,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', ...p.extra,
    });
    redirect(res, `${p.authorize}?${q}`);
    return true;
  }

  // ---- ขั้นที่ 3–5: Google/Facebook ส่งผู้ใช้กลับมา ----
  // state ต้องตรงทั้ง "คุกกี้ในเบราว์เซอร์นี้" และ "แถวในฐานข้อมูลที่ยังไม่หมดอายุ" (ใช้ได้ครั้งเดียว เพราะเราลบทิ้งทันที)
  const state = url.searchParams.get('state') || '';
  const fail = (reason, back = '/') => { setCookie(res, req, STATE_COOKIE, '', 0); redirect(res, `/login?error=${reason}&next=${encodeURIComponent(back)}`); };
  const { rows: [st] } = await db.query(
    `DELETE FROM oauth_states WHERE state = $1 AND provider = $2 AND created_at > now() - interval '${STATE_MINUTES} minutes' RETURNING code_verifier, next_path`, [state, a]);
  if (!st || cookies(req)[STATE_COOKIE] !== state) { fail('state'); return true; }
  if (url.searchParams.get('error')) { fail('cancelled', st.next_path); return true; }   // ผู้ใช้กดยกเลิกที่หน้า Google/Facebook
  const code = url.searchParams.get('code');
  if (!code) { fail('cancelled', st.next_path); return true; }

  let prof;
  try { prof = await p.profile(code, callbackUrl(req, a), st.code_verifier); }
  catch (e) { console.error(`[auth] ${a}:`, e.message); fail(`${a}_failed`, st.next_path); return true; }

  // เคยมาแล้ว = อัปเดตชื่อ/รูปให้ใหม่, ยังไม่เคย = สร้างผู้ใช้ใหม่ (บทบาทเริ่มต้น = ผู้ซื้อ)
  const { rows: [user] } = await db.query(
    `INSERT INTO users (provider, provider_id, email, name, avatar_url) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (provider, provider_id) DO UPDATE SET avatar_url = EXCLUDED.avatar_url,
       -- ผู้ใช้เคยแก้โปรไฟล์เองแล้ว (profile_edited_at) = เก็บชื่อ/อีเมลที่ตั้งไว้ ไม่เอาของ Google มาทับ
       name  = CASE WHEN users.profile_edited_at IS NULL THEN EXCLUDED.name  ELSE users.name  END,
       email = CASE WHEN users.profile_edited_at IS NULL THEN EXCLUDED.email ELSE users.email END
     RETURNING id`, [a, String(prof.provider_id), prof.email, prof.name, prof.avatar_url]);
  setCookie(res, req, STATE_COOKIE, '', 0);
  await startSession(db, req, res, user.id);
  redirect(res, st.next_path);
  return true;
}
