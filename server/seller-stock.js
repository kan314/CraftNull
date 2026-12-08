/**
 * @file server/seller-stock.js
 * @description สต็อกเส้นพลาสติกของร้าน: เพิ่มม้วนใหม่ / เติม 1 ม้วนสเปกเดิม / ตัดเส้นออก (พิมพ์เสีย ฯลฯ) / แก้ยอดคงเหลือ
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/http.js, server/seller-lib.js, server/pricingBaseline.js, src/lib/pricing.js, server/materials.js
 *               ตาราง: shop_materials, shops, shop_failures
 */
import { HttpError, readJson, text } from './http.js';
import { intIn, matType } from './seller-lib.js';
import { machinesOut, materialFloorPerGram, NOZZLES_SQL } from './pricingBaseline.js';
import { machineCan } from '../src/lib/pricing.js';
import { notifyMaterialRequests } from './materials.js';

/**
 * เส้นทางสต็อกเส้นพลาสติกของร้าน: POST /materials, POST /materials/:id/restock, POST /materials/:id/deduct, PATCH /materials/:id
 * @param {object} ctx { db, req, res, what, id, sub, reply, user, row, plan, shop } — สร้างใน handleSeller หลังตรวจว่าเป็นเจ้าของร้าน
 * @returns {Promise<boolean>} true = ตอบคำขอแล้ว
 */
export async function handleSellerStock(ctx) {
  const { db, req, what, id, sub, reply, shop } = ctx;
  // ---------- เพิ่มม้วนใหม่ / เติมสต็อก ----------
  // วัสดุ+สีเดิม → บวกน้ำหนักเพิ่ม และจดม้วนใหม่ต่อท้าย details.spools / ยังไม่มี → สร้างแถวใหม่
  if (req.method === 'POST' && what === 'materials' && !id) {
    const b = await readJson(req);
    const type = matType(b.material_type), color = text(b.color_name, 30), hex = text(b.color_hex, 7);
    const grams = intIn(b.grams, 1, 100000, 'น้ำหนักม้วนต้องเป็นจำนวนเต็ม 1–100,000 กรัม');
    const ppg = Number(b.price_per_gram_thb);
    if (!type) throw new HttpError(400, 'เลือกวัสดุจากรายการ');
    if (!color) throw new HttpError(400, 'กรอกชื่อสี');
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw new HttpError(400, 'รหัสสีต้องเป็นแบบ #RRGGBB');
    if (!(ppg > 0 && ppg < 50)) throw new HttpError(400, 'ราคาต่อกรัมไม่ถูกต้อง');
    const ppgFloor = materialFloorPerGram(type);   // ราคาเส้นขั้นต่ำของวัสดุนี้จาก Admin (กันตัดราคา)
    if (ppg + 1e-9 < ppgFloor) throw new HttpError(400, `ราคา ${type} ต้องไม่ต่ำกว่า ${ppgFloor.toFixed(2)} บาท/กรัม (${Math.round(ppgFloor * 1000)} บาท/กก. ตามเกณฑ์ขั้นต่ำของระบบ)`);
    const spool = { id: 'S' + Date.now().toString(36), grams, added_at: new Date().toISOString(), ...(b.brand ? { brand: text(b.brand, 40) } : {}) };
    const extra = {};
    if (b.brand) extra.brand = text(b.brand, 40);
    if (b.nozzle_c) extra.nozzle_c = intIn(b.nozzle_c, 150, 350, 'อุณหภูมิหัวฉีด 150–350 °C');
    if (b.bed_c) extra.bed_c = intIn(b.bed_c, 0, 130, 'อุณหภูมิฐาน 0–130 °C');
    await db.transaction(async tx => {
      const { rows: [m] } = await tx.query(
        'SELECT id, details FROM shop_materials WHERE shop_code = $1 AND material_type = $2 AND color_name = $3 FOR UPDATE', [shop, type, color]);
      if (m) {
        const d = { ...(m.details || {}), ...extra, spools: [...(m.details?.spools || []), spool].slice(-50) };
        await tx.query(`UPDATE shop_materials SET stock_remaining_grams = GREATEST(stock_remaining_grams, 0) + $1, price_per_gram_thb = $2, details = $3 WHERE id = $4`,
          [grams, ppg, JSON.stringify(d), m.id]);
      } else {
        await tx.query(
          `INSERT INTO shop_materials (shop_code, material_type, color_name, color_hex, price_per_gram_thb, stock_remaining_grams, details)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`, [shop, type, color, hex, ppg, grams, JSON.stringify({ ...extra, spools: [spool] })]);
      }
    });
    // มีลูกค้ารอวัสดุนี้อยู่ + ร้านเปิดรับงานและมีเครื่องพิมพ์วัสดุนี้ได้ → แจ้งลูกค้าทางอีเมล (server/materials.js)
    const { rows: [sr] } = await db.query(`SELECT s.shop_name, s.accepting, s.printers, ${NOZZLES_SQL} AS nozzles FROM shops s WHERE s.shop_code = $1`, [shop]);
    if (sr?.accepting && machinesOut({ printers: sr.printers, nozzles: sr.nozzles }).some(m => machineCan(m, type)))
      await notifyMaterialRequests(db, type, sr.shop_name).catch(() => 0);
    await reply(200, shop);
    return true;
  }

  // ---------- เติม 1 ม้วนสเปกเดิม (ปุ่มลัดบนการ์ด) ----------
  // น้ำหนัก = ที่ส่งมา / ม้วนล่าสุด / 1,000 g ราคาต่อกรัมเดิม จดม้วนใหม่ต่อท้าย details.spools
  if (req.method === 'POST' && what === 'materials' && sub === 'refill') {
    const b = await readJson(req);
    await db.transaction(async tx => {
      const { rows: [m] } = await tx.query('SELECT id, details FROM shop_materials WHERE id = $1 AND shop_code = $2 FOR UPDATE', [Number(id) || 0, shop]);
      if (!m) throw new HttpError(404, 'ไม่พบเส้นนี้ในสต็อกร้านคุณ');
      const last = m.details?.spools?.at(-1);
      const grams = b.grams === undefined ? (Number(last?.grams) || 1000) : intIn(b.grams, 1, 100000, 'น้ำหนักม้วนต้องเป็นจำนวนเต็ม 1–100,000 กรัม');
      const brand = m.details?.brand;
      const spool = { id: 'S' + Date.now().toString(36), grams, added_at: new Date().toISOString(), ...(brand ? { brand } : {}) };
      const d = { ...(m.details || {}), spools: [...(m.details?.spools || []), spool].slice(-50) };
      await tx.query('UPDATE shop_materials SET stock_remaining_grams = GREATEST(stock_remaining_grams, 0) + $1, details = $2 WHERE id = $3', [grams, JSON.stringify(d), m.id]);
    });
    await reply(200, shop);
    return true;
  }

  // ---------- ตัดเส้นออก (พิมพ์เสีย / แบ่งใช้เอง / ทดสอบเครื่อง) ----------
  // พิมพ์เสีย = บันทึกลงสถิติงานเสียด้วย เหตุผลอื่นตัดสต็อกอย่างเดียว
  if (req.method === 'POST' && what === 'materials' && sub === 'deduct') {
    const b = await readJson(req);
    const grams = intIn(b.grams, 1, 100000, 'กรอกน้ำหนักที่ตัดออกเป็นกรัม (1–100,000)');
    const reason = text(b.reason, 60) || 'อื่นๆ';
    await db.transaction(async tx => {
      const { rows: [m] } = await tx.query(
        `UPDATE shop_materials SET stock_remaining_grams = GREATEST(stock_remaining_grams - $1, 0)
          WHERE id = $2 AND shop_code = $3 RETURNING material_type, color_name`, [grams, Number(id) || 0, shop]);
      if (!m) throw new HttpError(404, 'ไม่พบเส้นนี้ในสต็อกร้านคุณ');
      if (b.failed) await tx.query('INSERT INTO shop_failures (shop_code, order_id, material_type, color_name, grams, reason) VALUES ($1,NULL,$2,$3,$4,$5)',
        [shop, m.material_type, m.color_name, grams, reason]);
    });
    await reply(200, shop);
    return true;
  }

  // ---------- แก้ยอดคงเหลือ (ชั่งม้วนจริงแล้วกรอก / ร้าน Free ตัดสต็อกเอง) ----------
  if (req.method === 'POST' && what === 'materials' && sub === 'adjust') {
    const b = await readJson(req);
    const grams = intIn(b.grams, 0, 1000000, 'ยอดคงเหลือต้องเป็นจำนวนเต็ม 0 ขึ้นไป');
    const alert = b.low_stock_alert_grams === undefined ? null : intIn(b.low_stock_alert_grams, 0, 100000, 'จุดแจ้งเตือน 0–100,000 กรัม');
    const { rowCount } = await db.query(
      `UPDATE shop_materials SET stock_remaining_grams = $1, low_stock_alert_grams = COALESCE($2, low_stock_alert_grams)
        WHERE id = $3 AND shop_code = $4`, [grams, alert, Number(id) || 0, shop]);
    if (!rowCount) throw new HttpError(404, 'ไม่พบเส้นนี้ในสต็อกร้านคุณ');
    await reply(200, shop);
    return true;
  }
  return false;
}
