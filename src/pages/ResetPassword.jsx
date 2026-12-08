/**
 * @file src/pages/ResetPassword.jsx
 * @description หน้าตั้งรหัสผ่านใหม่ /reset-password?token=…  (ลูกค้ากดมาจากลิงก์ในอีเมล)
 * @access Public (ต้องมีโทเคนรีเซ็ตจากอีเมล)
 * @dependencies src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: /api/auth/reset-check, /api/auth/reset
 *
 * 1. POST /api/auth/reset-check  เช็กว่าลิงก์ยังใช้ได้ (ไม่หมดอายุ / ยังไม่ถูกใช้)
 * 2. POST /api/auth/reset        ตั้งรหัสใหม่ → เซิร์ฟเวอร์ออกจากระบบทุกเครื่องเดิม แล้วล็อกอินเครื่องนี้ให้
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import './login.css';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const toast = useToast();
  const { login } = useAuth();
  const [check, setCheck] = useState({ state: 'loading' });   // loading | ok | bad
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pwRef = useRef(null), pw2Ref = useRef(null);

  useEffect(() => {
    if (!token) { setCheck({ state: 'bad', msg: 'ลิงก์ไม่ครบ ลองกดลิงก์จากอีเมลอีกครั้ง' }); return; }
    api('/api/auth/reset-check', { body: { token } })
      .then(r => setCheck({ state: 'ok', email: r.email }))
      .catch(x => setCheck({ state: 'bad', msg: x.message }));
  }, [token]);

  const submit = async e => {
    e.preventDefault();
    const errs = { pw: pw.length < 8, pw2: pw2 !== pw };
    setErrors(errs);
    if (errs.pw) { pwRef.current.focus(); return; }
    if (errs.pw2) { pw2Ref.current.focus(); return; }
    setBusy(true); setErr('');
    try {
      const { user } = await api('/api/auth/reset', { body: { token, password: pw } });
      login(user);
      toast('ตั้งรหัสผ่านใหม่แล้ว เครื่องอื่นที่ล็อกอินค้างไว้ถูกออกจากระบบ');
      navigate('/', { replace: true });
    } catch (x) {
      setErr(x.message);
      if (/หมดอายุ|ถูกใช้/.test(x.message)) setCheck({ state: 'bad', msg: x.message });
    } finally { setBusy(false); }
  };

  return (
    <div className="pg-login">
      <main className="wrap lg">
        <section className="card lg-box">
          <h1>ตั้งรหัสผ่านใหม่</h1>
          {check.state === 'loading' && <p className="muted">กำลังตรวจลิงก์…</p>}
          {check.state === 'bad' && <>
            <p className="lg-alert" role="alert">{check.msg}</p>
            <Link className="btn btn-primary btn-lg" to="/forgot-password">ขอลิงก์ใหม่</Link>
            <Link className="lg-back" to="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
          </>}
          {check.state === 'ok' && <>
            <p className="muted">สำหรับบัญชี <b>{check.email}</b> รหัสผ่านใหม่ต้องยาว 8 ตัวอักษรขึ้นไป</p>
            {err && <p className="lg-alert" role="alert">{err}</p>}
            <form className="lg-form" noValidate onSubmit={submit}>
              {/* ช่องชื่อผู้ใช้ซ่อนไว้ ให้ตัวจัดการรหัสผ่านของเบราว์เซอร์รู้ว่ารหัสใหม่เป็นของบัญชีไหน */}
              <input type="text" name="username" autoComplete="username" value={check.email} readOnly hidden />
              <div className={`field${errors.pw ? ' has-error' : ''}`}>
                <label htmlFor="rp-pw">รหัสผ่านใหม่</label>
                <input id="rp-pw" ref={pwRef} className="input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} autoFocus />
                <span className="err">รหัสผ่านอย่างน้อย 8 ตัวอักษร</span>
              </div>
              <div className={`field${errors.pw2 ? ' has-error' : ''}`}>
                <label htmlFor="rp-pw2">พิมพ์รหัสผ่านใหม่อีกครั้ง</label>
                <input id="rp-pw2" ref={pw2Ref} className="input" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
                <span className="err">รหัสผ่านสองช่องไม่ตรงกัน</span>
              </div>
              <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกรหัสผ่านใหม่'}</button>
            </form>
          </>}
        </section>
      </main>
    </div>
  );
}
