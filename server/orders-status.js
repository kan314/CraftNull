/**
 * @file server/orders-status.js
 * @description ตารางกติกาการเปลี่ยนสถานะคำสั่งซื้อ (ใครกดอะไรได้ตอนไหน) และขั้นตอนเงิน/สต็อกของแต่ละปุ่ม
 * @access Private (User — ต้องล็อกอิน; สิทธิ์ตามบทบาทในแต่ละเส้นทาง)
 * @dependencies server/http.js, server/orders-lib.js, server/payments.js, server/printers.js, server/taxdocs.js, server/promos.js, server/plans.js,
 *               server/qc.js
 *               ตาราง: orders, shop_products, order_items, shops, shop_materials, shop_wallet_tx
 */
import { HttpError, text } from './http.js';
import { addEvent, docIssued, fmtTHB, shopGross } from './orders-lib.js';
import { splitAmount } from './escrow.js';
import { simulateAllowed } from './payments.js';
import { queueAdd, queueRemove } from './printers.js';
import { cancelTaxDocs } from './taxdocs.js';
import { releasePromo } from './promos.js';
import { can, effectivePlan, LABEL_FEE, requireFeature } from './plans.js';
import { requireQcPassed } from './qc.js';

/* ---------- ตารางกติกาการเปลี่ยนสถานะ ----------
   แต่ละปุ่มบอกว่า: ใครกดได้ (who), ต้องอยู่สถานะไหนก่อน (from), จะไปสถานะไหน (to)
   แค่ดูตารางนี้ก็รู้ทั้ง Workflow โดยไม่ต้องไล่โค้ด */
export const ACTIONS = {
  pay:     { who: 'buyer',  from: ['awaiting_payment'],             to: 'escrow_held' },
  cancel:  { who: 'buyer',  from: ['awaiting_payment', 'escrow_held'], to: 'cancelled' },
  confirm: { who: 'buyer',  from: ['shipped'],                      to: 'completed_paid_100' },
  start:   { who: 'seller', from: ['escrow_held'],                  to: 'printing_paid_50' },
  ship:    { who: 'seller', from: ['printing_paid_50'],             to: 'shipped' },
};

/* [PROCESS] ของที่ต้องคืนเมื่อคำสั่งซื้อถูกยกเลิก (ผู้ซื้อกดเอง หรือหมดเวลาชำระ — server/order-expiration.js) */
export async function releaseOrderHolds(tx, o) {
  await queueRemove(tx, o.shop_code, o.order_code);
  await cancelTaxDocs(tx, o.id);
  await releasePromo(tx, { orderId: o.id });   // คืนสิทธิ์โค้ดส่วนลดให้ลูกค้าใช้ใหม่ได้
  // สินค้าพร้อมส่งที่จองไว้ตอนสั่ง → คืนสต็อกให้ร้าน
  await tx.query(`UPDATE shop_products p SET stock_qty = p.stock_qty + i.qty FROM order_items i
                   WHERE i.order_id = $1 AND i.product_id = p.id AND i.stock_mode = 'IN_STOCK'`, [o.id]);
}

/* opts.auto = ระบบทำแทน (ยืนยันรับสินค้าอัตโนมัติ server/order-release.js) — ข้ามการเช็กเจ้าของ ไม่มีผู้กด */
export async function changeStatus(db, user, code, action, body, opts = {}) {
  const rule = ACTIONS[action];
  return db.transaction(async tx => {
    // FOR UPDATE = "จองแถวนี้ไว้ก่อน" ถ้ามีคนกดพร้อมกัน 2 ครั้ง อีกคนต้องรอ จึงไม่เกิดการตัดสต็อกซ้ำ
    const { rows: [o] } = await tx.query('SELECT * FROM orders WHERE order_code = $1 FOR UPDATE', [code]);
    // ผู้ซื้อแตะได้เฉพาะคำสั่งซื้อของตัวเอง ร้านแตะได้เฉพาะงานของร้านตัวเอง
    // (ตอบ "ไม่พบ" เหมือนกัน เพื่อไม่บอกใบ้ว่าเลขนี้มีอยู่จริง)
    const mine = o && (opts.auto ? action === 'confirm' : rule.who === 'buyer' ? o.buyer_id === user.id : o.shop_code === user.shop_code);
    if (!mine) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    if (!rule.from.includes(o.status)) throw new HttpError(409, 'สถานะคำสั่งซื้อเปลี่ยนไปแล้ว ลองรีเฟรชหน้า');

    // total = ยอดที่ลูกค้าจ่าย (หักโค้ดแล้ว) / ร้านได้ shopGross: โค้ดแพลตฟอร์ม = แพลตฟอร์มเติมส่วนลดคืนให้ร้าน
    // [RULE] แบ่งงวดตาม % ที่ล็อกไว้ในคำสั่งซื้อตอนสั่ง (20–50% ตอนเริ่มพิมพ์ ที่เหลือตอนลูกค้ารับของ) — src/lib/escrow.js
    const pct = Number(o.escrow_upfront_pct) || 50;
    const total = Number(o.total_thb), [first, second] = splitAmount(shopGross(o), pct);
    let title, note = '';
    const extra = {};   // ช่องอื่นที่ต้องแก้พร้อมสถานะ

    if (o.is_test_order && action === 'pay') throw new HttpError(409, 'ออเดอร์ทดลองไม่ต้องชำระเงิน');
    if (action === 'pay') {
      // ปุ่มนี้ = "จำลองสลิปผ่าน" ใช้ได้เฉพาะตอนพัฒนาที่ยังไม่ได้ต่อระบบตรวจสลิป
      // การจ่ายเงินจริงต้องผ่าน POST /api/orders/:code/verify-slip (server/payments.js) เท่านั้น
      if (!simulateAllowed()) throw new HttpError(403, 'กรุณาอัปโหลดสลิปเพื่อยืนยันการชำระเงิน');
      extra.paid = total;
      title = `ชำระเงินแล้ว ระบบพักเงินไว้ ${fmtTHB(total)}`;
      note = 'CraftNull ถือเงินไว้ให้ ร้านยังไม่ได้รับจนกว่าจะเริ่มงาน';
      extra.afterPaid = true;
    } else if (action === 'cancel') {
      await releaseOrderHolds(tx, o);
      title = 'ยกเลิกคำสั่งซื้อ';
      note = o.is_test_order ? 'ออเดอร์ทดลองระบบ ไม่มีเงินต้องคืน' : o.status === 'escrow_held' ? `คืนเงิน ${fmtTHB(total)} จากบัญชีพักเงินกลางภายใน 1–2 วันทำการ` : 'ยังไม่ได้ชำระเงิน';
    } else if (action === 'start') {
      const plan = effectivePlan((await tx.query('SELECT saas_plan, plan_expires_at FROM shops WHERE shop_code = $1', [o.shop_code])).rows[0]);
      let stockNote = '';
      // ออเดอร์ทดลองไม่ตัดสต็อกจริงของร้าน
      if (can(plan, 'auto_stock') && !o.is_test_order && o.grams > 0) {
        // Starter+: ตัดสต็อกเส้นพลาสติกอัตโนมัติ ถ้าเหลือไม่พอให้หยุดเลย (ทั้งธุรกรรมจะถูกยกเลิก)
        // คำสั่งซื้อสินค้าหน้าร้าน: ตัดตามสีของแต่ละรายการ (สองสี = พื้น 80% ตัวอักษร 20%) / งานจากไฟล์: ตัดสีเดียวตามคำสั่งซื้อ
        const { rows: its } = await tx.query(`SELECT material, grams, colors FROM order_items WHERE order_id = $1 AND stock_mode = 'MADE_TO_ORDER' AND grams > 0`, [o.id]);
        const use = {};
        const put = (mat, name, g) => { if (name && g > 0) use[`${mat}|${name}`] = (use[`${mat}|${name}`] || 0) + g; };
        if (its.length) for (const i of its) {
          const t = i.colors?.text?.name, b = i.colors?.base?.name || o.color_name;
          if (t) { const tg = Math.max(1, Math.round(i.grams * 0.2)); put(i.material, t, tg); put(i.material, b, i.grams - tg); }
          else put(i.material, b, i.grams);
        } else put(o.material, o.color_name, o.grams);
        const notes = [];
        for (const [k, g] of Object.entries(use)) {
          const [mat, name] = k.split('|');
          const { rowCount } = await tx.query(
            `UPDATE shop_materials SET stock_remaining_grams = stock_remaining_grams - $1
              WHERE shop_code = $2 AND material_type = $3 AND color_name = $4 AND stock_remaining_grams >= $1`,
            [g, o.shop_code, mat, name]);
          if (!rowCount) throw new HttpError(409, `เส้น ${mat} ${name} เหลือไม่พอ ${g} g เติมสต็อกก่อนเริ่มพิมพ์`);
          notes.push(`${mat} ${name} ${g} g`);
        }
        stockNote = ` • ตัดสต็อก ${notes.join(', ')}`;
      }
      // Free: ไม่ตัดสต็อกให้อัตโนมัติ ร้านแก้ยอดคงเหลือเองในเมนูสต็อกเส้น
      // ใส่งานเข้าคิวเครื่องพิมพ์ที่เลือก (ไม่เลือก = เครื่องที่คิวสั้นที่สุด)
      const p = await queueAdd(tx, o.shop_code, o.order_code, body.printer_id ? text(body.printer_id, 10) : null);
      title = o.is_test_order ? 'ร้านเริ่มพิมพ์ (ออเดอร์ทดลอง ไม่มีการโอนเงิน)' : `ร้านเริ่มพิมพ์ และปลดล็อกงวดแรก ${fmtTHB(first)}`;
      note = o.is_test_order ? `${p.name}${stockNote}` : `โอนงวดแรก ${pct}% ให้ร้านตามระบบพักเงินกลาง (อีก ${100 - pct}% เมื่อลูกค้ารับของ) • ${p.name}${stockNote}`;
    } else if (action === 'ship') {
      // [RULE] ร้านทุกระดับต้องผ่าน AI QC ก่อนส่ง (server/qc.js) — ยกเว้นออเดอร์ทดลองที่ไม่ได้ส่งของจริง
      if (!o.is_test_order) await requireQcPassed(tx, o);
      if (o.is_test_order && body.label) throw new HttpError(409, 'ออเดอร์ทดลองไม่ต้องออกใบปะหน้าจริง กดส่งได้เลย');
      if (o.is_test_order && !text(body.tracking, 40)) {
        // ออเดอร์ทดลอง: ไม่ต้องจัดส่งจริง กดส่งได้โดยไม่ต้องกรอกเลขพัสดุ
        extra.carrier = 'ทดสอบระบบ';
        extra.tracking = 'TEST-NO-SHIP';
      } else if (body.label) {
        // Starter+: ออกใบปะหน้าเรทส่ง หักค่าส่งจากกระเป๋าของร้าน (เงินไม่พอ = ไม่ออกใบ)
        const s = (await tx.query('SELECT saas_plan, plan_expires_at, shipping_wallet_thb FROM shops WHERE shop_code = $1 FOR UPDATE', [o.shop_code])).rows[0];
        requireFeature(effectivePlan(s), 'ship_labels');
        if (Number(s.shipping_wallet_thb) < LABEL_FEE) throw new HttpError(402, `เงินในกระเป๋าค่าส่งไม่พอ (ต้องมีอย่างน้อย ฿${LABEL_FEE}) เติมเงินในเมนู "การจัดส่ง"`);
        await tx.query('UPDATE shops SET shipping_wallet_thb = shipping_wallet_thb - $1 WHERE shop_code = $2', [LABEL_FEE, o.shop_code]);
        await tx.query(`INSERT INTO shop_wallet_tx (shop_code, amount_thb, kind, order_id, note) VALUES ($1, $2, 'label', $3, $4)`,
          [o.shop_code, -LABEL_FEE, o.id, `ใบปะหน้า ${o.order_code}`]);
        extra.carrier = 'Flash Express';
        extra.tracking = 'TH' + String(Date.now()).slice(-10);
      } else {
        // ทุกแพ็กเกจ: ส่งเองแล้วกรอกเลขพัสดุ
        extra.carrier = text(body.carrier, 40);
        extra.tracking = text(body.tracking, 40).toUpperCase();
        if (!extra.carrier) throw new HttpError(400, 'เลือกบริษัทขนส่ง');
        if (!/^[A-Z0-9 -]{6,40}$/.test(extra.tracking)) throw new HttpError(400, 'กรอกเลขพัสดุให้ถูกต้อง (ตัวอักษรอังกฤษ/ตัวเลข อย่างน้อย 6 ตัว)');
      }
      extra.photos = 2;
      await queueRemove(tx, o.shop_code, o.order_code);   // ส่งแล้ว = ออกจากคิวเครื่องพิมพ์
      title = 'อัปโหลดรูป QC และขนส่งเข้ารับพัสดุ';
      note = `${extra.carrier} • ${extra.tracking}`;
    } else if (action === 'confirm') {
      // จำนวนงานสำเร็จ (shops.jobs_done) นับใหม่อัตโนมัติด้วย trigger orders_stats_trg (schema.sql)
      if (opts.auto && o.dispute_opened_at) throw new HttpError(409, 'ลูกค้าแจ้งปัญหาไว้ ระงับการยืนยันอัตโนมัติ');
      title = o.is_test_order ? 'ยืนยันจบออเดอร์ทดลองระบบ' : `ได้รับสินค้าแล้ว และโอนงวดที่สองให้ร้าน ${fmtTHB(second)}`;
      note = opts.auto ? `ระบบยืนยันรับสินค้าอัตโนมัติ: ครบ ${opts.days} วันหลังร้านแจ้งจัดส่ง และลูกค้าไม่ได้แจ้งปัญหา` : 'ผู้ซื้อยืนยันรับพัสดุ งานนี้เสร็จสมบูรณ์';
    }

    await tx.query(
      `UPDATE orders SET status = $1, carrier = COALESCE($2, carrier), tracking = COALESCE($3, tracking), photos = COALESCE($4, photos),
              paid_amount = COALESCE($5, paid_amount), paid_at = CASE WHEN $5::numeric IS NULL THEN paid_at ELSE now() END,
              locked_amount = CASE WHEN $1 IN ('escrow_held', 'cancelled') THEN NULL ELSE locked_amount END,   -- จ่ายแล้ว/ยกเลิก = คืนเศษสตางค์
              shipped_at = CASE WHEN $1 = 'shipped' THEN now() ELSE shipped_at END,   -- เริ่มนับวันยืนยันอัตโนมัติ
              updated_at = now()
        WHERE id = $6`, [rule.to, extra.carrier ?? null, extra.tracking ?? null, extra.photos ?? null, extra.paid ?? null, o.id]);
    await addEvent(tx, o.id, rule.to, title, note, user?.id ?? null);
    if (extra.afterPaid) await docIssued(tx, o.id, user.id);
    return o.id;
  });
}
