/**
 * @file server/promos.js
 * @description โค้ดส่วนลด (ตาราง promo_codes / promo_redemptions)
 * @access Public (ตรวจโค้ด) / Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) (โค้ดร้าน) / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN) (โค้ดแพลตฟอร์ม)
 * @dependencies server/http.js, server/promos-lib.js, server/sessions.js, server/plans.js
 *               ตาราง: promo_codes, shops
 *
 * โค้ด 2 แบบ:
 *   โค้ดร้าน      shop_id = รหัสร้าน  ร้าน Starter / Pro Studio สร้างเองที่ /dashboard?tab=promotions
 *                  ใช้ได้เฉพาะงานสั่งพิมพ์ของร้านนั้น — ร้านรับส่วนลดเอง (ยอดที่ร้านได้ = ยอดหลังหักส่วนลด)
 *   โค้ดแพลตฟอร์ม shop_id = NULL       Super Admin สร้างที่ /admin/promos
 *                  scope PRINT_ORDER / SUBSCRIPTION / ALL — งานสั่งพิมพ์: แพลตฟอร์มออกส่วนลดให้ ร้านยังได้ยอดเต็ม
 *
 * ส่วนลดคิดจาก "ค่าพิมพ์" (หลังส่วนลดสั่งเยอะของร้านแล้ว ไม่รวมค่าส่ง) หรือราคาแพ็กเกจ
 * สิทธิ์ถูก "จอง" ตอนสร้างคำสั่งซื้อ/รายการชำระ (used_count + 1) และคืนเมื่อยกเลิก
 * per_user_limit: งานสั่งพิมพ์นับต่อบัญชีผู้ซื้อ / แพ็กเกจนับต่อร้าน
 *
 * เส้นทาง:
 *   POST   /api/promos/check              { code, shop_code, amount } → ตรวจโค้ดงานสั่งพิมพ์ (หน้า /quote)
 *   GET    /api/seller/promos             โค้ดของร้านฉัน
 *   POST   /api/seller/promos             สร้าง (Starter+)
 *   PATCH  /api/seller/promos/:id         แก้ / เปิด-ปิด
 *   DELETE /api/seller/promos/:id         ลบ (เฉพาะโค้ดที่ยังไม่มีคนใช้)
 *   GET    /api/admin/promos              ทุกโค้ด (Super Admin)
 *   POST   /api/admin/promos              สร้างโค้ดแพลตฟอร์ม (ต้องยืนยันรหัสผู้ดูแล)
 *   PATCH  /api/admin/promos/:id          แก้ / เปิด-ปิด (ต้องยืนยันรหัสผู้ดูแล)
 */
import { HttpError, json, readJson, text } from './http.js';
import { cleanPromo, evaluatePromo, insertPromo, promoOut, updatePromo } from './promos-lib.js';
import { currentUser, requireUser } from './sessions.js';
import { effectivePlan, requireFeature } from './plans.js';

// ชื่อที่โมดูลอื่น import จากไฟล์นี้ — ย้ายไปไฟล์ย่อยแล้ว ส่งต่อไว้ให้ใช้ชื่อเดิมได้
export { evaluatePromo, releasePromo, reservePromo } from './promos-lib.js';

/* เส้นทางของแอดมิน (เรียกจาก server/admin.js ที่ตรวจสิทธิ์ Super Admin + รหัสยืนยันแล้ว) */
export async function adminPromos(db, req, res, id, { user, audit, sudoWrite }) {
  if (req.method === 'GET' && !id) {
    const { rows } = await db.query(
      `SELECT p.*, s.shop_name FROM promo_codes p LEFT JOIN shops s ON s.shop_code = p.shop_id ORDER BY p.shop_id IS NOT NULL, p.created_at DESC LIMIT 500`);
    json(res, 200, rows.map(r => ({ ...promoOut(r), shop_name: r.shop_name || null })));
    return true;
  }
  if (req.method === 'POST' && !id) {
    const o = cleanPromo(await readJson(req), { admin: true });
    if (o.discount_type === 'PERCENT' && o.discount_value >= 100 && (o.scope || 'ALL') !== 'SUBSCRIPTION')
      throw new HttpError(400, 'ส่วนลด 100% ใช้ได้กับแพ็กเกจร้านค้าเท่านั้น (งานสั่งพิมพ์ต้องมียอดชำระ)');
    const p = await db.transaction(async tx => {
      await sudoWrite(tx);
      const p = await insertPromo(tx, o, { created_by: user.id });
      await audit(tx, 'PROMO_CREATE', 'promo_codes', p.id, null, promoOut(p));
      return p;
    });
    json(res, 201, promoOut(p));
    return true;
  }
  if (req.method === 'PATCH' && id) {
    const o = cleanPromo(await readJson(req), { admin: true, partial: true });
    delete o.code;
    const p = await db.transaction(async tx => {
      await sudoWrite(tx);
      const { rows: [old] } = await tx.query('SELECT * FROM promo_codes WHERE id = $1 FOR UPDATE', [id]);
      if (!old) throw new HttpError(404, 'ไม่พบโค้ดนี้');
      // โค้ดของร้าน: แอดมินปิดได้อย่างเดียว (ห้ามแก้เงื่อนไขที่ร้านตั้ง)
      const patch = old.shop_id ? ('is_active' in o ? { is_active: o.is_active } : {}) : o;
      const p = await updatePromo(tx, id, patch);
      await audit(tx, 'PROMO_UPDATE', 'promo_codes', id, promoOut(old), promoOut(p));
      return p;
    });
    json(res, 200, promoOut(p));
    return true;
  }
  return false;
}

export async function handlePromos(db, req, res, parts) {
  // ---------- ลูกค้าตรวจโค้ดงานสั่งพิมพ์ ----------
  if (parts[0] === 'promos' && parts[1] === 'check' && parts.length === 2 && req.method === 'POST') {
    const b = await readJson(req);
    const user = await currentUser(db, req);
    const shopCode = text(b.shop_code, 20);
    const { rows: [s] } = await db.query('SELECT shop_code FROM shops WHERE shop_code = $1 AND NOT is_sandbox', [shopCode]);
    if (!s) throw new HttpError(404, 'เลือกร้านก่อนใช้โค้ด');
    const ev = await evaluatePromo(db, b.code, { scope: 'PRINT_ORDER', shopCode, userId: user?.id ?? null, amount: b.amount });
    json(res, 200, { code: ev.code, discount_thb: ev.discount, label: ev.label, funded_by: ev.funded_by, note: ev.promo.note,
      min_spend_thb: Number(ev.promo.min_spend_thb) });
    return true;
  }

  // ---------- ร้านจัดการโค้ดของตัวเอง ----------
  if (parts[0] !== 'seller' || parts[1] !== 'promos' || parts.length > 3) return false;
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
  const { rows: [row] } = await db.query('SELECT saas_plan, plan_expires_at FROM shops WHERE shop_code = $1', [user.shop_code]);
  const plan = effectivePlan(row);
  const id = parts[2] ? Number(parts[2]) : null;
  if (parts[2] && !Number.isInteger(id)) throw new HttpError(404, 'ไม่พบโค้ดนี้');

  if (req.method === 'GET' && !id) {
    const { rows } = await db.query('SELECT * FROM promo_codes WHERE shop_id = $1 ORDER BY created_at DESC', [user.shop_code]);
    json(res, 200, { plan, can: plan !== 'free', promos: rows.map(promoOut) });
    return true;
  }
  requireFeature(plan, 'promo_codes');   // Free ดูรายการได้ แต่สร้าง/แก้ไม่ได้
  if (req.method === 'POST' && !id) {
    const o = cleanPromo(await readJson(req), { admin: false });
    const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM promo_codes WHERE shop_id = $1 AND is_active', [user.shop_code]);
    if (n >= 20) throw new HttpError(400, 'เปิดใช้โค้ดพร้อมกันได้สูงสุด 20 โค้ด ปิดโค้ดเก่าก่อน');
    const p = await insertPromo(db, o, { scope: 'PRINT_ORDER', shop_id: user.shop_code, created_by: user.id });
    json(res, 201, promoOut(p));
    return true;
  }
  if (req.method === 'PATCH' && id) {
    const o = cleanPromo(await readJson(req), { admin: false, partial: true });
    delete o.code;
    const p = await updatePromo(db, id, o, 'AND shop_id = $' + (Object.keys(o).length + 2), [user.shop_code]);
    json(res, 200, promoOut(p));
    return true;
  }
  if (req.method === 'DELETE' && id) {
    const { rows: [p] } = await db.query('SELECT used_count FROM promo_codes WHERE id = $1 AND shop_id = $2', [id, user.shop_code]);
    if (!p) throw new HttpError(404, 'ไม่พบโค้ดนี้');
    if (p.used_count > 0) throw new HttpError(409, 'โค้ดนี้มีลูกค้าใช้แล้ว ลบไม่ได้ ใช้ปุ่ม "ปิดใช้งาน" แทน');
    await db.query('DELETE FROM promo_codes WHERE id = $1', [id]);
    json(res, 200, { ok: true });
    return true;
  }
  throw new HttpError(405, 'ไม่รองรับคำขอนี้');
}
