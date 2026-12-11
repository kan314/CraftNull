/**
 * @file src/hooks/usePrintQuote.js
 * @description หัวใจการคิดราคาหน้า /quote: คิดราคาจากทุกร้านพร้อมกัน → จัดอันดับร้าน → เลือกร้าน/สีที่ใช้ได้จริง
 *              → ค่าส่ง, ราคารวมสุทธิ, ส่วนลดโค้ด, ราคาประเมินเมื่อยังไม่มีร้าน และข้อความเตือนขนาดชิ้นงาน
 * @access Public
 * @dependencies src/lib/pricing.js (สูตรเดียวกับเซิร์ฟเวอร์), src/lib/shop-recommender.js, src/lib/shipping.js,
 *               ข้อมูลร้าน/สต็อกจริงจาก GET /api/shops/available (shops, shop_materials, shop_machine_nozzles)
 */
import { useEffect, useMemo } from 'react';
import { MATERIALS, shopBy, techOf } from '../data/catalog.js';
import { estimateFor, fitsBox, fitsIn, layerOf, machinesOf, physical, presetLayer, priceFor, QUALITY, shopNozzles } from '../lib/pricing.js';
import { shopOrStub } from '../lib/shops.js';
import { deliveryOptions } from '../lib/shipping.js';
import { materialAvailability, pickShopCards, rankShops } from '../lib/shop-recommender.js';
import { hasOverlap } from '../lib/plate.js';

const TOO_BIG = 'ชิ้นงานมีขนาดใหญ่เกินพื้นที่พิมพ์ของทุกร้าน กรุณาย่อขนาดไฟล์ หรือแบ่งชิ้นงานเป็นส่วน';

/**
 * @param {object} o
 * @param {object} o.S สเปกที่ลูกค้าเลือก (mat, colorHex, quality, strength, qty, infill, walls, supports, nozzle, layer, pattern, shop)
 * @param {(patch:object) => void} o.set
 * @param {Array} o.parts ชิ้นงานบนฐาน
 * @param {object|null} o.model งานรวม 1 ฐาน (plateModel)
 * @param {string|null} o.lockCode ร้านที่ถูกล็อก (หน้าร้าน / ร้านเจ้าของแบบ / ร้านที่ได้รับอนุญาต)
 */
export function usePrintQuote({ S, set, parts, model, alert, avail, availStatus, byShop, recBy, prov, place, deliv, lockCode, shopsVer, mats }) {
  const spec = { ...S, model };
  // [RULE] รายชื่อร้าน = ร้านที่เปิดรับงานจาก /api/shops/available เท่านั้น (ไม่มีร้านสำรองในโค้ด)
  //        มาจากหน้าร้านแล้วร้านนั้นปิดรับงานอยู่ → ใส่ร้านนั้นเพิ่ม เพื่อบอกเหตุผลว่าทำไมสั่งไม่ได้
  const source = useMemo(() => {
    const list = [...avail];
    const own = lockCode && !list.some(s => s.shop_code === lockCode) && shopBy(lockCode);
    if (own) list.push(own);
    return list;
  }, [avail, lockCode, shopsVer]); // eslint-disable-line react-hooks/exhaustive-deps

  // [PROCESS] คิดราคาทุกร้านด้วยสูตรเดียวกับเซิร์ฟเวอร์ แล้วจัดอันดับ
  const rows = useMemo(() => model ? source.map(s => ({ s, q: priceFor(s, spec) })) : [], [model, S, source, mats.ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = rankShops({ rows, byShop, recBy, prov, place, deliv, qty: S.qty });
  const valid = all.filter(r => r.q.total);

  let shopCode = lockCode || S.shop || valid[0]?.s.shop_code || avail[0]?.shop_code || null;
  // [RULE] ร้านที่เลือกไว้พิมพ์งานนี้ไม่ได้ → ย้ายไปร้านอันดับ 1 (ยกเว้นล็อกร้าน: ไม่พาลูกค้าไปร้านอื่น)
  if (!lockCode && model && !valid.some(r => r.s.shop_code === shopCode) && valid[0]) shopCode = valid[0].s.shop_code;
  const shop = source.find(s => s.shop_code === shopCode) || shopBy(shopCode) || shopOrStub(shopCode);
  const { cards, recM } = pickShopCards(valid, shopCode);
  const lockedWhy = lockCode && rows.find(r => r.s.shop_code === lockCode)?.q.why;
  const noShops = availStatus === 'ready' && !avail.length && !lockCode;   // ไม่มีร้านเปิดให้บริการเลย

  // [RULE] สีต้องเป็นสีที่ร้านที่เลือกมีในสต็อกจริง — สีเดิมหมด/ร้านเปลี่ยน → ใช้สีแรกที่มี
  const shopMats = shop.materials.filter(m => m.material_type === S.mat);
  const colorHex = shopMats.find(m => m.color_hex === S.colorHex && m.is_in_stock) ? S.colorHex : (shopMats.find(m => m.is_in_stock) || {}).color_hex || null;
  useEffect(() => {
    if ((S.shop && shopCode !== S.shop) || colorHex !== S.colorHex) set({ shop: S.shop ? shopCode : null, colorHex });
  }, [shopCode, colorHex]); // eslint-disable-line react-hooks/exhaustive-deps

  const eff = { ...spec, shop: shopCode, colorHex };
  const q = model ? priceFor(shop, eff) : {};
  const ok = !!q.total;
  const match = valid.find(r => r.s.shop_code === shopCode);
  // ราคารวมสุทธิ = ค่าพิมพ์ + ค่าส่ง (ร้านไม่มีวิธีที่เลือก → ใช้วิธีที่ร้านมี)
  const ship = ok ? (recBy?.[shopCode]?.shipping || deliveryOptions(shop, place, q.grams * S.qty)) : {};
  const method = ship[deliv] ? deliv : ship.courier ? 'courier' : ship.dropoff ? 'dropoff' : deliv;
  const shipFee = ship[method]?.fee || 0, grand = ok ? q.total + shipFee : 0;
  const phys = model && MATERIALS[S.mat] ? physical(eff) : null;   // น้ำหนัก/เวลาพิมพ์ (ไม่ขึ้นกับร้าน)

  const matAvail = useMemo(() => materialAvailability(source), [source, shopsVer, mats.ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const noShopMat = mats.ready && !matAvail[S.mat]?.n;   // ยังไม่มีร้านในระบบรับวัสดุนี้
  // [RULE] วัสดุที่ยังไม่มีร้าน → แสดง "ราคาประเมินเบื้องต้น" จากราคากลางของเทคโนโลยีนั้น (สั่งซื้อไม่ได้)
  const est = noShopMat && model ? estimateFor(mats.estimate?.[techOf(S.mat)], eff) : null;
  // [RULE] หัวฉีดที่เลือกได้ = หัวที่ร้านที่เลือกมีจริง (shop_machine_nozzles) / ไม่มีร้าน = ทุกขนาด เพื่อดูราคาประเมิน
  const haveNz = noShopMat || shop.stub ? null : shopNozzles(shop, S.mat);
  const lh = layerOf(eff).toFixed(2);
  const qualityOn = Object.keys(QUALITY).find(k => presetLayer(S.nozzle, k) === lh && (S.layer == null || S.layer === lh)) || null;

  // ---------- ข้อความเตือนบนพรีวิว ----------
  const fits = !model || fitsIn(model, shop);
  const noneFit = model && rows.length > 0 && !rows.some(r => fitsIn(model, r.s));   // ใหญ่เกินเครื่องของทุกร้านจริง
  // ใหญ่เกินฐานร้านที่เลือก (แต่มีร้านอื่นที่ใหญ่พอ) → บอกขนาดสูงสุดของร้านนี้ + แนะนำร้านที่ใส่ได้ 3 ร้าน
  const bigger = model && !fits && !noneFit ? rows.filter(r => r.s.shop_code !== shopCode && fitsIn(model, r.s)).slice(0, 3)
    .map(r => `${r.s.shop_name} (${machinesOf(r.s).filter(m => fitsBox(model.dims, m)).map(m => m.model)[0] || ''})`) : [];
  const tooBigHere = model && !fits && !noneFit ? { text: `ชิ้นงานใหญ่เกินขนาดฐานพิมพ์ของร้านนี้ (สูงสุด ${shop.printer.x}×${shop.printer.y}×${shop.printer.z} mm)${bigger.length ? ` ร้านที่มีเครื่องใหญ่พอ: ${bigger.join(', ')}` : ''}` } : null;
  const overlap = hasOverlap(parts);
  const shownAlert = noneFit ? { text: TOO_BIG } : tooBigHere || overlap ? (tooBigHere || { text: 'ชิ้นงานวางทับกันบนฐาน ลากแยกออกจากกัน หรือกด "จัดเรียงอัตโนมัติ" ในปรับแต่งเพิ่มเติม' }) : alert;

  return { all, valid, shopCode, shop, cards, recM, lockedWhy, noShops, shopMats, colorHex, eff, q, ok, match,
    ship, method, shipFee, grand, phys, matAvail, noShopMat, est, haveNz, lh, qualityOn, fits, shownAlert };
}
