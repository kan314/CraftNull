/**
 * @file src/components/admin-db/AdbRowActions.jsx
 * @description ปุ่มท้ายแถวในแท็บ "แก้ไขข้อมูล" (แก้ไข / รหัสผ่าน / ลบ) + หน้าต่างตั้งรหัสผ่านใหม่ และหน้าต่างยืนยันการลบพร้อมผลกระทบ
 * @access Private (SUPER_ADMIN — ทุกการบันทึกผ่าน sudo.run ใน src/pages/AdminDatabase.jsx)
 * @dependencies src/components/Chrome.jsx (Modal), src/lib/api.js, src/components/admin-db/adb-parts.jsx
 *               API: GET /api/admin/database/table/:name/:id/impact
 *
 * [RULE] ไม่มีช่องรหัสผ่านเดิม และไม่แสดง hash — ค่า password_hash ในตารางเป็น •••••• จากเซิร์ฟเวอร์อยู่แล้ว (server/admin-db.js cell)
 * [RULE] ข้อห้ามลบตรงกับ server/admin-row-actions.js protectedReason — เซิร์ฟเวอร์ตรวจซ้ำเสมอ
 */
import { useEffect, useId, useState } from 'react';
import { Modal } from '../Chrome.jsx';
import { api } from '../../lib/api.js';
import { show } from './adb-parts.jsx';

const SANDBOX_USER = 'system:admin-sandbox', SANDBOX_SHOP = 'ADMIN-SANDBOX';
export const PROTECTED_MSG = 'ไม่สามารถลบบัญชีระบบหลักได้';
export function deleteBlocked(table, r, meId) {
  if (table === 'users') return Number(r.id) === meId || r.provider_id === SANDBOX_USER || r.role === 'SUPER_ADMIN';
  if (table === 'shops') return r.shop_code === SANDBOX_SHOP || r.is_sandbox === true;
  return false;
}
export const canSetPassword = (table, r) => table === 'users' && r.provider === 'local' && r.provider_id !== SANDBOX_USER;

/* ปุ่มท้ายแถว */
export function RowButtons({ view, row, meId, onEdit, onPassword, onDelete }) {
  const blocked = deleteBlocked(view.table, row, meId);
  return (
    <div className="adm-row-acts">
      <button type="button" className="btn btn-sm btn-secondary adm-edit-btn" onClick={() => onEdit(row)}>แก้ไข</button>
      {canSetPassword(view.table, row) && <button type="button" className="adm-act adm-act-pw" onClick={() => onPassword(row)}>รหัสผ่าน</button>}
      <button type="button" className="adm-act adm-act-del" disabled={blocked} title={blocked ? PROTECTED_MSG : `ลบแถว ${view.pk} = ${show(row[view.pk])}`}
        aria-label={blocked ? PROTECTED_MSG : undefined} onClick={() => onDelete(row)}>ลบ</button>
    </div>
  );
}

/* [RULE] สุ่มรหัส 16 ตัวจาก crypto.getRandomValues (ไม่ใช้ Math.random) ตัดตัวที่สับสนง่าย เช่น O/0, l/1 */
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
function strongPassword(n = 16) {
  const out = [], buf = new Uint32Array(n * 2);
  while (out.length < n) {
    crypto.getRandomValues(buf);
    for (const x of buf) if (out.length < n && x < Math.floor(2 ** 32 / CHARS.length) * CHARS.length) out.push(CHARS[x % CHARS.length]);
  }
  return out.join('');
}

export function PasswordModal({ row, onClose, onSave }) {
  const hid = useId();
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [see, setSee] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { setPw(''); setPw2(''); setSee(false); setCopied(false); }, [row]);   // ปิด/เปลี่ยนคน = ล้างรหัสทิ้ง
  if (!row) return <Modal open={false} onClose={onClose} className="modal adm-edit" />;
  const short = pw.length > 0 && pw.length < 8, mismatch = pw2.length > 0 && pw !== pw2, ok = pw.length >= 8 && pw === pw2;
  const gen = () => { const p = strongPassword(); setPw(p); setPw2(p); setSee(true); setCopied(false); };
  const copy = () => navigator.clipboard?.writeText(pw).then(() => setCopied(true), () => setCopied(false));
  return (
    <Modal open onClose={onClose} className="modal adm-edit" labelledBy={hid}>
      <form className="adm-edit-in" autoComplete="off" onSubmit={e => { e.preventDefault(); if (ok) onSave({ new_password: pw, confirm_password: pw2 }); }}>
        <h2 id={hid}>ตั้งรหัสผ่านใหม่</h2>
        <dl className="adm-target">
          <div><dt>id</dt><dd className="mono">{show(row.id)}</dd></div>
          <div><dt>อีเมล / เบอร์</dt><dd className="mono">{show(row.email ?? row.provider_id)}</dd></div>
          <div><dt>ชื่อ</dt><dd>{show(row.name)}</dd></div>
        </dl>
        <div className="field">
          <label htmlFor={`${hid}-p1`}>รหัสผ่านใหม่ (New Password)</label>
          <div className="adm-pw-row">
            <input id={`${hid}-p1`} className="input mono" type={see ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={200} value={pw}
              onChange={e => { setPw(e.target.value); setCopied(false); }} aria-invalid={short} aria-describedby={`${hid}-h`} />
            <button type="button" className="btn btn-sm btn-secondary" aria-pressed={see} onClick={() => setSee(v => !v)}>{see ? 'ซ่อน' : 'แสดง'}</button>
          </div>
          <p id={`${hid}-h`} className={short ? 'adm-pw-err' : 'muted'}>{short ? 'ต้องยาวอย่างน้อย 8 ตัวอักษร' : 'อย่างน้อย 8 ตัวอักษร'}</p>
        </div>
        <div className="adm-pw-row">
          <button type="button" className="btn btn-sm btn-secondary" onClick={gen}>สุ่มรหัสผ่านปลอดภัย</button>
          <button type="button" className="btn btn-sm btn-secondary" disabled={!pw} onClick={copy}>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</button>
        </div>
        <div className="field">
          <label htmlFor={`${hid}-p2`}>ยืนยันรหัสผ่านใหม่ (Confirm Password)</label>
          <input id={`${hid}-p2`} className="input mono" type={see ? 'text' : 'password'} autoComplete="new-password" maxLength={200} value={pw2} onChange={e => setPw2(e.target.value)} aria-invalid={mismatch} />
          {mismatch && <p className="adm-pw-err">รหัสผ่านสองช่องไม่ตรงกัน</p>}
        </div>
        <div className="adm-edit-foot">
          <span className="muted">ผู้ใช้จะหลุดจากระบบทุกเครื่อง • ต้องใส่รหัสผ่านผู้ดูแลก่อนบันทึก</span>
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary" disabled={!ok}>ตั้งรหัสผ่านใหม่</button>
        </div>
      </form>
    </Modal>
  );
}

const EFFECT = { cascade: 'จะถูกลบตามไปด้วย', set_null: 'จะถูกตั้งเป็นว่าง (NULL)', set_default: 'จะถูกตั้งเป็นค่าเริ่มต้น', restrict: 'ขวางการลบ — ต้องจัดการก่อน' };

export function DeleteModal({ view, row, onClose, onConfirm }) {
  const hid = useId();
  const [info, setInfo] = useState(null), [err, setErr] = useState('');
  const id = row ? show(row[view.pk]) : null;
  useEffect(() => {
    setInfo(null); setErr('');
    if (!row) return undefined;
    let alive = true;
    api(`/api/admin/database/table/${view.table}/${encodeURIComponent(id)}/impact`)
      .then(d => { if (alive) setInfo(d); }, e => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [row, view.table, id]);
  if (!row) return <Modal open={false} onClose={onClose} className="modal adm-edit" />;
  const stop = info?.blocked || info?.restricted;
  return (
    <Modal open onClose={onClose} className="modal adm-edit" labelledBy={hid}>
      <div className="adm-edit-in">
        <h2 id={hid}>ลบแถว <span className="mono">{view.table}</span> <span className="mono adm-pk">{view.pk} = {id}</span></h2>
        <dl className="adm-target">
          {['email', 'name', 'shop_name', 'shop_code', 'order_code'].filter(k => row[k] != null).map(k => <div key={k}><dt>{k}</dt><dd className="mono">{show(row[k])}</dd></div>)}
        </dl>
        {err && <p className="adb-alert">{err}</p>}
        {!info && !err && <p className="muted">กำลังตรวจข้อมูลที่ผูกกับแถวนี้…</p>}
        {info?.blocked && <p className="adb-alert">{info.blocked}</p>}
        {info && !info.blocked && (info.impact.length ? (
          <div className="adm-impact" role="note">
            <b>ข้อมูลในตารางอื่นที่ผูกกับแถวนี้</b>
            <ul>{info.impact.map(x => <li key={`${x.table}.${x.column}`} className={x.on_delete === 'restrict' ? 'is-stop' : ''}><span className="mono">{x.table}.{x.column}</span> {x.rows.toLocaleString('th-TH')} แถว — {EFFECT[x.on_delete]}</li>)}</ul>
          </div>
        ) : <p className="muted">ไม่มีข้อมูลในตารางอื่นผูกกับแถวนี้</p>)}
        <div className="adm-edit-foot">
          <span className="muted">ลบแล้วย้อนกลับไม่ได้ • ภาพข้อมูลก่อนลบจดใน admin_audit_logs (ซ่อนค่าลับ)</span>
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn adm-btn-danger" disabled={!info || stop} onClick={onConfirm}>ลบแถวนี้</button>
        </div>
      </div>
    </Modal>
  );
}
