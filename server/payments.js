/**
 * @file server/payments.js
 * @description จ่ายเงินด้วย QR พร้อมเพย์ + ตรวจสลิปอัตโนมัติ
 * @access Private (User — ต้องล็อกอิน) — ผู้ซื้อของคำสั่งซื้อ / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN) (ตรวจสลิป)
 * @dependencies server/http.js, server/shop-payment-expiry.js, server/promos.js, server/payments-core.js, server/plans.js, server/sessions.js
 *               server/boost-lib.js (แพ็กเครดิต Boost) — ตาราง: shop_payments
 *
 * ใช้กับการจ่ายเงิน 2 แบบ (ระบบเดียวกันทุกขั้นตอน):
 *   order = ลูกค้าจ่ายค่าคำสั่งซื้อ       /api/orders/:code/payment-qr | verify-slip
 *   shop  = ร้านจ่ายค่าแพ็กเกจ/เติมกระเป๋า/ซื้อ Boost  /api/seller/payments/:code/payment-qr | verify-slip | simulate | cancel
 *
 * Workflow ของการจ่าย 1 ครั้ง:
 *   1. ขอ QR → GET .../payment-qr
 *        ระบบ "ล็อกเศษสตางค์" ที่ยังว่าง เช่น ยอด 350 → 350.14 ใช้ได้ 15 นาที
 *        เศษนี้ต้องไม่ซ้ำกับ "ทุกการจ่ายที่รออยู่" ทั้งของลูกค้าและของร้าน เพราะทุกคนโอนเข้าบัญชีกลางบัญชีเดียวกัน
 *        แล้วสร้างข้อความ QR พร้อมเพย์ (มาตรฐาน EMVCo) ที่ฝังเลขบัญชีกลาง + ยอด 350.14 ไว้แล้ว
 *   2. สแกนจ่ายในแอปธนาคาร → อัปโหลดสลิป → POST .../verify-slip
 *        ส่งรูปให้บริการตรวจสลิป (server/slip.js) แล้วเช็ก 3 ข้อ:
 *          ① สลิปจริง และไม่เคยใช้ในระบบเรา   ② ผู้รับคือบัญชีกลาง CraftNull   ③ ยอดตรงกับยอดที่ล็อกไว้ "ทุกสตางค์"
 *        ผ่านครบ → order: สถานะ escrow_held (เงินพักในระบบ 100%)
 *                 shop:  เปิดแพ็กเกจ 30 วัน / เพิ่มเงินในกระเป๋าค่าส่ง
 *   3. ถ้าเลย 15 นาที → order: ยกเลิกคำสั่งซื้ออัตโนมัติ (Soft-Cancel, server/order-expiration.js) คืนเศษสตางค์ทันที
 *                       shop:  QR หมดอายุ กด "สร้าง QR ใหม่" = POST .../payment-qr
 *                              ค้างเกิน 30 นาที = expired · กดยกเลิก = cancelled (server/shop-payment-expiry.js)
 *
 * ตั้งค่าในไฟล์ .env:
 *   CLEARING_PROMPTPAY_ID     เลขพร้อมเพย์ของบัญชีพักเงินกลาง (เบอร์มือถือ / เลขนิติบุคคล 13 หลัก)
 *   CLEARING_ACCOUNT_NAMES    ชื่อบัญชีผู้รับที่ยอมรับ คั่นด้วยจุลภาค เช่น "บจก. คราฟท์นัล,CRAFTNULL CO LTD"
 *   SLIP_PROVIDER + คีย์       ดู server/slip.js
 */
import { randomInt } from 'node:crypto';
import { HttpError, json, readBody, readJson, text } from './http.js';
import { evaluatePromo, releasePromo, reservePromo } from './promos.js';
import { allocate, applyShopPayment, fmt2, KINDS, MAX_SLIP, mine, qrOut, simulateAllowed, verifySlip } from './payments-core.js';
import { PLAN_DAYS, PLANS } from './plans.js';
import { requireUser } from './sessions.js';
import { BOOST_PACKS } from './boost-lib.js';
import { expireByCode } from './order-expiration.js';
import { cancelShopPayment, expireShopPayments, PENDING_MINUTES } from './shop-payment-expiry.js';

// ชื่อที่โมดูลอื่น import จากไฟล์นี้ — ย้ายไปไฟล์ย่อยแล้ว ส่งต่อไว้ให้ใช้ชื่อเดิมได้
export { simulateAllowed } from './payments-core.js';

/* ---------- การจ่ายของร้าน: สร้างรายการ (เรียกจาก server/seller.js) ---------- */
/* สร้างรายการชำระของร้าน
   promo = ผลจาก evaluatePromo (โค้ดแพ็กเกจ) → amount ที่ส่งมาคือยอดหลังหักแล้ว / ยอด 0 = เปิดแพ็กเกจทันทีไม่ต้องสแกน QR
   คืนค่า: แถว shop_payments (status 'paid' เมื่อยอดเป็น 0) */
export async function createShopPayment(db, user, purpose, amount, promo = null, listPrice = amount) {
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
  const promoCode = promo?.code || null;
  await expireShopPayments(db, { shopCode: user.shop_code });   // รายการเก่าที่หมดเวลา ไม่เอากลับมาใช้
  // มีรายการแบบเดียวกันที่ยังไม่จ่ายอยู่แล้ว (ยอดและโค้ดเดียวกัน) → ใช้อันเดิม (กดซ้ำไม่สร้างรายการรก)
  if (amount > 0) {
    const { rows: [old] } = await db.query(
      `SELECT * FROM shop_payments WHERE shop_code = $1 AND purpose = $2 AND status = 'pending' AND amount_thb = $3 AND promo_code IS NOT DISTINCT FROM $4
        ORDER BY id DESC LIMIT 1`, [user.shop_code, purpose, amount, promoCode]);
    if (old) return old;
  }
  return db.transaction(async tx => {
    // ยกเลิกรายการค้างแบบอื่น ๆ ของร้าน (เช่น เปลี่ยนใจจาก Starter เป็น Pro) คืนเศษสตางค์ และคืนสิทธิ์โค้ดที่จองไว้
    const { rows: gone } = await tx.query(
      `UPDATE shop_payments SET status = 'cancelled', locked_amount = NULL WHERE shop_code = $1 AND status = 'pending' RETURNING id`, [user.shop_code]);
    if (gone.length) await releasePromo(tx, { shopPaymentIds: gone.map(r => r.id) });
    // ตรวจโค้ดซ้ำในธุรกรรมนี้ (กันใช้สิทธิ์ซ้อนกัน)
    const ev = promo ? await evaluatePromo(tx, promo.code, promo.ctx, { lock: true }) : null;
    if (ev && ev.discount !== promo.discount) throw new HttpError(409, 'เงื่อนไขโค้ดเปลี่ยนไป ลองใส่โค้ดใหม่อีกครั้ง');
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < 10; i++) {
      const code = 'PAY-' + Array.from({ length: 6 }, () => L[randomInt(L.length)]).join('');
      const { rows: [dup] } = await tx.query('SELECT 1 FROM shop_payments WHERE payment_code = $1', [code]);
      if (dup) continue;
      const free = amount <= 0;
      const { rows: [r] } = await tx.query(
        `INSERT INTO shop_payments (payment_code, shop_code, purpose, amount_thb, created_by, promo_code, list_price_thb, discount_thb, status, paid_amount, paid_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [code, user.shop_code, purpose, Math.max(0, amount), user.id, promoCode, listPrice, ev?.discount || 0,
          free ? 'paid' : 'pending', free ? 0 : null, free ? new Date() : null]);
      if (ev) await reservePromo(tx, ev, { userId: user.id, shopCode: user.shop_code, shopPaymentId: r.id });
      if (free) await applyShopPayment(tx, r, 0, `โค้ด ${promoCode}`);   // ส่วนลด 100% = เปิดแพ็กเกจทันที
      return r;
    }
    throw new HttpError(500, 'สร้างรายการชำระเงินไม่สำเร็จ ลองใหม่อีกครั้ง');
  });
}

/* ข้อมูลรายการจ่ายของร้าน สำหรับหน้าหลังบ้าน */
export const shopPaymentOut = r => r && ({
  code: r.payment_code, purpose: r.purpose, amount: Number(r.amount_thb), status: r.status,
  label: r.purpose === 'wallet' ? `เติมกระเป๋าค่าส่ง ${fmt2(r.amount_thb)}`
    : BOOST_PACKS[r.purpose] ? `Boost Credits ${BOOST_PACKS[r.purpose].credits.toLocaleString('th-TH')} เครดิต`
    : `แพ็กเกจ ${PLANS[r.purpose.slice(5)].label} ${PLAN_DAYS} วัน`,
  paid_at: r.paid_at, created_at: r.created_at,
  // เหลือเวลาแจ้งเตือนอีกกี่มิลลิวินาที (ครบ 30 นาที = เลิกแจ้ง) หน้าเว็บใช้ตั้งเวลาซ่อนแบนเนอร์
  open_ms: r.status === 'pending' ? Math.max(0, new Date(r.created_at).getTime() + PENDING_MINUTES * 60_000 - Date.now()) : 0,
  // โค้ดส่วนลดแพ็กเกจ: ราคาเต็ม − ส่วนลด = amount
  promo_code: r.promo_code || null, discount: Number(r.discount_thb) || 0, list_price: r.list_price_thb == null ? Number(r.amount_thb) : Number(r.list_price_thb),
});

export async function handlePayments(db, req, res, parts) {
  // /api/orders/:code/(payment-qr|verify-slip)  หรือ  /api/seller/payments/:code/(payment-qr|verify-slip|simulate|cancel)
  let kind, code, action;
  if (parts[0] === 'orders' && parts.length === 3 && ['payment-qr', 'verify-slip'].includes(parts[2])) [kind, code, action] = ['order', parts[1], parts[2]];
  else if (parts[0] === 'seller' && parts[1] === 'payments' && parts.length === 4) [kind, code, action] = ['shop', parts[2], parts[3]];
  else return false;
  const user = await requireUser(db, req);
  code = text(code, 30);
  // [RULE] คำสั่งซื้อที่หมดเวลาแล้ว → ยกเลิกก่อนทำอะไรต่อ (ไม่ต้องรอรอบกวาดทุก 1 นาที) → ขอ QR / ตรวจสลิป จะได้ 409
  if (kind === 'order') await expireByCode(db, code);
  else await expireShopPayments(db, { shopCode: user.shop_code || '', code });

  // [PROCESS] ร้านกด "ยกเลิก" บนแบนเนอร์รอชำระ (กดซ้ำได้ — ปิดไปแล้วตอบสถานะเดิม)
  if (kind === 'shop' && action === 'cancel' && req.method === 'POST') {
    const status = await db.transaction(async tx => {
      const r = await mine(tx, 'shop', user, code);
      if (r.status === 'paid') throw new HttpError(409, 'รายการนี้ชำระเงินแล้ว ยกเลิกไม่ได้');
      if (r.status !== 'pending') return r.status;
      await cancelShopPayment(tx, r);
      return 'cancelled';
    });
    json(res, 200, { ok: true, status });
    return true;
  }

  if (action === 'payment-qr' && (req.method === 'GET' || req.method === 'POST')) {
    // GET = ขอ QR (ยังไม่มีก็สร้างให้) / POST = "สร้าง QR ใหม่" หลังหมดอายุ
    json(res, 200, qrOut(kind, await allocate(db, kind, user, code, req.method === 'POST')));
    return true;
  }
  if (action === 'verify-slip' && req.method === 'POST') {
    const done = await verifySlip(db, kind, user, code, await readBody(req, MAX_SLIP));
    json(res, 200, { ok: true, order_id: done, ref: done });
    return true;
  }
  // จำลองว่าร้านจ่ายแล้ว (เฉพาะเครื่องนักพัฒนาที่ยังไม่ได้ต่อระบบตรวจสลิป) — การจ่ายของลูกค้าใช้ปุ่ม /pay เดิม
  if (kind === 'shop' && action === 'simulate' && req.method === 'POST') {
    await readJson(req);
    if (!simulateAllowed()) throw new HttpError(403, 'กรุณาอัปโหลดสลิปเพื่อยืนยันการชำระเงิน');
    await db.transaction(async tx => {
      const r = await mine(tx, 'shop', user, code);
      if (r.status !== 'pending') throw new HttpError(409, KINDS.shop.closedMsg);
      await KINDS.shop.paid(tx, r, Number(r.locked_amount ?? r.amount_thb), 'จำลอง');
    });
    json(res, 200, { ok: true, ref: code });
    return true;
  }
  return false;
}
