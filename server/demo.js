/**
 * @file server/demo.js
 * @description เตรียม "บัญชีตัวอย่าง" ไว้ให้ลองเล่นได้ทันที
 * @access Internal (เครื่องมือนักพัฒนา / CLI) — ทำงานเฉพาะโหมดพัฒนา
 * @dependencies server/orders.js
 *               ตาราง: shops, shop_materials, users, orders, order_events
 *
 * สร้าง 2 บัญชี (ถ้ายังไม่มี):
 *   - ลูกค้าตัวอย่าง (ผู้ซื้อ)       provider = 'demo', provider_id = 'buyer'
 *   - Layerline Studio (ผู้ขาย)     provider = 'demo', provider_id = 'seller'  เปิดร้าน PRO-BKK04 ของตัวเอง
 *     (ร้านถูกสร้างพร้อม user_id ของบัญชีนี้ เหมือนผู้ใช้จริงกดเปิดร้าน — ไม่มีร้านลอย ๆ ที่ไม่มีเจ้าของ)
 * แล้วสร้างคำสั่งซื้อตัวอย่างที่ลูกค้าตัวอย่างสั่งไว้ ในหลายสถานะ
 * งานที่สั่งร้าน PRO-BKK04 จะไปโผล่ในหลังบ้านของผู้ขายตัวอย่างด้วย
 * → ลองล็อกอินเป็นทั้งสองฝั่ง แล้วกดปุ่มดูว่าข้อมูลวิ่งถึงกันจริง
 *
 * ทำงานเฉพาะตอนพัฒนาเว็บ (หรือเมื่อตั้ง ALLOW_DEMO=1) ดู demoAllowed() ใน accounts.js
 */

import { addEvent, fmtTHB } from './orders.js';
import { escrowUpfrontFor, splitAmount } from './escrow.js';

const C = { black: '#22252B', white: '#F4F4F1', grey: '#9AA3AE', clear: '#C9DCE6', orange: '#E9803A', yellow: '#E9C33E', blue: '#2E5FD8' };

/* ร้านของผู้ขายตัวอย่าง */
const PRINTER = { model: 'Bambu Lab X1C', x: 256, y: 256, z: 256 };
const DEMO_SHOP = {
  shop_code: 'PRO-BKK04', shop_name: 'Layerline Studio', logo: '#1D4ED8', quality_tier: 'pro', saas_plan: 'pro_studio',
  location_visibility: 'province_only', province: 'กรุงเทพมหานคร', district: 'เขตพญาไท', full_address: 'ซ.อารีย์ 2 แขวงสามเสนใน เขตพญาไท',
  bio: 'รับงานอะไหล่ทดแทนและงานต้นแบบผลิตภัณฑ์ เน้นความแม่นยำของขนาด เช็กไฟล์ให้ก่อนพิมพ์ทุกงาน',
  cost: { depr: 9, elec: 3.2, nozzle: 1.5, fail: 6, margin: 35 },
  materials: [['PLA', 'ขาวด้าน', C.white, 0.75, 3200], ['PLA', 'ดำด้าน', C.black, 0.75, 2100], ['PLA', 'ฟ้าคอบอลต์', C.blue, 0.8, 0],
    ['PETG', 'ดำ', C.black, 0.9, 2600], ['PETG', 'ใส', C.clear, 0.95, 800], ['ABS', 'เทา', C.grey, 0.85, 1500], ['ASA', 'ขาว', C.white, 1.1, 900]],
};

async function ensureDemoShop(db, seller) {
  const { rows: [has] } = await db.query('SELECT shop_code FROM shops WHERE user_id = $1 OR shop_code = $2', [seller, DEMO_SHOP.shop_code]);
  if (has) return;
  const s = DEMO_SHOP;
  await db.transaction(async tx => {
    await tx.query(
      `INSERT INTO shops (shop_code, shop_name, logo_color, quality_tier, saas_plan, location_visibility, province, full_address, bio, printer, cost, accepting, user_id, printers, district, allow_dropoff_pickup, dropoff_instructions)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12,$13,$14,true,$15)`,
      [s.shop_code, s.shop_name, s.logo, s.quality_tier, s.saas_plan, s.location_visibility, s.province, s.full_address, s.bio,
        JSON.stringify(PRINTER), JSON.stringify(s.cost), seller, JSON.stringify([{ id: 'P1', name: 'เครื่อง 1', ...PRINTER, loaded: null, queue: [] }]), s.district,
        'นัดรับหน้าร้าน ซ.อารีย์ 2 (ใกล้ BTS อารีย์) จันทร์–เสาร์ 10:00–19:00 แจ้งล่วงหน้า 1 ชม.']);
    for (const [type, name, hex, ppg, stock] of s.materials) {
      await tx.query(
        `INSERT INTO shop_materials (shop_code, material_type, color_name, color_hex, price_per_gram_thb, stock_remaining_grams, low_stock_alert_grams)
         VALUES ($1,$2,$3,$4,$5,$6,200)`, [s.shop_code, type, name, hex, ppg, stock]);
    }
  });
}

/* คำสั่งซื้อตัวอย่าง: daysAgo = สั่งเมื่อกี่วันก่อน, status = ไปถึงด่านไหนแล้ว */
const ORDERS = [
  { shop: 'PRO-BKK04', file: 'drone_arm_v3.stl', shape: 'bracket', material: 'PETG', color: 'ดำ', hex: C.black, layer: '0.20', qty: 4, grams: 124, total: 980, status: 'escrow_held', daysAgo: 1 },
  { shop: 'PRO-BKK04', file: 'knob_cover_x6.3mf', shape: 'box', material: 'PLA', color: 'ขาวด้าน', hex: C.white, layer: '0.12', qty: 6, grams: 66, total: 420, status: 'escrow_held', daysAgo: 1 },
  { shop: 'PRO-BKK04', file: 'sensor_box_ip65.stl', shape: 'box', material: 'PETG', color: 'ใส', hex: C.clear, layer: '0.20', qty: 2, grams: 172, total: 1240, status: 'printing_paid_50', daysAgo: 3 },
  { shop: 'PRO-BKK04', file: 'shelf_bracket.stl', shape: 'bracket', material: 'ABS', color: 'เทา', hex: C.grey, layer: '0.28', qty: 10, grams: 210, total: 1650, status: 'shipped', carrier: 'Flash Express', tracking: 'TH0428 1975 30', daysAgo: 5 },
  { shop: 'PRO-BKK04', file: 'lamp_shade.stl', shape: 'vase', material: 'PLA', color: 'ดำด้าน', hex: C.black, layer: '0.20', qty: 1, grams: 140, total: 360, status: 'completed_paid_100', carrier: 'KEX', tracking: '7781 3302', daysAgo: 9 },
];
const FLOW = ['escrow_held', 'printing_paid_50', 'shipped', 'completed_paid_100'];

async function upsertUser(db, role, name, email) {
  const { rows: [u] } = await db.query(
    `INSERT INTO users (provider, provider_id, name, email, role) VALUES ('demo', $1, $2, $3, $1)
     ON CONFLICT (provider, provider_id) DO UPDATE SET role = EXCLUDED.role RETURNING id`, [role, name, email]);
  return u.id;
}

export async function ensureDemo(db) {
  const buyer = await upsertUser(db, 'buyer', 'ลูกค้าตัวอย่าง', 'buyer@demo.craftnull');
  const seller = await upsertUser(db, 'seller', 'Layerline Studio (ตัวอย่าง)', 'seller@demo.craftnull');
  await ensureDemoShop(db, seller);

  const { rows: [{ has }] } = await db.query('SELECT count(*)::int AS has FROM orders WHERE buyer_id = $1', [buyer]);
  if (has) return;   // เคยสร้างแล้ว ไม่สร้างซ้ำ

  await db.transaction(async tx => {
    for (const d of ORDERS) {
      const created = `now() - interval '${d.daysAgo} days'`;
      const { rows: [o] } = await tx.query(
        `INSERT INTO orders (buyer_id, shop_code, file_name, preview_shape, material, color_name, color_hex, quality, layer_mm, strength, qty, grams,
                             print_time, dims, total_thb, status, ship_name, ship_phone, ship_address, carrier, tracking, photos, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'รับแรง',$10,$11,'',$12,$13,$14,'ลูกค้าตัวอย่าง','0812345678','99/1 ถ.สุขุมวิท แขวงคลองตัน เขตคลองเตย กรุงเทพฯ 10110',$15,$16,$17, ${created}, now())
         RETURNING id`,
        [buyer, d.shop, d.file, d.shape, d.material, d.color, d.hex, `${d.layer} mm`, d.layer, d.qty, d.grams, '', d.total, d.status,
          d.carrier || null, d.tracking || null, FLOW.indexOf(d.status) >= 2 ? 2 : 0]);
      const pct = await escrowUpfrontFor(tx, d.shop);   // % เงินพักตามระดับร้าน (src/lib/escrow.js)
      await tx.query(`UPDATE orders SET order_code = 'ORD-' || to_char(created_at, 'YYYYMM') || '-' || lpad(id::text, 4, '0'), escrow_upfront_pct = $2 WHERE id = $1`, [o.id, pct]);

      // เขียนบันทึกเหตุการณ์ย้อนหลังให้ครบทุกด่านที่ผ่านมาแล้ว (ห่างกันด่านละ 1 วัน)
      const [a, b] = splitAmount(d.total, pct), at = FLOW.indexOf(d.status);
      const steps = [
        ['escrow_held', `ชำระเงินแล้ว ระบบพักเงินไว้ ${fmtTHB(d.total)}`, 'CraftNull ถือเงินไว้ให้ ร้านยังไม่ได้รับจนกว่าจะเริ่มงาน', buyer],
        ['printing_paid_50', `ร้านเริ่มพิมพ์ และปลดล็อกงวดแรก ${fmtTHB(a)}`, `โอนงวดแรก ${pct}% ให้ร้านตามระบบพักเงินกลาง (อีก ${100 - pct}% เมื่อลูกค้ารับของ)`, null],
        ['shipped', 'อัปโหลดรูป QC และขนส่งเข้ารับพัสดุ', `${d.carrier} • ${d.tracking}`, null],
        ['completed_paid_100', `ได้รับสินค้าแล้ว และโอนงวดที่สองให้ร้าน ${fmtTHB(b)}`, 'ผู้ซื้อยืนยันรับพัสดุ งานนี้เสร็จสมบูรณ์', buyer],
      ].slice(0, at + 1);
      for (const [i, [status, title, note, actor]] of steps.entries()) {
        await addEvent(tx, o.id, status, title, note, actor);
        await tx.query(`UPDATE order_events SET created_at = now() - interval '${d.daysAgo} days' + interval '${i} days' + interval '${i * 3} hours'
                         WHERE id = (SELECT max(id) FROM order_events WHERE order_id = $1)`, [o.id]);
      }
    }
    // คำสั่งซื้อตัวอย่างถูกใส่สถานะสำเร็จโดยตรง (trigger นับเฉพาะตอนเปลี่ยนสถานะ) จึงนับสถิติร้านใหม่ที่นี่
    for (const code of new Set(ORDERS.map(d => d.shop))) await tx.query('SELECT refresh_shop_stats($1)', [code]);
  });
}
