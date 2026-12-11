/**
 * @file src/components/dashboard/DesignerPanel.jsx
 * @description งานออกแบบ / สแกน 3 มิติ (Beta) ในหลังบ้าน: สวิตช์เปิดรับงานกดครั้งเดียว + ฟอร์มตั้งค่าดีไซเนอร์ใบเดียว
 * @access Private (เจ้าของบัญชี — มีร้านหรือไม่มีร้านก็ได้)
 * @dependencies src/lib/api.js, src/lib/toast.jsx, src/lib/designers.js, src/lib/thai.js, src/components/Chrome.jsx
 *               API: GET/PUT /api/designers/me, POST /api/designers/me/toggle
 *
 *   DesignerSwitch  การ์ดสวิตช์ (แท็บภาพรวม และก่อนสร้างโปรไฟล์ครั้งแรก)
 *   DesignerPanel   แท็บ "งานออกแบบ / สแกน" (/dashboard/designer)
 *   DesignerSolo    หน้าเดียวกันสำหรับคนที่ไม่มีร้าน
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { CAPABILITIES, CHANNELS } from '../../lib/designers.js';
import { PROVINCES_TH } from '../../lib/thai.js';
import { Logo } from '../Chrome.jsx';
import '../designer/designer.css';

const NAMES = PROVINCES_TH.map(p => p.name).sort((a, b) => a.localeCompare(b, 'th'));

function useDesigner() {
  const [me, setMe] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    let on = true;
    api('/api/designers/me').then(d => on && setMe(d), e => on && setErr(e.message));
    return () => { on = false; };
  }, []);
  return { me, setMe, err };
}

/* การ์ดสวิตช์ — [PROCESS] เปิด = เซิร์ฟเวอร์สร้างโปรไฟล์จากชื่อร้าน จังหวัด และรหัสร้านให้เอง */
function SwitchCard({ me, setMe, go }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const on = Boolean(me.profile?.accepting);
  const flip = async () => {
    setBusy(true);
    try {
      setMe(await api('/api/designers/me/toggle', { body: { on: !on } }));
      toast(on ? 'พักรับงานออกแบบแล้ว' : 'เปิดรับงานออกแบบแล้ว ร้านของคุณขึ้นในหน้าดีไซเนอร์');
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="card dz-switch">
      <div><strong id="dz-sw">เปิดรับงานออกแบบ / สแกน 3D เพิ่มจากโปรไฟล์ร้านเดิม</strong>
        <p>{on ? <>รับอยู่: {me.profile.capabilities.map(c => CAPABILITIES[c]).filter(Boolean).join(', ')}{go && <> <button type="button" className="link-btn" onClick={() => go('designer')}>แก้ไข</button></>}</>
          : 'ใช้ชื่อร้านและจังหวัดเดิม ไม่ต้องกรอกใหม่'}</p></div>
      <button type="button" role="switch" aria-checked={on} aria-labelledby="dz-sw" className="dz-tog" disabled={busy} onClick={flip}><i /></button>
    </section>
  );
}

/** การ์ดในแท็บภาพรวม — [RULE] แสดงเฉพาะบัญชีที่มีร้านจริง โหลดไม่สำเร็จ = ไม่แสดง ไม่กวนหน้าภาพรวม */
export function DesignerSwitch({ go }) {
  const { me, setMe } = useDesigner();
  return me?.shop ? <SwitchCard me={me} setMe={setMe} go={go} /> : null;
}

function SettingsForm({ me, setMe }) {
  const toast = useToast();
  const { profile: p, shop } = me;
  const [f, setF] = useState(() => ({
    accepting: p ? p.accepting : true, capabilities: p?.capabilities.filter(c => CAPABILITIES[c]) || [], display_name: p?.name || me.name || '', province: p?.province || '',
    line: p?.contacts.line || '', fastwork: p?.contacts.fastwork || '' }));
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const put = (k, v) => setF(x => ({ ...x, [k]: v }));
  const flip = c => put('capabilities', f.capabilities.includes(c) ? f.capabilities.filter(x => x !== c) : [...f.capabilities, c]);

  const save = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const d = await api('/api/designers/me', { method: 'PUT', body: f });
      setMe(d);
      // LINE ID ถูกแปลงเป็นลิงก์ → แสดงค่าที่บันทึกจริง
      setF(x => ({ ...x, line: d.profile.contacts.line || '', fastwork: d.profile.contacts.fastwork || '' }));
      toast('บันทึกข้อมูลดีไซเนอร์แล้ว');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <form className="card panel dz-form" onSubmit={save}>
      <div className="dz-opts" role="group" aria-label="สถานะรับงาน">
        <button type="button" className="pill" aria-pressed={f.accepting} onClick={() => put('accepting', true)}>เปิดรับงาน (ว่าง)</button>
        <button type="button" className="pill" aria-pressed={!f.accepting} onClick={() => put('accepting', false)}>พักรับงานชั่วคราว</button>
      </div>
      {/* [RULE] มีร้าน = ชื่อและจังหวัดมาจากร้าน ไม่ต้องกรอก · ไม่มีร้าน = ต้องกรอกเอง */}
      {!shop && <>
        <div className="field"><label htmlFor="dz-name">ชื่อที่แสดง</label><input id="dz-name" className="input" required minLength={2} maxLength={60} value={f.display_name} onChange={e => put('display_name', e.target.value)} /></div>
        <div className="field"><label htmlFor="dz-prov">จังหวัด</label>
          <select id="dz-prov" className="input" required value={f.province} onChange={e => put('province', e.target.value)}><option value="">เลือกจังหวัด</option>{NAMES.map(n => <option key={n}>{n}</option>)}</select></div>
      </>}
      <fieldset><legend>งานที่รับ</legend>
        {Object.entries(CAPABILITIES).map(([k, label]) => (
          <label key={k} className="dz-check"><input type="checkbox" checked={f.capabilities.includes(k)} onChange={() => flip(k)} />{label}</label>))}
        {shop?.hidden && f.capabilities.includes('3D_SCANNING') && <p className="dz-note">ร้านคุณซ่อนที่ตั้งอยู่ ลูกค้าจึงไม่เห็นจังหวัด และไม่ได้ขึ้นก่อนในงานสแกนของจังหวัดเดียวกัน</p>}
      </fieldset>
      <fieldset><legend>ช่องทางติดต่อ</legend>
        {CHANNELS.map(c => (
          <div className="field" key={c.key}><label htmlFor={`dz-${c.key}`}>{c.field}</label>
            <input id={`dz-${c.key}`} className="input" maxLength={300} value={f[c.key]} placeholder={c.placeholder} onChange={e => put(c.key, e.target.value)} /></div>))}
        <p className="dz-note">เว้นว่างไว้ = ไม่แสดงปุ่มนั้น</p>
      </fieldset>
      {err && <p className="bf-err" role="alert">{err}</p>}
      <div><button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกข้อมูลดีไซเนอร์'}</button></div>
    </form>
  );
}

export function DesignerPanel() {
  const { me, setMe, err } = useDesigner();
  if (err) return <div className="card empty" role="alert">{err}</div>;
  if (!me) return <p className="muted">กำลังโหลด…</p>;
  // [RULE] มีร้านแต่ยังไม่เคยเปิด → เห็นแค่สวิตช์ · เปิดแล้ว → ฟอร์มมีปุ่มเปิด/พักในตัว ไม่แสดงสวิตช์ซ้ำ
  if (me.shop && !me.profile) return <SwitchCard me={me} setMe={setMe} />;
  return <SettingsForm key={me.profile?.id || 'new'} me={me} setMe={setMe} />;
}

/** /dashboard/designer ของคนที่ยังไม่มีร้าน */
export function DesignerSolo() {
  return (
    <div className="pg-dashboard"><main className="wrap dash-open">
      <div style={{ marginBottom: 24 }}><Logo /></div>
      <h1 style={{ fontSize: 24 }}>รับงานออกแบบ / สแกน 3D <i className="beta-pill">BETA</i></h1>
      <p className="muted" style={{ margin: '6px 0 18px' }}>ไม่ต้องเปิดร้านก็รับงานได้ มีเครื่องพิมพ์ด้วย? <Link to="/dashboard">เปิดร้านรับพิมพ์</Link></p>
      <DesignerPanel />
    </main></div>
  );
}
