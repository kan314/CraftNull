/**
 * @file src/pages/Dashboard.jsx
 * @description หลังบ้านร้าน /dashboard (ฝั่งผู้ขาย) — แยกข้อมูลตามร้าน และแสดงตามแพ็กเกจที่ร้านใช้อยู่
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN) (ร้านทดสอบ ADMIN-SANDBOX)
 * @dependencies src/lib/auth.jsx, src/lib/toast.jsx, src/lib/api.js, src/lib/shops.js, src/data/catalog.js, src/hooks/useOrderActions.js,
 *               src/components/dashboard/dash-shared.jsx, src/components/dashboard/DashSidebar.jsx, src/components/dashboard/OverviewTab.jsx,
 *               src/components/dashboard/OrderDialogs.jsx, src/components/dashboard/OpenShop.jsx, src/components/dashboard/QueueTable.jsx,
 *               src/components/dashboard/PrintersPanel.jsx, src/components/dashboard/PricingPanel.jsx, src/components/dashboard/WorksPanel.jsx,
 *               src/components/dashboard/TransferBox.jsx, src/components/dashboard/PlanPanel.jsx, src/components/dashboard/ShopSettingsPanels.jsx,
 *               src/pages/Inventory.jsx, src/components/inventory/AddSpoolDialog.jsx, src/components/ProductsPanel.jsx,
 *               src/components/PromoBits.jsx
 *               API: /api/seller/dashboard, /api/seller/wallet/topup
 *
 * ข้อมูลทั้งหมดมาจาก GET /api/seller/dashboard (server/seller.js) ของ "ร้านที่ล็อกอินอยู่" ร้านเดียว:
 *   { shop, plan, orders, failures, wallet_tx, payments, ai, label_fee }
 *   - plan.features บอกว่าร้านนี้ใช้อะไรได้บ้าง (กติกาอยู่ที่ server/plans.js ตรงกับหน้า /sell)
 *     ฟีเจอร์ที่ยังไม่ถึงแพ็กเกจ → แสดงการ์ด "ล็อก" พร้อมปุ่มอัปเกรด (เซิร์ฟเวอร์ก็ตรวจซ้ำอีกชั้น)
 *   - shop.printers   = JSON รายการเครื่องพิมพ์ + คิวงานของแต่ละเครื่อง (แต่ละร้านมีไม่เท่ากัน)
 *   - materials[].details = JSON รายละเอียดเส้น (ยี่ห้อ อุณหภูมิ ม้วนที่เติม)
 *
 * เมนู:
 *   ภาพรวม       ตัวเลขเดือนนี้ + AI สรุป (Pro Studio ผ่านบริการ AI) + งานรอเริ่ม
 *   คิวงาน       เริ่มพิมพ์ (เลือกเครื่อง) / ส่งของ / บันทึกงานเสีย / เอกสาร (Pro Studio)
 *   เครื่องพิมพ์   เพิ่ม/ลบเครื่อง ใส่เส้น ย้ายงานระหว่างคิว
 *   สต็อกเส้น     เพิ่มม้วน แก้ยอดคงเหลือ (Free ต้องตัดสต็อกเอง, Starter+ ตัดอัตโนมัติ)
 *   ตั้งค่าราคา    รุ่นเครื่อง + ต้นทุน (Free: ค่าไฟ+ระดับกำไร / Starter+: ทุกช่อง) ไม่ต่ำกว่าราคากลางของ Admin
 *   การจัดส่ง     กระเป๋าค่าส่ง + ใบปะหน้า (Starter+) เติมเงินด้วย QR พร้อมเพย์
 *   งานออกแบบ     เปิดรับงานออกแบบ / สแกน 3D (Beta) → server/designers.js
 *   แพ็กเกจ       ซื้อ/ต่ออายุ ด้วย QR พร้อมเพย์ (ตรวจสลิปแบบเดียวกับลูกค้า)
 *   ตั้งค่า        ที่ตั้งร้าน / ข้อมูลออกเอกสาร (Pro) / โดเมนของร้าน (Pro)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { api } from '../lib/api.js';
import { reloadShops } from '../lib/shops.js';
import { fmtTHB } from '../data/catalog.js';
import { useOrderActions } from '../hooks/useOrderActions.js';
import { Locked, NAV, thDate, thTime, TITLE, toRow } from '../components/dashboard/dash-shared.jsx';
import DashSidebar from '../components/dashboard/DashSidebar.jsx';
import OverviewTab from '../components/dashboard/OverviewTab.jsx';
import OrderDialogs from '../components/dashboard/OrderDialogs.jsx';
import { OpenShop } from '../components/dashboard/OpenShop.jsx';
import { QueueTable } from '../components/dashboard/QueueTable.jsx';
import { PrintersPanel } from '../components/dashboard/PrintersPanel.jsx';
import { PricingPanel } from '../components/dashboard/PricingPanel.jsx';
import { WorksPanel } from '../components/dashboard/WorksPanel.jsx';
import { TransferBox } from '../components/dashboard/TransferBox.jsx';
import { PayDialog, PlanPanel } from '../components/dashboard/PlanPanel.jsx';
import BoostPanel from '../components/dashboard/BoostPanel.jsx';
import { DeliveryPanel, DocsPanel, LocationPanel } from '../components/dashboard/ShopSettingsPanels.jsx';
import { HandlingPanel } from '../components/dashboard/HandlingPanel.jsx';
import { SpoolGrid } from './Inventory.jsx';
import { AddSpoolDialog } from '../components/inventory/AddSpoolDialog.jsx';
import ProductsPanel from '../components/ProductsPanel.jsx';
import { PlanCheckout, PromotionsPanel } from '../components/PromoBits.jsx';
import { DesignerPanel, DesignerSolo } from '../components/dashboard/DesignerPanel.jsx';
import CollabTab from '../components/dashboard/CollabTab.jsx';
import { ENABLE_DESIGNER_BETA } from '../lib/feature-flags.js';
import '../components/admin.css';
import './dashboard.css';

/* ด่านหน้า: ตรวจว่าล็อกอินแล้วหรือยัง และมีร้านหรือยัง ก่อนแสดงหลังบ้าน */
export default function Dashboard() {
  const { user, ready, refresh } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const designer = useSearchParams()[0].get('tab') === 'designer' && ENABLE_DESIGNER_BETA;
  const load = useCallback(() => api('/api/seller/dashboard').then(setData).catch(err => toast(err.message)), [toast]);
  useEffect(() => { document.title = 'หลังบ้านร้าน — CraftNull'; }, []);
  useEffect(() => { if (ready && user) load(); }, [ready, user, load]);

  if (ready && !user) return <Navigate to={`/login?next=/dashboard${designer ? '/designer' : ''}`} replace />;
  if (!data) return <div className="pg-dashboard"><main className="wrap dash-open"><p className="muted">กำลังโหลดหลังบ้าน…</p></main></div>;
  if (!data.shop && designer) return <DesignerSolo />;   // รับงานออกแบบได้โดยไม่ต้องเปิดร้าน
  if (!data.shop) return <OpenShop onOpened={d => { setData(d); refresh(); reloadShops(); }} />;
  return <ShopDashboard data={data} setData={setData} reload={load} />;
}

/* หลังบ้านจริง (มีร้านแล้ว) */
function ShopDashboard({ data, setData, reload }) {
  const SHOP = data.shop, PLAN = data.plan, can = PLAN.features;
  const queue = data.orders.map(toRow);
  const toast = useToast();
  const [pay, setPay] = useState(null);            // รายการที่กำลังจ่ายด้วย QR
  const roll = useRef(null);
  const oa = useOrderActions({ can, labelFee: data.label_fee, reload, setData }), { busy, act } = oa;
  const [params] = useSearchParams();
  const [mini, setMini] = useState(() => localStorage.getItem('cn_side') === 'mini');
  const toggleMini = () => setMini(m => { localStorage.setItem('cn_side', m ? 'full' : 'mini'); return !m; });
  // /dashboard/billing/checkout?plan=pro_studio = หน้าสรุปยอดซื้อแพ็กเกจ (อยู่ใต้เมนู "แพ็กเกจ")
  const { pathname } = useLocation(), navigate = useNavigate();
  const checkoutPlan = pathname.startsWith('/dashboard/billing/checkout') ? params.get('plan') : null;
  const tab = checkoutPlan ? 'plan' : params.get('tab') === 'collab' || NAV.some(n => n[0] === params.get('tab')) ? params.get('tab') : 'overview';
  const go = key => { navigate(key === 'overview' ? '/dashboard' : `/dashboard?tab=${key}`); window.scrollTo(0, 0); };
  const heading = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    const nav = document.querySelector('.pg-dashboard .side nav'), on = nav?.querySelector('[aria-current="page"]');
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
    if (first.current) { first.current = false; return; }
    heading.current?.focus({ preventScroll: true });
  }, [tab]);

  // ซื้อแพ็กเกจ / เติมกระเป๋า → ได้รายการชำระเงิน → เปิดหน้าต่าง QR
  const startPay = async (path, body) => {
    try { setPay((await api(path, { body })).payment); } catch (err) { toast(err.message); }
  };

  const exportCsv = () => {
    const csv = 'order_id,file,material,color,grams,qty,total_thb,status,printer\n' + queue.filter(o => !o.test).map(o => [o.id, `"${String(o.file).replace(/"/g, '""')}"`, o.type, o.color, o.g, o.qty, o.total, o.status, o.printer?.name || ''].join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `craftnull-${SHOP.shop_code}-orders.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const waiting = queue.filter(o => o.status === 'escrow_held').length;
  const expSoon = PLAN.expires_at && (new Date(PLAN.expires_at) - Date.now()) / 864e5 <= 5;
  const pendingPay = data.payments.find(p => p.status === 'pending');
  const dropPay = useCallback(code => setData(d => ({ ...d, payments: d.payments.filter(p => p.code !== code) })), [setData]);
  // [RULE] รายการรอชำระครบ 30 นาที = หมดอายุ → ซ่อนแบนเนอร์เองแม้เปิดหน้าค้างไว้
  useEffect(() => {
    if (!pendingPay) return;
    const t = setTimeout(() => dropPay(pendingPay.code), pendingPay.open_ms);
    return () => clearTimeout(t);
  }, [pendingPay, dropPay]);
  // [PROCESS] ยกเลิกรายการรอชำระ → สถานะ cancelled + ซ่อนแบนเนอร์ทันที
  const cancelPay = async p => {
    try { await api(`/api/seller/payments/${p.code}/cancel`, { body: {} }); dropPay(p.code); toast('ยกเลิกรายการแล้ว ถ้าโอนเงินไปแล้ว ติดต่อแอดมินพร้อมสลิป'); }
    catch (err) { toast(err.message); reload(); }
  };
  const xfers = data.transfers || [], xPending = xfers.filter(r => r.status === 'PENDING').length;   // คำขอให้ร้านอื่นพิมพ์ผลงานของเรา

  return (
    <div className="pg-dashboard">
      <div className={`app${mini ? ' is-mini' : ''}`}>
        <DashSidebar shop={SHOP} plan={PLAN} can={can} tab={tab} go={go} mini={mini} toggleMini={toggleMini} waiting={waiting} xPending={xPending} />

        <main className="main">
          <div className="top">
            <h1 ref={heading} tabIndex={-1}>{tab === 'overview' ? `สวัสดี ${SHOP.shop_name}` : TITLE[tab]}</h1>
            <div className="top-acts">
              {tab === 'queue' && <button className="btn btn-secondary" onClick={exportCsv}>Export Excel/CSV</button>}
              {tab === 'inventory' && <button className="btn btn-secondary" onClick={() => roll.current.showModal()}>เพิ่มม้วนใหม่</button>}
              {(tab === 'overview' || tab === 'pricing') && <Link className="btn btn-primary" to={`/quote?shop=${SHOP.shop_code}`}>ทดลองประเมินราคาหน้าร้าน</Link>}
            </div>
          </div>

          {(PLAN.expired || expSoon || pendingPay) && tab !== 'plan' && (
            <div className="card notice">
              <span>{pendingPay ? `มีรายการรอชำระ: ${pendingPay.label} ${fmtTHB(pendingPay.amount)}`
                : PLAN.expired ? 'แพ็กเกจที่ซื้อไว้หมดอายุแล้ว ร้านกลับมาใช้ Free (ตัดสต็อกเอง ตั้งราคาเองไม่ได้)'
                : `แพ็กเกจ ${PLAN.label} จะหมดอายุ ${thDate(PLAN.expires_at)}`}</span>
              <div className="notice-acts">
                {pendingPay && <button type="button" className="btn btn-secondary btn-sm" onClick={() => cancelPay(pendingPay)}>ยกเลิก</button>}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => pendingPay ? setPay(pendingPay) : go('plan')}>{pendingPay ? 'จ่ายเลย' : 'ต่ออายุ'}</button>
              </div>
            </div>
          )}

          {tab === 'overview' && <>
            <OverviewTab data={data} setData={setData} queue={queue} waiting={waiting} xfers={xfers} can={can} go={go} act={act} busy={busy} />
          </>}

          {tab === 'queue' && <>
            {!can.documents && queue.length > 0 && <Locked feature="documents" go={go}>ออกใบเสนอราคา ใบวางบิล และใบกำกับภาษีจากแต่ละออเดอร์ได้ทันที</Locked>}
            {queue.length ? <QueueTable rows={queue} act={act} busy={busy} can={can} vat={SHOP.vat_ok} />
              : <div className="card empty">ยังไม่มีคำสั่งซื้อ เมื่อลูกค้าชำระเงินแล้ว งานจะขึ้นที่นี่ทันที</div>}
          </>}

          {tab === 'printers' && <PrintersPanel shop={SHOP} orders={queue} setData={setData} />}

          {tab === 'shipping' && <>
            {can.ship_labels ? <>
              <div className="card wallet">
                <div><div className="l">กระเป๋าค่าส่ง</div><div className="v">{fmtTHB(SHOP.wallet)}</div><div className="s">หัก {fmtTHB(data.label_fee)} ต่อใบปะหน้า</div></div>
                <div className="topup">{[100, 200, 500].map(a => <button key={a} type="button" className="btn btn-secondary btn-sm" onClick={() => startPay('/api/seller/wallet/topup', { amount: a })}>เติม {fmtTHB(a)}</button>)}</div>
              </div>
              {!!data.wallet_tx.length && <div className="card tbl-wrap"><table className="q ledger">
                <thead><tr><th>เวลา</th><th>รายการ</th><th>จำนวน</th></tr></thead>
                <tbody>{data.wallet_tx.map((t, i) => <tr key={i}><td>{thTime(t.created_at)}</td><td>{t.note || t.kind}</td><td className={`mono ${t.amount < 0 ? 'neg' : 'pos'}`}>{t.amount > 0 ? '+' : ''}{t.amount.toFixed(2)}</td></tr>)}</tbody>
              </table></div>}
            </> : <Locked feature="ship_labels" go={go}>ออกใบปะหน้าพัสดุเรทส่ง หักค่าส่งจากกระเป๋าอัตโนมัติ ร้าน Free ส่งเองแล้วกรอกเลขพัสดุได้ตามปกติ</Locked>}
            {queue.some(o => o.status === 'printing_paid_50' || o.status === 'shipped')
              ? <QueueTable rows={queue.filter(o => o.status === 'printing_paid_50' || o.status === 'shipped')} act={act} busy={busy} can={can} vat={SHOP.vat_ok} />
              : <div className="card empty">ยังไม่มีงานที่พร้อมส่ง กดเริ่มพิมพ์งานในคิวก่อน แล้วงานจะมาอยู่ที่นี่</div>}
          </>}

          {tab === 'inventory' && <>
            {!can.auto_stock && <div className="card notice"><span>แพ็กเกจ Free ไม่ตัดสต็อกอัตโนมัติเมื่อเริ่มพิมพ์ กด "แก้ยอด" หลังชั่งม้วนจริง หรืออัปเกรดเป็น Starter</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => go('plan')}>ดูแพ็กเกจ</button></div>}
            {!SHOP.materials.length && <div className="card empty">ยังไม่มีเส้นพลาสติกในสต็อก กด "เพิ่มม้วนใหม่" เพื่อเริ่มรับงาน (ลูกค้าจะเห็นราคาร้านคุณเมื่อมีสีที่พร้อมพิมพ์)</div>}
            <SpoolGrid shop={SHOP} setData={setData} />
          </>}

          {tab === 'pricing' && <div className="narrow"><PricingPanel shop={SHOP} can={can} setData={setData} go={go} /></div>}
          {tab === 'designer' && <div className="narrow"><DesignerPanel /></div>}
          {tab === 'collab' && <CollabTab />}
          {tab === 'products' && <ProductsPanel shopCode={SHOP.shop_code} />}
          {tab === 'works' && <div style={{ display: 'grid', gap: 18 }}><TransferBox list={xfers} setData={setData} /><WorksPanel /></div>}
          {tab === 'plan' && (checkoutPlan
            ? <PlanCheckout key={checkoutPlan} planKey={checkoutPlan} onBack={() => go('plan')} onPay={setPay}
                onActivated={async () => { await reload(); reloadShops(); go('plan'); }} />
            : <PlanPanel plan={PLAN} payments={data.payments} buy={p => { navigate(`/dashboard/billing/checkout?plan=${p}`); window.scrollTo(0, 0); }} resume={setPay} cancel={cancelPay} />)}
          {tab === 'promotions' && <div style={{ display: 'grid', gap: 18 }}><BoostPanel onPay={setPay} refreshKey={data} /><PromotionsPanel go={go} /></div>}
          {tab === 'settings' && <div className="narrow" style={{ display: 'grid', gap: 18 }}><LocationPanel shop={SHOP} onSaved={setData} /><HandlingPanel key={`${SHOP.order_handling_hours}-${SHOP.daily_cutoff_hour}-${(SHOP.working_days || []).join()}`} shop={SHOP} onSaved={setData} /><DeliveryPanel key={`${SHOP.allow_courier_delivery}${SHOP.allow_dropoff_pickup}${SHOP.dropoff_fee_thb}${SHOP.dropoff_instructions}`} shop={SHOP} onSaved={setData} /><DocsPanel shop={SHOP} can={can} setData={setData} go={go} /></div>}
        </main>
      </div>

      <PayDialog pay={pay} onClose={() => { setPay(null); reload(); }} onPaid={async () => { await reload(); reloadShops(); if (checkoutPlan) go('plan'); }} />

      <OrderDialogs oa={oa} shop={SHOP} can={can} labelFee={data.label_fee} reload={reload} />

      {/* แก้ยอดคงเหลือ */}

      {/* เพิ่มม้วนใหม่ (src/pages/Inventory.jsx) */}
      <AddSpoolDialog dlgRef={roll} shop={SHOP} setData={setData} />
    </div>
  );
}
