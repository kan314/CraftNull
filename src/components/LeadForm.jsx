/**
 * @file src/components/LeadForm.jsx
 * @description กรอบฟอร์มลงชื่อผู้สนใจ (CNC / พันธมิตร): ส่งข้อมูล แสดงข้อผิดพลาด แล้วเปลี่ยนเป็นข้อความยืนยัน
 * @access Public
 * @dependencies src/lib/api.js, src/components/soon.css
 */
import { useState } from 'react';
import { api } from '../lib/api.js';
import './soon.css';

/** collect() คืน body ที่จะส่ง (เป็น async ได้) · throw Error = แสดงข้อความนั้นใต้ฟอร์ม */
export default function LeadForm({ title, path, collect, done, submit, children }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(false);
  const send = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api(path, { body: await collect() }); setOk(true); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  if (ok) return <section className="card sn-form" role="status"><h2>ได้รับข้อมูลแล้ว</h2><p className="sn-note">{done}</p></section>;
  return (
    <form className="card sn-form" onSubmit={send}>
      <h2>{title}</h2>
      {children}
      {err && <p className="sn-err" role="alert">{err}</p>}
      <div><button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังส่ง…' : submit}</button></div>
      <p className="sn-note">ใช้ข้อมูลนี้เพื่อติดต่อกลับเรื่องนี้เท่านั้น</p>
    </form>
  );
}
