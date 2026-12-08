/**
 * @file server/boost.js
 * @description Boost Credits — ร้านใช้เครดิตดันการมองเห็น (คะแนนแนะนำ +7 / แถบร้านแนะนำหน้า /explore)
 * @access Private (Shop Owner — ร้านของตัวเอง) / POST /api/shops/:code/boost-click = Public (ผู้ซื้อกดเลือกร้าน)
 * @dependencies server/http.js, server/seller-lib.js, server/payments.js, server/sessions.js, server/boost-lib.js, src/lib/recommend.js
 *               ตาราง: shops (boost_credits, is_boost_active), boost_transactions, shop_payments
 *
 *   GET   /api/seller/boost          → { credits, active, cost_per_click, packs, plan_grant, history }
 *   PATCH /api/seller/boost          { active } → เปิด/ปิด Boost (เปิดได้เมื่อเครดิตพอหักอย่างน้อย 1 ครั้ง)
 *   POST  /api/seller/boost/topup    { pack: 'boost_50' | 'boost_199' | 'boost_499' } → รายการชำระ QR พร้อมเพย์
 *   POST  /api/shops/:code/boost-click { source: 'quote' | 'explore' } → { charged }
 *
 * [RULE] เครดิตได้จาก 2 ทาง: แพ็กเกจ (Starter 150 / Pro Studio 400 ทุกครั้งที่จ่ายค่าแพ็กเกจ 30 วัน) + ซื้อเพิ่มด้วย QR
 * [RULE] หัก 2 เครดิตเมื่อผู้ซื้อกดเลือกร้านที่ Boost อยู่ — ผู้ซื้อคนเดิม (บัญชี/คุกกี้) หรือ IP เดิม หักร้านเดิมได้ 1 ครั้งต่อ 24 ชม.
 *        เจ้าของร้านกดร้านตัวเองไม่หัก / เครดิตเหลือไม่พอหักครั้งถัดไป → ปิด Boost ให้อัตโนมัติ
 * [RULE] ไม่ส่งจำนวนเครดิตของร้านออกไปหน้าสาธารณะ
 */
import { createHash, randomBytes } from 'node:crypto';
import { cookies, HttpError, json, readJson, setCookie, text } from './http.js';
import { myShop } from './seller-lib.js';
import { createShopPayment, shopPaymentOut } from './payments.js';
import { currentUser } from './sessions.js';
import { BOOST_CLICK_COST } from '../src/lib/recommend.js';
import { BOOST_PACKS, PLAN_BOOST_GRANT } from './boost-lib.js';

const VIEWER_COOKIE = 'cn_bv';
const hash = v => createHash('sha256').update('craftnull-boost|' + v).digest('hex').slice(0, 40);

/** ผู้ซื้อคนนี้คือใคร (แฮช) — ล็อกอิน = บัญชี / ไม่ล็อกอิน = คุกกี้สุ่ม (สร้างให้ถ้ายังไม่มี) */
function viewerKey(req, res, user) {
  if (user) return hash('u:' + user.id);
  let v = cookies(req)[VIEWER_COOKIE];
  if (!/^[a-f0-9]{32}$/.test(v || '')) { v = randomBytes(16).toString('hex'); setCookie(res, req, VIEWER_COOKIE, v, 365 * 86400); }
  return hash('a:' + v);
}
const ipOf = req => (req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '').slice(0, 64);

/* หักเครดิต 1 ครั้งจากการกดของผู้ซื้อ → true = หักแล้ว */
async function chargeClick(db, shopCode, viewer, ip, source) {
  return db.transaction(async tx => {
    const { rows: [s] } = await tx.query('SELECT boost_credits, is_boost_active FROM shops WHERE shop_code = $1 AND NOT is_sandbox FOR UPDATE', [shopCode]);
    if (!s || !s.is_boost_active || s.boost_credits < BOOST_CLICK_COST) return false;
    // [RULE] กันกดรัว: คนเดิมหรือ IP เดิม หักร้านเดิมได้ 1 ครั้งต่อ 24 ชม.
    const { rows: [dup] } = await tx.query(
      `SELECT 1 FROM boost_transactions WHERE shop_id = $1 AND type = 'CLICK_SPEND' AND created_at > now() - interval '24 hours'
          AND (viewer_key = $2 OR ip_key = $3) LIMIT 1`, [shopCode, viewer, ip]);
    if (dup) return false;
    const left = s.boost_credits - BOOST_CLICK_COST;
    await tx.query('UPDATE shops SET boost_credits = $1, is_boost_active = $2 WHERE shop_code = $3', [left, left >= BOOST_CLICK_COST, shopCode]);
    await tx.query(`INSERT INTO boost_transactions (shop_id, type, credits_delta, viewer_key, ip_key, source) VALUES ($1, 'CLICK_SPEND', $2, $3, $4, $5)`,
      [shopCode, -BOOST_CLICK_COST, viewer, ip, source]);
    return true;
  });
}

const boostState = async (db, code) => {
  const [{ rows: [s] }, { rows: history }] = await Promise.all([
    db.query('SELECT boost_credits, is_boost_active FROM shops WHERE shop_code = $1', [code]),
    db.query(`SELECT type, credits_delta, amount_thb::float8 AS amount_thb, source, created_at FROM boost_transactions
               WHERE shop_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20`, [code]),
  ]);
  const { rows: [clicks] } = await db.query(
    `SELECT count(*)::int AS n FROM boost_transactions WHERE shop_id = $1 AND type = 'CLICK_SPEND' AND created_at > now() - interval '30 days'`, [code]);
  return {
    credits: s.boost_credits, active: s.is_boost_active, cost_per_click: BOOST_CLICK_COST, clicks_30d: clicks.n,
    packs: Object.entries(BOOST_PACKS).map(([key, p]) => ({ key, ...p })), plan_grant: PLAN_BOOST_GRANT,
    history,
  };
};

export async function handleBoost(db, req, res, parts) {
  // ---------- ผู้ซื้อกดเลือกร้านที่ Boost (สาธารณะ) ----------
  if (req.method === 'POST' && parts[0] === 'shops' && parts[2] === 'boost-click' && parts.length === 3) {
    const body = await readJson(req);
    const code = text(parts[1], 30), source = ['quote', 'explore'].includes(body.source) ? body.source : 'quote';
    const user = await currentUser(db, req).catch(() => null);
    if (user?.shop_code === code) return json(res, 200, { charged: false }), true;   // เจ้าของร้านกดร้านตัวเอง
    const charged = await chargeClick(db, code, viewerKey(req, res, user), hash('ip:' + ipOf(req)), source);
    return json(res, 200, { charged }), true;
  }

  if (parts[0] !== 'seller' || parts[1] !== 'boost') return false;
  const { user, row } = await myShop(db, req);
  const code = row.shop_code;

  if (req.method === 'GET' && parts.length === 2) return json(res, 200, await boostState(db, code)), true;

  if (req.method === 'PATCH' && parts.length === 2) {
    const active = (await readJson(req)).active === true;
    // [RULE] เปิด Boost ได้เมื่อเครดิตพอหักอย่างน้อย 1 ครั้ง (ร้าน Free ก็เปิดได้ถ้าซื้อเครดิตแล้ว)
    const { rowCount } = await db.query(
      'UPDATE shops SET is_boost_active = $1 WHERE shop_code = $2 AND (NOT $1 OR boost_credits >= $3)', [active, code, BOOST_CLICK_COST]);
    if (!rowCount) throw new HttpError(409, `เครดิตไม่พอ ต้องมีอย่างน้อย ${BOOST_CLICK_COST} เครดิต — ซื้อเครดิตเพิ่มก่อนเปิด Boost`);
    return json(res, 200, await boostState(db, code)), true;
  }

  if (req.method === 'POST' && parts[2] === 'topup' && parts.length === 3) {
    const pack = (await readJson(req)).pack;
    if (!BOOST_PACKS[pack]) throw new HttpError(400, 'เลือกแพ็กเครดิต ฿50 / ฿199 / ฿499');
    const pay = await createShopPayment(db, user, pack, BOOST_PACKS[pack].thb);
    return json(res, 200, { payment: shopPaymentOut(pay) }), true;
  }
  return false;
}
