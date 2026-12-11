/**
 * @file src/pages/AdminDisputes.jsx
 * @description /admin/disputes เรื่องที่ลูกค้ากด "แจ้งปัญหา" — แอดมินตัดสินปล่อยเงินงวดสองให้ร้าน หรือคืนเงินลูกค้า
 * @access Private (SUPER_ADMIN — ตัดสินต้องยืนยัน Sudo PIN ทุกครั้ง)
 * @dependencies src/components/SudoPasswordModal.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: GET /api/admin/disputes, POST /api/admin/disputes/:code { decision, note }
 *
 * [PROCESS] ดึงรายการใหม่ทุก 60 วินาที · จำนวนเรื่องค้างแสดงที่ชื่อแท็บ
 * [RULE] คืนเงิน = ระบบปิดคำสั่งซื้อเป็น "ยกเลิก" แต่ไม่ได้โอนเงินเอง — แอดมินต้องโอนคืนลูกค้าตามยอดที่แสดง
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import '../components/admin.css';
import '../components/ai-qc.css';
import './admin-db.css';
import './admin-pricing.css';

const POLL_MS = 60_000;
const fmt = t => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const thb = n => '฿' + Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const RES = { RELEASE: ['badge-qc-pass', 'ปล่อยเงินให้ร้านแล้ว'], REFUND: ['', 'คืนเงินลูกค้าแล้ว'] };

function DisputeCard({ d, onDecide }) {
  const [note, setNote] = useState('');
  const open = !d.resolution && d.status === 'shipped';
  const [cls, label] = RES[d.resolution] || ['', d.status === 'completed_paid_100' ? 'ลูกค้ายืนยันรับสินค้าเอง' : 'ปิดแล้ว'];
  return (
    <article className="card apr-card qa-card">
      <header className="qa-head">
        <b className="mono">{d.order_code}</b> • {d.shop_name} <span className="badge badge-mat">{d.shop_tier || 'amateur'}</span>
        <span className="qa-due">{open ? <span className="muted">แจ้งเมื่อ {fmt(d.opened_at)}</span>
          : <span className={`badge ${cls}`}>{label}{d.resolved_at ? ` • ${fmt(d.resolved_at)}` : ''}</span>}</span>
      </header>
      <p className="qa-reason"><b>ลูกค้า ({d.buyer_name}):</b> {d.reason}</p>
      <p className="muted">
        {d.file} • ส่ง {fmt(d.shipped_at)} {d.carrier && <>• {d.carrier} <span className="mono">{d.tracking}</span></>} • ผู้รับ {d.ship_name} <span className="mono">{d.ship_phone}</span>
      </p>
      <p className="muted">
        ลูกค้าจ่าย <span className="mono">{thb(d.total)}</span> • ร้านได้งวดแรกแล้ว <span className="mono">{thb(d.first)}</span> ({d.escrow_upfront_pct}%)
        {' '}• งวดสองที่พักไว้ <span className="mono">{thb(d.second)}</span> • คืนลูกค้าได้สูงสุด <span className="mono">{thb(d.refund)}</span>
      </p>
      {open ? (
        <div className="qa-acts">
          <input type="text" maxLength={500} placeholder="เหตุผลการตัดสิน (ลูกค้าและร้านจะเห็น)" value={note} onChange={e => setNote(e.target.value)} aria-label={`เหตุผลการตัดสิน ${d.order_code}`} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDecide(d, 'REFUND', note)}>คืนเงินลูกค้า {thb(d.refund)}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onDecide(d, 'RELEASE', note)}>ปล่อยเงินให้ร้าน {thb(d.second)}</button>
        </div>
      ) : d.note && <p className="muted">เหตุผล: {d.note}{d.resolved_by ? ` (${d.resolved_by})` : ''}</p>}
    </article>
  );
}

export default function AdminDisputes() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const isAdmin = ready && user?.role === 'SUPER_ADMIN';
  const load = () => api('/api/admin/disputes').then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message));

  useEffect(() => {
    if (!isAdmin) return undefined;
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [isAdmin]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const n = data?.open.length || 0;
    document.title = `${n ? `(${n}) ` : ''}เรื่องแจ้งปัญหาจากลูกค้า — CraftNull`;
  }, [data]);

  // [RULE] ตัดสิน = ใส่เหตุผล ≥ 5 ตัวอักษร + รหัสผู้ดูแลทุกครั้ง (เซิร์ฟเวอร์จด admin_audit_logs)
  const decide = (d, decision, note) => {
    if (note.trim().length < 5) { toast('ใส่เหตุผลการตัดสินก่อน (อย่างน้อย 5 ตัวอักษร)'); return; }
    const refund = decision === 'REFUND';
    sudo.run(() => api(`/api/admin/disputes/${encodeURIComponent(d.order_code)}`, { body: { decision, note } }),
      { title: `${refund ? 'คืนเงินลูกค้า' : 'ปล่อยเงินให้ร้าน'} ${d.order_code}`,
        desc: refund ? `ปิดคำสั่งซื้อเป็นยกเลิก แล้วโอนคืนลูกค้า ${thb(d.refund)} เอง (ระบบไม่โอนให้)` : `ยืนยันรับสินค้าแทนลูกค้า ร้านได้งวดสอง ${thb(d.second)}` })
      .then(out => { if (out) { setData(out); toast(refund ? `ปิด ${d.order_code} แล้ว อย่าลืมโอนคืน ${thb(out.refund)}` : `ปล่อยเงิน ${d.order_code} ให้ร้านแล้ว`); } },
        e => toast(e.message));
  };

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!isAdmin) {
    return (
      <div className="pg-adb"><main className="adb-gate card">
        <h1>เรื่องแจ้งปัญหาจากลูกค้า</h1>
        <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแล'}</p>
        {!user && <Link className="btn btn-primary" to="/login?next=/admin/disputes">เข้าสู่ระบบ</Link>}
      </main></div>
    );
  }
  return (
    <div className="pg-adb pg-apr">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>เรื่องแจ้งปัญหาจากลูกค้า</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/database" className="apr-toplink">คอนโซลฐานข้อมูล</Link>
      </header>
      {err && <main className="adb-gate card"><p className="adb-alert">{err}</p></main>}
      {!data && !err && <main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main>}
      {data && (
        <main className="apr-main">
          <section className="apr-intro"><p>ลูกค้าแจ้งปัญหาแล้ว ระบบหยุดยืนยันรับสินค้าอัตโนมัติ เงินงวดสองค้างอยู่จนกว่าทีมงานจะตัดสิน คืนเงิน = ปิดคำสั่งซื้อในระบบ แล้วแอดมินโอนคืนเองตามยอดที่แสดง</p></section>
          <h2>รอตัดสิน ({data.open.length})</h2>
          {data.open.length ? data.open.map(d => <DisputeCard key={d.order_code} d={d} onDecide={decide} />) : <p className="muted">ไม่มีเรื่องค้าง</p>}
          <h2>ปิดแล้วล่าสุด</h2>
          {data.resolved.length ? data.resolved.map(d => <DisputeCard key={d.order_code} d={d} onDecide={decide} />) : <p className="muted">ยังไม่มี</p>}
        </main>
      )}
      {sudo.modal}
    </div>
  );
}
