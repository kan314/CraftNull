/**
 * @file src/pages/Designers.jsx
 * @description หน้ารวมดีไซเนอร์ / รับสแกน 3 มิติ /designers (Beta) พร้อมตัวกรอง 3 ปุ่ม
 * @access Public
 * @dependencies src/components/designer/DesignerCard.jsx, src/lib/api.js · API: GET /api/designers
 *
 * [RULE] แสดงเฉพาะข้อมูลจริงจากฐานข้อมูล — ยังไม่มีใครสมัคร ให้แสดงหน้าว่าง ห้ามใส่ข้อมูลตัวอย่าง
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import DesignerCard from '../components/designer/DesignerCard.jsx';
import '../components/designer/designer.css';

const FILTERS = [
  ['all', 'ทั้งหมด', () => true],
  ['shop', 'มีร้านปริ้นในตัว', d => Boolean(d.shop)],
  ['scan', 'รับสแกน 3 มิติ', d => d.capabilities.includes('3D_SCANNING')],
];

export default function Designers() {
  const [list, setList] = useState(null), [err, setErr] = useState('');
  const [on, setOn] = useState('all');
  const load = useCallback(() => { setErr(''); api('/api/designers').then(d => setList(d.designers), e => setErr(e.message)); }, []);
  useEffect(load, [load]);
  const shown = list?.filter(FILTERS.find(f => f[0] === on)[2]);

  return (
    <main className="wrap pg-designers">
      <h1>ดีไซเนอร์และรับสแกน 3 มิติ <i className="beta-pill">BETA</i></h1>
      <p className="dz-lede">เลือกคนช่วยทำไฟล์ 3D แล้วติดต่อได้โดยตรง รายที่มีร้านปริ้นในตัวทำให้จบได้ในที่เดียว</p>

      {err && <div className="card dz-empty" style={{ marginTop: 24 }} role="alert"><h2>โหลดรายชื่อไม่สำเร็จ</h2><p>{err}</p><button type="button" className="btn btn-secondary" onClick={load}>ลองใหม่</button></div>}
      {!err && !list && <p className="muted" style={{ marginTop: 24 }}>กำลังโหลดรายชื่อ…</p>}
      {!err && list?.length === 0 && (
        <div className="card dz-empty" style={{ marginTop: 24 }}><h2>ยังไม่มีดีไซเนอร์ลงทะเบียน</h2>
          <p>รับออกแบบโมเดล เขียนแบบ CAD หรือมีเครื่องสแกน 3 มิติ? ลงชื่อเป็นรายแรกได้เลย</p>
          <Link className="btn btn-primary" to="/dashboard/designer">ลงทะเบียนเป็นดีไซเนอร์</Link></div>
      )}
      {!err && list?.length > 0 && <>
        <div className="dz-bar" role="group" aria-label="ตัวกรองดีไซเนอร์">
          {FILTERS.map(([k, label]) => <button key={k} type="button" className="pill" aria-pressed={on === k} onClick={() => setOn(k)}>{label}</button>)}
          <Link to="/dashboard/designer">ลงทะเบียนเป็นดีไซเนอร์</Link>
        </div>
        {shown.length ? <ul className="dz-list">{shown.map(d => <li key={d.id}><DesignerCard d={d} /></li>)}</ul>
          : <div className="card dz-empty"><h2>ยังไม่มีดีไซเนอร์ในกลุ่มนี้</h2><button type="button" className="btn btn-secondary" onClick={() => setOn('all')}>ดูทั้งหมด</button></div>}
      </>}
    </main>
  );
}
