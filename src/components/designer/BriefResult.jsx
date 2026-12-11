/**
 * @file src/components/designer/BriefResult.jsx
 * @description ผลจับคู่ใต้การ์ดประเภทงาน: สรุปงาน 1–2 ประโยค + ดีไซเนอร์ที่เหมาะไม่เกิน 3 ราย
 * @access Public
 * @dependencies src/components/designer/DesignerCard.jsx
 */
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import DesignerCard from './DesignerCard.jsx';

export default function BriefResult({ result: { category, ai, matches }, busy, names, province, onProvince, onClose }) {
  const head = useRef(null);
  useEffect(() => { head.current.focus({ preventScroll: true }); }, []);   // หน้าต่างเลื่อนไปที่การ์ดประเภทงานเอง
  return (
    <div className="bf-out" aria-busy={busy}>
      {/* [RULE] บอกตรง ๆ ว่าสรุปมาจาก AI หรือจากกติกาของระบบ */}
      <div className="bf-ai"><strong>{ai.source === 'ai' ? 'AI สรุปงานของคุณ' : 'สรุปเบื้องต้น'}</strong><p>{ai.summary}</p></div>
      {/* [RULE] งานสแกนต้องส่งของจริง → ถามจังหวัดตรงนี้ เพื่อดันคนใกล้บ้านขึ้นก่อน */}
      {category === '3D_SCANNING' && <div className="field bf-near"><label htmlFor="bf-near">จังหวัดของคุณ (ให้คนใกล้ขึ้นก่อน ส่งชิ้นงานง่ายขึ้น)</label>
        <select id="bf-near" className="input" value={province} onChange={e => onProvince(e.target.value)}><option value="">ไม่ระบุ</option>{names.map(p => <option key={p}>{p}</option>)}</select></div>}
      <h3 ref={head} tabIndex={-1} aria-live="polite">{matches.length ? `ดีไซเนอร์ที่เหมาะกับงานนี้ ${matches.length} ราย` : 'ยังไม่มีดีไซเนอร์รับงานประเภทนี้'}</h3>
      {matches.length
        ? <><ul className="dz-list">{matches.map(d => <li key={d.id}><DesignerCard d={d} onNavigate={onClose} /></li>)}</ul>
          <p className="bf-foot">คุยรายละเอียดและตกลงราคากับดีไซเนอร์โดยตรง การจ่ายเงินนอกเว็บไม่อยู่ในระบบพักเงินของ CraftNull</p></>
        : <p className="muted">บันทึกบรีฟไว้แล้ว ระหว่างนี้ <Link to="/designers" onClick={onClose}>ดูดีไซเนอร์ทั้งหมด</Link> หรือเลือกประเภทงานอื่นด้านบน</p>}
    </div>
  );
}
