/**
 * @file server/seller.js
 * @description หลังบ้านของ "ร้านพิมพ์" (ผู้ขาย) แยกข้อมูลทีละร้าน
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) (เปิดร้านต้องล็อกอิน)
 * @dependencies server/http.js, server/seller-lib.js, server/sessions.js, src/lib/thai.js, server/pricingBaseline.js, server/plans.js,
 *               server/seller-stock.js, server/seller-printers.js, server/promos.js, server/payments.js, server/ai.js, server/seller-docs.js
 *               ตาราง: shops, printer_models, users, orders, shop_materials, shop_failures
 *
 * ผู้ใช้ทุกคนเริ่มเป็น "ผู้ซื้อ" (buyer)
 * ถ้าอยากรับงานพิมพ์ ให้กด "เปิดร้าน" → ได้ร้าน 1 ร้าน และบทบาทเปลี่ยนเป็น "ผู้ขาย" (seller)
 *
 * ★ แยกร้าน: ทุกเส้นทางในไฟล์นี้ใช้ "ร้านของคนที่ล็อกอินอยู่" (user.shop_code จากเซิร์ฟเวอร์) เท่านั้น
 *   หน้าเว็บส่งรหัสร้านมาเองไม่ได้ จึงไม่มีทางแอบดู/แก้ข้อมูลร้านอื่น
 * ★ แพ็กเกจ: ทุกฟีเจอร์ที่ต้องจ่ายเงิน ถาม server/plans.js ก่อนทำงาน (หน้าเว็บซ่อนปุ่มอย่างเดียวไม่พอ)
 *
 * เส้นทาง:
 *   GET    /api/seller/dashboard               ข้อมูลทั้งหมดของร้านฉัน (ร้าน แพ็กเกจ สต็อก เครื่องพิมพ์ คิว งานเสีย กระเป๋า AI)
 *   POST   /api/seller/shop                    เปิดร้านใหม่ { shop_name, province }
 *   PATCH  /api/seller/shop                    ที่ตั้ง / เปิด-ปิดรับงาน
 *   PATCH  /api/seller/pricing                 สูตรต้นทุนและกำไร              [Starter+]
 *   PATCH  /api/seller/settings                ข้อมูลออกเอกสาร / โดเมนของร้าน    [Pro Studio]
 *   POST   /api/seller/materials               เพิ่มม้วนเส้น (บันทึกม้วนลง JSON details.spools)
 *   POST   /api/seller/materials/:id/adjust    แก้ยอดคงเหลือ (ร้าน Free ใช้ตัดสต็อกเอง)
 *   POST   /api/seller/materials/:id/refill    เติม 1 ม้วนสเปกเดิม (น้ำหนักม้วนล่าสุด)
 *   POST   /api/seller/materials/:id/deduct    ตัดเส้นออก { grams, reason, failed }
 *   POST   /api/seller/printers                เพิ่มเครื่องพิมพ์
 *   PATCH  /api/seller/printers/:id            เปลี่ยนชื่อ / เส้นที่ใส่ในเครื่อง
 *   DELETE /api/seller/printers/:id            ลบเครื่อง (ต้องไม่มีงานค้างในคิว)
 *   POST   /api/seller/printers/:id/queue      ย้ายงานเข้าคิวเครื่องนี้ { order_code }
 *   POST   /api/seller/failures                บันทึกงานพิมพ์เสีย (หักเส้นจากสต็อก)
 *   POST   /api/seller/plan                    ซื้อ/ต่ออายุแพ็กเกจ → ได้รายการชำระเงินไปจ่ายด้วย QR
 *   POST   /api/seller/wallet/topup            เติมกระเป๋าค่าส่ง → ได้รายการชำระเงิน     [Starter+]
 *   POST   /api/seller/ai-summary              ให้ Gemini สรุปใหม่                          [Pro Studio]
 *   GET    /api/seller/documents/:code?type=   ใบเสนอราคา / ใบวางบิล / ใบกำกับภาษี (HTML พร้อมพิมพ์) [Pro Studio]
 * (จ่ายเงินด้วย QR ของร้าน อยู่ใน server/payments.js: /api/seller/payments/:code/...)
 * (ปุ่ม "เริ่มพิมพ์" และ "ส่งของ" อยู่ใน server/orders.js เพราะเป็นการเปลี่ยนสถานะคำสั่งซื้อ)
 */
import { HttpError, json, readJson, text } from './http.js';
import { recordTerms } from './terms-consent.js';
import { addDefaultNozzle, dashboard, intIn, matType, myShop, newShopCode, numIn, shopRow, VIS } from './seller-lib.js';
import { requireUser, userById } from './sessions.js';
import { provinceByName } from '../src/lib/thai.js';
import { catalogFor, cleanShopPricing, modelFor } from './pricingBaseline.js';
import { PLANS, requireFeature } from './plans.js';
import { handleSellerStock } from './seller-stock.js';
import { handleSellerPrinters } from './seller-printers.js';
import { parseHandling } from './shop-handling.js';
import { evaluatePromo } from './promos.js';
import { createShopPayment, shopPaymentOut } from './payments.js';
import { refreshSummary } from './ai.js';
import { handleSellerDocs } from './seller-docs.js';

export async function handleSeller(db, req, res, parts) {
  if (parts[0] !== 'seller') return false;
  const [, what, id, sub] = parts;
  const reply = async (code, shopCode) => json(res, code, await dashboard(db, shopCode));

  // ---------- ดูหลังบ้าน ----------
  if (req.method === 'GET' && what === 'dashboard') {
    const user = await requireUser(db, req);
    if (!user.shop_code) { json(res, 200, { shop: null, orders: [] }); return true; }   // ยังไม่มีร้าน → ฟอร์มเปิดร้าน
    await reply(200, user.shop_code);
    return true;
  }

  // ---------- เปิดร้านใหม่ ----------
  if (req.method === 'POST' && what === 'shop') {
    const user = await requireUser(db, req);
    if (user.shop_code) throw new HttpError(409, 'บัญชีนี้มีร้านอยู่แล้ว');
    const body = await readJson(req);
    const name = text(body.shop_name, 60), province = text(body.province, 40);
    if (name.length < 2) throw new HttpError(400, 'ตั้งชื่อร้านอย่างน้อย 2 ตัวอักษร');
    if (!provinceByName(province)) throw new HttpError(400, 'เลือกจังหวัดที่ตั้งร้าน (1 ใน 77 จังหวัด)');
    const printer = { model: 'Bambu Lab A1', x: 256, y: 256, z: 256 };
    await db.transaction(async tx => {
      const code = await newShopCode(tx);
      await tx.query(
        // ร้านใหม่ = มือสมัครเล่น แพ็กเกจฟรี โชว์แค่จังหวัด (ลูกค้ายังสั่งไม่ได้จนกว่าร้านจะเพิ่มเส้นพลาสติกในสต็อก)
        `INSERT INTO shops (shop_code, shop_name, quality_tier, saas_plan, location_visibility, province, printer, cost, user_id, printers)
         VALUES ($1, $2, 'amateur', 'free', 'province_only', $3, $4, $5, $6, $7)`,
        [code, name, province, JSON.stringify(printer),
          JSON.stringify({}), user.id,
          JSON.stringify([{ id: 'P1', name: 'เครื่อง 1', ...printer, catalog_id: catalogFor(printer)?.id ?? null, loaded: null, queue: [] }])]);
      await tx.query(`UPDATE shops SET pricing_model_id = (SELECT id FROM printer_models WHERE name = $1) WHERE shop_code = $2`, [printer.model, code]);
      await addDefaultNozzle(tx, code, { id: 'P1', ...printer });   // หัวฉีด 0.4 mm ของเครื่องแรก
      await recordTerms(tx, 'shops', code, body);   // [RULE] หลักฐานการยอมรับข้อตกลงร้านค้า
      await tx.query(`UPDATE users SET role = 'seller' WHERE id = $1 AND role = 'buyer'`, [user.id]);
    });
    const me = await userById(db, user.id);
    json(res, 201, { user: me, ...(await dashboard(db, me.shop_code)) });
    return true;
  }

  // ทุกเส้นทางที่เหลือ: ต้องเป็นเจ้าของร้าน
  const { user, row, plan } = await myShop(db, req);
  const shop = user.shop_code;
  const ctx = { db, req, res, what, id, sub, reply, user, row, plan, shop };


  // ---------- ที่ตั้ง / เปิด-ปิดรับงาน (ทุกแพ็กเกจ) ----------
  if (req.method === 'PATCH' && what === 'shop') {
    const body = await readJson(req);
    if (body.location_visibility !== undefined) {
      if (!VIS.includes(body.location_visibility)) throw new HttpError(400, 'ตัวเลือกการแสดงที่ตั้งไม่ถูกต้อง');
      await db.query('UPDATE shops SET location_visibility = $1 WHERE shop_code = $2', [body.location_visibility, shop]);
    }
    if (body.accepting !== undefined) await db.query('UPDATE shops SET accepting = $1 WHERE shop_code = $2', [Boolean(body.accepting), shop]);
    // ที่อยู่ร้าน: เขต/อำเภอ (เช่น "เขตพญาไท") และที่อยู่เต็ม (ซอย ถนน แขวง) — ใช้ปักหมุด Google Maps ในหน้าร้าน
    if (body.district !== undefined) await db.query('UPDATE shops SET district = $1 WHERE shop_code = $2', [text(body.district, 60), shop]);
    if (body.full_address !== undefined) await db.query('UPDATE shops SET full_address = $1 WHERE shop_code = $2', [text(body.full_address, 200), shop]);
    if (body.province !== undefined) {
      const p = provinceByName(text(body.province, 40));
      if (!p) throw new HttpError(400, 'เลือกจังหวัดที่ตั้งร้าน (1 ใน 77 จังหวัด)');
      await db.query('UPDATE shops SET province = $1 WHERE shop_code = $2', [p.name, shop]);
    }
    // การจัดส่ง: ส่งผ่านขนส่ง / นัดรับ (ค่าบริการนัดรับ + จุดนัดรับ) — ต้องเปิดอย่างน้อย 1 วิธี
    const D = ['allow_courier_delivery', 'allow_dropoff_pickup', 'dropoff_fee_thb', 'dropoff_instructions'];
    if (D.some(k => body[k] !== undefined)) {
      const { rows: [cur] } = await db.query('SELECT allow_courier_delivery, allow_dropoff_pickup FROM shops WHERE shop_code = $1', [shop]);
      const courier = body.allow_courier_delivery === undefined ? cur.allow_courier_delivery : Boolean(body.allow_courier_delivery);
      const dropoff = body.allow_dropoff_pickup === undefined ? cur.allow_dropoff_pickup : Boolean(body.allow_dropoff_pickup);
      if (!courier && !dropoff) throw new HttpError(400, 'ต้องเปิดวิธีจัดส่งอย่างน้อย 1 วิธี');
      const fee = body.dropoff_fee_thb === undefined ? null : numIn(body.dropoff_fee_thb, 0, 5000, 'ค่าบริการนัดรับ 0–5,000 บาท');
      const where = body.dropoff_instructions === undefined ? null : text(body.dropoff_instructions, 300);
      if (dropoff && where !== null && where.length < 5) throw new HttpError(400, 'กรอกจุดนัดรับ / เวลานัดรับ อย่างน้อย 5 ตัวอักษร');
      await db.query(
        `UPDATE shops SET allow_courier_delivery = $1, allow_dropoff_pickup = $2,
           dropoff_fee_thb = COALESCE($3, dropoff_fee_thb), dropoff_instructions = COALESCE($4, dropoff_instructions) WHERE shop_code = $5`,
        [courier, dropoff, fee == null ? null : Math.round(fee * 100) / 100, where, shop]);
    }
    // [RULE] เวลาเตรียมงาน / ตัดรอบส่ง / วันทำการ — ทุกแพ็กเกจตั้งได้ (server/shop-handling.js)
    const hp = parseHandling(body);
    if (hp) await db.query(`UPDATE shops SET ${hp.sql} WHERE shop_code = $${hp.vals.length + 1}`, [...hp.vals, shop]);
    await reply(200, shop);
    return true;
  }

  // ---------- ตั้งค่าต้นทุน (ทุกแพ็กเกจ — ปรับได้ไม่เท่ากัน ดู server/pricingBaseline.js) ----------
  //   Free: เลือกรุ่นเครื่อง + ค่าไฟ (≥ 3.00) + ระดับกำไร 3 ระดับ / Starter+: ปรับได้ทุกช่องแต่ต่ำกว่าเกณฑ์ไม่ได้
  if (req.method === 'PATCH' && what === 'pricing') {
    const body = await readJson(req);
    const cur = await shopRow(db, shop);
    const { modelId, pricing } = cleanShopPricing(body, plan, { model_id: modelFor(cur.pricing_model_id).id, margin_level: cur.pricing?.margin_level });
    const next = plan === 'free' ? { ...(cur.pricing || {}), ...pricing } : { ...pricing, margin_level: cur.pricing?.margin_level };
    await db.query('UPDATE shops SET pricing_model_id = $1, pricing = $2 WHERE shop_code = $3', [modelId, JSON.stringify(next), shop]);
    await reply(200, shop);
    return true;
  }

  // ---------- ข้อมูลออกเอกสาร / โดเมน (Pro Studio) ----------
  if (req.method === 'PATCH' && what === 'settings') {
    const b = await readJson(req);
    const next = { ...(row.settings || {}) };
    if (['legal_name', 'tax_id', 'address', 'vat_registered'].some(k => b[k] !== undefined)) {
      requireFeature(plan, 'documents');
      if (b.legal_name !== undefined) next.legal_name = text(b.legal_name, 120);
      if (b.address !== undefined) next.address = text(b.address, 300);
      if (b.tax_id !== undefined) {
        const t = String(b.tax_id).replace(/\D/g, '');
        if (t && t.length !== 13) throw new HttpError(400, 'เลขประจำตัวผู้เสียภาษีต้องมี 13 หลัก');
        next.tax_id = t;
      }
      if (b.vat_registered !== undefined) next.vat_registered = Boolean(b.vat_registered);
    }
    if (b.custom_domain !== undefined) {
      requireFeature(plan, 'custom_domain');
      const d = text(b.custom_domain, 100).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      if (d && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d)) throw new HttpError(400, 'รูปแบบโดเมนไม่ถูกต้อง เช่น print.myshop.com');
      next.custom_domain = d;
    }
    await db.query('UPDATE shops SET settings = $1 WHERE shop_code = $2', [JSON.stringify(next), shop]);
    await reply(200, shop);
    return true;
  }

  // ---------- สต็อกเส้นพลาสติก (เพิ่ม / เติม / ตัด / แก้ยอด) → server/seller-stock.js ----------
  if (await handleSellerStock(ctx)) return true;
  // ---------- เครื่องพิมพ์ → server/seller-printers.js ----------
  if (await handleSellerPrinters(ctx)) return true;

  // ---------- บันทึกงานพิมพ์เสีย (ทุกแพ็กเกจ) ----------
  if (req.method === 'POST' && what === 'failures') {
    const b = await readJson(req);
    const grams = intIn(b.grams, 1, 100000, 'กรอกน้ำหนักพลาสติกที่เสียเป็นกรัม');
    const reason = text(b.reason, 60) || 'อื่นๆ';
    await db.transaction(async tx => {
      let type = matType(b.material_type), color = text(b.color_name, 30), orderId = null;
      if (b.order_code) {   // เสียจากงานไหน → เอาวัสดุ/สีจากคำสั่งซื้อจริง
        const { rows: [o] } = await tx.query('SELECT id, material, color_name FROM orders WHERE order_code = $1 AND shop_code = $2', [text(b.order_code, 30), shop]);
        if (!o) throw new HttpError(404, 'ไม่พบงานนี้ในร้านคุณ');
        [orderId, type, color] = [o.id, o.material, o.color_name];
      }
      const { rowCount } = await tx.query(
        `UPDATE shop_materials SET stock_remaining_grams = GREATEST(stock_remaining_grams - $1, 0) WHERE shop_code = $2 AND material_type = $3 AND color_name = $4`,
        [grams, shop, type, color]);
      if (!rowCount) throw new HttpError(400, 'ไม่พบเส้นวัสดุ/สีนี้ในสต็อกร้าน');
      await tx.query('INSERT INTO shop_failures (shop_code, order_id, material_type, color_name, grams, reason) VALUES ($1,$2,$3,$4,$5,$6)',
        [shop, orderId, type, color, grams, reason]);
    });
    await reply(200, shop);
    return true;
  }

  // ---------- ซื้อ / ต่ออายุแพ็กเกจ → ได้รายการชำระเงินไปจ่ายด้วย QR ----------
  // POST /api/seller/plan/quote { plan, promo_code } → สรุปยอดก่อนจ่าย (หน้า /dashboard/billing/checkout)
  // POST /api/seller/plan       { plan, promo_code } → รายการชำระ (ยอด 0 จากโค้ดฟรี = เปิดแพ็กเกจทันที activated: true)
  if (req.method === 'POST' && what === 'plan' && (!id || id === 'quote')) {
    const body = await readJson(req), p = body.plan;
    if (!['starter', 'pro_studio'].includes(p)) throw new HttpError(400, 'เลือกแพ็กเกจ Starter หรือ Pro Studio');
    // ใช้ Pro Studio อยู่ (ยังไม่หมดอายุ) แล้วจะซื้อ Starter = ลดระดับ: ให้รอหมดอายุก่อน กันเสียเงินซ้อน
    if (PLANS[plan].rank > PLANS[p].rank) throw new HttpError(409, `ตอนนี้ใช้ ${PLANS[plan].label} อยู่ ซื้อ ${PLANS[p].label} ได้หลังแพ็กเกจปัจจุบันหมดอายุ`);
    if (row.saas_plan === p && !row.plan_expires_at && plan === p) throw new HttpError(409, 'ร้านนี้ใช้แพ็กเกจนี้แบบไม่มีวันหมดอายุอยู่แล้ว');
    const price = PLANS[p].price;
    const ctx = { scope: 'SUBSCRIPTION', shopCode: shop, userId: user.id, amount: price, plan: p };
    const ev = body.promo_code ? await evaluatePromo(db, body.promo_code, ctx) : null;
    const amount = Math.round((price - (ev?.discount || 0)) * 100) / 100;
    if (id === 'quote') {
      json(res, 200, { plan: p, label: PLANS[p].label, price, discount: ev?.discount || 0, amount,
        promo: ev ? { code: ev.code, label: ev.label, note: ev.promo.note } : null });
      return true;
    }
    const pay = await createShopPayment(db, user, 'plan_' + p, amount, ev && { code: ev.code, discount: ev.discount, ctx }, price);
    json(res, 200, { payment: shopPaymentOut(pay), activated: pay.status === 'paid' });
    return true;
  }

  // ---------- เติมกระเป๋าค่าส่ง (Starter+) ----------
  if (req.method === 'POST' && what === 'wallet' && id === 'topup') {
    requireFeature(plan, 'ship_labels');
    const amount = intIn((await readJson(req)).amount, 100, 5000, 'เติมได้ครั้งละ 100–5,000 บาท');
    const pay = await createShopPayment(db, user, 'wallet', amount);
    json(res, 200, { payment: shopPaymentOut(pay) });
    return true;
  }

  // ---------- AI สรุป (Pro Studio) ----------
  if (req.method === 'POST' && what === 'ai-summary') {
    requireFeature(plan, 'ai_summary');
    await readJson(req);
    json(res, 200, { ai: await refreshSummary(db, shop, { force: true }) });
    return true;
  }

  // ---------- เอกสาร (Pro Studio) → server/seller-docs.js ----------
  if (await handleSellerDocs(ctx)) return true;
  return false;
}

