/**
 * @file src/pages/AdminQcAppeals.jsx
 * @description /admin/qc-appeals คำร้องโต้แย้งผล AI QC ของร้าน pro (SLA ตอบภายใน 3 ชม.) — อนุมัติ = ปลดล็อกการจัดส่ง
 * @access Private (SUPER_ADMIN — อนุมัติ/ปฏิเสธต้องยืนยัน Sudo PIN ทุกครั้ง)
 * @dependencies src/components/SudoPasswordModal.jsx, src/components/AiQcFailDetail.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: GET /api/admin/qc-appeals, POST /api/admin/qc-appeals/:id { decision, note }
 *
 * [PROCESS] ดึงรายการใหม่ทุก 30 วินาที (คำร้องใหม่ขึ้นเองโดยไม่ต้องกดรีเฟรช) + จำนวนค้างแสดงบนแท็บเบราว์เซอร์
 * [RULE] ยังไม่มีระบบแจ้งเตือน LINE — แอดมินต้องเปิดหน้านี้ค้างไว้ หรือดู log เซิร์ฟเวอร์ "[qc-appeal]"
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import { AppealCountdown } from '../components/AiQcFailDetail.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import '../components/admin.css';
import '../components/ai-qc.css';
import './admin-db.css';
import './admin-pricing.css';

const POLL_MS = 30_000;
const fmt = t => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

function AppealCard({ a, onDecide }) {
  const [note, setNote] = useState('');
  const d = a.diagnostics;
  return (
    <article className="card apr-card qa-card">
      <header className="qa-head">
        <b className="mono">{a.order_code}</b> • {a.shop_name} <span className="badge badge-mat">{a.shop_tier || 'pro'}</span>
        <span className="qa-due">{a.appeal_status === 'PENDING' ? <AppealCountdown deadline={a.appeal_deadline_at} now={a.now} />
          : <span className={`badge ${a.appeal_status === 'APPROVED' ? 'badge-qc-pass' : ''}`}>{a.appeal_status === 'APPROVED' ? 'อนุมัติแล้ว' : 'ปฏิเสธแล้ว'} • {fmt(a.appeal_decided_at)}</span>}</span>
      </header>
      <p className="qa-reason"><b>เหตุผลของร้าน:</b> {a.appeal_reason}</p>
      <p className="muted">ผล AI: {a.reason} {d && <>• ตรงตามแบบ <span className="mono">{d.structural_match_score ?? '—'}%</span> (เกณฑ์ {d.required_threshold ?? '—'}%) • ผิวงาน <span className="mono">{d.surface_integrity_score ?? '—'}%</span></>}</p>
      {d?.remediation_th?.length > 0 && <ul className="qa-list">{d.remediation_th.map(s => <li key={s}>{s}</li>)}</ul>}
      <div className="qa-photos">{a.photos.map(u => <a key={u} href={u} target="_blank" rel="noreferrer"><img loading="lazy" decoding="async" src={u} alt={`รูป QC ${a.order_code}`} /></a>)}</div>
      {a.appeal_status === 'PENDING' ? (
        <div className="qa-acts">
          <input type="text" maxLength={500} placeholder="หมายเหตุถึงร้าน (ปฏิเสธต้องใส่เหตุผล)" value={note} onChange={e => setNote(e.target.value)} aria-label={`หมายเหตุคำร้อง ${a.order_code}`} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDecide(a, 'REJECTED', note)}>ปฏิเสธ</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onDecide(a, 'APPROVED', note)}>อนุมัติ (ปลดล็อกจัดส่ง)</button>
        </div>
      ) : a.appeal_note && <p className="muted">หมายเหตุแอดมิน: {a.appeal_note}</p>}
    </article>
  );
}

export default function AdminQcAppeals() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const isAdmin = ready && user?.role === 'SUPER_ADMIN';
  const load = () => api('/api/admin/qc-appeals').then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message));

  useEffect(() => {
    if (!isAdmin) return undefined;
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [isAdmin]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const n = data?.pending.length || 0;
    document.title = `${n ? `(${n}) ` : ''}คำร้องโต้แย้งผล AI QC — CraftNull`;
  }, [data]);

  // [RULE] อนุมัติ/ปฏิเสธ = ใส่รหัสผู้ดูแลทุกครั้ง (เซิร์ฟเวอร์จด admin_audit_logs)
  const decide = (a, decision, note) => sudo.run(() => api(`/api/admin/qc-appeals/${a.id}`, { body: { decision, note } }),
    { title: `${decision === 'APPROVED' ? 'อนุมัติ' : 'ปฏิเสธ'}คำร้อง ${a.order_code}`, desc: decision === 'APPROVED' ? 'ร้านจะกดส่งของได้ทันที' : 'ร้านต้องพิมพ์/ตรวจใหม่', purpose: 'qc-appeal' })
    .then(out => { if (out) { setData(out); toast(decision === 'APPROVED' ? `อนุมัติ ${a.order_code} แล้ว ร้านส่งของได้` : `ปฏิเสธ ${a.order_code} แล้ว`); } },
      e => toast(e.message));

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!isAdmin) {
    return (
      <div className="pg-adb"><main className="adb-gate card">
        <h1>คำร้องโต้แย้งผล AI QC</h1>
        <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบก่อน'}</p>
        {!user && <Link className="btn btn-primary" to="/login?next=/admin/qc-appeals">เข้าสู่ระบบ</Link>}
      </main></div>
    );
  }
  return (
    <div className="pg-adb pg-apr">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>คำร้องโต้แย้งผล AI QC</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/database" className="apr-toplink">คอนโซลฐานข้อมูล</Link>
      </header>
      {err && <main className="adb-gate card"><p className="adb-alert">{err}</p></main>}
      {!data && !err && <main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main>}
      {data && (
        <main className="apr-main">
          <section className="apr-intro"><p>ร้านระดับ Pro ยื่นโต้แย้งผล AI ได้ ทีมงานต้องตอบภายใน 3 ชม. อนุมัติ = ร้านกดส่งของได้ทันที • หน้านี้อัปเดตเองทุก 30 วินาที</p></section>
          <h2>รอตรวจ ({data.pending.length})</h2>
          {data.pending.length ? data.pending.map(a => <AppealCard key={a.id} a={a} onDecide={decide} />) : <p className="muted">ไม่มีคำร้องค้าง</p>}
          <h2>ตัดสินแล้วล่าสุด</h2>
          {data.decided.length ? data.decided.map(a => <AppealCard key={a.id} a={a} onDecide={decide} />) : <p className="muted">ยังไม่มี</p>}
        </main>
      )}
      {sudo.modal}
    </div>
  );
}
