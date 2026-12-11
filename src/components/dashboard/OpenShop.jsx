/**
 * @file src/components/dashboard/OpenShop.jsx
 * @description ฟอร์มเปิดร้าน สำหรับบัญชีที่ล็อกอินแล้วแต่ยังไม่มีร้าน
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/components/Consent.jsx, src/lib/toast.jsx, src/components/dashboard/dash-shared.jsx, src/lib/api.js, src/components/Chrome.jsx
 *               API: /api/seller/shop
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { PROVINCES } from './dash-shared.jsx';
import { api } from '../../lib/api.js';
import { Logo } from '../Chrome.jsx';
import Consent from '../Consent.jsx';
import { LEGAL_CONFIG } from '../../lib/legal-config.js';

/* ฟอร์มเปิดร้าน: สำหรับบัญชีที่ยังไม่มีร้าน */
export function OpenShop({ onOpened }) {
  const toast = useToast();
  const [f, setF] = useState({ shop_name: '', province: PROVINCES[0] });
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false), [agreeErr, setAgreeErr] = useState(false);   // [RULE] Clickwrap ก่อนเปิดร้าน
  const submit = async e => {
    e.preventDefault();
    if (!agree) { setAgreeErr(true); return; }
    setBusy(true);
    try { onOpened(await api('/api/seller/shop', { body: { ...f, terms_version: LEGAL_CONFIG.version } })); toast('เปิดร้านแล้ว เพิ่มเส้นพลาสติกในสต็อกเพื่อเริ่มรับงาน'); }
    catch (err) { toast(err.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="pg-dashboard">
      <main className="wrap dash-open">
        <div style={{ marginBottom: 24 }}><Logo /></div>
        <form className="card panel" onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
          <h1 style={{ fontSize: 24 }}>เปิดร้านรับพิมพ์ 3D</h1>
          <p className="muted">เริ่มที่แพ็กเกจ Free ไม่มีค่าธรรมเนียมรายเดือน อัปเกรดได้ทีหลังในเมนู "แพ็กเกจ"</p>
          <div className="field"><label htmlFor="sn">ชื่อร้าน</label><input className="input" id="sn" required minLength={2} maxLength={60} value={f.shop_name} onChange={e => setF({ ...f, shop_name: e.target.value })} /></div>
          <div className="field"><label htmlFor="pv">จังหวัด</label>
            <select className="input" id="pv" value={f.province} onChange={e => setF({ ...f, province: e.target.value })}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select>
          </div>
          <Consent id="sh-agree" kind="seller" checked={agree} error={agreeErr} onChange={v => { setAgree(v); setAgreeErr(false); }} />
          <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'กำลังเปิดร้าน…' : 'เปิดร้าน'}</button>
        </form>
      </main>
    </div>
  );
}
