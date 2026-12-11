/**
 * @file server/categories.js
 * @description หมวดหมู่ผลงาน: ค่าเริ่มต้น 4 หมวด + ผู้ใช้ที่ล็อกอินเพิ่มหมวดใหม่ได้ (dropdown "+ เพิ่มหมวดหมู่ใหม่")
 * @access GET /api/categories (Public) · POST /api/categories { name } (User ที่ล็อกอิน)
 * @dependencies server/http.js, server/sessions.js — ตาราง: portfolio_categories
 *
 * [RULE] ตัดช่องว่างหัวท้าย + ยุบช่องว่างซ้อน · ยาว 2–40 ตัว · ซ้ำแบบไม่สนตัวพิมพ์ = คืนหมวดเดิม (ไม่สร้างใหม่)
 * [RULE] กันสแปม: ผู้ใช้หนึ่งคนเพิ่มได้ไม่เกิน 20 หมวด
 */
import { HttpError, json, readJson } from './http.js';
import { requireUser } from './sessions.js';

const MAX_PER_USER = 20;
export const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
const slugOf = name => name.toLowerCase().replace(/[^a-z0-9฀-๿]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'category';
const out = r => ({ id: r.id, name: r.name, slug: r.slug, is_default: r.is_default });

export async function listCategories(db) {
  const { rows } = await db.query('SELECT id, name, slug, is_default FROM portfolio_categories ORDER BY is_default DESC, id');
  return rows.map(out);
}

/* [RULE] หมวดที่ใช้ได้ (ตามชื่อที่บันทึกไว้ ไม่สนตัวพิมพ์) → คืนชื่อมาตรฐาน หรือ null */
export async function resolveCategory(db, name) {
  const n = cleanName(name);
  if (!n) return null;
  const { rows: [r] } = await db.query('SELECT name FROM portfolio_categories WHERE lower(name) = lower($1)', [n]);
  return r?.name ?? null;
}

/* [PROCESS] เพิ่มหมวด: ทำความสะอาดชื่อ → มีอยู่แล้วคืนตัวเดิม → ตรวจโควตา → INSERT (ชนกันพร้อมกัน = อ่านตัวที่ชนะ) */
export async function addCategory(db, user, raw) {
  const name = cleanName(raw);
  if (name.length < 2 || name.length > 40) throw new HttpError(400, 'ชื่อหมวดหมู่ยาว 2–40 ตัวอักษร');
  const { rows: [hit] } = await db.query('SELECT id, name, slug, is_default FROM portfolio_categories WHERE lower(name) = lower($1)', [name]);
  if (hit) return { ...out(hit), existed: true };
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM portfolio_categories WHERE created_by_user_id = $1', [user.id]);
  if (n >= MAX_PER_USER) throw new HttpError(429, `เพิ่มหมวดหมู่ได้ไม่เกิน ${MAX_PER_USER} หมวดต่อบัญชี`);
  const { rows: [r] } = await db.query(
    `INSERT INTO portfolio_categories (name, slug, created_by_user_id) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING RETURNING id, name, slug, is_default`, [name, slugOf(name), user.id]);
  if (r) return { ...out(r), existed: false };
  const { rows: [again] } = await db.query('SELECT id, name, slug, is_default FROM portfolio_categories WHERE lower(name) = lower($1)', [name]);
  return { ...out(again), existed: true };
}

export async function handleCategories(db, req, res, parts) {
  if (parts[0] !== 'categories' || parts.length !== 1) return false;
  if (req.method === 'GET') { res.setHeader('Cache-Control', 'no-cache'); json(res, 200, await listCategories(db)); return true; }
  if (req.method === 'POST') {
    const user = await requireUser(db, req);
    const c = await addCategory(db, user, (await readJson(req)).name);
    json(res, c.existed ? 200 : 201, c);
    return true;
  }
  return false;
}
