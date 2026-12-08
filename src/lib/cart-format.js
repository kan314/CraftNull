/**
 * @file src/lib/cart-format.js
 * @description ฟังก์ชันล้วนของตะกร้า (ไม่แตะ state): นับจำนวน, ข้อความสรุปสเปก/ตัวเลือก, เทียบบรรทัดซ้ำ
 *              และแปลงรายการในตะกร้าเป็นข้อมูลหน้า /checkout
 * @access Public
 * @dependencies ไม่มี (ใช้ร่วมกันโดย src/lib/cart.js, CartDrawer, Checkout, Product)
 */

/** จำนวนในตะกร้า = ชิ้นสินค้า + งานพิมพ์จากไฟล์ (นับ 1 งานต่อรายการ ไม่คูณจำนวนชิ้น) */
export const cartCount = s => s.cart.reduce((n, i) => n + i.qty, 0) + (s.prints?.length || 0);
/** ตัวเลขบนไอคอนตะกร้า = ของในตะกร้า + รายการที่บันทึกไว้ */
export const badgeCount = s => cartCount(s) + s.saved.length;
export const isSaved = (s, kind, id) => s.saved.some(x => x.kind === kind && x.id === id);

/**
 * [RULE] สินค้าเดียวกัน ตัวเลือกเดียวกัน ไม่ได้ปรับแต่ง = รวมจำนวนเป็นบรรทัดเดียว
 *        มีการปรับแต่ง (ข้อความ/รูปสลัก) = แยกบรรทัดเสมอ เพราะแต่ละชิ้นผลิตไม่เหมือนกัน
 */
export const sameLine = (a, b) => !a.custom && !b.custom && a.product_id === b.product_id && JSON.stringify([a.options, a.colors]) === JSON.stringify([b.options, b.colors]);

/** สรุปสเปกงานพิมพ์สั้น ๆ ใต้ชื่อไฟล์ เช่น PETG • สีขาวด้าน • หัวฉีด 0.4mm • Layer 0.20mm • Infill 40% */
export function printSummary(p) {
  const a = p.advanced_settings || {}, fdm = p.technology === 'FDM';
  // [RULE] หัวฉีด / Infill / ผนัง มีความหมายเฉพาะ FDM — SLA/SLS พิมพ์ทึบทั้งชิ้น จึงไม่แสดง
  return [p.material_code, p.filament_color_name && `สี${p.filament_color_name}`,
    fdm && a.nozzle_diameter_mm && `หัวฉีด ${a.nozzle_diameter_mm}mm`, a.exact_layer_height_mm && `Layer ${a.exact_layer_height_mm}mm`,
    fdm && a.infill_percent != null && `Infill ${a.infill_percent}%`, fdm && a.wall_loops && `ผนัง ${a.wall_loops}`,
    a.custom_text_3d?.length && `ตัวอักษร ${a.custom_text_3d.map(t => `"${t.text}"`).join(', ')}`].filter(Boolean).join(' • ');
}

/** ข้อความสรุปตัวเลือกสินค้า เช่น ข้อความสลัก: "ART-01" • ฐานดำ/อักษรขาว • ขนาด L */
export function lineSummary(i) {
  const bits = [];
  if (i.custom?.text) bits.push(`ข้อความสลัก: "${i.custom.text}"`);
  if (i.custom?.image || i.custom?.has_image) bits.push('มีรูปโลโก้');
  if (i.colors?.base && i.colors?.text) bits.push(`ฐาน${i.colors.base.name}/อักษร${i.colors.text.name}`);
  else if (i.colors?.base) bits.push(`สี${i.colors.base.name}`);
  for (const [k, v] of Object.entries(i.options || {})) bits.push(`${k} ${v}`);
  return bits.join(' • ');
}

/**
 * ตะกร้า → ข้อมูลหน้า /checkout (sessionStorage cn_order)
 * [RULE] ร้านละ 1 คำสั่งซื้อ (lines ต้องเป็นของร้านเดียวกัน) — เงินพักแยกตามร้าน และร้านจัดส่งของตัวเอง
 * [RULE] ราคาที่ส่งไปเป็นแค่ราคาตอนใส่ตะกร้า เซิร์ฟเวอร์คิดราคา/สต็อก/สีใหม่ทั้งหมดตอนสั่งซื้อ
 * @param {Array} lines รายการสินค้าของร้านเดียว
 */
export function checkoutPayload(lines) {
  const total = lines.reduce((s, i) => s + i.unit_price * i.qty, 0);
  return {
    kind: 'cart', shop_code: lines[0].shop_code, cart_keys: lines.map(i => i.key),
    items: lines.map(({ key, product_id, title, image, unit_price, qty, options, colors, custom, material, grams, stock_mode, cz }) =>
      ({ key, product_id, title, image, unit_price, qty, options, colors, custom, material, grams, stock_mode, cz })),
    file: lines[0].title + (lines.length > 1 ? ` และอีก ${lines.length - 1} รายการ` : ''),
    total, grams: Math.max(1, lines.reduce((s, i) => s + (i.grams || 0) * i.qty, 0)),   // อย่างน้อย 1 g ให้คิดค่าส่งได้
  };
}
