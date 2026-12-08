/**
 * @file server/products-lib.js
 * @description สินค้าขายของร้าน: ค่าคงที่ของเทมเพลตปรับแต่ง, SQL + แปลงเป็น JSON, ช่วงราคา และตรวจข้อมูลสินค้าที่ร้านส่งมา
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้)
 * @dependencies server/http.js, server/pricingBaseline.js
 *               API: /api/images
 *               ตาราง: showcase_items, order_items, orders, shop_products, model_files
 */
import { HttpError, text } from './http.js';
import { MATERIAL_KEYS } from './pricingBaseline.js';

export const TEMPLATES = ['keychain', 'nameplate', 'sign'];
export const FONTS = ['sans', 'serif', 'mono', 'bold'];
export const STYLES = ['raised', 'engrave', 'cutout'];
export const MAX_IMG = 160 * 1024;   // รูปโลโก้ของลูกค้า: PNG ขาวดำย่อขนาดแล้วจากหน้าเว็บ

export const PRODUCT_SQL = `
  SELECT p.*, p.base_price_thb::float8 AS price,
         w.image_id AS w_image, w.image_path AS w_image_path, w.title AS w_title, w.color_hex AS w_color, (m.preview IS NOT NULL OR m.preview_key IS NOT NULL) AS w_mesh, w.material_used AS w_material,
         COALESCE((SELECT array_agg(COALESCE(g.image_path, '/api/images/' || g.image_id) ORDER BY array_position(p.gallery_item_ids, g.showcase_id))
                     FROM showcase_items g WHERE g.showcase_id = ANY(p.gallery_item_ids) AND g.shop_code = p.shop_code AND (g.image_path IS NOT NULL OR g.image_id IS NOT NULL)), '{}') AS g_images,
         COALESCE((SELECT sum(i.qty) FROM order_items i JOIN orders o ON o.id = i.order_id
                    WHERE i.product_id = p.id AND o.status NOT IN ('awaiting_payment', 'cancelled') AND NOT o.is_test_order), 0)::int AS sold
    FROM shop_products p
    LEFT JOIN showcase_items w ON w.showcase_id = p.portfolio_item_id AND w.shop_code = p.shop_code
    LEFT JOIN model_files m ON m.showcase_id = w.showcase_id`;

/* ราคาต่ำสุด–สูงสุดตามตัวเลือก (เช่น ฿129 – ฿250) */
function priceRange(p) {
  let lo = Number(p.price), hi = lo;
  for (const g of p.variants || []) {
    const adds = (g.options || []).map(o => Number(o.add) || 0);
    if (adds.length) { lo += Math.min(...adds); hi += Math.max(...adds); }
  }
  const fee = p.customizer_config?.fee_thb || 0;
  return [lo + fee, hi + fee];
}

export function productOut(r) {
  // รูปจากคลังไฟล์ (image_path) มาก่อน · รูปเก่ายังใช้ /api/images/:id · g_images เป็น URL มาจาก SQL แล้ว
  const imgs = [r.w_image_path || (r.w_image ? `/api/images/${r.w_image}` : null), ...(r.g_images || [])].filter(Boolean);
  const [lo, hi] = priceRange(r);
  return {
    id: r.id, shop_code: r.shop_code, title: r.title, description: r.description, price: Number(r.price), price_min: lo, price_max: hi,
    stock_mode: r.stock_mode, stock_qty: r.stock_qty, in_stock: r.stock_mode === 'IN_STOCK' && r.stock_qty > 0,
    variants: r.variants || [], customizer: r.customizer_config || null, material: r.material, color_from_stock: r.color_from_stock,
    grams: r.grams_per_unit, size_text: r.size_text, care_text: r.care_text, lead_days: r.lead_days, is_active: r.is_active,
    portfolio_item_id: r.portfolio_item_id, gallery_item_ids: r.gallery_item_ids || [], images: imgs,
    mesh_id: r.w_mesh ? r.portfolio_item_id : null, color: r.w_color || '#94A3B8', sold: r.sold || 0,
  };
}

/* ---------- ตรวจข้อมูลสินค้าที่ร้านส่งมา ---------- */
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
function cleanVariants(v) {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 3).map(g => ({
    name: text(g?.name, 30),
    options: (Array.isArray(g?.options) ? g.options : []).slice(0, 12)
      .map(o => ({ label: text(o?.label, 40), add: int(o?.add, 0, 100000, 0) })).filter(o => o.label),
  })).filter(g => g.name && g.options.length);
}
function cleanConfig(c) {
  if (!c || typeof c !== 'object' || c.enabled === false) return null;
  const cfg = {
    template: TEMPLATES.includes(c.template) ? c.template : 'keychain',
    allow_text: c.allow_text !== false, allow_image: Boolean(c.allow_image),
    max_chars: int(c.max_chars, 4, 40, 16), default_text: text(c.default_text, 40) || 'CraftNull',
    width_mm: int(c.width_mm, 20, 200, 60), height_mm: int(c.height_mm, 10, 120, 22), thickness_mm: Math.min(10, Math.max(1.2, Number(c.thickness_mm) || 3)),
    dual_color: c.dual_color !== false, fee_thb: int(c.fee_thb, 0, 5000, 0),
  };
  if (!cfg.allow_text && !cfg.allow_image) throw new HttpError(400, 'ตัวปรับแต่งต้องเปิดอย่างน้อย 1 อย่าง: ใส่ข้อความ หรือ อัปโหลดรูป');
  return cfg;
}
export async function cleanProduct(db, shop, b, old = {}) {
  const has = k => b[k] !== undefined;
  const out = {};
  if (has('portfolio_item_id') || !old.id) {
    const wid = b.portfolio_item_id == null || b.portfolio_item_id === '' ? null : Number(b.portfolio_item_id);
    if (wid !== null) {
      const { rows: [w] } = await db.query('SELECT showcase_id FROM showcase_items WHERE showcase_id = $1 AND shop_code = $2', [wid, shop]);
      if (!w) throw new HttpError(400, 'เลือกผลงานของร้านคุณเอง');
    }
    out.portfolio_item_id = wid;
  }
  if (has('gallery_item_ids')) {
    const ids = (Array.isArray(b.gallery_item_ids) ? b.gallery_item_ids : []).map(Number).filter(Number.isInteger).slice(0, 8);
    const { rows } = ids.length ? await db.query('SELECT showcase_id FROM showcase_items WHERE showcase_id = ANY($1) AND shop_code = $2', [ids, shop]) : { rows: [] };
    out.gallery_item_ids = ids.filter(i => rows.some(r => r.showcase_id === i));
  }
  if (has('title') || !old.id) { out.title = text(b.title, 90); if (out.title.length < 3) throw new HttpError(400, 'ตั้งชื่อสินค้าอย่างน้อย 3 ตัวอักษร'); }
  if (has('description')) out.description = text(b.description, 2000);
  if (has('base_price_thb') || !old.id) {
    const n = Number(b.base_price_thb);
    if (!Number.isFinite(n) || n < 10 || n > 100000) throw new HttpError(400, 'ราคาขายต้องอยู่ระหว่าง ฿10 – ฿100,000');
    out.base_price_thb = Math.round(n * 100) / 100;
  }
  if (has('stock_mode')) out.stock_mode = b.stock_mode === 'IN_STOCK' ? 'IN_STOCK' : 'MADE_TO_ORDER';
  if (has('stock_qty')) out.stock_qty = int(b.stock_qty, 0, 100000, 0);
  if (has('variants')) out.variants = JSON.stringify(cleanVariants(b.variants));
  if (has('customizer_config')) out.customizer_config = (c => (c ? JSON.stringify(c) : null))(cleanConfig(b.customizer_config));
  if (has('material')) { out.material = text(b.material, 20); if (!MATERIAL_KEYS.includes(out.material)) throw new HttpError(400, 'เลือกวัสดุจากรายการ'); }
  if (has('color_from_stock')) out.color_from_stock = Boolean(b.color_from_stock);
  if (has('grams_per_unit')) out.grams_per_unit = int(b.grams_per_unit, 1, 5000, 20);
  if (has('size_text')) out.size_text = text(b.size_text, 80);
  if (has('care_text')) out.care_text = text(b.care_text, 300);
  if (has('lead_days')) out.lead_days = int(b.lead_days, 0, 60, 3);
  if (has('is_active')) out.is_active = Boolean(b.is_active);
  const usesImage = out.portfolio_item_id ?? old.portfolio_item_id;
  const custom = has('customizer_config') ? out.customizer_config : old.customizer_config;
  if (!usesImage && !custom) throw new HttpError(400, 'เลือกผลงานที่จะใช้รูปสินค้า หรือเปิดตัวปรับแต่ง 3D (ใช้ภาพ 3D แทนรูป)');
  return out;
}

export const loadProduct = async (db, where, params) => (await db.query(`${PRODUCT_SQL} WHERE ${where}`, params)).rows[0];
