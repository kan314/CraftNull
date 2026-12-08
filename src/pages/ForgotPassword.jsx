/**
 * @file src/pages/ForgotPassword.jsx
 * @description หน้าลืมรหัสผ่าน /forgot-password
 * @access Public
 * @dependencies src/lib/api.js
 *               API: /api/auth/forgot
 *
 * ลูกค้ากรอกอีเมลที่ใช้สมัคร → POST /api/auth/forgot (server/passwordReset.js)
 * → ระบบส่งลิงก์ตั้งรหัสใหม่ไปที่อีเมลนั้น (อายุ 30 นาที ใช้ได้ครั้งเดียว)
 * ข้อความตอบกลับเหมือนกันเสมอ ไม่ว่าจะมีบัญชีนี้หรือไม่ เพื่อไม่บอกใบ้คนอื่นว่าใครสมัครไว้
 */

import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import './login.css';

const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export default function ForgotPassword() {
  const loc = useLocation();
  const [email, setEmail] = useState(loc.state?.email || '');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sentTo, setSentTo] = useState('');
  const ref = useRef(null);

  const submit = async e => {
    e.preventDefault();
    if (!isEmail(email)) { setBad(true); ref.current.focus(); return; }
    setBad(false); setBusy(true); setErr('');
    try {
      await api('/api/auth/forgot', { body: { email: email.trim() } });
      setSentTo(email.trim());
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="pg-login">
      <main className="wrap lg">
        <section className="card lg-box">
          <h1>ลืมรหัสผ่าน</h1>
          {sentTo ? <>
            <p className="lg-done" role="status">
              ถ้า <b>{sentTo}</b> เป็นอีเมลที่สมัครไว้กับ CraftNull เราส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว
              เปิดอีเมลแล้วกดลิงก์ภายใน 30 นาที
            </p>
            <p className="lg-hint">ไม่เห็นอีเมล? ดูในโฟลเดอร์สแปมหรือโปรโมชัน หรือรอสักครู่แล้ว
              <button type="button" className="lg-relink" onClick={() => setSentTo('')}>ขอลิงก์ใหม่</button></p>
            <Link className="lg-back" to="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
          </> : <>
            <p className="muted">กรอกอีเมลที่ใช้สมัคร เราจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปให้</p>
            {err && <p className="lg-alert" role="alert">{err}</p>}
            <form className="lg-form" noValidate onSubmit={submit}>
              <div className={`field${bad ? ' has-error' : ''}`}>
                <label htmlFor="fp-email">อีเมล</label>
                <input id="fp-email" ref={ref} className="input" type="email" autoComplete="email" placeholder="you@gmail.com"
                  value={email} onChange={e => setEmail(e.target.value)} autoFocus />
                <span className="err">กรอกอีเมลให้ถูกต้อง</span>
              </div>
              <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งลิงก์ตั้งรหัสใหม่'}</button>
            </form>
            <p className="lg-hint">สมัครด้วยเบอร์โทรอย่างเดียว? ระบบส่งลิงก์ทางอีเมลไม่ได้ ติดต่อทีมงานเพื่อยืนยันตัวตน<br />
              สมัครด้วย Google หรือ Facebook? ไม่ต้องตั้งรหัส กดปุ่มนั้นที่หน้าเข้าสู่ระบบได้เลย</p>
            <Link className="lg-back" to="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
          </>}
        </section>
      </main>
    </div>
  );
}
