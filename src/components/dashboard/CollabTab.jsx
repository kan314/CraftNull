/**
 * @file src/components/dashboard/CollabTab.jsx
 * @description /dashboard/collab งานร้านจ้างร้าน (โครงเริ่มต้น): ปิดสวิตช์ = เร็วๆ นี้ · เปิดสวิตช์ = รายการงานส่งออก / รับเข้า
 * @access Private (Shop Owner)
 * @dependencies src/lib/feature-flags.js, src/lib/partners.js, src/lib/api.js · API: GET /api/collab/tasks
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { fmtTHB } from '../../data/catalog.js';
import { ENABLE_ALLIANCE_HUB } from '../../lib/feature-flags.js';
import { TASK_STATUS, TASK_TYPES } from '../../lib/partners.js';

export default function CollabTab() {
  const [tasks, setTasks] = useState(null), [err, setErr] = useState('');
  // [FEATURE_FLAG] ปิดอยู่ = ไม่เรียก API
  useEffect(() => { if (ENABLE_ALLIANCE_HUB) api('/api/collab/tasks').then(d => setTasks(d.tasks), e => setErr(e.message)); }, []);
  if (!ENABLE_ALLIANCE_HUB) return <div className="card empty">ส่งงานสแกนหรือ CNC ให้ร้านอื่นทำต่อได้เร็วๆ นี้ <Link to="/alliance">ดูวิธีทำงาน</Link></div>;
  if (err) return <div className="card empty" role="alert">{err}</div>;
  if (!tasks) return <p className="muted">กำลังโหลด…</p>;
  if (!tasks.length) return <div className="card empty">ยังไม่มีงานระหว่างร้าน</div>;
  return (
    <div className="card tbl-wrap"><table className="q">
      <thead><tr><th>งาน</th><th>ร้าน</th><th>ราคา</th><th>สถานะ</th></tr></thead>
      <tbody>{tasks.map(t => (
        <tr key={t.id}><td><strong>{TASK_TYPES[t.task_type]}</strong><br /><span className="muted">{t.brief_notes}</span></td>
          <td>{t.role === 'REQUESTER' ? `ส่งให้ ${t.provider_shop_name || 'ยังไม่ระบุร้าน'}` : `รับจาก ${t.requester_shop_name}`}</td>
          <td className="mono">{t.agreed_price_thb === null ? '-' : fmtTHB(t.agreed_price_thb)}</td><td><span className="badge">{TASK_STATUS[t.status]}</span></td></tr>))}</tbody>
    </table></div>
  );
}
