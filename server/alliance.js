/**
 * @file server/alliance.js
 * @description API เครือข่ายพันธมิตร (เร็วๆ นี้): รายชื่อพันธมิตร, รับผู้สนใจ, งานร้านจ้างร้าน (ปิดด้วยสวิตช์)
 * @access Public (/api/alliance/*) / เจ้าของร้าน + สวิตช์ ENABLE_ALLIANCE_HUB (/api/collab/tasks)
 * @dependencies server/designers-lib.js (ownShop), server/rate-limit.js, server/sessions.js, server/http.js, src/lib/partners.js, src/lib/feature-flags.js
 *               ตาราง: alliance_partners, alliance_interest_leads, shop_collab_tasks, shops, orders
 *
 *   GET  /api/alliance/partners   พันธมิตรที่ประกาศแล้ว
 *   POST /api/alliance/interest   { org_name, partner_type, contact, notes }
 *   GET  /api/collab/tasks        งานที่ร้านฉันส่ง + งานที่ส่งมาให้ร้านฉัน
 *   POST /api/collab/tasks        { task_type, brief_notes, provider_shop_code?, parent_order_code?, agreed_price_thb?, draft? }
 */
import { HttpError, json, readJson, text } from './http.js';
import { currentUser, requireUser } from './sessions.js';
import { hourlyLimit } from './rate-limit.js';
import { ownShop } from './designers-lib.js';
import { ENABLE_ALLIANCE_HUB } from '../src/lib/feature-flags.js';
import { NOTES_MAX, PARTNER_TYPES, TASK_TYPES, validContact } from '../src/lib/partners.js';

const takeTurn = hourlyLimit(10, 'ส่งข้อมูลบ่อยเกินไป ลองใหม่อีกครั้งใน 1 ชั่วโมง');

async function saveInterest(db, req) {
  const b = await readJson(req);
  const name = text(b.org_name, 120), type = text(b.partner_type, 40), contact = text(b.contact, 120);
  if (name.length < 2) throw new HttpError(400, 'ใส่ชื่อร้านหรือองค์กร');
  if (!Object.hasOwn(PARTNER_TYPES, type)) throw new HttpError(400, 'เลือกประเภทพันธมิตร');
  if (!validContact(contact)) throw new HttpError(400, 'ใส่ LINE ID หรืออีเมลที่ติดต่อกลับได้');
  takeTurn(req);
  const user = await currentUser(db, req);
  await db.query('INSERT INTO alliance_interest_leads (user_id, org_name, partner_type, contact, notes) VALUES ($1, $2, $3, $4, $5)', [user?.id || null, name, type, contact, text(b.notes, NOTES_MAX)]);
}

/**
 * งานที่เกี่ยวกับร้านนี้ (ส่งออก / รับเข้า)
 * [RULE] Zero Raw File Access: ไม่ส่ง key ของไฟล์ออกไป บอกแค่ว่ามีไฟล์ส่งงานหรือยัง
 * [RULE] ร้านที่รับงานไม่เห็นเลขคำสั่งซื้อของลูกค้า และไม่เห็นฉบับร่าง
 */
async function listTasks(db, code) {
  const { rows } = await db.query(`SELECT t.id, t.task_type, t.brief_notes, t.agreed_price_thb::float8 AS agreed_price_thb, t.status, t.created_at, t.updated_at,
      t.deliverable_file_url IS NOT NULL AS has_deliverable, CASE WHEN t.requester_shop_code = $1 THEN 'REQUESTER' ELSE 'PROVIDER' END AS role,
      CASE WHEN t.requester_shop_code = $1 THEN o.order_code END AS parent_order_code,
      r.shop_name AS requester_shop_name, p.shop_name AS provider_shop_name
    FROM shop_collab_tasks t JOIN shops r ON r.shop_code = t.requester_shop_code
    LEFT JOIN shops p ON p.shop_code = t.provider_shop_code LEFT JOIN orders o ON o.id = t.parent_order_id
    WHERE t.requester_shop_code = $1 OR (t.provider_shop_code = $1 AND t.status <> 'DRAFT') ORDER BY t.created_at DESC LIMIT 200`, [code]);
  return rows;
}

/* [PROCESS] ร้าน A สร้างงานย่อย → ตรวจร้านปลายทางและออเดอร์ → บันทึก */
async function createTask(db, code, b) {
  const type = text(b.task_type, 40), notes = text(b.brief_notes, NOTES_MAX), provider = text(b.provider_shop_code, 60) || null, orderCode = text(b.parent_order_code, 60);
  if (!Object.hasOwn(TASK_TYPES, type)) throw new HttpError(400, 'เลือกประเภทงาน');
  if (notes.length < 5) throw new HttpError(400, 'เล่ารายละเอียดงานอย่างน้อย 5 ตัวอักษร');
  if (b.attachment_urls?.length) throw new HttpError(400, 'ยังไม่เปิดรับไฟล์แนบ');   // [RULE] กันการอ้าง key ไฟล์ของคนอื่น
  const price = b.agreed_price_thb === undefined || b.agreed_price_thb === null || b.agreed_price_thb === '' ? null : Number(b.agreed_price_thb);
  if (price !== null && !(price >= 0 && price <= 10_000_000)) throw new HttpError(400, 'ราคาไม่ถูกต้อง');
  if (provider === code) throw new HttpError(400, 'จ้างร้านตัวเองไม่ได้');
  if (provider && !(await db.query('SELECT 1 FROM shops WHERE shop_code = $1 AND NOT is_sandbox AND user_id IS NOT NULL', [provider])).rows.length) throw new HttpError(404, 'ไม่พบร้านปลายทาง');
  // [RULE] ผูกได้เฉพาะออเดอร์ของร้านตัวเอง
  const order = orderCode ? (await db.query('SELECT id FROM orders WHERE order_code = $1 AND shop_code = $2', [orderCode, code])).rows[0] : null;
  if (orderCode && !order) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้ในร้านของคุณ');
  const { rows: [t] } = await db.query(`INSERT INTO shop_collab_tasks (parent_order_id, requester_shop_code, provider_shop_code, task_type, brief_notes, agreed_price_thb, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [order?.id || null, code, provider, type, notes, price, b.draft === true ? 'DRAFT' : 'REQUESTED']);
  return t.id;
}

export async function handleAlliance(db, req, res, parts) {
  const path = parts.join('/');
  if (req.method === 'GET' && path === 'alliance/partners') {
    const { rows } = await db.query('SELECT id, name, partner_type, website_url, logo_url, integration_status, description_th FROM alliance_partners ORDER BY created_at LIMIT 100');
    return json(res, 200, { partners: rows }), true;
  }
  if (req.method === 'POST' && path === 'alliance/interest') { await saveInterest(db, req); return json(res, 201, { ok: true }), true; }
  if (path !== 'collab/tasks' || !['GET', 'POST'].includes(req.method)) return false;
  // [FEATURE_FLAG] ปิดอยู่ = ยังไม่เปิดให้ร้านใช้
  if (!ENABLE_ALLIANCE_HUB) return json(res, 503, { status: 'COMING_SOON', message: 'ระบบร้านจ้างร้านกำลังเตรียมเปิดให้บริการ' }), true;
  const user = await requireUser(db, req), shop = await ownShop(db, user.id);
  if (!shop) throw new HttpError(403, 'ต้องมีร้านก่อนถึงใช้งานส่วนนี้ได้');
  const id = req.method === 'POST' ? await createTask(db, shop.shop_code, await readJson(req)) : null;
  json(res, id ? 201 : 200, { ...(id && { id }), tasks: await listTasks(db, shop.shop_code) });
  return true;
}
