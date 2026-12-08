/**
 * @file src/components/SudoPasswordModal.jsx
 * @description ยืนยันรหัสผ่านผู้ดูแลซ้ำ (Sudo) ใช้ซ้ำได้ทุกหน้า
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies src/components/Chrome.jsx, src/lib/api.js
 *               API: /api/admin/verify-sudo
 *
 * <SudoPasswordModal open title desc purpose onClose onVerified />
 *   ส่งรหัสไป POST /api/admin/verify-sudo → เซิร์ฟเวอร์ฝากคุกกี้ HttpOnly craftnull_sudo_token (15 นาที)
 *   หน้าเว็บไม่เห็นและไม่เก็บรหัส/โทเคนเอง
 *
 * useSudo() — ตัวกั้น "ถามทุกครั้ง":
 *   const sudo = useSudo();
 *   sudo.run(async () => { ...งานที่ต้องใช้สิทธิ์... }, { title, desc, purpose });
 *   → เปิดหน้าต่างใส่รหัสก่อนทุกครั้ง ผ่านแล้วจึงทำงาน ถ้าเซิร์ฟเวอร์ตอบ 428 (สิทธิ์หมด) ก็ถามใหม่
 *   แล้ววาง {sudo.modal} ไว้ในหน้านั้น 1 ครั้ง
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Modal } from './Chrome.jsx';
import { api } from '../lib/api.js';
import './admin.css';

export function SudoPasswordModal({ open, title = 'ยืนยันรหัสผ่านผู้ดูแล', desc, purpose, onClose, onVerified }) {
  const hid = useId();
  const input = useRef(null);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPw(''); setErr('');
    const t = setTimeout(() => input.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [open]);
  const submit = async e => {
    e.preventDefault();
    if (!pw) { setErr('กรอกรหัสผ่านผู้ดูแล'); return; }
    setBusy(true); setErr('');
    try {
      await api('/api/admin/verify-sudo', { body: { password: pw, purpose } });
      setPw('');
      await onVerified?.();
    } catch (ex) { setErr(ex.message); setPw(''); input.current?.focus(); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => { if (!busy) onClose?.(); }} className="modal sudo-modal" labelledBy={hid}>
      <form className="sudo-in" onSubmit={submit}>
        <span className="sudo-ic" aria-hidden="true">
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="4" y="9" width="12" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>
        </span>
        <h2 id={hid}>{title}</h2>
        <p>{desc || 'การทำรายการนี้ต้องยืนยันตัวตนซ้ำทุกครั้ง ใส่รหัสผ่านผู้ดูแล (Admin PIN) เพื่อดำเนินการต่อ'}</p>
        <div className={`field${err ? ' has-error' : ''}`}>
          <label htmlFor={`${hid}-pw`}>รหัสผ่านผู้ดูแล</label>
          <input id={`${hid}-pw`} ref={input} className="input mono" type="password" autoComplete="off" value={pw}
            onChange={e => setPw(e.target.value)} aria-invalid={!!err} aria-describedby={`${hid}-err`} />
          <span id={`${hid}-err`} className="err" role="alert">{err}</span>
        </div>
        <div className="sudo-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังตรวจสอบ…' : 'ยืนยันรหัสผ่าน'}</button>
        </div>
        <small className="muted">สิทธิ์มีอายุ 15 นาที และใช้บันทึกข้อมูลได้ 1 ครั้งต่อการใส่รหัส 1 ครั้ง</small>
      </form>
    </Modal>
  );
}

export function useSudo() {
  const [ask, setAsk] = useState(null);   // { fn, title, desc, purpose, resolve }
  const run = useCallback((fn, opts = {}) => new Promise(resolve => setAsk({ fn, ...opts, resolve })), []);
  const close = () => { ask?.resolve(undefined); setAsk(null); };
  const verified = async () => {
    // งานไม่สำเร็จ (เช่น ค่าผิดรูปแบบ / สิทธิ์หมดอายุ 428) → หน้าต่างยังเปิดอยู่ แสดงข้อความผิดพลาด ให้แก้แล้วใส่รหัสใหม่
    const out = await ask.fn();
    setAsk(null); ask.resolve(out);
  };
  const modal = <SudoPasswordModal open={!!ask} title={ask?.title} desc={ask?.desc} purpose={ask?.purpose} onClose={close} onVerified={verified} />;
  return { run, modal, open: !!ask };
}
