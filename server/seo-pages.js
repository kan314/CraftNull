/**
 * @file server/seo-pages.js
 * @description ข้อมูลหน้า SEO สาธารณะ: รายชื่อร้านตามจังหวัด / ตามวัสดุ / ร้านเดียว + รายการ sitemap
 * @access Public (ข้อมูลที่ร้านเปิดเผยอยู่แล้วเท่านั้น)
 * @dependencies server/showcase.js (SHOP_COLS, shopOut, ITEM_SQL, itemOut), server/recommend.js (materialsByShop),
 *               server/queues.js (คิวงาน), server/products-lib.js, server/pricingBaseline.js (โหลดวัสดุ/เครื่อง),
 *               src/lib/recommend.js, src/lib/seo-slugs.js, src/lib/thai.js, src/lib/pricing.js, src/data/catalog.js
 *               ตาราง: shops, users, shop_materials, materials_catalog, showcase_items, shop_products
 *
 *   GET /api/directory/province/:slug  → หน้า /shops/province/:slug (React) — ข้อมูลชุดเดียวกับที่เซิร์ฟเวอร์ใส่ใน HTML ให้ Google
 *   GET /api/directory/material/:slug  → หน้า /shops/material/:slug
 * [RULE] ร้านที่ซ่อนที่ตั้งไม่ขึ้นในหน้าจังหวัด (ไม่เปิดเผยที่ตั้งทางอ้อม) / ร้านทดสอบไม่ขึ้นที่ไหนเลย
 * [RULE] เรียงร้าน: คิวว่างก่อน (queueScore) → ร้านเล็ก/ร้านใหม่ก่อน → ดาว Bayesian → ร้านที่เปิดรับงานก่อนเสมอ
 */
import { ENABLE_DESIGNER_BETA } from '../src/lib/feature-flags.js';
import { json } from './http.js';
import { ITEM_SQL, itemOut, SHOP_COLS, shopOut } from './showcase.js';
import { materialsByShop } from './recommend.js';
import { shopQueues } from './queues.js';
import { PRODUCT_SQL, productOut } from './products-lib.js';
import { loadPricing } from './pricingBaseline.js';
import { bayesStars, isIncubator, queueScore } from '../src/lib/recommend.js';
import { materialSlug, provinceBySlug, provinceSlug, TECH_SLUGS } from '../src/lib/seo-slugs.js';
import { kmBetween, provinceByCode } from '../src/lib/thai.js';
import { machineCan, machinesOf } from '../src/lib/pricing.js';
import { MATERIAL_INFO, MATERIAL_LIST } from '../src/data/catalog.js';

const NEARBY_KM = 350;

/* ร้านสาธารณะทั้งหมด + คิว + วัสดุที่พิมพ์ได้จริง (มีสต็อก + มีเครื่องรองรับ) */
async function publicShops(db) {
  await loadPricing(db);
  const [{ rows }, mats, queues] = await Promise.all([
    db.query(`SELECT ${SHOP_COLS}, s.created_at AS _created FROM shops s JOIN users u ON u.id = s.user_id WHERE NOT s.is_sandbox`),
    materialsByShop(db), shopQueues(db)]);
  return rows.map(r => {
    const s = shopOut(r), wait = queues[r.shop_code]?.wait_h ?? 0;
    const stock = (mats[r.shop_code] || []).filter(m => m.is_in_stock).map(m => m.material_type);
    const materials = [...new Set(stock)].filter(t => machinesOf(s).some(m => machineCan(m, t)));
    return {
      shop_code: s.shop_code, shop_name: s.shop_name, logo: s.logo, logo_url: s.logo_url, province: s.province, district: s.district,
      province_code: s.province_code, quality_tier: s.quality_tier, saas_plan: s.saas_plan, accepting: s.accepting,
      rating_avg: s.rating_avg || 0, rating_count: s.rating_count || 0, jobs_done: s.stats.done || 0, bio: String(s.bio || '').slice(0, 160),
      wait_h: wait, queue_free: wait <= 2, is_new: isIncubator({ jobs_done: s.stats.done, created_at: r._created }), materials,
    };
  });
}

/* [RULE] ลำดับหน้ารวมร้าน: รับงานอยู่ → คิวว่าง → ร้านเล็ก/ใหม่ → ดาว */
const order = list => [...list].sort((a, b) => (b.accepting - a.accepting) || queueScore(b.wait_h) - queueScore(a.wait_h)
  || (b.is_new - a.is_new) || bayesStars(b.rating_avg, b.rating_count) - bayesStars(a.rating_avg, a.rating_count) || a.shop_name.localeCompare(b.shop_name, 'th'));
/* สลับร้านสตูดิโอ (Verified Pro) กับร้านเล็ก ให้ร้านเล็กขึ้นต้น ๆ ด้วย */
function mixSmall(list) {
  const pro = list.filter(s => s.quality_tier === 'pro'), small = list.filter(s => s.quality_tier !== 'pro'), out = [];
  for (let i = 0; i < Math.max(pro.length, small.length); i++) { if (small[i]) out.push(small[i]); if (pro[i]) out.push(pro[i]); }
  return out;
}
const matName = code => MATERIAL_INFO[code]?.name || code;
const countBy = (list, key) => Object.entries(list.reduce((o, s) => ((o[key(s)] = (o[key(s)] || 0) + 1), o), {}));

/** หน้าร้านตามจังหวัด — null = ไม่รู้จัก slug หรือยังไม่มีร้านในจังหวัดนี้ */
export async function provincePage(db, slug) {
  const p = provinceBySlug(slug);
  if (!p) return null;
  const all = await publicShops(db);
  const here = order(all.filter(s => s.province_code === p.code));
  if (!here.length) return null;
  const nearby = order(all.filter(s => s.province_code && s.province_code !== p.code)
    .map(s => ({ ...s, km: Math.round(kmBetween(p, provinceByCode(s.province_code))) })).filter(s => s.km <= NEARBY_KM))
    .sort((a, b) => a.km - b.km).slice(0, 6);
  const mats = [...new Set(here.flatMap(s => s.materials))];
  const others = countBy(all.filter(s => s.province_code && s.province_code !== p.code), s => s.province_code)
    .map(([code, n]) => ({ name: provinceByCode(code)?.name, slug: provinceSlug(code), n })).filter(o => o.slug).slice(0, 30);
  const free = here.filter(s => s.queue_free).length;
  return {
    kind: 'province', slug, name: p.name,
    title: `ร้านรับพิมพ์ 3D ${p.name} (${here.length} ร้าน) รับปริ้น 3 มิติ ใกล้คุณ | CraftNull`,
    h1: `ร้านรับพิมพ์ 3D ใน${p.name}`,
    description: `รวม ${here.length} ร้านรับพิมพ์ 3 มิติใน${p.name}${free ? ` คิวว่างพร้อมพิมพ์ ${free} ร้าน` : ''} วัสดุ ${mats.slice(0, 5).map(matName).join(' ') || 'PLA PETG'} อัปโหลดไฟล์ STL รู้ราคาทันที จ่ายผ่านระบบพักเงินกลาง`,
    shops: here, nearby, materials: mats.map(code => ({ code, name: matName(code), slug: materialSlug(code) })), others,
  };
}

/** หน้าร้านตามวัสดุ — slug = รหัสวัสดุตัวเล็ก (petg) หรือ resin-sla / nylon-sls */
export async function materialPage(db, slug) {
  await loadPricing(db);
  const tech = TECH_SLUGS[slug];
  const codes = tech ? MATERIAL_LIST.filter(c => MATERIAL_INFO[c]?.technology === tech.tech) : MATERIAL_LIST.filter(c => materialSlug(c) === slug);
  if (!codes.length) return null;
  const name = tech ? tech.name : matName(codes[0]);
  const shops = mixSmall(order((await publicShops(db)).filter(s => s.materials.some(m => codes.includes(m)))));
  if (!shops.length) return null;
  const provs = countBy(shops.filter(s => s.province_code), s => s.province_code)
    .map(([code, n]) => ({ name: provinceByCode(code)?.name, slug: provinceSlug(code), n })).filter(o => o.slug);
  const info = !tech && MATERIAL_INFO[codes[0]];
  return {
    kind: 'material', slug, name,
    title: `ร้านรับพิมพ์ 3D ${name} (${shops.length} ร้าน) | CraftNull`,
    h1: `ร้านรับพิมพ์ 3D วัสดุ ${name}`,
    description: `${shops.length} ร้านรับพิมพ์ ${name}${tech ? ` ${tech.phrase}` : info?.desc ? ` — ${String(info.desc).slice(0, 80)}` : ''} มีทั้งร้านสตูดิโอและเมกเกอร์รายย่อย เทียบราคาและคิวได้ทันที`,
    intro: info ? String(info.desc || '') : tech ? tech.phrase : '',
    shops, provinces: provs,
  };
}

/** ข้อมูลหน้าร้านเดียว (ใส่ title / meta / JSON-LD ให้ /shop/:code) */
export async function shopSeo(db, code) {
  await loadPricing(db);
  const { rows: [r] } = await db.query(`SELECT ${SHOP_COLS} FROM shops s JOIN users u ON u.id = s.user_id WHERE s.shop_code = $1 AND NOT s.is_sandbox`, [code]);
  if (!r) return null;
  const [works, products, mats] = await Promise.all([
    db.query(`${ITEM_SQL} AND i.shop_code = $1 ORDER BY i.sort_order, i.created_at DESC LIMIT 8`, [code]),
    db.query(`${PRODUCT_SQL} WHERE p.shop_code = $1 AND p.is_active ORDER BY p.created_at DESC LIMIT 8`, [code]),
    materialsByShop(db)]);
  const shop = shopOut(r);
  return { shop, works: works.rows.map(itemOut), products: products.rows.map(productOut),
    materials: [...new Set((mats[code] || []).filter(m => m.is_in_stock).map(m => m.material_type))] };
}

/** ทุกหน้าสาธารณะสำหรับ sitemap.xml */
export async function sitemapEntries(db) {
  const shops = await publicShops(db);
  const provs = [...new Set(shops.map(s => s.province_code).filter(Boolean))].map(provinceSlug).filter(Boolean);
  const mats = [...new Set(shops.flatMap(s => s.materials))];
  const techs = Object.entries(TECH_SLUGS).filter(([, t]) => mats.some(m => MATERIAL_INFO[m]?.technology === t.tech)).map(([k]) => k);
  return [
    { loc: '/', priority: '1.0' }, { loc: '/explore', priority: '0.8' }, { loc: '/quote', priority: '0.8' }, ...(ENABLE_DESIGNER_BETA ? [{ loc: '/designers', priority: '0.6' }] : []), { loc: '/cnc', priority: '0.4' }, { loc: '/alliance', priority: '0.4' }, { loc: '/sell', priority: '0.5' },
    ...provs.map(s => ({ loc: `/shops/province/${s}`, priority: '0.7' })),
    ...[...mats.map(materialSlug), ...techs].map(s => ({ loc: `/shops/material/${s}`, priority: '0.6' })),
    ...shops.map(s => ({ loc: `/shop/${encodeURIComponent(s.shop_code)}`, priority: '0.6' })),
  ];
}

/** API ของหน้า React (ข้อมูลเดียวกับที่ใส่ใน HTML) */
export async function handleDirectory(db, req, res, parts) {
  if (req.method !== 'GET' || parts[0] !== 'directory' || parts.length !== 3) return false;
  const page = parts[1] === 'province' ? await provincePage(db, parts[2]) : parts[1] === 'material' ? await materialPage(db, parts[2]) : null;
  res.setHeader('Cache-Control', 'public, max-age=60');
  json(res, page ? 200 : 404, page || { error: 'ยังไม่มีร้านในหน้านี้' });
  return true;
}
