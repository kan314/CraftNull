/**
 * @file src/pages/Login.jsx
 * @description หน้าเข้าสู่ระบบ /login — มี 3 ทางเข้า
 * @access Public
 * @dependencies src/components/Icons.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: /api/auth/providers, /api/auth, /api/auth/demo, /api/auth/register, /api/auth/login
 *
 *   1. Google / Facebook  → พาไปหน้าของเขา แล้วเซิร์ฟเวอร์รับกลับมา (server/auth.js)
 *   2. อีเมลหรือเบอร์ + รหัสผ่าน → POST /api/auth/login หรือ /register (server/accounts.js)
 *   3. บัญชีตัวอย่าง "ลูกค้า" หรือ "ร้านพิมพ์" → POST /api/auth/demo (ใช้ทดลองระบบ)
 * ทุกทางจบเหมือนกัน: เซิร์ฟเวอร์ฝากคุกกี้บัตรผ่าน → login(user) → พากลับหน้าที่มาจาก (?next=)
 */
import { useEffect, useRef, useState } from 'react';

import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldIcon } from '../components/Icons.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import './login.css';

const PROVIDER = { google: 'Google', facebook: 'Facebook' };
/* what went wrong on the way back from Google / Facebook (server/auth.js sends ?error=) */
const ERRORS = {
  cancelled: 'ยกเลิกการเข้าสู่ระบบแล้ว ลองใหม่ได้เลย',
  state: 'ลิงก์เข้าสู่ระบบหมดอายุ กดปุ่มอีกครั้ง',
  google_failed: 'เชื่อมต่อ Google ไม่สำเร็จ ลองใหม่อีกครั้ง',
  facebook_failed: 'เชื่อมต่อ Facebook ไม่สำเร็จ ลองใหม่อีกครั้ง',
  google_not_configured: 'ยังไม่ได้เปิดใช้การเข้าสู่ระบบด้วย Google (ผู้ดูแลระบบต้องใส่ GOOGLE_CLIENT_ID ในไฟล์ .env)',
  facebook_not_configured: 'ยังไม่ได้เปิดใช้การเข้าสู่ระบบด้วย Facebook (ผู้ดูแลระบบต้องใส่ FACEBOOK_APP_ID ในไฟล์ .env)',
};

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.81z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.92l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4.01-3.1z" />
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.28 6.62l4.01 3.1C6.23 6.88 8.88 4.77 12 4.77z" />
  </svg>
);
const FacebookMark = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#1877F2" />
    <path fill="#fff" d="M15.12 15.47 15.65 12h-3.32V9.75c0-.95.46-1.87 1.95-1.87h1.51V4.92s-1.37-.23-2.68-.23c-2.74 0-4.53 1.66-4.53 4.66V12H5.53v3.47h3.05V24a12.1 12.1 0 0 0 3.75 0v-8.53h2.79z" />
  </svg>
);
const isContact = v => /^\S+@\S+\.\S+$/.test(v.trim()) || /^0\d{9}$/.test(v.replace(/\D/g, ''));

export default function Login() {
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const navigate = useNavigate();
  const toast = useToast();
  const { user, ready: authReady, login } = useAuth();
  const [mode, setMode] = useState('in');   // 'in' | 'up'
  const [form, setForm] = useState({ name: '', contact: '', pw: '' });
  const [errors, setErrors] = useState({});
  const refs = { name: useRef(null), contact: useRef(null), pw: useRef(null) };
  const [ready, setReady] = useState(null);           // { google, facebook }: which have keys on the server
  const [notice, setNotice] = useState(ERRORS[params.get('error')] || '');
  const [busy, setBusy] = useState(false);            // กันกดซ้ำระหว่างรอเซิร์ฟเวอร์

  useEffect(() => {
    fetch('/api/auth/providers').then(r => (r.ok ? r.json() : null)).then(setReady).catch(() => setReady({}));
  }, []);

  const social = p => {
    if (ready && !ready[p]) { setNotice(ERRORS[`${p}_not_configured`]); return; }
    location.assign(`/api/auth/${p}/start?next=${encodeURIComponent(next)}`);   // full page: Google / Facebook take over
  };

  // ล็อกอินอยู่แล้ว (หรือเพิ่งล็อกอินสำเร็จ) → พาไปหน้าถัดไป
  const dest = useRef(null);
  useEffect(() => { if (authReady && user) navigate(dest.current || next, { replace: true }); }, [user, authReady]);

  // ส่งคำขอไปเซิร์ฟเวอร์ ถ้าสำเร็จจะได้ { user } กลับมา แล้ว useEffect ด้านบนจะพาไปหน้าถัดไปเอง
  const send = async (path, body) => {
    setBusy(true); setNotice('');
    try {
      const { user: u } = await api(path, { body });
      login(u);
      toast(`ยินดีต้อนรับ ${u.name}`);
    } catch (err) {
      setNotice(err.message);   // ข้อความภาษาไทยจากเซิร์ฟเวอร์ เช่น "รหัสผ่านไม่ถูกต้อง"
    } finally {
      setBusy(false);
    }
  };

  // ปุ่มบัญชีตัวอย่าง: ร้านพิมพ์จะไปหลังบ้านร้านเลย ลูกค้าไปหน้าที่มาจาก
  const demo = role => {
    if (role === 'seller' && next === '/') dest.current = '/dashboard';
    send('/api/auth/demo', { role });
  };

  const submit = e => {
    e.preventDefault();
    // ตรวจเบื้องต้นที่หน้าเว็บก่อน (เซิร์ฟเวอร์จะตรวจซ้ำอีกรอบเสมอ)
    const errs = {
      name: mode === 'up' && form.name.trim().length < 2,
      contact: !isContact(form.contact),
      pw: mode === 'up' ? form.pw.length < 8 : form.pw.length < 1,
    };
    setErrors(errs);
    const first = ['name', 'contact', 'pw'].find(k => errs[k]);
    if (first) { refs[first].current.focus(); return; }
    if (mode === 'up') send('/api/auth/register', { name: form.name.trim(), contact: form.contact.trim(), password: form.pw });
    else send('/api/auth/login', { contact: form.contact.trim(), password: form.pw });
  };

  const bind = k => ({ id: 'lg-' + k, ref: refs[k], value: form[k], onChange: e => setForm(f => ({ ...f, [k]: e.target.value })) });
  const field = (k, label, err, input, aside) => (
    <div className={`field${errors[k] ? ' has-error' : ''}`}>
      {aside ? <div className="lg-label-row"><label htmlFor={'lg-' + k}>{label}</label>{aside}</div> : <label htmlFor={'lg-' + k}>{label}</label>}
      {input}<span className="err">{err}</span>
    </div>
  );
  // ลืมรหัสผ่าน: ถ้าช่องแรกกรอกอีเมลไว้แล้ว ส่งต่อไปเติมให้ในหน้าถัดไป (ผ่าน state ไม่ใส่ใน URL)
  const typedEmail = /^\S+@\S+\.\S+$/.test(form.contact.trim()) ? form.contact.trim() : '';
  const forgot = mode === 'in' && <Link className="lg-forgot" to="/forgot-password" state={{ email: typedEmail }}>ลืมรหัสผ่าน?</Link>;

  return (
    <div className="pg-login">
      <main className="wrap lg">
        <section className="card lg-box">
          <h1 data-mod="ACCOUNT">{mode === 'in' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</h1>
          <p className="muted">{mode === 'in' ? 'ติดตามคำสั่งซื้อและเก็บไฟล์ที่เคยประเมินราคาไว้ในที่เดียว' : 'ใช้อีเมลหรือเบอร์โทร สมัครฟรี ไม่มีค่าธรรมเนียม'}</p>

          <div className="lg-tabs" role="tablist">
            <button role="tab" aria-selected={mode === 'in'} onClick={() => { setMode('in'); setErrors({}); }}>เข้าสู่ระบบ</button>
            <button role="tab" aria-selected={mode === 'up'} onClick={() => { setMode('up'); setErrors({}); }}>สมัครสมาชิก</button>
          </div>

          {notice && <p className="lg-alert" role="alert">{notice}</p>}

          <div className="lg-social">
            {Object.entries(PROVIDER).map(([p, label]) => (
              <button key={p} type="button" className={`lg-sso lg-${p}`} onClick={() => social(p)}>
                {p === 'google' ? <GoogleMark /> : <FacebookMark />}
                <span>ดำเนินการต่อด้วย {label}</span>
              </button>
            ))}
          </div>
          <div className="lg-or"><span>หรือใช้อีเมล / เบอร์โทร</span></div>

          <form className="lg-form" noValidate onSubmit={submit}>
            {mode === 'up' && field('name', 'ชื่อที่แสดง', 'กรุณากรอกชื่อ', <input className="input" autoComplete="name" {...bind('name')} />)}
            {field('contact', 'อีเมลหรือเบอร์โทร', 'กรอกอีเมล หรือเบอร์โทร 10 หลัก', <input className="input" autoComplete="username" placeholder="you@email.com หรือ 08xxxxxxxx" {...bind('contact')} />)}
            {field('pw', 'รหัสผ่าน', mode === 'up' ? 'รหัสผ่านอย่างน้อย 8 ตัวอักษร' : 'กรุณากรอกรหัสผ่าน', <input className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} {...bind('pw')} />, forgot)}
            <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'กำลังตรวจสอบ…' : mode === 'in' ? 'เข้าสู่ระบบ' : 'สร้างบัญชี'}</button>
          </form>

          <div className="lg-or"><span>หรือลองใช้ด้วยบัญชีตัวอย่าง</span></div>
          <div className="lg-demos">
            <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => demo('buyer')}>ลองเป็นลูกค้า</button>
            <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => demo('seller')}>ลองเป็นร้านพิมพ์</button>
          </div>
          <p className="lg-note"><ShieldIcon width="16" height="16" />เราไม่เห็นรหัสผ่าน Google หรือ Facebook ของคุณ ได้รับเพียงชื่อ อีเมล และรูปโปรไฟล์</p>
        </section>
        <p className="lg-shop muted">เป็นร้านรับพิมพ์? เข้าสู่ระบบแล้ว <Link to="/dashboard">เปิดร้านในหลังบ้าน</Link> ได้ฟรี</p>
      </main>
    </div>
  );
}
