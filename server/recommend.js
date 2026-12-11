/**
 * @file server/recommend.js
 * @description ร้านแนะนำ (Weight Score) + ค่าจัดส่ง
 * @access Public
 * @dependencies src/lib/pricing.js, src/lib/recommend.js, src/lib/shipping.js, src/lib/thai.js, server/http.js, server/showcase.js, server/queues.js
 *               ตาราง: shop_materials, shops, users, orders (คิวงาน)
 *
 * POST /api/shops/recommend
 *      body { address: { province_code | province_name, district_name }, spec: { mat, quality, strength, qty,
 *             volume, area, x, y, z, supports }, delivery?: 'courier' | 'dropoff' }
 *      → ทุกร้านที่เปิดรับงานและพิมพ์สเปกนี้ได้ เรียงตามคะแนนรวม 100 (สูตรใน src/lib/recommend.js)
 *        แต่ละร้าน: ค่าพิมพ์ ค่าส่งทั้ง 2 วิธี ยอดรวมสุทธิ คะแนนแต่ละด้าน (คิว/ใกล้/ราคา/คุณภาพ/มาตรฐาน) โบนัส อันดับ
 *        highlight = ร้านชนะเพราะอะไร (queue / near / price / score) / boosted = ได้โบนัส Boost (การ์ดติดป้าย "ร้านโปรโมต")
 *        ร้านที่ซ่อนที่ตั้ง: ใช้ที่ตั้งจริงคิดคะแนน/ค่าส่ง แต่ไม่ส่งระยะทางกลับไป (ไม่เปิดเผยที่ตั้งทางอ้อม)
 * GET  /api/shipping/quote?shop=PRO-BKK04&province=10&grams=120
 *      → ค่าส่งของร้านเดียว { courier?, dropoff? } (หน้า /checkout ใช้ยืนยันราคาอีกรอบ)
 * ราคา/ค่าส่งคิดที่เซิร์ฟเวอร์จากข้อมูลจริงในฐานข้อมูลเสมอ (หน้าเว็บส่งมาแค่สเปกกับที่อยู่)
 */

import { INFILL_PATTERNS, layersFor, nKey, NOZZLE_SIZES, physical, priceFor, QUALITY, STRENGTH } from '../src/lib/pricing.js';
import { rankShops } from '../src/lib/recommend.js';
import { deliveryOptions } from '../src/lib/shipping.js';
import { findProvince, kmBetween, provinceByCode, sameDistrict } from '../src/lib/thai.js';
import { HttpError, json, readJson, text } from './http.js';
import { SHOP_COLS, shopOut } from './showcase.js';
import { arriveAt, shipPlan } from '../src/lib/ship-date.js';
import { shopQueues } from './queues.js';

export async function materialsByShop(db) {
  const { rows } = await db.query(`SELECT shop_code, material_type, color_name, color_hex, price_per_gram_thb::float8 AS price_per_gram_thb,
    stock_remaining_grams, low_stock_alert_grams FROM shop_materials ORDER BY id`);
  const by = {};
  for (const m of rows) (by[m.shop_code] ??= []).push({ ...m, shop_code: undefined, is_in_stock: m.stock_remaining_grams > 0 });
  return by;
}

/* สเปกชิ้นงานจาก query string → spec ของ priceFor (ค่าไม่ครบ/ผิด = null คือไม่คิดราคา) */
export function specFrom(q, num) {
  const mat = q.get('mat'), quality = q.get('quality') || 'standard', st = STRENGTH[q.get('strength') || 'display'];
  const dims = { x: num('x'), y: num('y'), z: num('z') }, volume = num('volume'), area = num('area');
  if (!mat || !QUALITY[quality] || !st || ![volume, area, dims.x, dims.y, dims.z].every(v => Number.isFinite(v) && v > 0)) return null;
  // ตั้งค่าขั้นสูง (ไม่ส่ง/ค่าผิด = ใช้ค่าของปุ่มความแข็งแรง / หัว 0.4 / ชั้นตามปุ่มความละเอียด)
  const infill = num('infill'), walls = num('walls'), nz = NOZZLE_SIZES.find(d => nKey(d) === nKey(num('nozzle') || 0.4)) || 0.4;
  const layer = layersFor(nz).find(l => Math.abs(l - num('layer')) < 1e-9);
  const spec = { model: { volume, area, dims }, mat, quality,
    infill: infill >= 5 && infill <= 100 ? Math.round(infill) : st.infill, walls: walls >= 1 && walls <= 10 ? Math.round(walls) : st.walls,
    nozzle: nz, layer: layer ? Number(layer) : undefined, pattern: INFILL_PATTERNS[q.get('pattern')] ? q.get('pattern') : 'grid',
    supports: q.get('supports') === '1', qty: Math.min(500, Math.max(1, Math.floor(num('qty')) || 1)) };
  try { physical(spec); } catch { return null; }   // วัสดุที่ไม่รู้จัก
  return spec;
}
/* สเปกแบบ JSON (body) → ใช้ตัวตรวจเดียวกับ query string */
const specFromObject = o => {
  const q = new URLSearchParams(Object.entries(o || {}).filter(([, v]) => v != null).map(([k, v]) => [k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v)]));
  return specFrom(q, k => Number(q.get(k)));
};

/* ที่อยู่ลูกค้า → { province_code, province_name, district_name } (ไม่รู้จังหวัด = null) */
export function customerPlace(a) {
  const p = findProvince(text(a?.province_code, 4), text(a?.province_name, 60));
  return p ? { province_code: p.code, province_name: p.name, district_name: text(a?.district_name, 60) } : null;
}

/* ข้อมูลร้าน + ที่ตั้งจริง (ใช้ภายในเซิร์ฟเวอร์เท่านั้น — ห้ามส่งช่อง _real ออกไป) */
const SHOP_REAL = `${SHOP_COLS}, s.province_code AS _pcode, s.province_name AS _pname, s.district_name AS _dist,
  s.created_at AS _created, s.boost_credits AS _boost_credits, s.is_boost_active AS _boost_active`;
const realLoc = r => ({ province_code: r._pcode, province_name: r._pname, district_name: r._dist });

/* ค่าจัดส่งของร้านหนึ่ง ไปยังจังหวัดลูกค้า (ใช้ตอนสร้างคำสั่งซื้อด้วย — ราคาจริงคิดที่นี่) */
export async function shippingFor(db, shopCode, to, grams) {
  const { rows: [r] } = await db.query(`SELECT ${SHOP_REAL} FROM shops s INNER JOIN users u ON u.id = s.user_id WHERE s.shop_code = $1 AND NOT s.is_sandbox`, [shopCode]);
  if (!r) return null;
  return deliveryOptions({ ...r, ...realLoc(r) }, to, grams);
}

export async function handleRecommend(db, req, res, url, parts) {
  // ---------- ร้านแนะนำ ----------
  if (req.method === 'POST' && parts[0] === 'shops' && parts[1] === 'recommend' && parts.length === 2) {
    const body = await readJson(req);
    const spec = specFromObject(body.spec);
    if (!spec) throw new HttpError(400, 'สเปกชิ้นงานไม่ครบ (วัสดุ ขนาด ปริมาตร)');
    const to = customerPlace(body.address);
    const want = ['courier', 'dropoff'].includes(body.delivery) ? body.delivery : null;
    const [{ rows }, mats, queues] = await Promise.all([
      db.query(`SELECT ${SHOP_REAL} FROM shops s INNER JOIN users u ON u.id = s.user_id WHERE s.accepting = true AND NOT s.is_sandbox`), materialsByShop(db), shopQueues(db)]);

    const cand = [];
    for (const r of rows) {
      const shop = { ...shopOut(r), materials: mats[r.shop_code] || [] };
      const p = priceFor(shop, spec);
      if (p.why) continue;
      const loc = realLoc(r), from = findProvince(loc.province_code, loc.province_name);
      const ship = deliveryOptions({ ...r, ...loc }, to, p.grams * spec.qty);
      // วิธีส่ง: ตามที่ลูกค้าเลือก (ถ้าร้านมี) ไม่งั้นใช้วิธีที่ถูกกว่า
      const opts = Object.values(ship).sort((a, b) => a.fee - b.fee);
      const pick = (want && ship[want]) || opts[0];
      if (!pick) continue;
      const sameProv = !!(to && from && to.province_code === from.code);
      // [PROCESS] พร้อมส่ง = รอคิว + เวลาพิมพ์ + เวลาเตรียมงานของร้าน → เลื่อนตามเวลาตัดรอบ / วันหยุด (src/lib/ship-date.js)
      // [RULE] ร้านซ่อนที่ตั้ง = คิดวันขนส่งแบบข้ามจังหวัดเสมอ (ไม่ให้วันถึงมือบอกใบ้ว่าอยู่จังหวัดเดียวกัน)
      const { ship: readyAt } = shipPlan({ waitH: queues[r.shop_code]?.wait_h ?? 0, printH: (p.hours || 0) * spec.qty, shop: r });
      const eta = arriveAt(readyAt, pick.method, r.location_visibility === 'hidden' ? null : sameProv);
      cand.push({
        shop_code: r.shop_code, plan: r.saas_plan, tier: r.quality_tier,
        sameProvince: sameProv, sameDistrict: sameProv && sameDistrict(to.district_name, loc.district_name),
        km: to && from ? kmBetween(provinceByCode(to.province_code), from) : null,
        rating_avg: Number(r.rating_avg) || 0, rating_count: r.rating_count || 0,
        on_time_rate: r.on_time_delivery_rate, defect_rate: r.print_defect_rate,
        hidden: r.location_visibility === 'hidden',
        // [RULE] คิวรอ = ชั่วโมงจนเครื่องที่ว่างเร็วสุดว่าง (server/queues.js) — ร้านคิวล้นไม่ได้อันดับ 1 อัตโนมัติ
        queue_hours: queues[r.shop_code]?.wait_h ?? 0,
        jobs_done: r.jobs_done, created_at: r._created, boost_active: r._boost_active, boost_credits: r._boost_credits,
        print_total: p.total, shipping: ship, delivery: pick.method, shipping_fee: pick.fee, total: p.total + pick.fee,
        ready_at: readyAt.toISOString(), eta: eta.toISOString(),
      });
    }
    // [RULE] ไม่ส่งจำนวนเครดิต / วันเปิดร้าน / ยอดงาน ออกไปหน้าเว็บ — ส่งแค่ผลคะแนน
    const ranked = rankShops(cand).map(({ sameProvince, sameDistrict: sd, km, hidden, plan, tier, on_time_rate, defect_rate,
      jobs_done, created_at, boost_active, boost_credits, ...r }) => ({
      ...r, distance_km: hidden ? null : km, same_province: hidden ? null : sameProvince, same_district: hidden ? null : sd,
    }));
    res.setHeader('Cache-Control', 'no-store');
    return json(res, 200, { address: to, recommended: ranked[0]?.shop_code || null, shops: ranked }), true;
  }

  // ---------- ค่าส่งของร้านเดียว ----------
  if (req.method === 'GET' && parts[0] === 'shipping' && parts[1] === 'quote' && parts.length === 2) {
    const q = url.searchParams, grams = Number(q.get('grams'));
    if (!Number.isFinite(grams) || grams < 0 || grams > 200000) throw new HttpError(400, 'น้ำหนักไม่ถูกต้อง');
    const to = customerPlace({ province_code: q.get('province'), province_name: q.get('province') });
    const out = await shippingFor(db, text(q.get('shop'), 30), to, grams);
    if (!out) throw new HttpError(404, 'ไม่พบร้านนี้');
    res.setHeader('Cache-Control', 'no-store');
    return json(res, 200, { address: to, ...out }), true;
  }
  return false;
}
