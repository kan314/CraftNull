/**
 * @file src/components/admin-db/AdbUsers.jsx
 * @description แท็บ "ผู้ใช้" ของคอนโซลฐานข้อมูล: รายชื่อผู้ใช้ทุกบัญชี + ร้านที่ผูก ค้นหาได้ อัปเดตเองทุก 5 วินาที
 * @access Private (SUPER_ADMIN + Sudo)
 * @dependencies src/lib/api.js, src/components/admin-db/AdbStatus.jsx
 *               API: GET /api/admin/database/users?q=&offset=
 * [RULE] ไม่มีตัวกรองซ่อนบัญชีใด — ผู้ใช้ที่ไม่มีร้านก็แสดง (ช่องร้านเป็น "—") / ไม่มีรหัสผ่านในข้อมูลที่ได้มา
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { fmtTime } from './AdbStatus.jsx';

const LIVE_MS = 5000;

export default function AdbUsers({ onErr, paused }) {
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [d, setD] = useState(null);
  const seq = useRef(0);
  const load = useCallback(() => {
    const k = ++seq.current;
    const p = new URLSearchParams({ offset: String(offset) });
    if (q.trim()) p.set('q', q.trim());
    return api(`/api/admin/database/users?${p}`).then(r => { if (k === seq.current) setD(r); }).catch(onErr);
  }, [q, offset, onErr]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(load, LIVE_MS);
    return () => clearInterval(t);
  }, [load, paused]);

  const end = d ? Math.min(d.offset + d.users.length, d.total) : 0;
  return (
    <section className="adb-main">
      <form className="adm-tools" role="search" onSubmit={e => e.preventDefault()}>
        <input className="input" type="search" placeholder="ค้นหาชื่อ / อีเมล / เบอร์ / รหัสร้าน / id" aria-label="ค้นหาผู้ใช้"
          value={q} onChange={e => { setQ(e.target.value); setOffset(0); }} />
      </form>
      {d && (
        <>
          <div className="adb-bar">
            <h2>ผู้ใช้ทั้งหมด</h2>
            <span className="adb-meta mono">{d.total ? `${d.offset + 1}–${end} จาก ${d.total.toLocaleString('en-US')} บัญชี` : '0 บัญชี'}</span>
            <span className="adb-meta">{d.roles.map(r => `${r.role} ${r.n}`).join(' / ')}</span>
            <div className="adb-pager">
              <button className="btn btn-sm" disabled={!d.offset} onClick={() => setOffset(Math.max(0, d.offset - d.limit))}>ก่อนหน้า</button>
              <button className="btn btn-sm" disabled={end >= d.total} onClick={() => setOffset(d.offset + d.limit)}>ถัดไป</button>
            </div>
          </div>
          <div className="adb-grid-wrap">
            <table className="adb-grid">
              <thead><tr><th>id</th><th>email</th><th>name</th><th>role</th><th>provider</th><th>created_at</th><th>last_login_at</th><th>shop_name</th></tr></thead>
              <tbody>
                {d.users.map(u => (
                  <tr key={u.id}>
                    <td className="is-num">{u.id}</td>
                    <td title={u.email || ''} className={u.email ? '' : 'is-null'}>{u.email || 'NULL'}</td>
                    <td title={u.name}>{u.name}</td>
                    <td>{u.role}</td>
                    <td>{u.provider}</td>
                    <td>{fmtTime(u.created_at)}</td>
                    <td className={u.last_login_at ? '' : 'is-null'}>{u.last_login_at ? fmtTime(u.last_login_at) : 'NULL'}</td>
                    <td title={u.shop_name || ''} className={u.shop_name ? '' : 'is-null'}>{u.shop_name || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!d.users.length && <p className="adb-empty">{q ? 'ไม่พบผู้ใช้ที่ตรงกับคำค้น' : 'ฐานข้อมูลนี้ยังไม่มีผู้ใช้ — ตรวจแถบด้านบนว่าเว็บต่อฐานข้อมูลถูกตัวหรือไม่'}</p>}
        </>
      )}
    </section>
  );
}
