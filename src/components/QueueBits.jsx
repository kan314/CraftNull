/**
 * @file src/components/QueueBits.jsx
 * @description ป้ายคิวและตารางคิวของร้าน (ใช้ทั้งหน้า /quote และหน้าร้าน /shop/:code)
 * @access Public
 * @dependencies src/lib/queues.js
 *
 * ข้อมูลมาจาก GET /api/queues ซึ่งปกปิดลูกค้าแล้ว: ไม่มีชื่อลูกค้า ชื่อไฟล์ หรือภาพโมเดล
 */
import { fmtWait } from '../lib/queues.js';
import './queue.css';

/* คิวว่าง = จุดเขียวกะพริบ / มีงาน = เวลารอคิวสะสม (กี่งานก่อนหน้า) */
export function QueueBadge({ queue }) {
  if (!queue.ahead) return <span className="qbadge is-free"><i aria-hidden="true" />พร้อมเริ่มพิมพ์ทันที (คิวว่าง)</span>;
  return <span className="qbadge is-busy">เวลารอคิวปัจจุบัน: <b className="mono">~ {fmtWait(queue.wait_h)}</b> ({queue.ahead} งานก่อนหน้า)</span>;
}

export function QueueTable({ queue }) {
  if (!queue.jobs.length) return <p className="qt-empty">ตอนนี้ไม่มีงานในคิว งานของคุณจะเริ่มพิมพ์ได้ทันทีหลังร้านยืนยัน</p>;
  return (
    <table className="qtable">
      <thead><tr><th>ลำดับ</th><th>ออเดอร์</th><th>งาน</th><th>ความคืบหน้า</th><th>เหลือ</th></tr></thead>
      <tbody>
        {queue.jobs.map(j => (
          <tr key={j.pos} className={j.printing ? 'is-run' : ''}>
            <td>{j.label}</td>
            <td className="mono">{j.code}</td>
            <td>{j.tech} • {j.material}</td>
            <td><span className="qbar" aria-label={`${j.progress}%`}><i style={{ width: `${j.progress}%` }} /></span><span className="mono">{j.progress}%</span></td>
            <td>เหลือ {fmtWait(j.remaining_h)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
