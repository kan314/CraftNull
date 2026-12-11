/**
 * @file src/lib/explore-filter.js
 * @description ตรรกะล้วน (ไม่มี UI) ของหน้า /explore: ตัวเลือกตัวกรอง, กรองฟีดตามคำค้น/หมวด/วัสดุ/ระดับร้าน/ประเภท
 *              และจัดการ์ดลงคอลัมน์แบบ Masonry
 * @access Public
 * @dependencies src/data/catalog.js (shopOf, provinceText)
 */
import { provinceText, shopOf } from '../data/catalog.js';

/** วัสดุที่กรองได้: [ป้าย, วัสดุจริงที่นับรวม] — ABS/ASA รวมเป็นกลุ่มเดียวเพราะคุณสมบัติใกล้กัน */
export const MATS = [['PLA', ['PLA']], ['PETG', ['PETG']], ['ABS/ASA', ['ABS', 'ASA']], ['TPU', ['TPU']], ['Resin', ['Resin']]];
export const TIERS = [['pro', 'Verified Pro'], ['amateur', 'Amateur (AI QC)']];
/** ประเภทรายการ (แถบเม็ดยาใต้ช่องค้นหา) */
export const KINDS = [['product', 'สินค้าพร้อมซื้อ / สลักชื่อได้'], ['work', 'ผลงานสั่งพิมพ์ตามแบบ'], ['pro', 'Verified Pro'], ['client', 'ผลงานลูกค้าองค์กร']];
/** ชื่อลูกค้าแบบเทียบกันได้ (ไม่สนตัวพิมพ์/ช่องว่างซ้ำ) */
const norm = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
/** ชื่อลูกค้าของผลงาน: บริษัทที่ผู้ดูแลตรวจแล้ว หรือคู่ Collab ที่ยินยอม */
export const clientOf = it => it.client_profile?.name || it.collab || null;
export const isClient = (it, name) => it.type !== 'PRODUCT' && !!name && norm(clientOf(it)) === norm(name);
/** แสดงครั้งแรก 12 ใบ แล้วโหลดเพิ่มทีละ 8 ใบเมื่อเลื่อนใกล้ล่างสุด */
export const FIRST = 12, MORE = 8;

/**
 * กรองฟีดตามเงื่อนไขทั้งหมด (AND กันทุกข้อ)
 * @param {Array} feed รายการจาก GET /api/explore (type = 'PRODUCT' | 'PORTFOLIO')
 * @param {{q:string, cat:?string, mat:?string, tier:?string, kind:?string, client:?string}} f
 * @returns {Array}
 */
export function filterFeed(feed, { q, cat, mat, tier, kind, client }) {
  const needle = q.trim().toLowerCase();
  const mats = mat && MATS.find(m => m[0] === mat)[1];
  return feed.filter(it => {
    const s = shopOf(it), isProd = it.type === 'PRODUCT';
    if (kind === 'product' && !isProd) return false;
    if (kind === 'work' && isProd) return false;
    if (kind === 'pro' && s.quality_tier !== 'pro') return false;
    if (kind === 'client' && !it.client_profile?.featured) return false;   // [RULE] เฉพาะที่ผู้ดูแลตั้งเป็นลูกค้าองค์กร
    if (client && !isClient(it, client)) return false;
    if (cat && it.category !== cat) return false;
    if (mats && !mats.includes(it.material_used)) return false;
    if (tier && s.quality_tier !== tier) return false;
    if (!needle) return true;
    // [RULE] คำค้นจับได้ทั้งชื่องาน หมวด วัสดุ ชื่อร้าน ลูกค้า จังหวัด และคำว่า "สินค้า/ผลงาน/สลักชื่อ" ตามประเภท
    return [it.title, it.category || '', it.material_used, s.shop_name, it.client?.name || '', clientOf(it) || '', provinceText(s) || '', isProd ? 'สินค้า พร้อมซื้อ' + (it.customizable ? ' สลักชื่อ ปรับแต่ง' : '') : 'ผลงาน']
      .join(' ').toLowerCase().includes(needle);
  });
}

/** เรียงตามลำดับ "สำหรับคุณ" ที่เซิร์ฟเวอร์คิดไว้ (รายการที่ไม่มีในลำดับอยู่ท้าย) */
export function sortForYou(feed, order) {
  const at = new Map(order.map((k, i) => [k, i]));
  return [...feed].sort((a, b) => (at.get(a.key) ?? 1e9) - (at.get(b.key) ?? 1e9));
}

/**
 * Masonry: วางการ์ดทีละใบลงคอลัมน์ที่ "สั้นที่สุด" ณ ตอนนั้น
 * [RULE] โหลดเพิ่มแล้วการ์ดที่อยู่บนจอเดิมไม่ย้ายที่ (ผู้ใช้ไม่หลงตำแหน่ง)
 * @param {Array} visible รายการที่แสดงอยู่
 * @param {number} cols จำนวนคอลัมน์
 * @returns {{h:number, items:Array<[object, number]>}[]}
 */
export function masonry(visible, cols) {
  const out = Array.from({ length: cols }, () => ({ h: 0, items: [] }));
  visible.forEach((it, i) => {
    const c = out.reduce((a, b) => (b.h < a.h ? b : a));
    c.items.push([it, i]); c.h += it.ratio + 0.32;   // 0.32 = ความสูงส่วนชื่อ/คำอธิบายใต้รูป (สัดส่วนต่อความกว้าง)
  });
  return out;
}
