/**
 * @file src/pages/Profile.jsx
 * @description หน้าตั้งค่าโปรไฟล์ (/profile)
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx, src/components/AddressFields.jsx
 *               API: /api/profile, /api/profile/password
 *
 * โหลดจาก GET /api/profile แล้วบันทึกด้วย PATCH /api/profile → เขียนลงตาราง users ในฐานข้อมูลทันที
 * ที่อยู่จัดส่งแบบละเอียด (บ้านเลขที่ แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์) → ตาราง addresses
 * ไม่มีการเก็บค่าที่แก้ไว้ในเบราว์เซอร์ รีเฟรชหน้าแล้วค่าที่เห็นคือค่าจากฐานข้อมูลเสมอ
 * บัญชีอีเมล/เบอร์ (local) เปลี่ยนรหัสผ่านได้ที่กล่องล่าง (POST /api/profile/password)
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import AddressFields, { addressOf, sameAddress } from '../components/AddressFields.jsx';
import './checkout.css';
import './profile.css';

const PROVIDER = { local: 'อีเมล / เบอร์มือถือ', google: 'Google', line: 'LINE', facebook: 'Facebook (เลิกใช้แล้ว)', demo: 'บัญชีตัวอย่าง' };
const EMPTY = { name: '', email: '', phone: '' };
const formOf = p => ({ name: p.name, email: p.email, phone: p.phone, address: addressOf(p.address) });

export default function Profile() {
  const { user, ready, login } = useAuth();
  const toast = useToast();
  const [saved, setSaved] = useState(null);      // ค่าล่าสุดที่อยู่ในฐานข้อมูล
  const [form, setForm] = useState({ ...EMPTY, address: addressOf(null) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    if (!user) return;
    api('/api/profile')
      .then(p => { setSaved(p); setForm(formOf(p)); })
      .catch(e => setError(e.message));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (ready && !user) {
    return (
      <div className="pg-checkout">
        <main className="wrap co-gate">
          <section className="card blk">
            <h1>เข้าสู่ระบบเพื่อตั้งค่าโปรไฟล์</h1>
            <Link className="btn btn-primary btn-lg" to="/login?next=/profile">เข้าสู่ระบบ</Link>
          </section>
        </main>
      </div>
    );
  }

  const dirty = saved && (Object.keys(EMPTY).some(k => (form[k] || '') !== (saved[k] || '')) || !sameAddress(form.address, saved.address));
  const bind = k => ({ id: `pf-${k}`, value: form[k], onChange: e => setForm(f => ({ ...f, [k]: e.target.value })) });

  const save = async e => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const out = await api('/api/profile', { method: 'PATCH', body: form });
      setSaved(out.profile);
      setForm(formOf(out.profile));
      login(out.user);                     // ชื่อบนเมนูเปลี่ยนตามค่าที่บันทึกในฐานข้อมูล
      toast('บันทึกโปรไฟล์แล้ว');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changePw = async e => {
    e.preventDefault();
    setPwBusy(true); setPwError('');
    try {
      await api('/api/profile/password', { body: pw });
      setPw({ current: '', next: '' });
      toast('เปลี่ยนรหัสผ่านแล้ว');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwBusy(false);
    }
  };

  const lockEmail = saved?.login_with === 'email', lockPhone = saved?.login_with === 'phone';

  return (
    <div className="pg-checkout pg-profile">
      <main className="wrap pf">
        <h1>ตั้งค่าโปรไฟล์</h1>

        <section className="card blk">
          <h2>ข้อมูลส่วนตัว</h2>
          {!saved && !error && <p className="muted">กำลังโหลด…</p>}
          {saved && (
            <form className="form-grid" noValidate onSubmit={save}>
              <div className="field full">
                <label htmlFor="pf-name">ชื่อที่แสดง</label>
                <input className="input" autoComplete="name" maxLength={80} {...bind('name')} />
              </div>
              <div className="field">
                <label htmlFor="pf-email">อีเมล{lockEmail && <small> ใช้เข้าสู่ระบบ</small>}</label>
                <input className="input" type="email" autoComplete="email" maxLength={120} {...bind('email')} />
              </div>
              <div className="field">
                <label htmlFor="pf-phone">เบอร์มือถือ{lockPhone && <small> ใช้เข้าสู่ระบบ</small>}</label>
                <input className="input mono" inputMode="numeric" autoComplete="tel" placeholder="08xxxxxxxx" maxLength={12} {...bind('phone')} />
              </div>
              <div className="full pf-sub">
                <h3>ที่อยู่จัดส่งประจำ</h3>
                <span className="hint">ใช้เติมให้อัตโนมัติตอนชำระเงิน และใช้หาร้านใกล้บ้าน/คิดค่าส่งในหน้าประเมินราคา</span>
              </div>
              <AddressFields id="pf" value={form.address} onChange={address => setForm(f => ({ ...f, address }))} />
              {!saved.address && saved.ship_address && <p className="full hint">ที่อยู่เดิม (ข้อความ): {saved.ship_address} — กรอกแยกช่องด้านบนแล้วกดบันทึก</p>}
              {(lockEmail || lockPhone) && <p className="full hint">ถ้าแก้{lockEmail ? 'อีเมล' : 'เบอร์มือถือ'} ครั้งหน้าต้องเข้าสู่ระบบด้วยค่าใหม่</p>}
              {error && <p className="full pf-err" role="alert">{error}</p>}
              <div className="full pf-actions">
                <button className="btn btn-primary" disabled={!dirty || busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
                {dirty && !busy && <button type="button" className="btn btn-ghost" onClick={() => { setForm(formOf(saved)); setError(''); }}>ยกเลิกที่แก้</button>}
              </div>
            </form>
          )}
          {!saved && error && <p className="pf-err" role="alert">{error}</p>}
        </section>

        {saved && (
          <section className="card blk">
            <h2>การเข้าสู่ระบบ</h2>
            <dl className="kv">
              <dt>เข้าสู่ระบบด้วย</dt><dd>{PROVIDER[saved.provider] || saved.provider}</dd>
            </dl>
            {saved.provider === 'local' ? (
              <form className="form-grid pf-pw" noValidate onSubmit={changePw}>
                <div className="field">
                  <label htmlFor="pf-cur">รหัสผ่านปัจจุบัน</label>
                  <input id="pf-cur" className="input" type="password" autoComplete="current-password" value={pw.current} onChange={e => setPw(p => ({ ...p, current: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="pf-next">รหัสผ่านใหม่</label>
                  <input id="pf-next" className="input" type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={e => setPw(p => ({ ...p, next: e.target.value }))} />
                  <span className="hint">อย่างน้อย 8 ตัวอักษร</span>
                </div>
                {pwError && <p className="full pf-err" role="alert">{pwError}</p>}
                <div className="full"><button className="btn" disabled={!pw.current || pw.next.length < 8 || pwBusy}>{pwBusy ? 'กำลังเปลี่ยน…' : 'เปลี่ยนรหัสผ่าน'}</button></div>
              </form>
            ) : (
              <p className="muted">บัญชีนี้เข้าสู่ระบบผ่าน{PROVIDER[saved.provider] || 'บริการภายนอก'} จึงไม่มีรหัสผ่านให้เปลี่ยนที่นี่</p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
