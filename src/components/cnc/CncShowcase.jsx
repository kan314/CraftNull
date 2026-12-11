/**
 * @file src/components/cnc/CncShowcase.jsx
 * @description เนื้อหาแนะนำบริการ CNC (เร็วๆ นี้): ระดับเครื่อง 4 ระดับ วัสดุที่ตัดได้ และฟอร์มลงชื่อ — ใช้ทั้งหน้า /cnc และหน้าต่างใน /quote
 * @access Public
 * @dependencies src/components/cnc/CncWaitlist.jsx, src/lib/api.js, src/components/soon.css · API: GET /api/cnc
 *
 * [RULE] ไม่แสดงราคา — ตัวเลขในฐานข้อมูลยังเป็นค่าประมาณ (server/schema.sql)
 */
import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import CncWaitlist from './CncWaitlist.jsx';
import '../soon.css';

export default function CncShowcase({ as: H = 'h1' }) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => { let on = true; api('/api/cnc').then(x => on && setD(x), e => on && setErr(e.message)); return () => { on = false; }; }, []);
  const name = Object.fromEntries((d?.materials || []).map(m => [m.material_code, m.name_th]));
  return (
    <div className="sn">
      <div><H id="cnc-title" className="sn-h1">งาน CNC <i className="beta-pill">เร็วๆ นี้</i></H>
        <p className="sn-lede">ตัดและกัดชิ้นงานจากแผ่นวัสดุจริง สำหรับงานที่ต้องแข็งแรงหรือเที่ยงตรงกว่างานพิมพ์ 3D ตอนนี้ยังสั่งผ่านเว็บไม่ได้ แต่ส่งแบบให้ทีมงานดูก่อนได้</p></div>
      {err && <p className="sn-err" role="alert">{err}</p>}
      {!d && !err && <p className="muted">กำลังโหลดข้อมูล…</p>}
      {d?.classes.length > 0 && (
        <section><h2 className="sn-h2">เครื่อง 4 ระดับ</h2>
          <ul className="sn-classes">{d.classes.map(c => (
            <li key={c.tier_code} className="card"><strong>{c.name_th}</strong><span>เช่น {c.example_machines}</span>
              <p>{c.supported_materials.map(m => name[m]).filter(Boolean).join(', ')}</p></li>))}</ul></section>
      )}
      <CncWaitlist />
    </div>
  );
}
