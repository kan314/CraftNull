/**
 * @file server/onboarding.js
 * @description หน้าต้อนรับสมาชิกใหม่ (ความสนใจ + ที่อยู่จัดส่งหลัก) และตัวเรียนรู้ความสนใจของฟีด /explore
 * @access Private (User — ต้องล็อกอิน แก้ได้เฉพาะบัญชีตัวเอง)
 * @dependencies server/http.js, server/sessions.js, server/profile.js (ตรวจ/บันทึกที่อยู่), src/lib/interests.js
 *               ตาราง: users, addresses, showcase_items, shop_products
 *
 * GET  /api/user/onboarding       ค่าปัจจุบันไว้เติมฟอร์ม { name, phone, preferred_categories, address }
 * POST /api/user/onboarding       { preferred_categories?, address?: {..., recipient_name, phone}, skip? } → { user }
 * POST /api/user/track-interest   { type: 'work' | 'product', id, action: 'view' | 'cart' } → { ok }
 */
import { HttpError, json, readJson, text } from './http.js';
import { parseAddress, saveDefaultAddress, loadProfile } from './profile.js';
import { requireUser, userById } from './sessions.js';
import { cleanInterests, interestsOf } from '../src/lib/interests.js';
import { addressText } from '../src/lib/thai.js';

const GAIN = { view: 0.1, cart: 0.5 }, MAX_WEIGHT = 10;   // ใส่ตะกร้าบอกความสนใจชัดกว่าแค่เปิดดู 5 เท่า

/** ข้อมูลที่ใช้จัดฟีดส่วนตัว (server/explore.js) */
export async function tasteOf(db, userId) {
  const { rows: [u] } = await db.query(
    `SELECT u.preferred_categories, u.preferred_materials, u.ai_affinity, a.province_code, a.province_name
       FROM users u LEFT JOIN addresses a ON a.user_id = u.id AND a.is_default WHERE u.id = $1`, [userId]);
  return u ? { categories: u.preferred_categories, materials: u.preferred_materials, affinity: u.ai_affinity || {}, province_code: u.province_code, province_name: u.province_name } : null;
}

/**
 * บวกน้ำหนักหมวดของชิ้นงาน
 * [RULE] หมวดอ่านจากฐานข้อมูลเสมอ ไม่เชื่อหมวดที่หน้าเว็บส่งมา
 * [RULE] หมวดใดเกิน 10 → ลดทุกหมวดลงครึ่งหนึ่ง ความสนใจเก่าจึงค่อย ๆ จาง ฟีดตามความสนใจใหม่ทัน
 */
async function track(db, userId, b) {
  const id = Number(b.id), gain = GAIN[b.action];
  if (!['work', 'product'].includes(b.type) || !Number.isInteger(id) || id < 1 || id > 2147483647 || !gain) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
  const { rows: [it] } = b.type === 'work'
    ? await db.query('SELECT category, title, material_used AS material, false AS customizable FROM showcase_items WHERE showcase_id = $1 AND is_public', [id])
    : await db.query(`SELECT w.category, p.title, p.material, p.customizer_config IS NOT NULL AS customizable
                        FROM shop_products p LEFT JOIN showcase_items w ON w.showcase_id = p.portfolio_item_id WHERE p.id = $1 AND p.is_active`, [id]);
  const codes = it ? interestsOf(it) : [];
  if (!it) return;
  await db.transaction(async tx => {
    const { rows: [u] } = await tx.query('SELECT ai_affinity, preferred_materials FROM users WHERE id = $1 FOR UPDATE', [userId]);
    let w = { ...u.ai_affinity };
    codes.forEach(c => { w[c] = (Number(w[c]) || 0) + gain; });
    if (Math.max(0, ...Object.values(w)) > MAX_WEIGHT) w = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v / 2]));
    w = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 100) / 100]).filter(([, v]) => v > 0));
    const mats = b.action === 'cart' && it.material ? [it.material, ...u.preferred_materials.filter(m => m !== it.material)].slice(0, 4) : u.preferred_materials;
    await tx.query('UPDATE users SET ai_affinity = $2::jsonb, preferred_materials = $3 WHERE id = $1', [userId, JSON.stringify(w), mats]);
  });
}

export async function handleOnboarding(db, req, res, parts) {
  if (parts[0] !== 'user' || parts.length !== 2 || !['onboarding', 'track-interest'].includes(parts[1])) return false;
  const me = await requireUser(db, req);
  res.setHeader('Cache-Control', 'no-store');

  if (parts[1] === 'track-interest' && req.method === 'POST') {
    await track(db, me.id, await readJson(req));
    json(res, 200, { ok: true });
    return true;
  }
  if (parts[1] === 'onboarding' && req.method === 'GET') {
    const [p, { rows: [u] }] = await Promise.all([loadProfile(db, me.id), db.query('SELECT preferred_categories FROM users WHERE id = $1', [me.id])]);
    json(res, 200, { name: p.name, phone: p.phone, address: p.address, preferred_categories: u.preferred_categories });
    return true;
  }
  if (parts[1] === 'onboarding' && req.method === 'POST') {
    const b = await readJson(req);
    const cats = b.preferred_categories === undefined ? null : cleanInterests(b.preferred_categories);
    // [RULE] ไม่ได้กดข้าม ต้องเลือกความสนใจอย่างน้อย 1 หมวด
    if (!b.skip && !cats?.length) throw new HttpError(400, 'เลือกสิ่งที่สนใจอย่างน้อย 1 หมวด');
    const addr = b.address ? parseAddress(b.address) : null;
    const name = text(b.address?.recipient_name, 80), phone = text(b.address?.phone, 20).replace(/[\s-]/g, '');
    if (b.address) {
      if (!addr) throw new HttpError(400, 'กรอกที่อยู่สำหรับจัดส่ง');
      if (name.length < 2) throw new HttpError(400, 'กรอกชื่อผู้รับอย่างน้อย 2 ตัวอักษร');
      if (!/^0\d{8,9}$/.test(phone)) throw new HttpError(400, 'เบอร์โทรต้องขึ้นต้นด้วย 0 และมี 9–10 หลัก');
    }
    // [PROCESS] ความสนใจ + ที่อยู่ + ผ่านหน้าต้อนรับแล้ว บันทึกพร้อมกันใน transaction เดียว
    await db.transaction(async tx => {
      await tx.query('UPDATE users SET onboarding_completed = true, preferred_categories = COALESCE($2, preferred_categories) WHERE id = $1', [me.id, cats?.length ? cats : null]);
      if (!addr) return;
      await saveDefaultAddress(tx, me.id, { name, phone, ...addr });
      // [RULE] เบอร์ในบัญชีที่ตั้งไว้แล้วไม่ถูกทับ (อาจใช้ล็อกอิน) เติมให้เฉพาะเมื่อยังว่าง
      await tx.query(`UPDATE users SET ship_address = $2, phone = COALESCE(NULLIF(phone, ''), $3) WHERE id = $1`, [me.id, addressText(addr), phone]);
    });
    json(res, 200, { user: await userById(db, me.id) });
    return true;
  }
  return false;
}
