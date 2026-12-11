/**
 * @file src/lib/shop-recommender.js
 * @description จัดอันดับร้านพิมพ์สำหรับหน้า /quote: รวมราคาของทุกร้าน + คิว + ค่าส่ง + คะแนนแนะนำจากเซิร์ฟเวอร์
 *              แล้วเลือกการ์ด "แนะนำ" / "ราคาดีที่สุด" และสรุปว่าวัสดุแต่ละชนิดมีร้านพิมพ์ได้กี่ร้าน
 * @access Public (โค้ดฝั่งเบราว์เซอร์)
 * @dependencies ผลจาก POST /api/shops/recommend (server/recommend.js — คะแนน Weight Score),
 *               GET /api/queues (คิวงาน), src/lib/shipping.js (ค่าส่ง), src/lib/pricing.js (เครื่องที่รองรับวัสดุ),
 *               src/lib/ship-date.js (วันพร้อมส่ง / วันถึงมือ)
 */
import { distanceKm, EMPTY_QUEUE } from './queues.js';
import { arriveAt, shipPlan } from './ship-date.js';
import { deliveryOptions } from './shipping.js';
import { MATERIAL_LIST } from '../data/catalog.js';
import { machineCan, machinesOf } from './pricing.js';

/**
 * เติมข้อมูลคิว / ระยะทาง / ค่าส่ง / วันพร้อมส่ง / วันถึงมือ ให้ทุกร้าน แล้วเรียงลำดับ
 * [RULE] เรียงตามคะแนนแนะนำของเซิร์ฟเวอร์ (rank) ก่อน ไม่มีคะแนน = ตาม "ได้ของเร็วที่สุด" แล้วตามระยะทาง
 *        ไม่ใช้ราคาในการเรียงอันดับแรก — กันร้านตัดราคากันจนคุณภาพตก
 * [RULE] ร้านที่พิมพ์สเปกนี้ไม่ได้ (q.total = 0) ไปอยู่ท้ายสุดเสมอ
 * [RULE] ค่าส่งใช้ราคาจากเซิร์ฟเวอร์ (คิดจากที่ตั้งจริงของร้าน) ถ้ายังไม่มา คิดด้วยสูตรเดียวกันในเบราว์เซอร์
 * @param {object} o
 * @param {Array<{s:object, q:object}>} o.rows ราคาของแต่ละร้านจาก priceFor()
 * @param {Record<string, object>} o.byShop คิวงานรายร้าน
 * @param {Record<string, object>|null} o.recBy คะแนนแนะนำจากเซิร์ฟเวอร์ (key = shop_code)
 * @param {string} o.prov จังหวัดลูกค้า
 * @param {{province_code:string, district_name:string}} o.place ที่อยู่ลูกค้าที่ใช้คิดค่าส่ง
 * @param {'courier'|'dropoff'} o.deliv วิธีรับสินค้าที่ลูกค้าเลือก
 * @param {number} o.qty จำนวนชิ้น
 */
export function rankShops({ rows, byShop, recBy, prov, place, deliv, qty }) {
  return rows.map(r => {
    const queue = byShop[r.s.shop_code] || (r.s.queue ? { ...EMPTY_QUEUE, ...r.s.queue } : EMPTY_QUEUE);
    const sc = recBy?.[r.s.shop_code] || null;
    const km = sc ? sc.distance_km : distanceKm(prov, r.s.province);
    if (!r.q.total) return { ...r, queue, km, sc };
    const ship = sc?.shipping || deliveryOptions(r.s, place, r.q.grams * qty);
    // ร้านไม่มีวิธีที่ลูกค้าเลือก → ใช้วิธีที่ร้านมี (ขนส่งก่อน)
    const method = ship[deliv] ? deliv : ship.courier ? 'courier' : 'dropoff', fee = ship[method]?.fee || 0;
    // [PROCESS] พร้อมส่ง = รอคิว + เวลาพิมพ์ + เวลาเตรียมงานของร้าน → เลื่อนตามเวลาตัดรอบ / วันหยุดของร้าน
    // [RULE] จังหวัดเดียวกัน +1 วัน / ข้ามจังหวัดหรือไม่รู้จังหวัด +2 วัน / นัดรับ = วันพร้อมส่ง
    const ready = shipPlan({ waitH: queue.wait_h, printH: r.q.hours * qty, shop: r.s }).ship;
    const sameProv = sc ? sc.same_province : (prov && r.s.province ? prov === r.s.province : null);
    return { ...r, queue, km, sc, ship, method, fee, grand: r.q.total + fee, ready, eta: arriveAt(ready, method, sameProv) };
  }).sort((a, b) => (a.q.total ? 0 : 1) - (b.q.total ? 0 : 1) || (a.sc && b.sc ? a.sc.rank - b.sc.rank : (a.sc ? 0 : 1) - (b.sc ? 0 : 1))
    || (a.eta && b.eta ? a.eta - b.eta : 0) || (a.km ?? 9999) - (b.km ?? 9999) || a.queue.wait_h - b.queue.wait_h);
}

/**
 * การ์ดร้านเหนือปุ่มสั่งพิมพ์
 * [RULE] "แนะนำ" = อันดับ 1 จาก rankShops / "ราคาดีที่สุด" = ราคารวมสุทธิ (ค่าพิมพ์ + ค่าส่ง) ต่ำสุด
 *        ร้านเดียวกัน = การ์ดเดียวสองป้าย / ลูกค้าเลือกร้านอื่นเอง = เพิ่มการ์ดที่ 3
 * @param {Array} valid ร้านที่พิมพ์ได้ (เรียงแล้ว)
 * @param {string|null} shopCode ร้านที่เลือกอยู่
 */
export function pickShopCards(valid, shopCode) {
  const recM = valid[0];
  const bestM = valid.reduce((b, r) => (!b || r.grand < b.grand || (r.grand === b.grand && r.eta < b.eta) ? r : b), null);
  const cards = [];
  if (recM) cards.push({ m: recM, kinds: recM === bestM ? ['rec', 'best'] : ['rec'] });
  if (bestM && bestM !== recM) cards.push({ m: bestM, kinds: ['best'], save: recM.grand - bestM.grand });
  const picked = valid.find(r => r.s.shop_code === shopCode);
  if (picked && picked !== recM && picked !== bestM) cards.push({ m: picked, kinds: [] });
  return { cards, recM, bestM };
}

/**
 * วัสดุทุกชนิด: มีร้านพิมพ์ได้กี่ร้าน และมีสีอะไรในสต็อก
 * [RULE] นับเฉพาะร้านที่มีสต็อก + เปิดรับงาน + มีเครื่องที่รองรับวัสดุนั้นจริง (เช่น ตู้ปิด / หัวเหล็กแข็ง)
 * @param {Array} shops ร้านทั้งหมดที่ใช้คิดราคา
 * @returns {Record<string, {n:number, shops:string[], colors:string[]}>}
 */
export function materialAvailability(shops) {
  return Object.fromEntries(MATERIAL_LIST.map(t => {
    const inStock = shops.flatMap(s => s.materials.filter(m => m.material_type === t && m.is_in_stock).map(m => ({ s, m })));
    const codes = [...new Set(inStock.filter(x => x.s.accepting && machinesOf(x.s).some(m => machineCan(m, t))).map(x => x.s.shop_code))];
    return [t, { n: codes.length, shops: codes, colors: [...new Set(inStock.map(x => x.m.color_hex))] }];
  }));
}
