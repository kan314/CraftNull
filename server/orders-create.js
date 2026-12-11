/**
 * @file server/orders-create.js
 * @description สร้างคำสั่งซื้องานพิมพ์จากไฟล์: ตรวจที่อยู่ คิดราคาใหม่ที่เซิร์ฟเวอร์ ค่าส่ง โค้ดส่วนลด และแนบไฟล์จากตะกร้า
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/lib/thai.js, server/http.js, server/pricingBaseline.js, server/plans.js, src/lib/pricing.js, server/transfers.js,
 *               server/taxdocs.js, server/recommend.js, server/promos.js, server/cartFiles.js, server/orders-lib.js
 *               ตาราง: shops, shop_materials, orders
 */
import { addressText, findProvince, PROVINCE_ALIASES, provinceByCode, PROVINCES_TH } from '../src/lib/thai.js';
import { HttpError, text } from './http.js';
import { machinesOut, materialFloorPerGram, NOZZLES_SQL, pricingCtx, resolveCost } from './pricingBaseline.js';
import { EFFECTIVE_PLAN_SQL } from './plans.js';
import { machineCan, needsEnclosure } from '../src/lib/pricing.js';
import { checkPortfolioOrder } from './transfers.js';
import { parseTaxRequest, saveTaxRequest } from './taxdocs.js';
import { shippingFor } from './recommend.js';
import { evaluatePromo, reservePromo } from './promos.js';
import { attachCartFiles } from './cartFiles.js';
import { addEvent, fmtTHB } from './orders-lib.js';
import { escrowUpfrontFor } from './escrow.js';
import { recordTerms } from './terms-consent.js';

/* ---------- สร้างคำสั่งซื้อ ----------
   หน้าเว็บส่งข้อมูลที่คำนวณจากหน้า /quote มา เราไม่เชื่อทุกอย่าง:
     - ร้านต้องมีอยู่จริงและเปิดรับงาน
     - วัสดุ + สี ต้องมีในสต็อกร้านนั้นจริง (ชื่อสีเอามาจากฐานข้อมูล ไม่ใช่จากหน้าเว็บ)
     - ราคาต้องไม่ต่ำกว่า "ราคาขั้นต่ำ" (ค่าพลาสติก หรือ ขั้นต่ำ ฿60/ชิ้น)
   ข้อจำกัดที่ยังเหลือ: เซิร์ฟเวอร์ยังไม่ได้รับไฟล์ 3D จริง จึงคำนวณราคาเองทั้งหมดไม่ได้ */
/* ที่อยู่แบบมีโครงสร้างจากหน้าเว็บ → ตรวจ/ตัดความยาว (จังหวัดต้องเป็น 1 ใน 77 จังหวัด) ไม่ครบ = null */
export function cleanAddress(a) {
  if (!a || typeof a !== 'object') return null;
  const p = findProvince(text(a.province_code, 4), text(a.province_name, 60));
  const out = { address_line: text(a.address_line, 200), subdistrict_name: text(a.subdistrict_name, 60), district_name: text(a.district_name, 60),
    province_code: p?.code || '', province_name: p?.name || '', postal_code: text(a.postal_code, 5) };
  if (!p || !out.address_line || !out.district_name) return null;
  if (out.postal_code && !/^[1-9]\d{4}$/.test(out.postal_code)) throw new HttpError(400, 'รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก');
  return out;
}
/* ที่อยู่แบบข้อความ → เดาจังหวัดจากชื่อที่อยู่ในข้อความ */
const guessProvince = s => PROVINCES_TH.find(p => s.includes(p.name))
  || Object.entries(PROVINCE_ALIASES).filter(([a]) => a.length > 3).map(([a, c]) => s.includes(a) && provinceByCode(c)).find(Boolean) || null;

export async function createOrder(db, user, body) {
  const qty = Number(body.qty), grams = Number(body.grams), total = Number(body.total);
  if (!Number.isInteger(qty) || qty < 1 || qty > 500) throw new HttpError(400, 'จำนวนชิ้นต้องอยู่ระหว่าง 1–500');
  if (!Number.isInteger(grams) || grams < 1 || grams > 200000) throw new HttpError(400, 'น้ำหนักงานไม่ถูกต้อง');
  if (!Number.isFinite(total) || total <= 0 || total > 1_000_000) throw new HttpError(400, 'ยอดเงินไม่ถูกต้อง');
  // วิธีจัดส่ง: courier = ส่งผ่านบริษัทขนส่ง (ต้องมีที่อยู่) / dropoff = นัดรับกับร้าน (ไม่ต้องกรอกที่อยู่)
  const method = body.delivery?.method === 'dropoff' ? 'dropoff' : 'courier';
  const detail = cleanAddress(body.ship?.address_detail);
  const ship = { name: text(body.ship?.name, 80), phone: text(body.ship?.phone, 20).replace(/[\s-]/g, ''),
    address: detail ? addressText(detail) : text(body.ship?.address, 400) };
  if (ship.name.length < 2) throw new HttpError(400, 'กรอกชื่อผู้รับ');
  if (!/^0\d{8,9}$/.test(ship.phone)) throw new HttpError(400, 'กรอกเบอร์โทรผู้รับ 9–10 หลัก');
  if (method === 'courier' && ship.address.length < 10) throw new HttpError(400, 'กรอกที่อยู่จัดส่งให้ครบ');
  if (method === 'dropoff' && !ship.address) ship.address = 'นัดรับสินค้ากับร้าน';
  const shipProv = detail ? provinceByCode(detail.province_code) : guessProvince(ship.address);
  const file = text(body.file, 120);
  if (!file) throw new HttpError(400, 'ไม่พบชื่อไฟล์ชิ้นงาน');

  const { rows: [shop] } = await db.query(`SELECT s.shop_code, s.accepting, s.quality_tier, s.settings, s.pricing, s.pricing_model_id, s.printers, ${NOZZLES_SQL} AS nozzles, ${EFFECTIVE_PLAN_SQL} AS plan
       FROM shops s WHERE s.shop_code = $1 AND NOT s.is_sandbox`, [text(body.shop_code, 20)]);
  if (!shop) throw new HttpError(404, 'ไม่พบร้านนี้');
  if (!shop.accepting) throw new HttpError(409, 'ร้านนี้ปิดรับงานชั่วคราว');
  const { rows: [mat] } = await db.query(
    `SELECT material_type, color_name, color_hex, price_per_gram_thb::float8 AS ppg, stock_remaining_grams
       FROM shop_materials WHERE shop_code = $1 AND material_type = $2 AND lower(color_hex) = lower($3)`,
    [shop.shop_code, text(body.material, 20), text(body.color_hex, 9)]);
  if (!mat || mat.stock_remaining_grams <= 0) throw new HttpError(409, 'สีหรือวัสดุนี้หมดสต็อกแล้ว กลับไปเลือกใหม่ที่หน้าประเมินราคา');
  const machines = machinesOut({ plan: shop.plan, printers: shop.printers, pricingModelId: shop.pricing_model_id, pricing: shop.pricing, nozzles: shop.nozzles });
  if (machines.length && !machines.some(m => machineCan(m, mat.material_type)))
    throw new HttpError(409, `เครื่องพิมพ์ของร้านนี้ไม่รองรับ ${mat.material_type}${needsEnclosure(mat.material_type) ? ' (ต้องใช้เครื่องแบบตู้ปิด)' : ''} เลือกร้านอื่นหรือวัสดุอื่น`);
  // ราคาพื้นที่ตรวจได้โดยไม่ต้องรู้เวลาพิมพ์: ค่าเส้น (ไม่ต่ำกว่าราคากลาง) + ค่าแรงเตรียมงาน + ค่าแพ็กเกจจิ้ง แล้วบวกกำไรขั้นต่ำของระบบ
  const { baseline: bl } = pricingCtx();
  const c = resolveCost({ plan: shop.plan, modelId: shop.pricing_model_id, pricing: shop.pricing });
  const floor = Math.max(60 * qty * 0.92,   // 0.92 = ส่วนลดงานล็อตใหญ่สูงสุด 8%
    (grams * Math.max(mat.ppg, materialFloorPerGram(mat.material_type)) + qty * (c.prep_mins / 60) * c.labor_rate + c.misc_per_order) * (1 + bl.min_margin_pct / 100));
  if (total + 5 < floor) throw new HttpError(400, 'ยอดเงินต่ำกว่าราคาขั้นต่ำของร้าน ลองประเมินราคาใหม่');
  // สั่งจากผลงานที่มีไฟล์ลิขสิทธิ์: ร้านเจ้าของแบบ / ร้านที่ได้รับอนุญาต เท่านั้น (server/transfers.js)
  const src = await checkPortfolioOrder(db, user, body.portfolio_id, shop.shop_code);
  const taxReq = parseTaxRequest(body.tax_doc, shop);   // ขอใบเสร็จ / ใบกำกับภาษี (ไม่ขอ = null)
  // ค่าส่งคิดที่เซิร์ฟเวอร์จากข้อมูลร้านจริง (src/lib/shipping.js) — ไม่เชื่อตัวเลขจากหน้าเว็บ
  const opts = await shippingFor(db, shop.shop_code, shipProv && { province_code: shipProv.code }, grams);
  if (!opts?.[method]) throw new HttpError(409, method === 'dropoff' ? 'ร้านนี้ไม่รับนัดรับสินค้า เลือกส่งผ่านขนส่งแทน' : 'ร้านนี้ไม่ส่งผ่านขนส่ง เลือกนัดรับสินค้าแทน');
  const shipFee = opts[method].fee;

  return db.transaction(async tx => {
    // โค้ดส่วนลด: คิดจากค่าพิมพ์ (ไม่รวมค่าส่ง) ตรวจซ้ำในธุรกรรมเดียวกับการจองสิทธิ์ (server/promos.js)
    const promo = body.promo_code ? await evaluatePromo(tx, body.promo_code, { scope: 'PRINT_ORDER', shopCode: shop.shop_code, userId: user.id, amount: total }, { lock: true }) : null;
    if (promo && promo.discount >= total) throw new HttpError(400, 'ส่วนลดเท่ากับค่าพิมพ์ทั้งหมด ใช้โค้ดนี้กับงานนี้ไม่ได้');
    const discount = promo?.discount || 0, grand = Math.round((total - discount + shipFee) * 100) / 100;
    const { rows: [o] } = await tx.query(
      `INSERT INTO orders (buyer_id, shop_code, file_name, preview_shape, material, color_name, color_hex, quality, layer_mm, strength,
                           qty, grams, print_time, dims, total_thb, ship_name, ship_phone, ship_address, portfolio_id, transfer_request_id, file_access,
                           delivery_method, shipping_fee_thb, ship_province_code, ship_detail, promo_code, promo_discount_thb, promo_funded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28) RETURNING id`,
      [user.id, shop.shop_code, file, text(body.shape, 20) || 'box', mat.material_type, mat.color_name, mat.color_hex,
        text(body.quality, 60), (text(body.quality, 60).match(/\d\.\d+/) || ['0.20'])[0], text(body.strength, 40),
        qty, grams, text(body.time, 40), text(body.dims, 60), grand, ship.name, ship.phone, ship.address, src.portfolio_id, src.transfer_request_id, src.file_access,
        method, shipFee, shipProv?.code || null, detail ? JSON.stringify(detail) : null, promo?.code || null, discount, promo?.funded_by || null]);
    if (promo) await reservePromo(tx, promo, { userId: user.id, orderId: o.id });
    await recordTerms(tx, 'orders', o.id, body);   // [RULE] หลักฐานการยอมรับเงื่อนไข (Clickwrap)
    await attachCartFiles(tx, user.id, o.id, body.cart_files);   // งานจากตะกร้า (ล็อกอิน): ไฟล์อยู่บนเซิร์ฟเวอร์แล้ว
    // เลขคำสั่งซื้อที่คนอ่าน: ORD-ปีเดือน-เลขลำดับ 4 หลัก เช่น ORD-202612-0007
    const { rows: [{ order_code }] } = await tx.query(
      `UPDATE orders SET order_code = 'ORD-' || to_char(created_at, 'YYYYMM') || '-' || lpad(id::text, 4, '0'), escrow_upfront_pct = $2
        WHERE id = $1 RETURNING order_code`, [o.id, await escrowUpfrontFor(tx, shop.shop_code)]);   // [RULE] ล็อก % เงินพักตามระดับร้าน ณ ตอนสั่ง
    await addEvent(tx, o.id, 'awaiting_payment', `สร้างคำสั่งซื้อ ยอด ${fmtTHB(grand)}`,
      `ค่าพิมพ์ ${fmtTHB(total)}${promo ? ` − โค้ด ${promo.code} ${fmtTHB(discount)}${promo.funded_by === 'platform' ? ' (แพลตฟอร์มออกให้ ร้านได้ยอดเต็ม)' : ''}` : ''} + ${method === 'dropoff' ? 'นัดรับ' : 'ค่าจัดส่ง'} ${fmtTHB(shipFee)} • รอชำระเงินผ่าน QR พร้อมเพย์`, user.id);
    if (taxReq) await saveTaxRequest(tx, o.id, taxReq);
    return order_code;
  });
}
