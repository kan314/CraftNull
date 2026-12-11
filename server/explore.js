/**
 * @file server/explore.js
 * @description ฟีดหน้า "สำรวจผลงาน" (/explore) รวม 2 ตารางจริงในฐานข้อมูล
 * @access Public
 * @dependencies server/http.js, server/products.js, server/showcase.js, server/sessions.js, server/onboarding.js, src/lib/recommend.js (BOOST_CLICK_COST)
 *               ตาราง: img, shops, users, showcase_items, images
 *
 * GET /api/explore → { items, counts: { total, products, works }, featured: ร้านที่เปิด Boost (แถบร้านแนะนำ) }
 *   PORTFOLIO = showcase_items ที่ is_public = true (ผลงานจริงของร้าน → สั่งพิมพ์ตามแบบที่ /quote)
 *   PRODUCT   = shop_products ที่ is_active = true (สินค้าพร้อมขาย/สลักชื่อได้ → หน้าสินค้าของร้าน)
 *   personal = ลำดับ "สำหรับคุณ" เฉพาะผู้ที่ล็อกอินและมีความสนใจ/ที่อยู่หลัก (server/explore-ranker.js) ไม่งั้น null
 * ไม่รวมร้านทดสอบของผู้ดูแล (is_sandbox) ไม่มีข้อมูลตัวอย่างฝังในโค้ด
 *
 * การจัดลำดับ (Smart Feed Ranking):
 *   สินค้า: คะแนน = Verified Pro +2, แพ็กเกจ Pro Studio +1, ลงขายภายใน 14 วัน +1 → คะแนนมากก่อน แล้วใหม่ก่อน
 *   ผลงาน:  ลำดับเดิมของหน้าสำรวจ (sort_order ของร้าน แล้วใหม่ก่อน)
 *   แล้วสลับ สินค้า, ผลงาน, สินค้า, ผลงาน… จนฝั่งใดหมด ที่เหลือต่อท้าย
 *   → ลูกค้าเห็นสินค้าพร้อมซื้อตั้งแต่แถวแรก โดยไม่ทับผลงานทั้งหมด
 */
import { json } from './http.js';
import { PRODUCT_SQL, productOut } from './products.js';
import { ITEM_SQL, itemOut, SHOP_COLS, shopOut } from './showcase.js';
import { currentUser } from './sessions.js';
import { tasteOf } from './onboarding.js';
import { personalFeed } from './explore-ranker.js';
import { BOOST_CLICK_COST } from '../src/lib/recommend.js';

const PRODUCTS_SQL = `
  SELECT x.*, w2.shape AS w_shape, w2.ratio::float8 AS w_ratio, w2.bg_hex AS w_bg, w2.category AS w_category,
         to_char(w2.layer_height_mm, 'FM0.00') AS w_layer, extract(epoch FROM img.created_at)::bigint AS w_image_ver, ${SHOP_COLS}
    FROM (${PRODUCT_SQL}) x
    JOIN shops s ON s.shop_code = x.shop_code
    JOIN users u ON u.id = s.user_id
    LEFT JOIN showcase_items w2 ON w2.showcase_id = x.portfolio_item_id AND w2.shop_code = x.shop_code
    LEFT JOIN images img ON img.id = x.w_image
   WHERE x.is_active AND NOT s.is_sandbox`;

const DAY = 86400000;

export function productCard(r, now = Date.now()) {
  const p = productOut(r), shop = shopOut(r);
  const img = p.images[0] ? (r.w_image_ver && r.w_image ? `${p.images[0]}?v=${r.w_image_ver}` : p.images[0]) : null;
  const fresh = now - new Date(r.created_at).getTime() < 14 * DAY;
  return {
    type: 'PRODUCT', key: `p-${p.id}`, product_id: p.id, shop_code: p.shop_code,
    title: p.title, category: r.w_category || null,
    material_used: p.material, layer_height_mm: r.w_layer || null,
    // หน้าตารูป: ใช้รูป/ทรงของผลงานที่ผูกกับสินค้า (ไม่มี = วาดทรงกล่องสีเทา)
    color: p.color, shape: r.w_shape || 'box', ratio: r.w_ratio || 1, bg: r.w_bg || '#E9ECF0', image_url: img,
    has_model: !!p.mesh_id,
    price_min: p.price_min, price_max: p.price_max, customizable: !!p.customizer,
    stock_mode: p.stock_mode, in_stock: p.in_stock, lead_days: p.lead_days, sold: p.sold,
    created_at: r.created_at, is_new: fresh,
    rank: (shop.quality_tier === 'pro' ? 2 : 0) + (shop.saas_plan === 'pro_studio' ? 1 : 0) + (fresh ? 1 : 0),
    shop,
  };
}

/* สลับ สินค้า/ผลงาน ทีละชิ้นจนฝั่งใดหมด แล้วต่อท้ายด้วยที่เหลือ */
export function interleave(products, works) {
  const out = [];
  for (let i = 0; i < Math.max(products.length, works.length); i++) {
    if (products[i]) out.push(products[i]);
    if (works[i]) out.push(works[i]);
  }
  return out;
}

export async function handleExplore(db, req, res, parts) {
  if (req.method !== 'GET' || parts[0] !== 'explore' || parts.length !== 1) return false;
  const [{ rows: w }, { rows: p }, { rows: f }] = await Promise.all([
    db.query(`${ITEM_SQL} AND NOT s.is_sandbox ORDER BY i.sort_order, i.created_at DESC, i.showcase_id DESC`),
    db.query(`${PRODUCTS_SQL} ORDER BY x.created_at DESC, x.id DESC`),
    // [RULE] แถบร้านแนะนำ = ร้านที่เปิด Boost และเครดิตพอหัก — สุ่มลำดับทุกครั้ง (ไม่มีร้านไหนผูกขาดช่องแรก) สูงสุด 8 ร้าน
    db.query(`SELECT ${SHOP_COLS} FROM shops s JOIN users u ON u.id = s.user_id
               WHERE s.is_boost_active AND s.boost_credits >= $1 AND s.accepting AND NOT s.is_sandbox ORDER BY random() LIMIT 8`, [BOOST_CLICK_COST]),
  ]);
  const now = Date.now();
  const works = w.map(r => ({ type: 'PORTFOLIO', key: `w-${r.showcase_id}`, ...itemOut(r), created_at: r.created_at }));
  const products = p.map(r => productCard(r, now))
    .sort((a, b) => b.rank - a.rank || new Date(b.created_at) - new Date(a.created_at) || b.product_id - a.product_id);
  const items = interleave(products, works);
  const me = await currentUser(db, req), taste = me && await tasteOf(db, me.id);   // [PROCESS] ไม่ล็อกอิน = ฟีดปกติ
  res.setHeader('Cache-Control', 'no-store');
  json(res, 200, {
    items, personal: taste ? personalFeed(items, taste, now) : null,
    counts: { total: products.length + works.length, products: products.length, works: works.length },
    featured: f.map(r => { const s = shopOut(r); return { shop_code: s.shop_code, shop_name: s.shop_name, logo: s.logo, logo_url: s.logo_url,
      province: s.province, quality_tier: s.quality_tier, rating_avg: s.rating_avg, rating_count: s.rating_count, jobs_done: s.stats.done }; }),
  });
  return true;
}
