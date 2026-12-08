/**
 * @file src/components/dashboard/TransferBox.jsx
 * @description กล่องคำขออนุญาตให้ร้านอื่นพิมพ์ผลงานของร้านเรา (อนุมัติ/ปฏิเสธ) แสดงในภาพรวมและแท็บผลงาน
 * @access Private (Shop Owner — เจ้าของร้านผู้เป็นเจ้าของผลงาน)
 * @dependencies src/lib/toast.jsx, src/lib/api.js, src/components/dashboard/dash-shared.jsx
 *               API: /api/seller/transfer-requests
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { api } from '../../lib/api.js';
import { thTime } from './dash-shared.jsx';

/* คำขออนุญาตโอนสิทธิ์การพิมพ์: ลูกค้าอยากพิมพ์ผลงาน (ไฟล์ 3 มิติของร้านนี้) กับร้านอื่น → ร้านนี้อนุมัติ/ปฏิเสธ
   ข้อมูลมาจาก dashboard.transfers (server/transfers.js) — อนุมัติแล้วร้านปลายทางได้แค่ G-code ไม่ได้ไฟล์ต้นฉบับ */
const XFER_ST = { PENDING: ['badge-warn', 'รอคุณตอบ'], APPROVED: ['badge-ok', 'อนุมัติแล้ว'], REJECTED: ['badge', 'ปฏิเสธแล้ว'] };
export function TransferBox({ list, setData, compact }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const shown = compact ? list.filter(r => r.status === 'PENDING') : list;
  const decide = async (r, action) => {
    setBusy(r.id);
    try {
      const transfers = await api(`/api/seller/transfer-requests/${r.id}/${action}`, { body: {} });
      setData(d => ({ ...d, transfers }));
      toast(action === 'approve' ? `อนุมัติแล้ว ลูกค้าสั่งพิมพ์ "${r.title}" กับ ${r.target.shop_name} ได้` : 'ปฏิเสธคำขอแล้ว');
    } catch (x) { toast(x.message); } finally { setBusy(null); }
  };
  if (!shown.length) return null;
  return (
    <section className="sec xfer" aria-label="คำขออนุญาตโอนสิทธิ์การพิมพ์">
      <h2>คำขออนุญาตโอนสิทธิ์การพิมพ์ {compact && <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>{shown.length} คำขอรอคุณตอบ</span>}</h2>
      {shown.map(r => (
        <article key={r.id} className={`xfer-item${r.status === 'PENDING' ? ' is-pending' : ''}`}>
          <div className="xfer-head">
            <strong>{r.title}</strong>
            <span className={`badge ${XFER_ST[r.status][0]}`}>{XFER_ST[r.status][1]}</span>
          </div>
          <span>ลูกค้า <b>{r.buyer_name}</b>{r.buyer_province ? ` (${r.buyer_province})` : ''} ขอให้ <b>{r.target.shop_name}</b>{r.target.province ? ` (${r.target.province})` : ''} พิมพ์แทน{r.auto_picked ? ' — ระบบเลือกร้านที่ใกล้ลูกค้าที่สุด' : ''}</span>
          <span className="xfer-why">เหตุผล: “{r.reason}”</span>
          <small className="muted">{thTime(r.created_at)}{r.decided_at ? ` • ตอบแล้ว ${thTime(r.decided_at)}` : ''}</small>
          {r.status === 'PENDING' && (
            <div className="xfer-act">
              <button type="button" className="btn btn-sm btn-primary" disabled={busy === r.id} onClick={() => decide(r, 'approve')}>อนุมัติให้ร้านอื่นพิมพ์</button>
              <button type="button" className="btn btn-sm btn-secondary" disabled={busy === r.id} onClick={() => decide(r, 'reject')}>ปฏิเสธคำขอ</button>
            </div>
          )}
        </article>
      ))}
      {compact && <p className="muted" style={{ fontSize: 13.5 }}>อนุมัติแล้ว ร้านปลายทางได้รับแค่ไฟล์สั่งเครื่องพิมพ์ (G-code) ที่สไลซ์บนคลาวด์ ไม่ได้ไฟล์ต้นฉบับของคุณ</p>}
    </section>
  );
}
