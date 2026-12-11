/**
 * @file server/clients.js
 * @description ลูกค้า / บริษัทผู้สั่งผลิต ที่ผูกกับผลงาน (showcase_items.client_*): ร้านเสนอ → Super Admin ตรวจ → โชว์สาธารณะ
 * @access ร้าน (seller):   GET /api/seller/works/clients?q=  ·  PUT | DELETE /api/seller/works/:id/client
 *         SUPER_ADMIN:     GET /api/admin/clients?q=  ·  GET /api/admin/clients/search?q=
 *                          POST /api/admin/clients/:showcase_id { action: 'verify' | 'reject' | 'save' | 'clear', featured?, ...ข้อมูลลูกค้า }
 * @dependencies server/http.js, server/sessions.js, server/admin-guard.js, server/showcase-lib.js (CLIENT_LINK_SQL)
 *               ตาราง: showcase_items, shops, users, admin_audit_logs
 *
 * [RULE] ชื่อบริษัทเป็นการกล่าวอ้างต่อสาธารณะ: ร้านกรอกเอง = PENDING (ไม่โชว์) จนกว่าผู้ดูแลตรวจเป็น VERIFIED · ร้านแก้ทีหลัง = กลับไป PENDING
 * [RULE] ป้ายลูกค้าองค์กร / is_featured_client ตั้งได้เฉพาะผู้ดูแล
 * [RULE] ร้านค้นหาได้เฉพาะร้านในระบบ (ข้อมูลสาธารณะ) — รายชื่อผู้ใช้ทั่วไปค้นได้เฉพาะผู้ดูแล
 * [RULE] ผลงาน Collab ใช้ชื่อที่ลูกค้ายินยอมเท่านั้น (server/collab.js) ผูกชื่ออื่นทับไม่ได้
 */
import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { audit, requireSudo, requireSuper } from './admin-guard.js';
import { clientDraft, CLIENT_LINK_SQL } from './showcase-lib.js';

const FIELDS = ['client_user_id', 'client_shop_code', 'client_company_name', 'client_logo_url', 'client_industry_tag', 'client_website_url', 'client_bio',
  'client_status', 'is_featured_client'];
const ROW_SQL = `SELECT i.showcase_id, i.title, i.shop_code, s.shop_name, i.is_public, i.is_customer_collab, ${FIELDS.map(f => `i.${f}`).join(', ')}, ${CLIENT_LINK_SQL} AS client_link
  FROM showcase_items i JOIN shops s ON s.shop_code = i.shop_code`;

/* [RULE] ลิงก์ต้องเป็น https เท่านั้น (กัน javascript: / http) · โลโก้ใช้รูปในระบบเราได้ด้วย */
function safeUrl(v, label, internal = false) {
  const s = text(v, 400);
  if (!s) return null;
  if (internal && /^\/api\/(media\/public|images)\/[\w./?=-]+$/.test(s) && !s.includes('..')) return s;
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, `${label}ไม่ถูกต้อง`); }
  if (u.protocol !== 'https:' || u.username || u.password) throw new HttpError(400, `${label}ต้องขึ้นต้นด้วย https://`);
  return u.href;
}

const like = q => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

/* [PROCESS] ตรวจข้อมูลลูกค้า → ค่าที่พร้อมบันทึก (ผูกร้านในระบบ = ใช้ชื่อ/โลโก้ของร้านนั้น) */
async function readClient(db, b, ownShop, admin) {
  if (b.permission !== true) throw new HttpError(400, 'ยืนยันก่อนว่าได้รับอนุญาตจากลูกค้าให้แสดงชื่อ');
  const out = { client_user_id: null, client_shop_code: null, client_company_name: text(b.company_name, 120).replace(/\s+/g, ' ') || null,
    client_logo_url: safeUrl(b.logo_url, 'ลิงก์โลโก้', true), client_industry_tag: text(b.industry_tag, 40) || null,
    client_website_url: safeUrl(b.website_url, 'ลิงก์เว็บไซต์'), client_bio: text(b.bio, 300) || null };
  const code = text(b.shop_code, 30), uid = Number(b.user_id) || null;
  if (code) {
    const { rows: [p] } = await db.query('SELECT shop_code, shop_name, user_id FROM shops WHERE shop_code = $1 AND NOT is_sandbox', [code]);
    if (!p) throw new HttpError(404, 'ไม่พบร้าน / บริษัทนี้ในระบบ');
    if (p.shop_code === ownShop) throw new HttpError(400, 'ผูกร้านตัวเองเป็นลูกค้าไม่ได้');
    Object.assign(out, { client_shop_code: p.shop_code, client_user_id: p.user_id, client_company_name: p.shop_name });
  } else if (uid) {
    if (!admin) throw new HttpError(403, 'ผูกบัญชีผู้ใช้ได้เฉพาะผู้ดูแลระบบ');
    const { rows: [u] } = await db.query('SELECT id, name, avatar_url FROM users WHERE id = $1', [uid]);
    if (!u) throw new HttpError(404, 'ไม่พบผู้ใช้นี้');
    out.client_user_id = u.id;
    out.client_company_name ||= u.name;
    out.client_logo_url ||= u.avatar_url;
  }
  if (!out.client_company_name || out.client_company_name.length < 2) throw new HttpError(400, 'ใส่ชื่อลูกค้า / บริษัทอย่างน้อย 2 ตัวอักษร');
  return out;
}

const save = (db, id, v) => {
  const keys = Object.keys(v);
  return db.query(`UPDATE showcase_items SET ${keys.map((k, n) => `${k} = $${n + 2}`).join(', ')} WHERE showcase_id = $1`, [id, ...keys.map(k => v[k])]);
};
const seenKey = c => JSON.stringify(['name', 'logo_url', 'shop_code', 'industry', 'website', 'bio'].map(k => c?.[k] ?? null));
const EMPTY = Object.fromEntries(FIELDS.map(f => [f, f === 'is_featured_client' ? false : null]));
const pick = r => Object.fromEntries(FIELDS.map(f => [f, r[f]]));
const rowOut = r => ({ showcase_id: r.showcase_id, title: r.title, shop_code: r.shop_code, shop_name: r.shop_name, is_public: r.is_public, client: clientDraft(r) });
const noCollab = w => { if (w.is_customer_collab) throw new HttpError(403, 'ผลงาน Collab ใช้ชื่อที่ลูกค้ายินยอมแล้ว ผูกชื่ออื่นไม่ได้'); };

async function sellerClient(db, req, res, parts, url) {
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
  if (parts[2] === 'clients') {
    const q = text(url.searchParams.get('q'), 60);
    if (q.length < 2) return json(res, 200, []);
    const { rows } = await db.query(`SELECT shop_code, shop_name AS name, avatar_url AS logo_url FROM shops
      WHERE NOT is_sandbox AND shop_code <> $2 AND (shop_name ILIKE $1 OR shop_code ILIKE $1) ORDER BY shop_name LIMIT 8`, [like(q), user.shop_code]);
    return json(res, 200, rows);
  }
  const id = Number(parts[2]);
  if (!Number.isInteger(id)) throw new HttpError(400, 'รหัสผลงานไม่ถูกต้อง');
  const { rows: [w] } = await db.query(`${ROW_SQL} WHERE i.showcase_id = $1 AND i.shop_code = $2 AND i.user_id = $3`, [id, user.shop_code, user.id]);
  if (!w) throw new HttpError(404, 'ไม่พบผลงานนี้ในร้านของคุณ');
  noCollab(w);
  const next = req.method === 'DELETE' ? EMPTY
    : { ...(await readClient(db, await readJson(req), user.shop_code, false)), client_status: 'PENDING', is_featured_client: false };
  await save(db, id, next);
  const { rows: [r] } = await db.query(`${ROW_SQL} WHERE i.showcase_id = $1`, [id]);
  return json(res, 200, { showcase_id: id, client_draft: clientDraft(r) });
}

async function adminClients(db, req, res, parts, url) {
  const user = await requireSuper(db, req);
  res.setHeader('Cache-Control', 'no-store');
  const q = text(url.searchParams.get('q'), 60);
  if (req.method === 'GET' && parts[2] === 'search') {
    if (q.length < 2) return json(res, 200, []);
    const { rows } = await db.query(`(SELECT shop_code, NULL::int AS user_id, shop_name AS name, avatar_url AS logo_url FROM shops WHERE NOT is_sandbox AND shop_name ILIKE $1 ORDER BY shop_name LIMIT 8)
      UNION ALL (SELECT NULL, u.id, u.name, u.avatar_url FROM users u WHERE u.name ILIKE $1 AND NOT EXISTS (SELECT 1 FROM shops x WHERE x.user_id = u.id) ORDER BY u.name LIMIT 8)`, [like(q)]);
    return json(res, 200, rows);
  }
  if (req.method === 'GET' && parts.length === 2) {
    // ไม่ค้นหา = เฉพาะผลงานที่มีลูกค้าผูกอยู่ (รอตรวจขึ้นก่อน) · ค้นหา = ผลงานทุกชิ้นที่ชื่อตรง
    const { rows } = await db.query(`${ROW_SQL} WHERE NOT i.is_customer_collab AND ${q ? '(i.title ILIKE $1 OR i.client_company_name ILIKE $1 OR s.shop_name ILIKE $1)' : 'i.client_status IS NOT NULL'}
      ORDER BY (i.client_status = 'PENDING') DESC NULLS LAST, i.showcase_id DESC LIMIT 100`, q ? [like(q)] : []);
    return json(res, 200, rows.map(rowOut));
  }
  const id = Number(parts[2]);
  if (req.method !== 'POST' || parts.length !== 3 || !Number.isInteger(id)) throw new HttpError(404, 'ไม่พบเส้นทางนี้');
  const b = await readJson(req);
  if (!['verify', 'reject', 'save', 'clear'].includes(b.action)) throw new HttpError(400, 'เลือกการทำงาน: ตรวจผ่าน / ไม่ผ่าน / บันทึก / ล้าง');
  const row = await db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });   // ใส่รหัสผู้ดูแลทุกครั้งที่บันทึก
    await tx.query('SELECT 1 FROM showcase_items WHERE showcase_id = $1 FOR UPDATE', [id]);
    const { rows: [w] } = await tx.query(`${ROW_SQL} WHERE i.showcase_id = $1`, [id]);
    if (!w) throw new HttpError(404, 'ไม่พบผลงานนี้');
    noCollab(w);
    if (b.action !== 'save' && !w.client_status) throw new HttpError(409, 'ผลงานนี้ยังไม่ได้ระบุลูกค้า');
    // [RULE] ข้อมูลที่ผู้ดูแลเห็นตอนกดต้องตรงกับในฐานข้อมูลทุกช่อง (ร้านแก้แทรกระหว่างนั้น = ให้ตรวจใหม่)
    if (b.action === 'verify' && seenKey(b.seen) !== seenKey(clientDraft(w))) throw new HttpError(409, 'ร้านเพิ่งแก้ข้อมูลลูกค้า โหลดหน้านี้ใหม่แล้วตรวจอีกครั้ง');
    const next = b.action === 'clear' ? EMPTY
      : b.action === 'reject' ? { client_status: 'REJECTED', is_featured_client: false }
      : { ...(b.action === 'save' ? await readClient(tx, b, w.shop_code, true) : {}), client_status: 'VERIFIED', is_featured_client: b.featured === true };
    await save(tx, id, next);
    const { rows: [r] } = await tx.query(`${ROW_SQL} WHERE i.showcase_id = $1`, [id]);
    await audit(tx, req, user.id, `CLIENT_${b.action.toUpperCase()}`, 'showcase_items', String(id), pick(w), pick(r));
    return r;
  });
  return json(res, 200, rowOut(row));
}

export async function handleClients(db, req, res, parts) {
  const url = new URL(req.url, 'http://local');
  if (parts[0] === 'admin' && parts[1] === 'clients') { await adminClients(db, req, res, parts, url); return true; }
  if (parts[0] !== 'seller' || parts[1] !== 'works') return false;
  const search = req.method === 'GET' && parts[2] === 'clients' && parts.length === 3;
  const edit = ['PUT', 'DELETE'].includes(req.method) && parts[3] === 'client' && parts.length === 4;
  if (!search && !edit) return false;
  await sellerClient(db, req, res, parts, url);
  return true;
}
