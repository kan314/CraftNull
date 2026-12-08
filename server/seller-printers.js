/**
 * @file server/seller-printers.js
 * @description เครื่องพิมพ์ของร้าน (shops.printers JSONB): เพิ่ม/ลบ/แก้เครื่อง หัวฉีด ใส่เส้น และย้ายคิวงานระหว่างเครื่อง
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/http.js, server/printers.js, server/seller-lib.js, server/pricingBaseline.js, src/lib/pricing.js
 *               ตาราง: shop_materials, shop_machine_nozzles, orders
 */
import { HttpError, readJson, text } from './http.js';
import { lockPrinters, MAX_PRINTERS, queueAdd, savePrinters } from './printers.js';
import { addDefaultNozzle, byName, intIn, mm, pickCatalog } from './seller-lib.js';
import { catalogFor } from './pricingBaseline.js';
import { nKey, NOZZLE_MATS, NOZZLE_RISK, NOZZLE_SIZES } from '../src/lib/pricing.js';

/**
 * เส้นทางเครื่องพิมพ์ของร้าน (/api/seller/printers…): เพิ่ม/ลบ/แก้เครื่อง หัวฉีด ใส่เส้น และย้ายคิวงาน
 * @param {object} ctx { db, req, res, what, id, sub, reply, user, row, plan, shop } — สร้างใน handleSeller หลังตรวจว่าเป็นเจ้าของร้าน
 * @returns {Promise<boolean>} true = ตอบคำขอแล้ว
 */
export async function handleSellerPrinters(ctx) {
  const { db, req, what, id, sub, reply, shop } = ctx;
  // ---------- เครื่องพิมพ์ (JSONB) ----------
  if (what === 'printers') {
    const b = req.method === 'DELETE' ? {} : await readJson(req);
    await db.transaction(async tx => {
      const list = await lockPrinters(tx, shop);
      const p = id && list.find(x => x.id === id);
      if (id && !p) throw new HttpError(404, 'ไม่พบเครื่องพิมพ์นี้');

      if (req.method === 'POST' && !id) {                       // เพิ่มเครื่อง
        if (list.length >= MAX_PRINTERS) throw new HttpError(400, `เพิ่มได้สูงสุด ${MAX_PRINTERS} เครื่อง`);
        const name = text(b.name, 40) || `เครื่อง ${list.length + 1}`;
        const nextId = 'P' + (Math.max(0, ...list.map(x => Number(String(x.id).slice(1)) || 0)) + 1);
        // เลือกรุ่นจากฐานข้อมูลกลาง = ชื่อรุ่น + ขนาดฐานพิมพ์ตามสเปก (ส่ง x/y/z มาเองได้ถ้าเครื่องดัดแปลง)
        // ส่งชื่อรุ่นมาอย่างเดียว ถ้าตรงกับรุ่นในฐานข้อมูลก็ผูก catalog_id ให้เลย
        const m = b.catalog_id != null && b.catalog_id !== '' ? pickCatalog(b.catalog_id) : byName(b.model);
        list.push({ id: nextId, name, model: m ? m.name : text(b.model, 60) || 'ไม่ระบุรุ่น', catalog_id: m ? m.id : null,
          x: intIn(b.x ?? (m ? mm(m.build_x) : 220), 50, 2000, 'ขนาดฐานพิมพ์ 50–2000 mm'), y: intIn(b.y ?? (m ? mm(m.build_y) : 220), 50, 2000, 'ขนาดฐานพิมพ์ 50–2000 mm'),
          z: intIn(b.z ?? (m ? mm(m.build_z) : 250), 50, 2000, 'ความสูงพิมพ์ 50–2000 mm'), loaded: null, queue: [] });
        await addDefaultNozzle(tx, shop, list.at(-1));
      } else if (req.method === 'PATCH' && !sub) {              // เปลี่ยนชื่อ รุ่น ขนาดฐานพิมพ์ / เส้นที่ใส่ในเครื่อง
        if (b.name !== undefined) p.name = text(b.name, 40) || p.name;
        if (b.catalog_id !== undefined) {                       // null = รุ่นอื่น (พิมพ์ชื่อเอง)
          const m = b.catalog_id === null || b.catalog_id === '' ? null : pickCatalog(b.catalog_id);
          p.catalog_id = m ? m.id : null;
          if (m) p.model = m.name;
          else if (b.model !== undefined) p.model = text(b.model, 60) || 'ไม่ระบุรุ่น';
        }
        else if (b.model !== undefined) {                       // ส่งชื่อรุ่นมา: ตรงกับฐานข้อมูล = ผูกรุ่นนั้น / ไม่ตรง = รุ่นพิมพ์เอง
          const m = byName(b.model);
          p.catalog_id = m ? m.id : null;
          p.model = m ? m.name : text(b.model, 60) || 'ไม่ระบุรุ่น';
        }
        if (b.catalog_id !== undefined || b.model !== undefined) await addDefaultNozzle(tx, shop, p);   // เปลี่ยนเป็นรุ่น FDM ที่ยังไม่มีหัวฉีด
        if (b.x !== undefined) p.x = intIn(b.x, 50, 2000, 'ขนาดฐานพิมพ์ 50–2000 mm');
        if (b.y !== undefined) p.y = intIn(b.y, 50, 2000, 'ขนาดฐานพิมพ์ 50–2000 mm');
        if (b.z !== undefined) p.z = intIn(b.z, 50, 2000, 'ความสูงพิมพ์ 50–2000 mm');
        if (b.loaded !== undefined) {
          if (b.loaded === null) p.loaded = null;
          else {
            const { rows: [m] } = await tx.query('SELECT material_type, color_name FROM shop_materials WHERE id = $1 AND shop_code = $2', [Number(b.loaded.material_id) || 0, shop]);
            if (!m) throw new HttpError(400, 'เลือกเส้นจากสต็อกของร้าน');
            p.loaded = { material: m.material_type, color: m.color_name };
          }
        }
      } else if (req.method === 'POST' && sub === 'reset') {    // ดึงสเปกล่าสุดของรุ่นจาก printer_catalog มาเขียนทับเครื่องนี้
        const m = catalogFor(p);
        if (!m) throw new HttpError(400, `ระบบยังไม่มีสเปกกลางของรุ่น "${p.model}" เลือกรุ่นจากรายการหรือแก้ขนาดเอง`);
        Object.assign(p, { model: m.name, catalog_id: m.id, x: mm(m.build_x), y: mm(m.build_y), z: mm(m.build_z) });
      } else if (req.method === 'DELETE' && !sub) {             // ลบเครื่อง
        if ((p.queue || []).length) throw new HttpError(409, 'ย้ายงานในคิวไปเครื่องอื่นก่อนลบเครื่องนี้');
        if (list.length === 1) throw new HttpError(409, 'ร้านต้องมีเครื่องพิมพ์อย่างน้อย 1 เครื่อง');
        list.splice(list.indexOf(p), 1);
        await tx.query('DELETE FROM shop_machine_nozzles WHERE shop_code = $1 AND shop_machine_id = $2', [shop, p.id]);
      } else if (req.method === 'PUT' && sub === 'nozzles') {   // ขนาดหัวฉีดที่เครื่องนี้มีพร้อมเปลี่ยน { sizes: [0.4, 0.6], material, default }
        const m = catalogFor(p);
        if (m && m.technology !== 'FDM') throw new HttpError(400, 'เครื่องเรซินไม่มีหัวฉีด');
        const sizes = [...new Set((Array.isArray(b.sizes) ? b.sizes : []).map(nKey))].filter(k => NOZZLE_SIZES.some(x => nKey(x) === k)).sort();
        if (!sizes.length) throw new HttpError(400, 'เลือกหัวฉีดอย่างน้อย 1 ขนาด');
        if (!NOZZLE_MATS[b.material]) throw new HttpError(400, 'เลือกชนิดหัวฉีด');
        const def = sizes.includes(nKey(b.default ?? 0)) ? nKey(b.default) : sizes.includes('0.4') ? '0.4' : sizes[0];
        await tx.query('DELETE FROM shop_machine_nozzles WHERE shop_code = $1 AND shop_machine_id = $2', [shop, p.id]);
        for (const k of sizes) {
          await tx.query(`INSERT INTO shop_machine_nozzles (shop_code, shop_machine_id, nozzle_diameter_mm, nozzle_material, is_default, extra_risk_pct)
            VALUES ($1,$2,$3,$4,$5,$6)`, [shop, p.id, Number(k), b.material, k === def, NOZZLE_RISK[k] ?? 0]);
        }
        return;
      } else if (req.method === 'POST' && sub === 'queue') {    // ย้ายงานมาเครื่องนี้
        const code = text(b.order_code, 30);
        const { rows: [o] } = await tx.query('SELECT status FROM orders WHERE order_code = $1 AND shop_code = $2', [code, shop]);
        if (!o) throw new HttpError(404, 'ไม่พบงานนี้ในร้านคุณ');
        if (!['escrow_held', 'printing_paid_50'].includes(o.status)) throw new HttpError(409, 'ย้ายได้เฉพาะงานที่ยังไม่ส่งของ');
        await savePrinters(tx, shop, list);
        await queueAdd(tx, shop, code, p.id);
        return;
      } else throw new HttpError(404, 'ไม่พบ API นี้');
      await savePrinters(tx, shop, list);
    });
    await reply(200, shop);
    return true;
  }
  return false;
}
