/**
 * @file src/pages/MyOrders.jsx
 * @description หน้าคำสั่งซื้อของฉัน /orders (ฝั่งผู้ซื้อ)
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/lib/shops.js, src/lib/toast.jsx, src/lib/auth.jsx, src/lib/api.js, src/components/orders/orders-shared.jsx,
 *               src/components/orders/TransferList.jsx, src/components/orders/OrderCard.jsx
 *               API: /api/orders, /api/transfer-requests
 *
 * ข้อมูลมาจาก GET /api/orders (ตาราง orders + order_events ใน PostgreSQL)
 * การ์ด 1 ใบ = คำสั่งซื้อ 1 ใบ แบ่งเป็น 4 ชั้น:
 *   1. ร้าน + สถานะ   2. ไฟล์ที่สั่งพิมพ์   3. สถานะจัดส่ง (กดดูไทม์ไลน์) + เงินที่พักไว้   4. ปุ่มที่ทำได้ตอนนี้
 *
 * ปุ่มของผู้ซื้อ → เรียกเซิร์ฟเวอร์ แล้วเอาคำสั่งซื้อที่อัปเดตแล้วมาแทนใบเดิม:
 *   ชำระเงิน          → กลับไปหน้า /checkout ของใบนั้น
 *   ขอยกเลิก          → POST /api/orders/:code/cancel   (ได้เฉพาะก่อนร้านเริ่มพิมพ์)
 *   ยืนยันได้รับสินค้า  → POST /api/orders/:code/confirm  (ร้านได้เงินงวดที่สอง)
 *   ให้คะแนนร้านค้า     → POST /api/orders/:code/review   (หลังรับของแล้ว 1 ครั้งต่อคำสั่งซื้อ: ดาว 3 หัวข้อ + ความเห็น)
 *                       → POST /api/reviews/:id/photos   (แนบรูปได้ 3 รูป) — เก็บในตาราง shop_reviews ของร้าน
 * ส่วน "เริ่มพิมพ์" และ "ส่งของ" ร้านเป็นคนกดในหน้า /dashboard แล้วสถานะในหน้านี้จะเปลี่ยนตาม
 */
import { Link, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { useShops } from '../lib/shops.js';
import { useToast } from '../lib/toast.jsx';
import { useAuth } from '../lib/auth.jsx';
import { api } from '../lib/api.js';
import { STATUS, TABS } from '../components/orders/orders-shared.jsx';
import { TransferList } from '../components/orders/TransferList.jsx';
import { OrderCard } from '../components/orders/OrderCard.jsx';
import '../components/admin.css';
import './orders.css';

export default function MyOrders() {
  useShops();   // ชื่อร้าน/โลโก้จากฐานข้อมูล
  const [params] = useSearchParams();
  const toast = useToast();
  const { user, ready } = useAuth();
  const newId = params.get('new');          // มาจากหน้า checkout: ไฮไลต์ใบที่เพิ่งสั่ง
  const [tab, setTab] = useState(params.get('new') ? 'printing' : 'all');
  const [orders, setOrders] = useState(null);   // null = กำลังโหลด
  const [busy, setBusy] = useState(null);       // เลขคำสั่งซื้อที่กำลังรอเซิร์ฟเวอร์ตอบ

  // โหลดคำสั่งซื้อทั้งหมดของฉันจากเซิร์ฟเวอร์
  const load = useCallback(() => api('/api/orders').then(setOrders).catch(err => { setOrders([]); if (err.status !== 401) toast(err.message); }), [toast]);
  useEffect(() => { if (ready && user) load(); }, [ready, user, load]);
  const [xfers, setXfers] = useState([]);
  useEffect(() => { if (ready && user) api('/api/transfer-requests').then(setXfers).catch(() => {}); }, [ready, user]);

  // กดปุ่มบนการ์ด → ส่งไปเซิร์ฟเวอร์ → เอาใบที่อัปเดตแล้วมาแทนใบเดิมในรายการ
  const act = async (code, action) => {
    setBusy(code);
    try {
      const updated = await api(`/api/orders/${code}/${action}`, { body: {} });
      setOrders(list => list.map(o => (o.order_id === code ? updated : o)));
      toast(action === 'confirm' ? 'ยืนยันรับสินค้าแล้ว ระบบโอนเงินส่วนที่เหลือให้ร้านครบแล้ว'
        : updated.events.at(-1)?.note || 'ยกเลิกคำสั่งซื้อแล้ว');
    } catch (err) {
      toast(err.message);
      load();   // สถานะอาจเปลี่ยนไปแล้ว (เช่น ร้านเพิ่งกดเริ่มพิมพ์) → โหลดใหม่ให้ตรงความจริง
    } finally {
      setBusy(null);
    }
  };

  // ยังไม่ได้เข้าสู่ระบบ → ชวนล็อกอิน
  if (ready && !user) {
    return (
      <div className="pg-orders">
        <main className="wrap mo">
          <h1>คำสั่งซื้อของฉัน</h1>
          <div className="card o-empty">
            <strong>เข้าสู่ระบบเพื่อดูคำสั่งซื้อ</strong>
            <span>คำสั่งซื้อทั้งหมดผูกกับบัญชีของคุณ เปิดดูได้จากทุกเครื่อง</span>
            <Link className="btn btn-primary" to="/login?next=/orders">เข้าสู่ระบบ</Link>
          </div>
        </main>
      </div>
    );
  }

  const list = orders || [];
  const count = k => list.filter(o => STATUS[o.status]?.tab === k).length;
  const shown = tab === 'all' ? list : list.filter(o => STATUS[o.status]?.tab === tab);

  return (
    <div className="pg-orders">
      <main className="wrap mo">
        <h1 data-mod="ORDER_TRACKING">คำสั่งซื้อของฉัน</h1>
        <TransferList list={xfers} />
        <div className="o-tabs" role="tablist" aria-label="กรองคำสั่งซื้อ">
          {TABS.map(([k, label]) => {
            const n = k === 'receive' || k === 'unpaid' ? count(k) : 0;
            return (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {label}{n > 0 && <span className="mono"> ({n})</span>}
              </button>
            );
          })}
        </div>
        <div role="tabpanel">
          {orders === null
            ? <div className="card o-empty"><span>กำลังโหลดคำสั่งซื้อ…</span></div>
            : shown.length
            ? shown.map(o => <OrderCard key={o.order_id} o={o} isNew={o.order_id === newId} busy={busy === o.order_id} onAction={a => act(o.order_id, a)} onReviewed={load} />)
            : (
              <div className="card o-empty">
                <strong>{tab === 'unpaid' ? 'ไม่มีคำสั่งซื้อที่รอชำระเงิน' : 'ยังไม่มีคำสั่งซื้อในหมวดนี้'}</strong>
                <span>อัปโหลดไฟล์ 3D เพื่อดูราคาจากร้านใกล้คุณ</span>
                <Link className="btn btn-primary" to="/quote">ประเมินราคาไฟล์ใหม่</Link>
              </div>
            )}
        </div>
      </main>
    </div>
  );
}
