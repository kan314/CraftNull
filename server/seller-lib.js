/**
 * @file server/seller-lib.js
 * @description ตัวช่วยของหลังบ้านร้าน: หาร้านของผู้ใช้, รวมข้อมูลหน้าหลังบ้าน (dashboard), ตั้งค่าราคาตามแพ็กเกจ, หัวฉีดเริ่มต้น, รหัสร้านใหม่ และตรวจตัวเลขที่ร้านกรอก
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/pricingBaseline.js, server/http.js, server/sessions.js, server/plans.js, server/orders.js, server/transfers.js,
 *               server/orderFiles.js, server/printers.js, server/taxdocs.js, server/payments.js
 *               ตาราง: shop_machine_nozzles, shops, shop_materials, shop_failures, orders, shop_wallet_tx, shop_payments
 */
import { FRESH_SQL } from './shop-payment-expiry.js';
import { randomInt } from 'node:crypto';
import { catalogFor, floorsFor, FREE_FIELDS, FREE_MARGINS, MATERIAL_KEYS, modelFor, pricingCtx, resolveCost } from './pricingBaseline.js';
import { HttpError } from './http.js';
import { requireUser } from './sessions.js';
import { can, effectivePlan, LABEL_FEE, planInfo } from './plans.js';
import { loadOrders } from './orders.js';
import { shopTransfers } from './transfers.js';
import { shopModelFiles } from './orderFiles.js';
import { printerOf } from './printers.js';
import { shopVatOk } from './taxdocs.js';
import { shopPaymentOut } from './payments.js';

/* รุ่นจากฐานข้อมูลกลางที่ร้านเลือกให้เครื่อง (ต้องเปิดใช้งานอยู่) */
export function pickCatalog(id) {
  const m = pricingCtx().byId.get(Number(id));
  if (!m || !m.active) throw new HttpError(400, 'เลือกรุ่นเครื่องพิมพ์จากรายการ');
  // [RULE] เครื่อง SLS อยู่ในแคตตาล็อกได้ แต่ร้านยังเพิ่มมาคิดราคาไม่ได้ (ยังไม่มีสูตรราคา SLS ต่อเครื่อง)
  if (m.technology === 'SLS') throw new HttpError(400, 'ยังไม่เปิดให้ร้านเพิ่มเครื่อง SLS');
  return m;
}
export const byName = name => { const k = String(name || '').trim().toLowerCase(); return (k && pricingCtx().models.find(m => m.active && m.technology !== 'SLS' && m.name.toLowerCase() === k)) || null; };
export const mm = v => Math.max(50, Math.floor(v));   // ฐานพิมพ์เรซิน 218.88 mm → 218 (ปัดลง กันชิ้นงานล้นฐาน)

export const VIS = ['hidden', 'province_only', 'full_address'];
// วัสดุที่เพิ่มสต็อกได้ = ทุกชนิดใน materials_catalog (FDM / เรซิน / ผง SLS)
export const matType = v => MATERIAL_KEYS.find(t => t.toLowerCase() === String(v || '').trim().toLowerCase()) || '';
/* หัวฉีดเริ่มต้นของเครื่อง FDM ใหม่: 0.4 mm (หัวเหล็กแข็งถ้ารุ่นนั้นมาพร้อมหัวเหล็กแข็ง) — เครื่องเรซินไม่มีหัวฉีด */
export async function addDefaultNozzle(tx, shop, p) {
  const m = catalogFor(p);
  if (m && m.technology !== 'FDM') return;
  await tx.query(`INSERT INTO shop_machine_nozzles (shop_code, shop_machine_id, nozzle_diameter_mm, nozzle_material, is_default, extra_risk_pct)
    SELECT $1, $2, 0.4, $3, true, 0 WHERE NOT EXISTS (SELECT 1 FROM shop_machine_nozzles WHERE shop_code = $1 AND shop_machine_id = $2)`,
  [shop, p.id, /hardened/i.test(m?.hotend_type || '') ? 'Hardened Steel' : 'Brass']);
}

/* อ่านแถวร้าน 1 ร้าน (ทุกคอลัมน์) */
/* หน้าตั้งค่าต้นทุนของร้าน: รุ่นเครื่องที่เลือกได้ + เกณฑ์ขั้นต่ำของรุ่นที่เลือก + ค่าที่ร้านตั้งไว้ */
function pricingSettings(plan, s) {
  const { baseline, models } = pricingCtx(), m = modelFor(s.pricing_model_id);
  return {
    editable: plan === 'free' ? [...FREE_FIELDS, 'margin_level'] : ['electricity_rate_thb', 'labor_rate_per_hr', 'depr_per_hr', 'maintenance_per_hr', 'failure_rate_pct', 'misc_per_order_thb', 'margin_pct'],
    model_id: m.id, models: models.filter(x => x.active || x.id === m.id || (s.printers || []).some(p => Number(p.catalog_id) === x.id)), floors: floorsFor(m), saved: s.pricing || {},
    free_margins: FREE_MARGINS, baseline: { prep_mins: baseline.base_prep_mins, support_mins: baseline.support_extra_mins,
      electricity_default_thb: baseline.electricity_default_thb, min_margin_pct: baseline.min_margin_pct, material_floor_per_kg: baseline.material_floor_per_kg },
  };
}
export const shopRow = async (db, code) => (await db.query('SELECT * FROM shops WHERE shop_code = $1', [code])).rows[0];

/* ร้านของคนที่ล็อกอินอยู่ + แพ็กเกจที่ใช้ได้จริง */
export async function myShop(db, req) {
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน');
  const row = await shopRow(db, user.shop_code);
  return { user, row, plan: effectivePlan(row) };
}

/* รวมทุกอย่างที่หน้า /dashboard ต้องใช้ ในคำตอบเดียว (ของร้านนี้ร้านเดียว) */
export async function dashboard(db, shopCode) {
  const s = await shopRow(db, shopCode);
  const plan = effectivePlan(s);
  const q = (sql, p = [shopCode]) => db.query(sql, p).then(r => r.rows);
  const [mats, orders, nozzles, failures, walletTx, payments, transfers, modelFiles] = await Promise.all([
    q(`SELECT id, material_type, color_name, color_hex, price_per_gram_thb::float8 AS price_per_gram_thb, stock_remaining_grams, low_stock_alert_grams, details
         FROM shop_materials WHERE shop_code = $1 ORDER BY id`),
    // งานที่ยังไม่จ่ายเงินไม่ต้องให้ร้านเห็น (ร้านจะเห็นเมื่อเงินเข้าบัญชีพักเงินแล้วเท่านั้น)
    loadOrders(db, `o.shop_code = $1 AND o.status <> 'awaiting_payment'`, [shopCode], { withBuyer: true }),
    q(`SELECT shop_machine_id AS machine_id, nozzle_diameter_mm::float8 AS d, nozzle_material AS material, is_default, extra_risk_pct::float8 AS extra_risk_pct
         FROM shop_machine_nozzles WHERE shop_code = $1 ORDER BY shop_machine_id, nozzle_diameter_mm`),
    q(`SELECT f.id, f.material_type, f.color_name, f.grams, f.reason, f.created_at, o.order_code
         FROM shop_failures f LEFT JOIN orders o ON o.id = f.order_id
        WHERE f.shop_code = $1 AND f.created_at >= date_trunc('month', now()) ORDER BY f.created_at DESC`),
    q(`SELECT amount_thb::float8 AS amount, kind, note, created_at FROM shop_wallet_tx WHERE shop_code = $1 ORDER BY id DESC LIMIT 20`),
    q(`SELECT * FROM shop_payments WHERE shop_code = $1 AND ((${FRESH_SQL}) OR paid_at > now() - interval '60 days') ORDER BY id DESC LIMIT 10`),
    shopTransfers(db, shopCode),   // คำขอให้ร้านอื่นพิมพ์ผลงานของร้านนี้ (server/transfers.js)
    shopModelFiles(db, shopCode),  // ไฟล์ 3 มิติที่ร้านโหลดไปสไลซ์ได้ (server/orderFiles.js)
  ]);
  const where = printerOf(s.printers);
  return {
    shop: {
      shop_code: s.shop_code, shop_name: s.shop_name, logo: s.logo_color, quality_tier: s.quality_tier,
      saas_plan: plan,   // แพ็กเกจที่ใช้ได้จริง (หมดอายุแล้ว = free)
      location_visibility: s.location_visibility, province: s.province, district: s.district, full_address: s.full_address, bio: s.bio,
      printer: s.printer, cost: resolveCost({ plan, modelId: s.pricing_model_id, pricing: s.pricing }), accepting: s.accepting,
      // หน้าตั้งค่าต้นทุน: รุ่นเครื่องที่เลือกได้ เกณฑ์ขั้นต่ำ และค่าที่ร้านตั้งไว้
      pricing: pricingSettings(plan, s),
      // สถิติจากข้อมูลจริง (refresh_shop_stats): onTime / defect = null คือยังไม่มีข้อมูล
      stats: { onTime: s.on_time_delivery_rate == null ? null : Number(s.on_time_delivery_rate), done: s.jobs_done,
        rating: Number(s.rating_avg), reviews: s.rating_count, defect: s.print_defect_rate == null ? null : Number(s.print_defect_rate) },
      province_code: s.province_code,
      // การจัดส่ง (ตั้งค่าในแท็บตั้งค่าร้าน)
      allow_courier_delivery: s.allow_courier_delivery, allow_dropoff_pickup: s.allow_dropoff_pickup,
      dropoff_fee_thb: Number(s.dropoff_fee_thb), dropoff_instructions: s.dropoff_instructions,
      // เวลาเตรียมงานและการจัดส่งต่อ 1 ออเดอร์ (src/lib/ship-date.js)
      order_handling_hours: s.order_handling_hours, daily_cutoff_hour: s.daily_cutoff_hour, working_days: s.working_days,
      materials: mats.map(m => ({ ...m, is_in_stock: m.stock_remaining_grams > 0 })),
      printers: s.printers,
      nozzles,   // หัวฉีดของแต่ละเครื่อง (shop_machine_nozzles) — แท็บเครื่องพิมพ์
      settings: s.settings || {},
      vat_ok: shopVatOk(s),   // ออกใบกำกับภาษีได้ (เปิดเมนู "ใบกำกับภาษี" ในคิวงาน)
      wallet: Number(s.shipping_wallet_thb),
    },
    plan: planInfo(s),
    orders: orders.map(o => ({ ...o, printer: where[o.order_id] || null, model_files: modelFiles[o.order_id] || [] })),
    failures, wallet_tx: walletTx,
    payments: payments.map(shopPaymentOut),
    ai: can(plan, 'ai_summary') ? s.ai_summary : null,
    label_fee: LABEL_FEE,
    transfers,
  };
}

/* สร้างรหัสร้านใหม่ เช่น AMA-QZT42 (AMA = ร้านมือสมัครเล่น ยังไม่ผ่านการตรวจระดับ Pro) */
export async function newShopCode(db) {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < 20; i++) {
    const code = 'AMA-' + Array.from({ length: 3 }, () => L[randomInt(L.length)]).join('') + String(randomInt(10, 100));
    const { rowCount } = await db.query('SELECT 1 FROM shops WHERE shop_code = $1', [code]);
    if (!rowCount) return code;
  }
  throw new HttpError(500, 'สร้างรหัสร้านไม่สำเร็จ ลองใหม่อีกครั้ง');
}

export const intIn = (v, lo, hi, msg) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new HttpError(400, msg); return n; };
export const numIn = (v, lo, hi, msg) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, msg); return n; };
