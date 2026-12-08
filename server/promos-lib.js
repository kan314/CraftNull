/**
 * @file server/promos-lib.js
 * @description โค้ดส่วนลด: ตรวจโค้ดกับงาน/แพ็กเกจ, จองและคืนสิทธิ์ใช้โค้ด, ตรวจค่าจากฟอร์ม และบันทึก/แก้โค้ด
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้)
 * @dependencies server/http.js, server/plans.js
 *               ตาราง: promo_codes, promo_redemptions
 */
import { HttpError, text } from './http.js';
import { PLANS } from './plans.js';

const SCOPES = ['ALL', 'PRINT_ORDER', 'SUBSCRIPTION'];
const money = n => '฿' + Number(n).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const round2 = n => Math.round(n * 100) / 100;
export const normCode = c => String(c || '').trim().toUpperCase().replace(/\s+/g, '');

/* ข้อความสั้นของโค้ด เช่น "ลด 10% (สูงสุด ฿100)" / "ลด ฿191" */
export function promoLabel(p) {
  const v = Number(p.discount_value);
  if (p.discount_type === 'PERCENT') return v >= 100 ? 'ฟรี 100%' : `ลด ${+v.toFixed(2)}%${p.max_discount_thb ? ` (สูงสุด ${money(p.max_discount_thb)})` : ''}`;
  return `ลด ${money(v)}`;
}

export const promoOut = p => ({
  id: p.id, code: p.code, discount_type: p.discount_type, discount_value: Number(p.discount_value), scope: p.scope,
  shop_id: p.shop_id, plan_key: p.plan_key, max_discount_thb: p.max_discount_thb == null ? null : Number(p.max_discount_thb),
  min_spend_thb: Number(p.min_spend_thb), usage_limit: p.usage_limit, per_user_limit: p.per_user_limit, used_count: p.used_count,
  expires_at: p.expires_at, is_active: p.is_active, note: p.note, created_at: p.created_at, label: promoLabel(p),
  expired: !!p.expires_at && new Date(p.expires_at) <= new Date(),
});

/* ตรวจโค้ด → { promo, discount, funded_by, label } หรือโยน 400 พร้อมเหตุผลที่ลูกค้าอ่านเข้าใจ
   q = db หรือ tx (ใน tx ใช้ lock = true เพื่อกันใช้สิทธิ์ซ้อนกัน)
   ctx: { scope: 'PRINT_ORDER' | 'SUBSCRIPTION', shopCode, userId, amount, plan } */
export async function evaluatePromo(q, code, ctx, { lock = false } = {}) {
  const c = normCode(code);
  if (!/^[A-Z0-9_-]{3,24}$/.test(c)) throw new HttpError(400, 'รูปแบบโค้ดไม่ถูกต้อง');
  const { rows: [p] } = await q.query(`SELECT * FROM promo_codes WHERE code = $1${lock ? ' FOR UPDATE' : ''}`, [c]);
  if (!p || !p.is_active) throw new HttpError(400, `ไม่พบโค้ด ${c} หรือโค้ดนี้ปิดใช้งานแล้ว`);
  if (p.expires_at && new Date(p.expires_at) <= new Date()) throw new HttpError(400, `โค้ด ${c} หมดอายุแล้ว`);
  if (p.scope !== 'ALL' && p.scope !== ctx.scope)
    throw new HttpError(400, p.scope === 'SUBSCRIPTION' ? `โค้ด ${c} ใช้ได้กับการซื้อแพ็กเกจร้านค้าเท่านั้น` : `โค้ด ${c} ใช้ได้กับงานสั่งพิมพ์เท่านั้น`);
  if (ctx.scope === 'PRINT_ORDER' && p.shop_id && p.shop_id !== ctx.shopCode) throw new HttpError(400, `โค้ด ${c} ใช้ได้เฉพาะร้านที่ออกโค้ดเท่านั้น`);
  if (ctx.scope === 'SUBSCRIPTION' && p.plan_key && p.plan_key !== ctx.plan) throw new HttpError(400, `โค้ด ${c} ใช้ได้กับแพ็กเกจ ${PLANS[p.plan_key].label} เท่านั้น`);
  if (p.usage_limit != null && p.used_count >= p.usage_limit) throw new HttpError(400, `โค้ด ${c} ถูกใช้ครบจำนวนแล้ว`);
  const amount = Number(ctx.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'ยังไม่มียอดให้ใช้โค้ด');
  if (amount < Number(p.min_spend_thb)) throw new HttpError(400, `โค้ด ${c} ใช้ได้เมื่อยอด${ctx.scope === 'PRINT_ORDER' ? 'ค่าพิมพ์' : ''}ตั้งแต่ ${money(p.min_spend_thb)} ขึ้นไป`);
  // สิทธิ์ต่อคน (งานสั่งพิมพ์) / ต่อร้าน (แพ็กเกจ) — ไม่รู้ตัวผู้ใช้ (ยังไม่ล็อกอิน) = ตรวจซ้ำตอนสร้างคำสั่งซื้อ
  const who = ctx.scope === 'SUBSCRIPTION' ? ['shop_code', ctx.shopCode] : ['user_id', ctx.userId];
  if (who[1] != null) {
    const { rows: [{ n }] } = await q.query(`SELECT count(*)::int AS n FROM promo_redemptions WHERE promo_id = $1 AND ${who[0]} = $2`, [p.id, who[1]]);
    if (n >= p.per_user_limit) throw new HttpError(400, ctx.scope === 'SUBSCRIPTION' ? `ร้านนี้ใช้โค้ด ${c} ครบสิทธิ์แล้ว` : `บัญชีนี้ใช้โค้ด ${c} ครบสิทธิ์แล้ว`);
  }
  let discount = p.discount_type === 'PERCENT' ? amount * Number(p.discount_value) / 100 : Number(p.discount_value);
  if (p.max_discount_thb != null) discount = Math.min(discount, Number(p.max_discount_thb));
  discount = round2(Math.min(amount, discount));
  return { promo: p, code: c, discount, label: promoLabel(p), funded_by: p.shop_id ? 'shop' : 'platform' };
}

/* จองสิทธิ์ (ใน transaction เดียวกับการสร้างคำสั่งซื้อ/รายการชำระ) */
export async function reservePromo(tx, ev, { userId = null, shopCode = null, orderId = null, shopPaymentId = null }) {
  const { rowCount } = await tx.query(
    'UPDATE promo_codes SET used_count = used_count + 1 WHERE id = $1 AND (usage_limit IS NULL OR used_count < usage_limit)', [ev.promo.id]);
  if (!rowCount) throw new HttpError(409, `โค้ด ${ev.code} ถูกใช้ครบจำนวนแล้ว`);
  await tx.query(
    'INSERT INTO promo_redemptions (promo_id, user_id, shop_code, order_id, shop_payment_id, discount_thb) VALUES ($1,$2,$3,$4,$5,$6)',
    [ev.promo.id, userId, shopCode, orderId, shopPaymentId, ev.discount]);
}

/* คืนสิทธิ์เมื่อคำสั่งซื้อ/รายการชำระถูกยกเลิก */
export async function releasePromo(tx, { orderId = null, shopPaymentIds = null }) {
  const { rows } = orderId
    ? await tx.query('DELETE FROM promo_redemptions WHERE order_id = $1 RETURNING promo_id', [orderId])
    : await tx.query('DELETE FROM promo_redemptions WHERE shop_payment_id = ANY($1::int[]) RETURNING promo_id', [shopPaymentIds || []]);
  for (const r of rows) await tx.query('UPDATE promo_codes SET used_count = greatest(0, used_count - 1) WHERE id = $1', [r.promo_id]);
}

/* ข้อมูลโค้ดจากฟอร์ม (ร้าน / แอดมิน) — partial = แก้บางช่อง */
export function cleanPromo(b, { admin, partial = false }) {
  const o = {};
  const has = k => !partial || k in b;
  if (!partial) {
    o.code = normCode(b.code);
    if (!/^[A-Z0-9_-]{3,24}$/.test(o.code)) throw new HttpError(400, 'โค้ดใช้ตัวอักษรอังกฤษ ตัวเลข - หรือ _ ยาว 3–24 ตัว');
  }
  if (has('discount_type')) {
    if (!['PERCENT', 'FIXED_THB'].includes(b.discount_type)) throw new HttpError(400, 'เลือกชนิดส่วนลด: เปอร์เซ็นต์ หรือ จำนวนบาท');
    o.discount_type = b.discount_type;
  }
  if (has('discount_value')) {
    const v = Number(b.discount_value);
    const type = o.discount_type || b.discount_type;
    if (!Number.isFinite(v) || v <= 0) throw new HttpError(400, 'ใส่มูลค่าส่วนลดมากกว่า 0');
    if (type === 'PERCENT' && v > (admin ? 100 : 90)) throw new HttpError(400, admin ? 'ส่วนลดเปอร์เซ็นต์ไม่เกิน 100%' : 'ส่วนลดของร้านไม่เกิน 90%');
    if (v > 100000) throw new HttpError(400, 'มูลค่าส่วนลดสูงเกินไป');
    o.discount_value = round2(v);
  }
  const optNum = (k, lo, msg, int = false) => {
    if (!has(k)) return;
    if (b[k] === '' || b[k] == null) { o[k] = null; return; }
    const n = Number(b[k]);
    if (!Number.isFinite(n) || n < lo || (int && !Number.isInteger(n))) throw new HttpError(400, msg);
    o[k] = int ? n : round2(n);
  };
  optNum('max_discount_thb', 1, 'ส่วนลดสูงสุดต้องเป็นตัวเลขตั้งแต่ 1 บาท');
  optNum('min_spend_thb', 0, 'ยอดขั้นต่ำต้องเป็นตัวเลข 0 ขึ้นไป');
  if ('min_spend_thb' in o && o.min_spend_thb == null) o.min_spend_thb = 0;
  optNum('usage_limit', 1, 'จำนวนสิทธิ์ทั้งหมดต้องเป็นจำนวนเต็มตั้งแต่ 1', true);
  optNum('per_user_limit', 1, 'สิทธิ์ต่อคนต้องเป็นจำนวนเต็มตั้งแต่ 1', true);
  if ('per_user_limit' in o && o.per_user_limit == null) o.per_user_limit = 1;
  if (has('expires_at')) {
    if (!b.expires_at) o.expires_at = null;
    else {
      const d = new Date(b.expires_at);
      if (Number.isNaN(d.getTime())) throw new HttpError(400, 'วันหมดอายุไม่ถูกต้อง');
      if (!partial && d <= new Date()) throw new HttpError(400, 'วันหมดอายุต้องเป็นวันในอนาคต');
      o.expires_at = d.toISOString();
    }
  }
  if (has('note')) o.note = text(b.note, 140);
  if ('is_active' in b) o.is_active = !!b.is_active;
  if (admin) {
    if (has('scope')) {
      if (!SCOPES.includes(b.scope)) throw new HttpError(400, 'เลือกขอบเขต: ทุกอย่าง / งานสั่งพิมพ์ / แพ็กเกจร้านค้า');
      o.scope = b.scope;
    }
    if (has('plan_key')) {
      if (b.plan_key && !['starter', 'pro_studio'].includes(b.plan_key)) throw new HttpError(400, 'แพ็กเกจไม่ถูกต้อง');
      o.plan_key = b.plan_key || null;
    }
  }
  return o;
}

export async function insertPromo(db, o, extra) {
  const row = { ...o, ...extra };
  const cols = Object.keys(row);
  try {
    const { rows: [p] } = await db.query(
      `INSERT INTO promo_codes (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING *`, cols.map(k => row[k]));
    return p;
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, `มีโค้ด ${o.code} ในระบบแล้ว ลองใช้ชื่ออื่น`);
    throw e;
  }
}
export async function updatePromo(db, id, o, where = '', params = []) {
  const cols = Object.keys(o);
  if (!cols.length) throw new HttpError(400, 'ไม่มีข้อมูลที่จะแก้');
  const { rows: [p] } = await db.query(
    `UPDATE promo_codes SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 ${where} RETURNING *`,
    [id, ...cols.map(k => o[k]), ...params]);
  if (!p) throw new HttpError(404, 'ไม่พบโค้ดนี้');
  if (p.discount_type === 'PERCENT' && Number(p.discount_value) > 100) throw new HttpError(400, 'ส่วนลดเปอร์เซ็นต์ไม่เกิน 100%');
  return p;
}
