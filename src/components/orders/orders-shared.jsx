/**
 * @file src/components/orders/orders-shared.jsx
 * @description ค่าคงที่และไอคอนของหน้าคำสั่งซื้อของฉัน: ลำดับสถานะ, ป้ายสถานะ + แท็บ, วันเวลาแบบไทย และไทม์ไลน์จาก order_events
 * @access Private (User — ลูกค้าเจ้าของคำสั่งซื้อ)
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */

export const FLOW = ['escrow_held', 'printing_paid_50', 'shipped', 'completed_paid_100'];
/* status shown top-right of each card, and the tab each status lives under */
export const STATUS = {
  awaiting_payment: { label: 'รอชำระเงิน', tone: 'wait', tab: 'unpaid' },
  cancelled: { label: 'ยกเลิกแล้ว', tone: 'off', tab: 'none' },
  escrow_held: { label: 'รอร้านยืนยันรับงาน', tone: 'wait', tab: 'printing' },
  printing_paid_50: { label: 'กำลังพิมพ์', tone: 'blue', tab: 'printing' },
  shipped: { label: 'กำลังจัดส่ง', tone: 'blue', tab: 'receive' },
  completed_paid_100: { label: 'จัดส่งสำเร็จ', tone: 'ok', tab: 'done' },
};
export const TABS = [['all', 'ทั้งหมด'], ['unpaid', 'รอชำระเงิน'], ['printing', 'กำลังพิมพ์'], ['receive', 'ที่ต้องได้รับ'], ['done', 'สำเร็จแล้ว']];

/* วันเวลาแบบไทยสั้น ๆ เช่น "4 ธ.ค. 09:05" */
const when = iso => new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ไทม์ไลน์ = บันทึกเหตุการณ์จากเซิร์ฟเวอร์ (order_events) เรียงใหม่สุดไว้บน เหมือนแอปติดตามพัสดุ */
export const timeline = o => [...(o.events || [])].reverse().map(e => ({ t: when(e.at), title: e.title, sub: e.note }));

export const TruckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5h10.5v9H3zM13.5 9.5h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>
);
export const CheckIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.2l2.8 2.8L16.2 9.6" /></svg>;
export const LayersIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 3.5 8.5 12 13l8.5-4.5zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5" /></svg>;
export const StoreIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5c0 1.7 1.3 2.5 2.7 2.5S9.3 11.2 9.3 9.5c0 1.7 1.3 2.5 2.7 2.5s2.7-.8 2.7-2.5c0 1.7 1.3 2.5 2.6 2.5S20 11.2 20 9.5M5.5 12v8h13v-8M10 20v-4.5h4V20" /></svg>;
export const ImageIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 4 3.5 2.5-2 4.5 3.5" /></svg>;
