/**
 * @file server/transfers.js
 * @description ขออนุญาตร้านเจ้าของแบบ ให้ร้านอื่นพิมพ์ผลงานแทน
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) (ทั้งร้านผู้ส่งและร้านผู้รับ)
 * @dependencies server/http.js, server/sessions.js, src/lib/queues.js
 *               ตาราง: print_transfer_requests, showcase_items, shops, users
 *
 * ผลงานที่มีไฟล์ 3 มิติ (showcase_items.model_file_format) เป็นลิขสิทธิ์ของร้านที่โพสต์
 *   allow_external_print = true  → ร้านไหนก็พิมพ์ได้ (ร้านปลายทางได้แค่ G-code จาก Cloud Slicing)
 *   allow_external_print = false → สั่งได้เฉพาะร้านเจ้าของแบบ ถ้าอยากใช้ร้านอื่นต้องขออนุญาตก่อน
 *
 * Workflow:
 *   1. ลูกค้า (ล็อกอินแล้ว) กด "ขออนุญาตร้านต้นทาง" ในหน้า /quote
 *      POST /api/transfer-requests { showcase_id, target_shop_code | auto: true, province, reason }
 *      → print_transfer_requests (PENDING) — auto = ระบบเลือกร้านที่ใกล้จังหวัดลูกค้าที่สุดและเปิดรับงาน
 *   2. ร้านเจ้าของแบบเห็นในหลังบ้าน (GET /api/seller/dashboard → transfers)
 *      POST /api/seller/transfer-requests/:id/approve | reject
 *   3. ลูกค้าเห็นผลในหน้า /quote และหน้า "คำสั่งซื้อของฉัน" (GET /api/transfer-requests)
 *      อนุมัติแล้ว → /quote ปลดล็อกร้านปลายทาง → POST /api/orders ตรวจซ้ำด้วย checkPortfolioOrder()
 *
 * ★ Zero Raw File Access: ไม่มีเส้นทางไหนให้ร้านปลายทางหรือลูกค้าโหลดไฟล์ต้นฉบับ
 *   ออเดอร์ที่ร้านอื่นพิมพ์ถูกบันทึก file_access = 'cloud_gcode' (ร้านได้แค่ไฟล์สั่งเครื่องพิมพ์ที่สไลซ์แล้ว)
 */

import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { distanceKm } from '../src/lib/queues.js';
import { COLLAB_LIVE } from './showcase-lib.js';

const OUT_COLS = `r.id, r.showcase_id, r.source_shop_code, r.target_shop_code, r.reason, r.buyer_province, r.auto_picked, r.status,
  r.decided_at, r.buyer_seen_at, r.created_at, i.title, src.shop_name AS source_name, dst.shop_name AS target_name,
  CASE WHEN dst.location_visibility = 'hidden' THEN '' ELSE dst.province END AS target_province, u.name AS buyer_name`;
const OUT_FROM = `FROM print_transfer_requests r
  JOIN showcase_items i ON i.showcase_id = r.showcase_id
  JOIN shops src ON src.shop_code = r.source_shop_code
  JOIN shops dst ON dst.shop_code = r.target_shop_code
  JOIN users u ON u.id = r.buyer_id`;

export const transferOut = (r, { forShop = false } = {}) => ({
  id: r.id, showcase_id: r.showcase_id, title: r.title, status: r.status, reason: r.reason,
  source: { shop_code: r.source_shop_code, shop_name: r.source_name },
  target: { shop_code: r.target_shop_code, shop_name: r.target_name, province: r.target_province },
  buyer_province: r.buyer_province, auto_picked: r.auto_picked,
  created_at: r.created_at, decided_at: r.decided_at, seen: !!r.buyer_seen_at,
  // ร้านต้นทางเห็นแค่ชื่อที่แสดงของลูกค้า (ไม่มีอีเมล เบอร์ หรือที่อยู่)
  ...(forShop ? { buyer_name: r.buyer_name } : {}),
});

/* คำขอที่ร้านนี้ (ร้านเจ้าของแบบ) ได้รับ — ใช้ในหลังบ้าน */
export const shopTransfers = (db, shopCode) => db.query(
  `SELECT ${OUT_COLS} ${OUT_FROM} WHERE r.source_shop_code = $1 ORDER BY (r.status = 'PENDING') DESC, r.created_at DESC LIMIT 50`, [shopCode])
  .then(x => x.rows.map(r => transferOut(r, { forShop: true })));

/* ผลงานพร้อมข้อมูลสิทธิ์ (เฉพาะที่เผยแพร่และเป็นร้านของเจ้าของผลงานจริง) */
async function portfolio(db, id) {
  const { rows: [it] } = await db.query(
    `SELECT i.showcase_id, i.shop_code, i.title, i.model_file_format, i.allow_external_print, s.user_id AS owner_id
       FROM showcase_items i JOIN shops s ON s.shop_code = i.shop_code AND s.user_id = i.user_id
      WHERE i.showcase_id = $1 AND i.is_public = true AND ${COLLAB_LIVE}`, [id]);   // Collab ที่ร้านซ่อน = ไม่เปิดให้โอน/สั่ง
  return it || null;
}

/* ตรวจตอนสร้างออเดอร์จากผลงาน → { portfolio_id, transfer_request_id, file_access } หรือโยน 403 */
export async function checkPortfolioOrder(db, user, portfolioId, shopCode) {
  if (portfolioId == null || portfolioId === '') return { portfolio_id: null, transfer_request_id: null, file_access: 'customer_file' };
  const id = Number(portfolioId);
  if (!Number.isInteger(id)) throw new HttpError(400, 'รหัสผลงานไม่ถูกต้อง');
  const it = await portfolio(db, id);
  if (!it) throw new HttpError(404, 'ไม่พบผลงานนี้ หรือร้านซ่อนผลงานไปแล้ว');
  if (!it.model_file_format) return { portfolio_id: id, transfer_request_id: null, file_access: 'customer_file' };   // ทรงจำลอง ไม่มีไฟล์ลิขสิทธิ์
  if (shopCode === it.shop_code) return { portfolio_id: id, transfer_request_id: null, file_access: 'source_shop' };
  if (it.allow_external_print) return { portfolio_id: id, transfer_request_id: null, file_access: 'cloud_gcode' };
  const { rows: [ok] } = await db.query(
    `SELECT id FROM print_transfer_requests WHERE showcase_id = $1 AND buyer_id = $2 AND target_shop_code = $3 AND status = 'APPROVED'
      ORDER BY decided_at DESC LIMIT 1`, [id, user.id, shopCode]);
  if (!ok) throw new HttpError(403, `ไฟล์ 3 มิติชิ้นนี้เป็นลิขสิทธิ์ของร้าน ${it.shop_code} สั่งกับร้านอื่นได้หลังร้านต้นทางอนุมัติคำขอแล้วเท่านั้น`);
  return { portfolio_id: id, transfer_request_id: ok.id, file_access: 'cloud_gcode' };
}

/* ร้านที่ใกล้จังหวัดลูกค้าที่สุด (เปิดรับงาน ไม่ใช่ร้านต้นทาง) */
async function nearestShop(db, province, exclude) {
  const { rows } = await db.query(
    `SELECT shop_code, province, location_visibility FROM shops WHERE accepting = true AND NOT is_sandbox AND shop_code <> $1 ORDER BY shop_code`, [exclude]);
  const ranked = rows.map(s => ({ s, km: s.location_visibility === 'hidden' ? null : distanceKm(province, s.province) }))
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
  return ranked[0]?.s.shop_code || null;
}

export async function handleTransfers(db, req, res, url, parts) {
  // ----- ฝั่งลูกค้า -----
  if (parts[0] === 'transfer-requests') {
    const user = await requireUser(db, req);

    if (req.method === 'GET' && parts.length === 1) {
      const sid = url.searchParams.get('showcase_id');
      const params = [user.id];
      let where = 'r.buyer_id = $1';
      if (sid) { params.push(Number(sid) || 0); where += ' AND r.showcase_id = $2'; }
      const { rows } = await db.query(`SELECT ${OUT_COLS} ${OUT_FROM} WHERE ${where} ORDER BY r.created_at DESC LIMIT 50`, params);
      json(res, 200, rows.map(r => transferOut(r)));
      return true;
    }

    if (req.method === 'POST' && parts.length === 1) {
      const b = await readJson(req);
      const it = await portfolio(db, Number(b.showcase_id));
      if (!it) throw new HttpError(404, 'ไม่พบผลงานนี้');
      if (!it.model_file_format) throw new HttpError(409, 'ผลงานนี้ไม่มีไฟล์ 3 มิติ สั่งกับร้านไหนก็ได้โดยไม่ต้องขออนุญาต');
      if (it.allow_external_print) throw new HttpError(409, 'ร้านเจ้าของแบบอนุญาตให้ร้านอื่นพิมพ์ได้อยู่แล้ว ไม่ต้องขออนุญาต');
      if (it.owner_id === user.id) throw new HttpError(409, 'นี่คือผลงานของร้านคุณเอง');
      const province = text(b.province, 40), reason = text(b.reason, 300);
      if (reason.length < 3) throw new HttpError(400, 'บอกเหตุผลสั้น ๆ ให้ร้านต้นทางทราบ');
      const auto = b.auto === true;
      const target = auto ? await nearestShop(db, province, it.shop_code) : text(b.target_shop_code, 20);
      if (!target) throw new HttpError(409, 'ยังไม่มีร้านอื่นเปิดรับงานในระบบ');
      if (target === it.shop_code) throw new HttpError(400, 'เลือกร้านปลายทางที่ไม่ใช่ร้านเจ้าของแบบ');
      const { rows: [dst] } = await db.query('SELECT accepting FROM shops WHERE shop_code = $1', [target]);
      if (!dst) throw new HttpError(404, 'ไม่พบร้านปลายทาง');
      if (!dst.accepting) throw new HttpError(409, 'ร้านปลายทางปิดรับงานชั่วคราว เลือกร้านอื่น');
      const { rows: [dup] } = await db.query(`SELECT 1 FROM print_transfer_requests WHERE showcase_id = $1 AND buyer_id = $2 AND status = 'PENDING'`, [it.showcase_id, user.id]);
      if (dup) throw new HttpError(409, 'คุณส่งคำขอสำหรับผลงานนี้ไปแล้ว รอร้านต้นทางตอบก่อน');
      const { rows: [r] } = await db.query(
        `INSERT INTO print_transfer_requests (showcase_id, source_shop_code, target_shop_code, buyer_id, reason, buyer_province, auto_picked)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [it.showcase_id, it.shop_code, target, user.id, reason, province, auto]);
      const { rows: [row] } = await db.query(`SELECT ${OUT_COLS} ${OUT_FROM} WHERE r.id = $1`, [r.id]);
      json(res, 201, transferOut(row));
      return true;
    }

    // ลูกค้าเห็นผลการตัดสินแล้ว → ไม่ต้องแจ้งเตือนซ้ำ
    if (req.method === 'POST' && parts.length === 3 && parts[2] === 'seen') {
      await db.query(`UPDATE print_transfer_requests SET buyer_seen_at = now() WHERE id = $1 AND buyer_id = $2 AND status <> 'PENDING'`, [Number(parts[1]) || 0, user.id]);
      json(res, 200, { ok: true });
      return true;
    }
    return false;
  }

  // ----- ฝั่งร้านเจ้าของแบบ -----
  if (parts[0] === 'seller' && parts[1] === 'transfer-requests') {
    const user = await requireUser(db, req, 'seller');
    if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
    if (req.method === 'GET' && parts.length === 2) {
      json(res, 200, await shopTransfers(db, user.shop_code));
      return true;
    }
    const action = parts[3];
    if (req.method === 'POST' && parts.length === 4 && (action === 'approve' || action === 'reject')) {
      const { rowCount } = await db.query(
        `UPDATE print_transfer_requests SET status = $3, decided_at = now()
          WHERE id = $1 AND source_shop_code = $2 AND status = 'PENDING'`,
        [Number(parts[2]) || 0, user.shop_code, action === 'approve' ? 'APPROVED' : 'REJECTED']);
      if (!rowCount) throw new HttpError(409, 'คำขอนี้ถูกตอบไปแล้ว หรือไม่ใช่คำขอของร้านคุณ');
      json(res, 200, await shopTransfers(db, user.shop_code));
      return true;
    }
    return false;
  }
  return false;
}
