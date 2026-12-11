/**
 * @file server/collab.js
 * @description ผลงาน Collab ที่ลูกค้าอนุญาต: ลูกค้ายินยอมให้ร้านโชว์งาน → ได้โค้ดส่วนลดร้านนั้นทันที → ร้านกดเผยแพร่เป็นผลงาน 1 คลิก
 * @access ลูกค้า (เจ้าของคำสั่งซื้อ):  POST /api/orders/:code/collab-consent { credit: 'name' | 'id', allow_external_shop_print?: boolean }
 *         ร้าน (seller):              GET  /api/seller/works/collab   ·   POST /api/seller/works/collab/:code { category? }
 * @dependencies server/http.js, server/sessions.js, server/showcase-lib.js, server/storage.js, server/media.js
 *               ตาราง: orders, promo_codes, showcase_items, order_qc_logs, order_qc_photos, images, users
 *
 * [RULE] ยินยอมได้เฉพาะคำสั่งซื้อที่ได้รับของแล้ว (completed_paid_100) · ไม่ใช่ออเดอร์ทดลอง · ไม่ใช่งานที่สั่งจากแบบของร้านเอง
 * [RULE] ยินยอมแล้วถอนผ่านหน้านี้ไม่ได้ (ร้านอาจเผยแพร่ไปแล้ว) — กดซ้ำได้โค้ดเดิม ไม่ออกโค้ดใหม่
 * [RULE] โค้ดรางวัล: ฿30 ใช้ครั้งเดียว เฉพาะร้านนี้ 90 วัน (ร้านเป็นผู้ออกส่วนลด) — ต่อท้ายตัวสุ่มกันเดาจากเลขออเดอร์
 * [RULE] ร้านต้องกดรับภายใน 7 วันหลังลูกค้าอนุญาต (PENDING_REVIEW + collab_pending_expires_at) ไม่กด = EXPIRED หายจากคิว
 * [RULE] กดรับแล้ว (PUBLISHED) = โชว์ถาวรจนกว่าร้านจะซ่อน/ลบ — ไม่มีตัวกวาดใดแตะงานที่เผยแพร่แล้ว
 * [RULE] สิทธิ์ให้ร้านอื่นรับพิมพ์ = ลูกค้าเลือกเอง (ค่าเริ่มต้น ไม่อนุญาต) → คัดลอกไปผลงานตอนเผยแพร่ ร้านแก้ไม่ได้
 * [RULE] Zero Raw File Access: ผลงาน Collab ไม่มีไฟล์ 3 มิติแนบ ใช้แค่รูป QC ที่คัดลอกเป็นรูปใหม่ (ลบผลงานไม่กระทบหลักฐาน QC)
 */
import { randomBytes } from 'node:crypto';
import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { resolveCategory } from './categories.js';
import { BGS, MAX_WORKS, SHAPES, sniff, WORK_MATERIALS } from './showcase-lib.js';
import { readBlob } from './storage.js';
import { deleteMedia, putMedia } from './media.js';

export const COLLAB_REWARD_THB = 30, COLLAB_REWARD_DAYS = 90, PENDING_DAYS = 7;
const DONE = 'completed_paid_100';

/* [RULE] รหัสโค้ด COLLAB-<เลขท้ายออเดอร์><สุ่ม 4 ตัว> ยาวไม่เกิน 24 ตัว (กติกา promo_codes) */
const rewardCode = o => `COLLAB-${String(o.order_code || o.id).replace(/\D/g, '').slice(-6)}${randomBytes(3).toString('hex').slice(0, 4).toUpperCase()}`;

/* [PROCESS] ลูกค้ายินยอม: ล็อกออเดอร์ → ตรวจสิทธิ์ → บันทึกชื่อเครดิต → ออกโค้ดส่วนลด (ธุรกรรมเดียว) */
export async function grantConsent(db, user, code, body) {
  const credit = body?.credit === 'id' ? 'id' : body?.credit === 'name' ? 'name' : null;
  if (!credit) throw new HttpError(400, 'เลือกรูปแบบชื่อที่จะแสดง: ชื่อโปรไฟล์ หรือ รหัสผู้ใช้');
  const external = body?.allow_external_shop_print === true;   // ต้องติ๊กเองเท่านั้น
  return db.transaction(async tx => {
    const { rows: [o] } = await tx.query(
      `SELECT id, order_code, buyer_id, shop_code, status, is_test_order, portfolio_id, allow_portfolio_showcase, collab_display_name, collab_reward_code,
              allow_external_shop_print FROM orders WHERE order_code = $1 FOR UPDATE`, [code]);
    if (!o || o.buyer_id !== user.id) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้ในบัญชีของคุณ');
    if (o.allow_portfolio_showcase) return { name: o.collab_display_name, code: o.collab_reward_code, allow_external_shop_print: o.allow_external_shop_print, again: true };
    if (o.status !== DONE) throw new HttpError(409, 'อนุญาตได้หลังยืนยันได้รับสินค้าแล้ว');
    if (o.is_test_order) throw new HttpError(409, 'ออเดอร์ทดลองระบบ ไม่ร่วมรายการ Collab');
    if (o.portfolio_id) throw new HttpError(409, 'งานนี้สั่งจากแบบของร้านอยู่แล้ว ไม่ต้องขออนุญาต');
    const name = credit === 'name' ? text(user.name, 60) || `User #${user.id}` : `User #${user.id}`;
    let promo = null;
    for (let i = 0; i < 5 && !promo; i++) {   // ชนรหัสเดิม (โอกาสน้อยมาก) → สุ่มใหม่
      const { rows: [p] } = await tx.query(
        `INSERT INTO promo_codes (code, discount_type, discount_value, scope, shop_id, usage_limit, per_user_limit, expires_at, note)
         VALUES ($1, 'FIXED_THB', $2, 'PRINT_ORDER', $3, 1, 1, now() + make_interval(days => $4), $5)
         ON CONFLICT (code) DO NOTHING RETURNING code`,
        [rewardCode(o), COLLAB_REWARD_THB, o.shop_code, COLLAB_REWARD_DAYS, `รางวัล Collab คำสั่งซื้อ ${o.order_code}`]);
      promo = p?.code;
    }
    if (!promo) throw new HttpError(503, 'ออกโค้ดไม่สำเร็จ ลองใหม่อีกครั้ง');
    await tx.query(
      `UPDATE orders SET allow_portfolio_showcase = true, collab_display_name = $2, collab_reward_code = $3, collab_consented_at = now(),
              showcase_status = 'PENDING_REVIEW', collab_pending_expires_at = now() + make_interval(days => $5), allow_external_shop_print = $4, updated_at = now()
        WHERE id = $1`, [o.id, name, promo, external, PENDING_DAYS]);
    return { name, code: promo, allow_external_shop_print: external, again: false };
  });
}

/* รูป QC ล่าสุดของออเดอร์ (ผลตรวจผ่านมาก่อน · มุมหน้า → 45° → ฐาน) */
const QC_PHOTO = `(SELECT p.image_id FROM order_qc_logs l JOIN order_qc_photos p ON p.qc_log_id = l.id
   WHERE l.order_id = o.id ORDER BY (l.status = 'PASSED') DESC, l.checked_at DESC, l.id DESC,
   array_position(ARRAY['front','angle45','base'], p.angle) LIMIT 1)`;

/* [RULE] หมดอายุได้เฉพาะคำขอที่ร้านยังไม่กดรับ (PENDING_REVIEW) — เรียกจากตัวกวาดใน server/order-release.js และตอนร้านเปิดคิว */
export const expirePendingCollabs = async (db, shop = null) => (await db.query(
  `UPDATE orders SET showcase_status = 'EXPIRED' WHERE showcase_status = 'PENDING_REVIEW' AND collab_pending_expires_at <= now() AND ($1::text IS NULL OR shop_code = $1)`, [shop])).rowCount || 0;

/* [RULE] กดรับได้: คำขอที่ยังไม่หมดเวลา หรืองานที่เคยกดรับแล้วร้านลบเอง (เผยแพร่ใหม่ได้ ไม่จับเวลา) */
const CAN_PUBLISH = `(o.showcase_status = 'PUBLISHED' OR (o.showcase_status = 'PENDING_REVIEW' AND o.collab_pending_expires_at > now()))`;

/* [PROCESS] คิวงานที่ลูกค้าอนุญาตแล้ว แต่ร้านยังไม่เผยแพร่ */
export async function collabQueue(db, user) {
  await expirePendingCollabs(db, user.shop_code);
  const { rows } = await db.query(
    `SELECT o.order_code, o.file_name, o.preview_shape, o.material, o.color_name, o.color_hex, o.layer_mm, o.collab_display_name, o.collab_consented_at,
            o.showcase_status, o.collab_pending_expires_at, ${QC_PHOTO} AS qc_image_id
       FROM orders o
      WHERE o.shop_code = $1 AND o.allow_portfolio_showcase AND o.status = '${DONE}'
        AND NOT EXISTS (SELECT 1 FROM showcase_items s WHERE s.source_order_id = o.id)
        AND ${CAN_PUBLISH}
      ORDER BY o.collab_consented_at DESC NULLS LAST LIMIT 50`, [user.shop_code]);
  return rows.map(r => ({
    order_id: r.order_code, file: r.file_name, shape: r.preview_shape, material: r.material, color: r.color_name, color_hex: r.color_hex,
    layer: r.layer_mm, credit: r.collab_display_name, consented_at: r.collab_consented_at,
    status: r.showcase_status, pending_expires_at: r.showcase_status === 'PENDING_REVIEW' ? r.collab_pending_expires_at : null,
    photo_url: r.qc_image_id ? `/api/images/${r.qc_image_id}` : null,
  }));
}

/* ชื่อผลงานจากชื่อไฟล์: ตัดนามสกุล + ขีดล่าง → อย่างน้อย 3 ตัวอักษร */
const titleOf = (file, code) => {
  const t = String(file || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 120);
  return t.length >= 3 ? t : `งานพิมพ์ ${code}`;
};

/* [PROCESS] เผยแพร่ 1 คลิก: ตรวจสิทธิ์ → คัดลอกรูป QC → สร้าง showcase_items (is_customer_collab) */
export async function publishCollab(db, user, code, body) {
  const category = (await resolveCategory(db, text(body?.category, 40))) || 'Mixed Media';
  const { rows: [o] } = await db.query(
    `SELECT o.id, o.order_code, o.file_name, o.preview_shape, o.material, o.color_hex, o.layer_mm, o.collab_display_name, o.collab_consented_at,
            o.allow_external_shop_print, ${CAN_PUBLISH} AS can_publish, ${QC_PHOTO} AS qc_image_id
       FROM orders o WHERE o.order_code = $1 AND o.shop_code = $2 AND o.allow_portfolio_showcase AND o.status = '${DONE}'`, [code, user.shop_code]);
  if (!o) throw new HttpError(404, 'ไม่พบงานที่ลูกค้าอนุญาตให้โชว์ในร้านของคุณ');
  const late = () => new HttpError(409, `คำขอนี้เลยกำหนดกดรับ ${PENDING_DAYS} วันแล้ว`);
  if (!o.can_publish) throw late();
  if (!WORK_MATERIALS.includes(o.material)) throw new HttpError(400, `วัสดุ ${o.material} ไม่อยู่ในรายการผลงาน`);
  const layer = Number(o.layer_mm);
  // รูป QC → ไฟล์ใหม่ใน public/portfolio (ไม่ผูกกับแถว images เดิม) · รูปแบบอื่นนอก JPEG/PNG/WebP ข้ามไป ใช้ทรงจำลองแทน
  let saved = null;
  if (o.qc_image_id) {
    const { rows: [img] } = await db.query('SELECT bytes, storage_key FROM images WHERE id = $1', [o.qc_image_id]);
    const buf = img && await readBlob(img.bytes, img.storage_key).catch(() => null);
    const mime = buf && sniff(buf);
    if (mime) saved = await putMedia('public/portfolio', buf, mime);
  }
  try {
    return await db.transaction(async tx => {
      // [RULE] กดรับ = ล้างเวลานับถอยหลังในคำสั่งเดียวกับที่ตรวจว่ายังไม่หมดเวลา (กันชนกับตัวกวาด)
      const { rows: [up] } = await tx.query(`UPDATE orders o SET showcase_status = 'PUBLISHED', collab_pending_expires_at = NULL, showcase_published_at = COALESCE(o.showcase_published_at, now())
        WHERE o.id = $1 AND ${CAN_PUBLISH} RETURNING o.showcase_published_at`, [o.id]);
      if (!up) throw late();
      const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM showcase_items WHERE shop_code = $1', [user.shop_code]);
      if (n >= MAX_WORKS) throw new HttpError(409, `ร้านหนึ่งโพสต์ผลงานได้ไม่เกิน ${MAX_WORKS} ชิ้น ลบชิ้นเก่าก่อน`);
      const { rows: [w] } = await tx.query(
        `INSERT INTO showcase_items (user_id, shop_code, title, category, material_used, layer_height_mm, color_hex, shape, ratio, bg_hex,
                                     image_path, is_public, source_order_id, is_customer_collab, collab_credit_name,
                                     collab_consented_at, showcase_published_at, showcase_status, allow_external_print)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$9,$10,true,$11,true,$12,$13,$14,'PUBLISHED',$15)
         ON CONFLICT (source_order_id) DO NOTHING RETURNING showcase_id`,
        [user.id, user.shop_code, titleOf(o.file_name, o.order_code), category, o.material, layer >= 0.01 && layer <= 1 ? layer : 0.2,
          /^#[0-9a-f]{6}$/i.test(o.color_hex) ? o.color_hex.toUpperCase() : '#94A3B8', SHAPES[category] || o.preview_shape || 'box',
          BGS[n % BGS.length], saved?.url || null, o.id, o.collab_display_name, o.collab_consented_at, up.showcase_published_at, o.allow_external_shop_print === true]);
      if (!w) throw new HttpError(409, 'งานนี้เผยแพร่เป็นผลงานร้านแล้ว');
      return { ok: true, showcase_id: w.showcase_id, order_id: o.order_code, status: 'PUBLISHED' };
    });
  } catch (e) { if (saved) await deleteMedia([saved.key]); throw e; }   // DB ไม่ผ่าน = ไม่ทิ้งรูปกำพร้า
}

export async function handleCollab(db, req, res, parts) {
  // POST /api/orders/:code/collab-consent
  if (parts[0] === 'orders' && parts[2] === 'collab-consent' && parts.length === 3 && req.method === 'POST') {
    const user = await requireUser(db, req);
    json(res, 200, await grantConsent(db, user, text(parts[1], 30), await readJson(req)));
    return true;
  }
  if (parts[0] !== 'seller' || parts[1] !== 'works' || parts[2] !== 'collab') return false;
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
  if (req.method === 'GET' && parts.length === 3) { json(res, 200, await collabQueue(db, user)); return true; }
  if (req.method === 'POST' && parts.length === 4) { json(res, 201, await publishCollab(db, user, text(parts[3], 30), await readJson(req))); return true; }
  return false;
}
