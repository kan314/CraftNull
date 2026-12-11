/**
 * @file src/components/dashboard/dash-shared.jsx
 * @description ค่าคงที่และชิ้นส่วนที่ทุกแท็บของหลังบ้านร้านใช้ร่วมกัน: ป้ายสถานะคำสั่งซื้อ, เมนูข้าง, ตัวเลือกที่ตั้ง, สาเหตุงานเสีย, บริษัทขนส่ง, ฟีเจอร์ตามแพ็กเกจ, แปลงคำสั่งซื้อเป็นแถวคิว และการ์ด "ต้องอัปเกรด"
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/feature-flags.js
 */
import { ENABLE_ALLIANCE_HUB, ENABLE_DESIGNER_BETA } from '../../lib/feature-flags.js';

/* สถานะ → [สีป้าย, ข้อความ] ที่ร้านเห็น */
export const ST = { cancelled: ['badge', 'ลูกค้ายกเลิก คืนเงินแล้ว'], escrow_held: ['badge-warn', 'สลิปผ่าน รอเริ่มพิมพ์'], printing_paid_50: ['badge-plan', 'กำลังพิมพ์ ได้งวดแรกแล้ว'], shipped: ['badge-plan', 'จัดส่งแล้ว รอลูกค้ายืนยัน'], completed_paid_100: ['badge-ok', 'สำเร็จ ได้ครบ 100%'] };
const ic = d => <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const NAV = [
  ['overview', 'ภาพรวม', ic(<><rect x="3" y="3" width="6" height="6" rx="1.2" /><rect x="11" y="3" width="6" height="4" rx="1.2" /><rect x="11" y="9" width="6" height="8" rx="1.2" /><rect x="3" y="11" width="6" height="6" rx="1.2" /></>)],
  ['queue', 'คิวงาน', ic(<><path d="M7 5h10M7 10h10M7 15h10" /><circle cx="3.5" cy="5" r=".6" fill="currentColor" /><circle cx="3.5" cy="10" r=".6" fill="currentColor" /><circle cx="3.5" cy="15" r=".6" fill="currentColor" /></>)],
  ['printers', 'เครื่องพิมพ์', ic(<><rect x="3" y="3" width="14" height="14" rx="1.5" /><path d="M3 7h14M8 7v3h4V7M6 14h8" /></>)],
  ['inventory', 'สต็อกเส้น', ic(<><circle cx="10" cy="10" r="7" /><circle cx="10" cy="10" r="2.2" /><path d="M10 3v4.8" /></>)],
  ['pricing', 'ตั้งค่าราคา', ic(<><path d="M10.5 3H16a1 1 0 0 1 1 1v5.5L9.5 17 3 10.5 10.5 3Z" /><circle cx="13.5" cy="6.5" r="1.2" /></>)],
  ['shipping', 'การจัดส่ง', ic(<><path d="M2.5 5.5h9v8h-9zM11.5 8.5h3.2l2.8 2.8v2.2h-6" /><circle cx="5.5" cy="14.5" r="1.5" /><circle cx="14" cy="14.5" r="1.5" /></>)],
  ['products', 'สินค้าขาย', ic(<><path d="M4.5 7h11l-1 9.5a1.5 1.5 0 0 1-1.5 1.3H7a1.5 1.5 0 0 1-1.5-1.3L4.5 7Z" /><path d="M7.5 8.5V6a2.5 2.5 0 0 1 5 0v2.5" /></>)],
  ['works', 'ผลงานหน้าร้าน', ic(<><rect x="3" y="3.5" width="14" height="13" rx="1.5" /><circle cx="7.5" cy="8" r="1.5" /><path d="m3.5 15 4.5-4.5 3 3 2-2 3.5 3.5" /></>)],
  ['designer', 'งานออกแบบ / สแกน', ic(<><path d="M3 7V4.5A1.5 1.5 0 0 1 4.5 3H7M13 3h2.5A1.5 1.5 0 0 1 17 4.5V7M17 13v2.5a1.5 1.5 0 0 1-1.5 1.5H13M7 17H4.5A1.5 1.5 0 0 1 3 15.5V13" /><path d="m10 6.5 3.2 1.8v3.5L10 13.5l-3.2-1.7V8.3L10 6.5Z" /></>)],
  ['promotions', 'โปรโมชั่น', ic(<><path d="M3.5 10.5 10 4h6v6l-6.5 6.5a1.4 1.4 0 0 1-2 0l-4-4a1.4 1.4 0 0 1 0-2Z" /><path d="m8 12.5 4-4" /><circle cx="8.6" cy="9" r=".7" fill="currentColor" /><circle cx="11.4" cy="12" r=".7" fill="currentColor" /></>)],
  ['plan', 'แพ็กเกจ', ic(<><path d="M10 2.5 12.2 7l4.8.7-3.5 3.4.8 4.8L10 13.6 5.7 15.9l.8-4.8L3 7.7 7.8 7 10 2.5Z" /></>)],
  ['settings', 'ตั้งค่าร้านและเอกสาร', ic(<><circle cx="10" cy="10" r="2.4" /><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" /></>)],
];
// [FEATURE_FLAG] เมนูของโมดูลที่ปิดอยู่จะไม่แสดง (/dashboard/collab ยังเปิดดูหน้า "เร็วๆ นี้" ได้)
if (!ENABLE_DESIGNER_BETA) NAV.splice(NAV.findIndex(n => n[0] === 'designer'), 1);
if (ENABLE_ALLIANCE_HUB) NAV.splice(NAV.findIndex(n => n[0] === 'promotions'), 0, ['collab', 'งานระหว่างร้าน', ic(<><circle cx="5" cy="10" r="2.2" /><circle cx="15" cy="10" r="2.2" /><path d="M7.5 10h5" /></>)]);
export const TITLE = Object.fromEntries(NAV.map(([k, l]) => [k, l]));
TITLE.inventory = 'สต็อกเส้นพลาสติก';
TITLE.products = 'สินค้าขายหน้าร้าน';
TITLE.collab = 'งานระหว่างร้าน';
TITLE.designer = 'รับงานออกแบบ / สแกน 3D (Beta)';
TITLE.promotions = 'Boost และโค้ดส่วนลด';
export const LOC_OPTS = [
  ['hidden', 'ซ่อนที่ตั้ง', 'ไม่แสดงทั้งจังหวัด เขต และที่อยู่ ทั้งหน้าเว็บและ API'],
  ['province_only', 'แสดงเขต/อำเภอและจังหวัด', 'ลูกค้าเห็นแผนที่ระดับเขต ไม่เห็นซอยหรือเลขที่'],
  ['full_address', 'แสดงที่อยู่เต็ม', 'ลูกค้าเห็นหมุดตามที่อยู่บน Google Maps เหมาะกับร้านที่ให้นัดรับงานหน้าร้าน'],
];
export const FAIL_REASONS = ['ฐานหลุด (Bed Adhesion)', 'หัวฉีดตัน', 'ชิ้นงานโก่ง (Warping)', 'เส้นหมดกลางงาน', 'อื่นๆ'];
export const CARRIERS = ['Flash Express', 'Kerry Express', 'J&T Express', 'ไปรษณีย์ไทย EMS', 'Lalamove'];
export const PROVINCES = ['กรุงเทพมหานคร', 'นนทบุรี', 'ปทุมธานี', 'สมุทรปราการ', 'ชลบุรี', 'เชียงใหม่', 'ลำปาง', 'ขอนแก่น', 'นครราชสีมา', 'ภูเก็ต', 'สงขลา', 'อื่น ๆ'];
/* ฟีเจอร์ → แพ็กเกจที่ต้องใช้ (ไว้เขียนบนการ์ดล็อก ตรงกับ server/plans.js) */
const NEED = { custom_pricing: 'Starter', auto_stock: 'Starter', ship_labels: 'Starter', shop_link: 'Starter', documents: 'Pro Studio', ai_summary: 'Pro Studio', custom_domain: 'Pro Studio' };
export const DOC_TYPES = [['quote', 'ใบเสนอราคา'], ['invoice', 'ใบวางบิล'], ['tax', 'ใบกำกับภาษี']];
export const thDate = d => d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const thTime = d => d ? new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

/* แปลงคำสั่งซื้อจากเซิร์ฟเวอร์ → แถวในตารางคิว */
export const toRow = o => ({ id: o.order_id, file: o.file, type: o.material, color: o.color, g: o.grams, qty: o.qty, total: o.total, status: o.status, trk: o.tracking, carrier: o.carrier, buyer: o.buyer_name, created: o.created_at, printer: o.printer, access: o.file_access, files: o.model_files || [], delivery: o.delivery, test: !!o.test,
  shape: o.shape, color_hex: o.color_hex, qc_required: !!o.qc_required, qc: o.qc || null });

/* การ์ด "ฟีเจอร์นี้ต้องอัปเกรด" — ใช้ทุกที่ที่แพ็กเกจยังไม่ถึง */
export function Locked({ feature, children, go }) {
  return (
    <div className="card locked-card">
      <span className="lk" aria-hidden="true"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="4" y="9" width="12" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg></span>
      <div><strong>ใช้ได้ในแพ็กเกจ {NEED[feature]} ขึ้นไป</strong><p>{children}</p></div>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => go('plan')}>ดูแพ็กเกจ</button>
    </div>
  );
}
