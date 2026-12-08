/**
 * @file server/printers.js
 * @description เครื่องพิมพ์ของร้าน + คิวงานของแต่ละเครื่อง (เก็บเป็น JSONB ใน shops.printers)
 * @access Public (GET แคตตาล็อกเครื่องพิมพ์) / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN) (แก้ไข)
 * @dependencies server/http.js
 *               ตาราง: shops
 *
 * ทำไมใช้ JSONB: ร้านหนึ่งมี 1 เครื่อง อีกร้านมี 6 เครื่อง แต่ละเครื่องมีคิวยาวไม่เท่ากัน
 * เก็บเป็น "รายการในกล่องเดียว" ต่อร้าน อ่าน/เขียนทีเดียวทั้งร้าน ไม่ต้องสร้างตารางย่อยหลายชั้น
 *
 * หน้าตาข้อมูล 1 เครื่อง:
 *   { id: "P1", name: "เครื่อง 1", model: "Bambu Lab A1", x: 256, y: 256, z: 256,
 *     loaded: { material: "PLA", color: "ขาวด้าน" } | null,   ← เส้นที่ใส่ในเครื่องอยู่
 *     queue: ["ORD-202612-0004", ...] }                        ← เลขคำสั่งซื้อ เรียงตามลำดับที่จะพิมพ์
 *
 * ทุกฟังก์ชันที่ "แก้" คิว ต้องเรียกใน transaction และล็อกแถวร้านไว้ (FOR UPDATE)
 * เพื่อไม่ให้ 2 คำขอเขียนทับกันจนงานหายจากคิว
 */

import { HttpError } from './http.js';

export const MAX_PRINTERS = 20;

/* อ่านรายการเครื่องของร้าน (ล็อกแถวไว้แก้ไข) */
export async function lockPrinters(tx, shopCode) {
  const { rows: [s] } = await tx.query('SELECT printers FROM shops WHERE shop_code = $1 FOR UPDATE', [shopCode]);
  if (!s) throw new HttpError(404, 'ไม่พบร้าน');
  return Array.isArray(s.printers) ? s.printers : [];
}
/* บันทึกรายการเครื่อง + อัปเดตเครื่องหลักของร้าน (shops.printer = เครื่องที่ฐานพิมพ์ใหญ่ที่สุด ใช้ตรวจขนาดชิ้นงานหน้าประเมินราคา) */
export function mainPrinter(list) {
  const big = [...list].sort((a, b) => b.x * b.y * b.z - a.x * a.y * a.z)[0];
  return big ? { model: big.model, x: big.x, y: big.y, z: big.z } : null;
}
export const savePrinters = (tx, shopCode, list) =>
  tx.query('UPDATE shops SET printers = $1, printer = COALESCE($3::jsonb, printer) WHERE shop_code = $2', [JSON.stringify(list), shopCode, JSON.stringify(mainPrinter(list))]);

/* เอางานออกจากทุกคิว (ส่งของแล้ว / ยกเลิก / ย้ายเครื่อง) */
const without = (list, code) => list.map(p => ({ ...p, queue: (p.queue || []).filter(c => c !== code) }));

/* ใส่งานเข้าคิวท้ายสุดของเครื่องที่เลือก (ไม่ระบุ = เครื่องที่คิวสั้นที่สุด) */
export async function queueAdd(tx, shopCode, orderCode, printerId) {
  let list = without(await lockPrinters(tx, shopCode), orderCode);
  if (!list.length) list = [{ id: 'P1', name: 'เครื่อง 1', model: 'ไม่ระบุรุ่น', x: 220, y: 220, z: 250, loaded: null, queue: [] }];
  const target = printerId
    ? list.find(p => p.id === printerId)
    : [...list].sort((a, b) => (a.queue || []).length - (b.queue || []).length)[0];
  if (!target) throw new HttpError(400, 'ไม่พบเครื่องพิมพ์ที่เลือก');
  target.queue = [...(target.queue || []), orderCode];
  await savePrinters(tx, shopCode, list);
  return target;
}

export async function queueRemove(tx, shopCode, orderCode) {
  const list = await lockPrinters(tx, shopCode);
  if (list.some(p => (p.queue || []).includes(orderCode))) await savePrinters(tx, shopCode, without(list, orderCode));
}

/* เลขคำสั่งซื้อ → ชื่อเครื่องที่รับงานนั้น (ไว้โชว์ในตารางคิว) */
export const printerOf = list => Object.fromEntries((list || []).flatMap(p => (p.queue || []).map(c => [c, { id: p.id, name: p.name }])));
