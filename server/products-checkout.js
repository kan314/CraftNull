/**
 * @file server/products-checkout.js
 * @description สร้างคำสั่งซื้อจากตะกร้าสินค้า (แยกร้านละ 1 คำสั่งซื้อ): ตรวจค่าปรับแต่ง ราคา สต็อก ค่าส่ง และเอกสารภาษี
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies server/http.js, server/products-lib.js, server/orders.js, src/lib/thai.js, server/recommend.js, server/taxdocs.js
 *               ตาราง: shops, shop_materials, shop_products, orders, order_items
 */
import { HttpError, text } from './http.js';
import { FONTS, MAX_IMG, PRODUCT_SQL, productOut, STYLES } from './products-lib.js';
import { addEvent, cleanAddress, fmtTHB } from './orders.js';
import { addressText, provinceByCode } from '../src/lib/thai.js';
import { shippingFor } from './recommend.js';
import { parseTaxRequest, saveTaxRequest } from './taxdocs.js';
import { escrowUpfrontFor } from './escrow.js';
import { recordTerms } from './terms-consent.js';

/* ---------- ค่าที่ลูกค้าปรับแต่ง ---------- */
function cleanCustom(c, cfg) {
  if (!cfg) return null;
  if (!c || typeof c !== 'object') throw new HttpError(400, 'สินค้านี้ต้องปรับแต่งก่อนสั่ง (ใส่ข้อความหรือรูป)');
  const out = {
    text: cfg.allow_text ? text(c.text, cfg.max_chars) : '',
    font: FONTS.includes(c.font) ? c.font : 'sans',
    size_mm: Math.min(40, Math.max(3, Number(c.size_mm) || 8)),
    depth_mm: Math.min(4, Math.max(0.4, Number(c.depth_mm) || 1)),
    style: STYLES.includes(c.style) ? c.style : 'raised',
    image: null, image_mode: c.image_mode === 'gray' ? 'gray' : 'line', image_scale: Math.min(1, Math.max(0.2, Number(c.image_scale) || 0.8)),
  };
  if (cfg.allow_image && typeof c.image === 'string' && c.image) {
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(c.image) || c.image.length > MAX_IMG) throw new HttpError(400, 'รูปโลโก้ใหญ่เกินไป ลองรูปที่เรียบง่ายกว่านี้');
    out.image = c.image;
  }
  if (!out.text && !out.image) throw new HttpError(400, 'ใส่ข้อความหรืออัปโหลดรูปก่อนสั่งสินค้าที่ปรับแต่งได้');
  return out;
}

/* ---------- สร้างคำสั่งซื้อจากตะกร้า (ร้านละ 1 ใบ) ---------- */
export async function checkout(db, user, body) {
  const { rows: [shop] } = await db.query('SELECT shop_code, accepting, quality_tier, settings FROM shops WHERE shop_code = $1 AND NOT is_sandbox', [text(body.shop_code, 20)]);
  if (!shop) throw new HttpError(404, 'ไม่พบร้านนี้');
  if (!shop.accepting) throw new HttpError(409, 'ร้านนี้ปิดรับงานชั่วคราว');
  const raw = Array.isArray(body.items) ? body.items : [];
  if (!raw.length || raw.length > 30) throw new HttpError(400, 'ตะกร้าต้องมีสินค้า 1–30 รายการ');

  const ids = [...new Set(raw.map(i => Number(i?.product_id)).filter(Number.isInteger))];
  const { rows: prows } = await db.query(`${PRODUCT_SQL} WHERE p.id = ANY($1) AND p.shop_code = $2 AND p.is_active`, [ids, shop.shop_code]);
  const byId = Object.fromEntries(prows.map(p => [p.id, p]));
  const { rows: stock } = await db.query('SELECT material_type, color_name, color_hex FROM shop_materials WHERE shop_code = $1 AND stock_remaining_grams > 0', [shop.shop_code]);
  const pickColor = (p, hex, label) => {
    const m = stock.find(s => s.material_type === p.material && s.color_hex.toLowerCase() === String(hex || '').toLowerCase());
    if (!m) throw new HttpError(409, `${label}ของ "${p.title}" หมดสต็อกแล้ว เลือกสีใหม่ในตะกร้า`);
    return { name: m.color_name, hex: m.color_hex };
  };

  const lines = [], need = {};
  for (const it of raw) {
    const p = byId[Number(it?.product_id)];
    if (!p) throw new HttpError(409, 'สินค้าบางชิ้นในตะกร้าถูกปิดการขายแล้ว ลบออกจากตะกร้าก่อนสั่ง');
    const qty = Number(it.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 500) throw new HttpError(400, 'จำนวนชิ้นต้องอยู่ระหว่าง 1–500');
    // ตัวเลือก: ต้องตรงกับที่ร้านตั้งไว้ทุกกลุ่ม
    const options = {};
    let unit = Number(p.price);
    for (const g of p.variants || []) {
      const o = g.options.find(x => x.label === it.options?.[g.name]) || g.options[0];
      options[g.name] = o.label; unit += Number(o.add) || 0;
    }
    const cfg = p.customizer_config;
    const custom = cleanCustom(it.custom, cfg);
    if (cfg) unit += cfg.fee_thb || 0;
    const colors = {};
    if (cfg || p.color_from_stock) colors.base = pickColor(p, it.colors?.base?.hex, cfg?.dual_color ? 'สีพื้น' : 'สี');
    if (cfg?.dual_color) colors.text = pickColor(p, it.colors?.text?.hex, 'สีตัวอักษร');
    if (p.stock_mode === 'IN_STOCK') {
      need[p.id] = (need[p.id] || 0) + qty;
      if (need[p.id] > p.stock_qty) throw new HttpError(409, `"${p.title}" เหลือพร้อมส่ง ${p.stock_qty} ชิ้น`);
    }
    lines.push({ p, qty, unit, options, colors, custom, grams: p.grams_per_unit * qty });
  }
  const total = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const qty = lines.reduce((s, l) => s + l.qty, 0);
  if (qty > 500) throw new HttpError(400, 'สั่งได้สูงสุด 500 ชิ้นต่อคำสั่งซื้อ');
  const mto = lines.filter(l => l.p.stock_mode === 'MADE_TO_ORDER');
  const printGrams = mto.reduce((s, l) => s + l.grams, 0), shipGrams = lines.reduce((s, l) => s + l.grams, 0);
  const head = mto.find(l => l.colors.base) || lines[0];
  const summary = (lines[0].p.title + (lines[0].qty > 1 ? ` ×${lines[0].qty}` : '') + (lines.length > 1 ? ` และอีก ${lines.length - 1} รายการ` : '')).slice(0, 120);

  // ผู้รับ + วิธีจัดส่ง (กติกาเดียวกับคำสั่งพิมพ์จากไฟล์)
  const method = body.delivery?.method === 'dropoff' ? 'dropoff' : 'courier';
  const detail = cleanAddress(body.ship?.address_detail);
  const ship = { name: text(body.ship?.name, 80), phone: text(body.ship?.phone, 20).replace(/[\s-]/g, ''), address: detail ? addressText(detail) : '' };
  if (ship.name.length < 2) throw new HttpError(400, 'กรอกชื่อผู้รับ');
  if (!/^0\d{8,9}$/.test(ship.phone)) throw new HttpError(400, 'กรอกเบอร์โทรผู้รับ 9–10 หลัก');
  if (method === 'courier' && ship.address.length < 10) throw new HttpError(400, 'กรอกที่อยู่จัดส่งให้ครบ');
  if (method === 'dropoff') ship.address = 'นัดรับสินค้ากับร้าน';
  const prov = detail ? provinceByCode(detail.province_code) : null;
  const opts = await shippingFor(db, shop.shop_code, prov && { province_code: prov.code }, Math.max(1, shipGrams));
  if (!opts?.[method]) throw new HttpError(409, method === 'dropoff' ? 'ร้านนี้ไม่รับนัดรับสินค้า เลือกส่งผ่านขนส่งแทน' : 'ร้านนี้ไม่ส่งผ่านขนส่ง เลือกนัดรับสินค้าแทน');
  const fee = opts[method].fee, grand = total + fee;
  const taxReq = parseTaxRequest(body.tax_doc, shop);
  const lead = Math.max(...lines.map(l => l.p.lead_days));
  const work = lines.find(l => l.p.portfolio_item_id)?.p.portfolio_item_id || null;

  return db.transaction(async tx => {
    // ของพร้อมส่ง: จองสต็อกตอนสร้างคำสั่งซื้อ (ยกเลิก = คืนสต็อก)
    for (const [id, n] of Object.entries(need)) {
      const { rowCount } = await tx.query('UPDATE shop_products SET stock_qty = stock_qty - $1 WHERE id = $2 AND stock_qty >= $1', [n, Number(id)]);
      if (!rowCount) throw new HttpError(409, 'สินค้าพร้อมส่งบางชิ้นเพิ่งหมด ลองใหม่อีกครั้ง');
    }
    const { rows: [o] } = await tx.query(
      `INSERT INTO orders (buyer_id, shop_code, file_name, preview_shape, material, color_name, color_hex, quality, layer_mm, strength,
                           qty, grams, print_time, dims, total_thb, ship_name, ship_phone, ship_address, portfolio_id, file_access,
                           delivery_method, shipping_fee_thb, ship_province_code, ship_detail)
       VALUES ($1,$2,$3,'box',$4,$5,$6,'สินค้าหน้าร้าน','0.20','',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [user.id, shop.shop_code, summary, head.p.material, head.colors.base?.name || (mto.length ? 'ตามที่ร้านกำหนด' : 'สินค้าพร้อมส่ง'),
        head.colors.base?.hex || head.p.w_color || '#94A3B8', qty, printGrams, mto.length ? `เตรียมส่งภายใน ${lead} วัน` : 'พร้อมส่ง',
        text(lines[0].p.size_text, 60), grand, ship.name, ship.phone, ship.address, work, work ? 'source_shop' : 'customer_file',
        method, fee, prov?.code || null, detail ? JSON.stringify(detail) : null]);
    await recordTerms(tx, 'orders', o.id, body);   // [RULE] หลักฐานการยอมรับเงื่อนไข (Clickwrap)
    const { rows: [{ order_code }] } = await tx.query(
      `UPDATE orders SET order_code = 'ORD-' || to_char(created_at, 'YYYYMM') || '-' || lpad(id::text, 4, '0'), escrow_upfront_pct = $2
        WHERE id = $1 RETURNING order_code`, [o.id, await escrowUpfrontFor(tx, shop.shop_code)]);   // [RULE] ล็อก % เงินพักตามระดับร้าน ณ ตอนสั่ง
    for (const l of lines) {
      await tx.query(
        `INSERT INTO order_items (order_id, product_id, title, unit_price_thb, qty, stock_mode, options, colors, custom, image_url, material, grams)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [o.id, l.p.id, l.p.title, l.unit, l.qty, l.p.stock_mode, JSON.stringify(l.options), JSON.stringify(l.colors),
          l.custom ? JSON.stringify(l.custom) : null, productOut(l.p).images[0] || null, l.p.material, l.p.stock_mode === 'MADE_TO_ORDER' ? l.grams : 0]);
    }
    await addEvent(tx, o.id, 'awaiting_payment', `สร้างคำสั่งซื้อสินค้า ${lines.length} รายการ ยอด ${fmtTHB(grand)}`,
      `ค่าสินค้า ${fmtTHB(total)} + ${method === 'dropoff' ? 'นัดรับ' : 'ค่าจัดส่ง'} ${fmtTHB(fee)} • รอชำระเงินผ่าน QR พร้อมเพย์`, user.id);
    if (taxReq) await saveTaxRequest(tx, o.id, taxReq);
    return order_code;
  });
}
