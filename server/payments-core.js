/**
 * @file server/payments-core.js
 * @description แกนการจ่ายเงินด้วย QR พร้อมเพย์: 2 แบบ (คำสั่งซื้อ / ร้านจ่ายแพ็กเกจ), จองยอดสตางค์ไม่ซ้ำ, สร้าง QR และตรวจสลิป
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้)
 * @dependencies server/accounts.js, server/slip.js, server/orders.js, server/http.js, server/plans.js, server/boost-lib.js (เครดิต Boost)
 *               ตาราง: orders, shop_payments, shops, shop_wallet_tx, payment_slips
 */
import generatePayload from 'promptpay-qr';
import { createHash, randomInt } from 'node:crypto';
import { demoAllowed } from './accounts.js';
import { readSlip, receiverMatches, slipProvider } from './slip.js';
import { addEvent, docIssued } from './orders.js';
import { HttpError, text } from './http.js';
import { PLAN_DAYS } from './plans.js';
import { addBoostCredits, BOOST_PACKS, PLAN_BOOST_GRANT } from './boost-lib.js';

const QR_MINUTES = 15;
export const MAX_SLIP = 4 * 1024 * 1024;   // รูปสลิปไม่เกิน 4 MB
const LOCK_KEY = 7101;              // เลขกุญแจกลาง: ให้การล็อกเศษสตางค์ทำทีละคำขอ (กันสองคำขอได้เลขเดียวกัน)

/* โหมดจำลอง (ปุ่ม "จำลองสลิปผ่าน"): ใช้ได้เฉพาะตอนพัฒนา และยังไม่ได้ต่อบริการตรวจสลิปจริงเท่านั้น */
export const simulateAllowed = () => demoAllowed() && !slipProvider();

/* ชนิดรูปจาก "ไบต์แรกของไฟล์จริง" — รับเฉพาะ JPEG และ PNG */
function imageType(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/* เงินเป็น "สตางค์" (จำนวนเต็ม) เวลาเทียบ เพื่อเลี่ยงปัญหาทศนิยมของคอมพิวเตอร์ (0.1 + 0.2 ≠ 0.3) */
const satang = n => Math.round(Number(n) * 100);
export const fmt2 = n => '฿' + Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ---------- การจ่ายเงิน 2 แบบ: ต่างกันแค่ "ตารางไหน ใครเป็นเจ้าของ และจ่ายแล้วต้องทำอะไร" ---------- */
export const KINDS = {
  order: {
    table: 'orders', key: 'order_code', total: 'total_thb', open: 'awaiting_payment', slipFk: 'order_id',
    owns: (row, user) => row.buyer_id === user.id,
    closedMsg: 'คำสั่งซื้อนี้ชำระเงินแล้ว หรือถูกยกเลิกไปแล้ว', notFound: 'ไม่พบคำสั่งซื้อนี้',
    // จ่ายแล้ว → พักเงินไว้ในระบบ ร้านเห็นงานทันที
    async paid(tx, row, amount, ref, user) {
      await tx.query(
        `UPDATE orders SET status = 'escrow_held', paid_amount = $1, paid_at = now(), locked_amount = NULL, updated_at = now() WHERE id = $2`,
        [amount, row.id]);
      await addEvent(tx, row.id, 'escrow_held', `ชำระเงินแล้ว ระบบพักเงินไว้ ${fmt2(amount)}`, `ตรวจสลิปอัตโนมัติผ่าน • อ้างอิง ${ref}`, user.id);
      await docIssued(tx, row.id, user.id);   // สถานะ PAID → ออกใบเสร็จ / ใบกำกับภาษี
    },
  },
  shop: {
    table: 'shop_payments', key: 'payment_code', total: 'amount_thb', open: 'pending', slipFk: 'shop_payment_id',
    owns: (row, user) => Boolean(user.shop_code) && row.shop_code === user.shop_code,
    closedMsg: 'รายการนี้ชำระแล้ว ถูกยกเลิก หรือหมดเวลาแล้ว (ถ้าโอนเงินไปแล้ว ติดต่อแอดมินพร้อมสลิป)', notFound: 'ไม่พบรายการชำระเงินนี้',
    // จ่ายแล้ว → เปิดแพ็กเกจ หรือเพิ่มเงินในกระเป๋าค่าส่ง
    async paid(tx, row, amount, ref) {
      await tx.query(`UPDATE shop_payments SET status = 'paid', paid_amount = $1, paid_at = now(), locked_amount = NULL WHERE id = $2`, [amount, row.id]);
      await applyShopPayment(tx, row, amount, ref);
    },
  },
};

/* ผลของการจ่ายเงินของร้าน */
export async function applyShopPayment(tx, row, amount, ref) {
  if (row.purpose.startsWith('plan_')) {
    const plan = row.purpose.slice(5);
    // ต่ออายุแพ็กเกจเดิม = นับต่อจากวันหมดอายุเดิม / เปลี่ยนแพ็กเกจ = เริ่มนับ 30 วันจากวันนี้
    await tx.query(
      `UPDATE shops SET plan_expires_at = CASE WHEN saas_plan = $1 AND plan_expires_at > now() THEN plan_expires_at ELSE now() END + interval '${PLAN_DAYS} days',
              saas_plan = $1 WHERE shop_code = $2`, [plan, row.shop_code]);
    // [RULE] จ่ายค่าแพ็กเกจแต่ละรอบ (30 วัน) = ได้ Boost Credits ตามแพ็กเกจ (Starter 150 / Pro Studio 400)
    await addBoostCredits(tx, row.shop_code, 'SUBSCRIPTION_GRANT', PLAN_BOOST_GRANT[plan] || 0, 0, row.payment_code);
  } else if (BOOST_PACKS[row.purpose]) {
    // ซื้อแพ็กเครดิต Boost เพิ่ม
    await addBoostCredits(tx, row.shop_code, 'TOPUP_PURCHASE', BOOST_PACKS[row.purpose].credits, amount, row.payment_code);
  } else if (row.purpose === 'wallet') {
    await tx.query('UPDATE shops SET shipping_wallet_thb = shipping_wallet_thb + $1 WHERE shop_code = $2', [amount, row.shop_code]);
    await tx.query(`INSERT INTO shop_wallet_tx (shop_code, amount_thb, kind, note) VALUES ($1, $2, 'topup', $3)`,
      [row.shop_code, amount, `เติมเงินผ่าน QR • ${row.payment_code}${ref ? ' • ' + ref : ''}`]);
  }
}

/* หาแถวการจ่ายเงินของคนนี้ (ล็อกแถวไว้ระหว่างทำงาน) */
export async function mine(tx, kind, user, code) {
  const K = KINDS[kind];
  const { rows: [r] } = await tx.query(`SELECT * FROM ${K.table} WHERE ${K.key} = $1 FOR UPDATE`, [code]);
  if (!r || !K.owns(r, user)) throw new HttpError(404, K.notFound);
  return r;
}

/* ล็อกยอดใหม่: ยอดเต็มบาท + เศษ .01–.99 ที่ยังไม่มีการจ่ายใด ๆ (ทั้งของลูกค้าและของร้าน) จองอยู่ */
export async function allocate(db, kind, user, code, force) {
  const K = KINDS[kind];
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await db.transaction(async tx => {
        await tx.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);   // คิวเดียว: ทีละคำขอ
        // คืนเศษสตางค์ของ QR ที่หมดอายุ (ของรายการอื่น) เข้ากองกลาง
        // ของรายการนี้เองยังเก็บไว้ เพื่อบอกหน้าเว็บว่า "หมดอายุแล้ว" และเผื่อโอนไปแล้วจะยังตรวจสลิปได้
        for (const k of Object.values(KINDS)) {
          // orders: เก็บยอดเดิมไว้ใน last_locked_amount ก่อนคืนเศษ (ไว้ตรวจเมื่อโอนมาช้า)
          await tx.query(`UPDATE ${k.table} SET ${k.table === 'orders' ? 'last_locked_amount = locked_amount, ' : ''}locked_amount = NULL
                           WHERE locked_amount IS NOT NULL AND qr_expires_at < now()
                            AND NOT (${k.table === K.table ? `${k.key} = $1` : 'false'})`, k.table === K.table ? [code] : []);
        }
        const r = await mine(tx, kind, user, code);
        if (r.status !== K.open) throw new HttpError(409, K.closedMsg);
        // ยังมี QR ที่ใช้ได้อยู่ → ใช้อันเดิม (กดสร้างใหม่รัว ๆ ก็ไม่เปลืองเลข)
        if (r.locked_amount !== null && new Date(r.qr_expires_at) > new Date()) return r;
        if (r.locked_amount !== null && !force) return r;   // หมดอายุแล้ว แต่ยังไม่ได้กด "สร้าง QR ใหม่"

        const base = Math.floor(satang(r[K.total]) / 100) * 100;          // ยอดเต็มบาท (หน่วยสตางค์)
        const used = new Set();
        for (const k of Object.values(KINDS)) {
          const { rows } = await tx.query(
            `SELECT locked_amount FROM ${k.table} WHERE locked_amount >= $1 AND locked_amount < $2 AND NOT (${k.table === K.table ? 'id = $3' : 'false'})`,
            k.table === K.table ? [base / 100, base / 100 + 1, r.id] : [base / 100, base / 100 + 1]);
          rows.forEach(x => used.add(satang(x.locked_amount) - base));
        }
        const free = Array.from({ length: 99 }, (_, i) => i + 1).filter(c => !used.has(c));
        if (!free.length) throw new HttpError(503, 'มีคนกำลังชำระยอดนี้พร้อมกันจำนวนมาก กรุณารอ 1–2 นาทีแล้วลองใหม่');
        const amount = (base + free[randomInt(free.length)]) / 100;          // สุ่ม ไม่เรียงลำดับ เดายาก
        const { rows: [u] } = await tx.query(
          `UPDATE ${K.table} SET locked_amount = $1, qr_created_at = now(), qr_expires_at = now() + interval '${QR_MINUTES} minutes'
            WHERE id = $2 RETURNING *`, [amount, r.id]);
        return u;
      });
    } catch (e) {
      // 23505 = ยอดซ้ำ (อีกคำขอแย่งเลขเดียวกันไปพอดี) → สุ่มใหม่
      if (e.code === '23505' || /locked_(amount_)?idx/.test(e.message)) continue;
      throw e;
    }
  }
  throw new HttpError(503, 'ระบบไม่ว่าง ลองใหม่อีกครั้ง');
}

/* ข้อมูลที่ส่งให้หน้าเว็บวาดกล่อง QR */
export function qrOut(kind, r) {
  const id = process.env.CLEARING_PROMPTPAY_ID;
  const amount = Number(r.locked_amount);
  const ref = r[KINDS[kind].key];
  return {
    ref, order_id: ref, base: Number(r[KINDS[kind].total]), amount,
    expires_at: r.qr_expires_at, now: new Date().toISOString(),
    expired: new Date(r.qr_expires_at) <= new Date(),
    payload: id ? generatePayload(id, { amount }) : null,   // ไม่มีเลขพร้อมเพย์ = ไม่สร้าง QR (กันโอนผิดบัญชี)
    slip_ready: Boolean(slipProvider()), simulate: simulateAllowed(),
  };
}

/* ตรวจสลิปและปิดการชำระเงิน */
export async function verifySlip(db, kind, user, code, bytes) {
  const K = KINDS[kind];
  const mime = imageType(bytes);
  if (!mime) throw new HttpError(415, 'รองรับเฉพาะรูปสลิป .jpg หรือ .png');
  const hash = createHash('sha256').update(bytes).digest('hex');

  // เช็กก่อนส่งไปบริการภายนอก: ยังรอจ่าย มียอดล็อก และรูปนี้ไม่เคยใช้
  const { rows: [pre] } = await db.query(`SELECT * FROM ${K.table} WHERE ${K.key} = $1`, [code]);
  if (!pre || !K.owns(pre, user)) throw new HttpError(404, K.notFound);
  if (pre.status !== K.open) throw new HttpError(409, K.closedMsg);
  if (pre.locked_amount === null) throw new HttpError(409, 'QR หมดอายุแล้ว กด "สร้าง QR ใหม่" ก่อน (ถ้าโอนไปแล้ว ติดต่อแอดมินพร้อมสลิป)');
  const { rowCount: seen } = await db.query('SELECT 1 FROM payment_slips WHERE image_sha256 = $1', [hash]);
  if (seen) throw new HttpError(409, 'สลิปนี้เคยถูกใช้แล้ว');

  const slip = await readSlip(bytes, mime);                                         // ① สลิปจริงไหม (บริการภายนอก)
  if (!receiverMatches(slip)) throw new HttpError(422, 'ชื่อบัญชีผู้รับในสลิปไม่ใช่บัญชีพักเงินกลาง CraftNull'); // ②

  return db.transaction(async tx => {
    const r = await mine(tx, kind, user, code);
    if (r.status !== K.open) throw new HttpError(409, K.closedMsg);
    if (r.locked_amount === null) throw new HttpError(409, 'QR หมดอายุแล้ว ติดต่อแอดมินพร้อมสลิปนี้');
    if (satang(slip.amount) !== satang(r.locked_amount)) {                          // ③ ยอดตรงทุกสตางค์
      throw new HttpError(422, `ยอดในสลิป ${fmt2(slip.amount)} ไม่ตรงกับยอดที่ต้องโอน ${fmt2(r.locked_amount)} กรุณาโอนให้ตรงทั้งจุดทศนิยม`);
    }
    // สลิปต้องโอน "หลัง" สร้าง QR (กันเอาสลิปเก่าที่บังเอิญยอดเท่ากันมาใช้) เผื่อเวลาเครื่องคลาดเคลื่อน 5 นาที
    if (slip.paidAt && new Date(slip.paidAt) < new Date(new Date(r.qr_created_at).getTime() - 5 * 60000)) {
      throw new HttpError(422, 'สลิปนี้โอนก่อนสร้างรายการชำระเงิน ใช้กับรายการนี้ไม่ได้');
    }
    try {
      await tx.query(
        `INSERT INTO payment_slips (${K.slipFk}, trans_ref, image_sha256, amount, provider, receiver_name) VALUES ($1,$2,$3,$4,$5,$6)`,
        [r.id, text(slip.transRef, 80), hash, slip.amount, slip.provider, text(slip.receiverNames[0] || '', 120)]);
    } catch (e) {
      if (e.code === '23505' || /payment_slips/.test(e.message)) throw new HttpError(409, 'สลิปนี้เคยถูกใช้แล้ว');
      throw e;
    }
    await K.paid(tx, r, slip.amount, text(slip.transRef, 40), user);
    return r[K.key];
  });
}
