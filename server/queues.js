/**
 * @file server/queues.js
 * @description คิวงานของแต่ละร้าน แบบปกปิดข้อมูลลูกค้า (หน้าเว็บสาธารณะใช้)
 * @access Public (ปกปิดชื่อลูกค้า)
 * @dependencies server/http.js
 *               ตาราง: order_events, orders, shops
 *
 * GET /api/queues  →  { [shop_code]: { wait_h, ahead, printers, jobs: [...] } }
 *
 * งานที่นับ = ออเดอร์ที่จ่ายเงินแล้วแต่ยังไม่ส่ง (escrow_held = รอคิว, printing_paid_50 = กำลังพิมพ์)
 * แต่ละเครื่องพิมพ์ทำงานพร้อมกัน: งานใหม่จะไปลงเครื่องที่ว่างเร็วที่สุด
 *   wait_h = ชั่วโมงที่ต้องรอจนเครื่องที่ว่างเร็วที่สุดว่าง / ahead = จำนวนงานบนเครื่องนั้น
 *
 * ★ ความลับลูกค้า: ส่งกลับแค่ ลำดับ, รหัสออเดอร์ที่ถูกแปลงแล้ว (#CN-1234 ย้อนกลับเป็นรหัสจริงไม่ได้),
 *   เทคโนโลยี/วัสดุ, % ความคืบหน้า และเวลาที่เหลือ — ไม่มีชื่อลูกค้า ชื่อไฟล์ ที่อยู่ หรือภาพโมเดล
 */

import { createHash } from 'node:crypto';
import { json } from './http.js';

/* "2 ชม. 4 นาที" → 2.07 / ว่าง → ประมาณจากน้ำหนัก (เครื่อง FDM พิมพ์ราว 15 กรัมต่อชั่วโมง) */
export function hoursOf(text, grams) {
  const h = /(\d+(?:\.\d+)?)\s*ชม/.exec(text || ''), m = /(\d+)\s*นาที/.exec(text || '');
  const v = (h ? +h[1] : 0) + (m ? +m[1] / 60 : 0);
  return v > 0 ? v : Math.max(.5, (grams || 0) / 15);
}

// แปลงรหัสออเดอร์จริงเป็นเลข 4 หลักที่เดาย้อนกลับไม่ได้ (ใส่เกลือจาก env ได้ ถ้าไม่ตั้งก็ยังย้อนไม่ได้ในทางปฏิบัติ)
const mask = code => '#CN-' + String(parseInt(createHash('sha256').update((process.env.QUEUE_SALT || 'craftnull') + code).digest('hex').slice(0, 8), 16) % 9000 + 1000);

export async function shopQueues(db) {
  const [{ rows: orders }, { rows: shops }] = await Promise.all([
    db.query(`SELECT o.order_code, o.shop_code, o.status, o.material, o.print_time, o.grams, o.qty,
                     (SELECT max(e.created_at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'printing_paid_50') AS started_at
                FROM orders o WHERE o.status IN ('escrow_held', 'printing_paid_50') AND NOT o.is_test_order ORDER BY o.created_at, o.id`),
    db.query('SELECT shop_code, printers FROM shops WHERE NOT is_sandbox'),   // ร้านทดสอบ/ออเดอร์ทดลอง ไม่แสดงในคิวสาธารณะ
  ]);
  const now = Date.now(), out = {};
  for (const s of shops) {
    const printers = (Array.isArray(s.printers) && s.printers.length ? s.printers : [{ id: 'P1', queue: [] }]).map(p => ({ id: p.id, queue: p.queue || [], load: 0, jobs: [] }));
    const mine = orders.filter(o => o.shop_code === s.shop_code);
    // งานกำลังพิมพ์มาก่อน แล้วตามลำดับในคิวของเครื่อง / งานที่ยังไม่ได้ลงเครื่องไหน → ไปเครื่องที่ภาระน้อยสุด
    mine.sort((a, b) => (a.status === 'printing_paid_50' ? 0 : 1) - (b.status === 'printing_paid_50' ? 0 : 1));
    for (const o of mine) {
      const total = hoursOf(o.print_time, o.grams);
      let done = 0;
      if (o.status === 'printing_paid_50' && o.started_at) done = Math.min(total * .95, (now - new Date(o.started_at).getTime()) / 36e5);
      const remaining = Math.max(.1, total - done);
      const pr = printers.find(p => p.queue.includes(o.order_code)) || [...printers].sort((a, b) => a.load - b.load)[0];
      pr.load += remaining;
      pr.jobs.push({ printing: o.status === 'printing_paid_50', code: mask(o.order_code), tech: o.material === 'Resin' ? 'Resin' : 'FDM', material: o.material,
        progress: Math.round(done / total * 100), remaining_h: Math.round(remaining * 100) / 100 });
    }
    const free = [...printers].sort((a, b) => a.load - b.load)[0];
    let n = 0;
    const jobs = printers.flatMap(p => p.jobs).sort((a, b) => (a.printing ? 0 : 1) - (b.printing ? 0 : 1))
      .map(j => ({ ...j, pos: ++n, label: `${j.printing ? 'กำลังพิมพ์' : 'รอคิว'} #${n}` }));
    out[s.shop_code] = { wait_h: Math.round(free.load * 100) / 100, ahead: free.jobs.length, printers: printers.length, jobs };
  }
  return out;
}

export async function handleQueues(db, req, res, parts) {
  if (req.method !== 'GET' || parts[0] !== 'queues' || parts.length !== 1) return false;
  res.setHeader('Cache-Control', 'no-store');
  json(res, 200, await shopQueues(db));
  return true;
}
