/**
 * @file src/pages/AdminClients.jsx
 * @description /admin/clients ตรวจลูกค้า / บริษัทที่ร้านระบุในผลงาน และผูกลูกค้าให้ผลงานเองได้
 * @access Private (SUPER_ADMIN — ทุกการบันทึกต้องยืนยัน Sudo PIN)
 * @dependencies src/components/SudoPasswordModal.jsx, src/components/ClientPicker.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: GET /api/admin/clients?q=, POST /api/admin/clients/:id (server/clients.js)
 *
 * [RULE] ตรวจผ่าน = โชว์ชื่อ/โลโก้ต่อสาธารณะ · ติ๊ก "ลูกค้าองค์กร" = ขึ้นป้ายและตัวกรองใน /explore
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import ClientPicker, { toForm } from '../components/ClientPicker.jsx';
import { ClientLogo } from '../components/ClientCard.jsx';
import { CLIENT_STATUS } from '../components/dashboard/WorkClient.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import '../components/admin.css';
import './admin-db.css';
import './admin-pricing.css';

function ClientRow({ w, act }) {
  const c = w.client;
  const [form, setForm] = useState(null), [featured, setFeatured] = useState(c?.featured ?? false);
  const [cls, label] = CLIENT_STATUS[c?.status] || ['', 'ยังไม่ระบุลูกค้า'];
  const send = body => act(w, body).then(done => done && setForm(null));
  return (
    <article className="card apr-card ac-card">
      <div className="ac-row"><b>{w.title}</b><span className="muted">{w.shop_name} <span className="mono">#{w.showcase_id}</span></span><span className={`badge ${cls}`}>{label}</span></div>
      {c && !form && (
        <div className="ac-row">
          <ClientLogo client={c} /><b>{c.name}</b>
          {c.shop_code && <Link to={`/shop/${c.shop_code}`} className="mono">{c.shop_code}</Link>}
          {c.industry && <span className="muted">{c.industry}</span>}
          {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer nofollow">{c.website}</a>}
          {c.bio && <span className="muted">{c.bio}</span>}
        </div>
      )}
      {form && <ClientPicker value={form} onChange={setForm} searchUrl="/api/admin/clients/search" />}
      {(c || form) && <label className="works-chk"><input type="checkbox" checked={featured} onChange={e => setFeatured(e.target.checked)} /><span>ลูกค้าองค์กร (ขึ้นป้ายและตัวกรอง "ผลงานลูกค้าองค์กร")</span></label>}
      <div className="ac-row">
        {form ? <>
          <button type="button" className="btn btn-sm btn-primary" disabled={!form.permission || form.company_name.trim().length < 2} onClick={() => send({ action: 'save', featured, ...form })}>บันทึกและโชว์</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm(null)}>ยกเลิก</button>
        </> : <>
          {c && <button type="button" className="btn btn-sm btn-primary" onClick={() => send({ action: 'verify', featured, seen: c })}>{c.status === 'VERIFIED' ? 'บันทึกป้าย' : 'ตรวจผ่าน โชว์ได้'}</button>}
          {c && c.status !== 'REJECTED' && <button type="button" className="btn btn-sm btn-secondary" onClick={() => send({ action: 'reject' })}>ไม่ผ่าน</button>}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm(toForm(c))}>{c ? 'แก้ข้อมูล' : 'ระบุลูกค้า'}</button>
          {c && <button type="button" className="btn btn-sm btn-ghost" onClick={() => send({ action: 'clear' })}>ล้าง</button>}
        </>}
      </div>
    </article>
  );
}

export default function AdminClients() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [rows, setRows] = useState(null), [q, setQ] = useState(''), [err, setErr] = useState('');
  const isAdmin = ready && user?.role === 'SUPER_ADMIN';
  const load = useCallback(() => api(`/api/admin/clients?q=${encodeURIComponent(q.trim())}`).then(d => { setRows(d); setErr(''); }).catch(e => setErr(e.message)), [q]);
  useEffect(() => {
    if (!isAdmin) return undefined;
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [isAdmin, load]);

  const act = (w, body) => sudo.run(() => api(`/api/admin/clients/${w.showcase_id}`, { body }),
    { title: 'ยืนยันข้อมูลลูกค้า', purpose: 'db_write', desc: `ผลงาน ${w.title} ของ ${w.shop_name} — จดลง admin_audit_logs` })
    .then(out => { if (!out) return false; toast('บันทึกแล้ว'); load(); return true; }, e => { toast(e.message); load(); return false; });

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!isAdmin) {
    return (
      <div className="pg-adb"><main className="adb-gate card">
        <h1>ลูกค้าองค์กรในผลงาน</h1>
        <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแล'}</p>
        {!user && <Link className="btn btn-primary" to="/login?next=/admin/clients">เข้าสู่ระบบ</Link>}
      </main></div>
    );
  }
  return (
    <div className="pg-adb pg-apr">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>ลูกค้าองค์กรในผลงาน</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/database" className="apr-toplink">คอนโซลฐานข้อมูล</Link>
      </header>
      <main className="apr-main">
        <section className="apr-intro"><p>ร้านระบุลูกค้าแล้ว ชื่อยังไม่โชว์จนกว่าจะตรวจผ่าน ค้นหาชื่อผลงานเพื่อผูกลูกค้าให้เองได้</p></section>
        <div className="ac-search"><input className="input" type="search" aria-label="ค้นหาผลงาน ร้าน หรือบริษัท" placeholder="ค้นหาผลงาน ร้าน หรือบริษัท" value={q} onChange={e => setQ(e.target.value)} /></div>
        {err && <p className="adb-alert">{err}</p>}
        {!rows ? !err && <p className="muted">กำลังโหลด…</p> : rows.length ? rows.map(w => <ClientRow key={`${w.showcase_id}-${w.client?.status}-${w.client?.featured}`} w={w} act={act} />)
          : <p className="muted">{q.trim() ? 'ไม่พบผลงานที่ตรงกับคำค้น' : 'ยังไม่มีร้านระบุลูกค้า'}</p>}
      </main>
      {sudo.modal}
    </div>
  );
}
