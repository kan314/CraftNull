/**
 * @file src/components/orders/OrderDispute.jsx
 * @description บอกวันที่ระบบจะยืนยันรับสินค้าแทนลูกค้า + ปุ่ม "แจ้งปัญหา" (ระงับการปล่อยเงินงวดสองไว้ให้ทีมงานตรวจ)
 * @access Private (User — ลูกค้าเจ้าของคำสั่งซื้อ)
 * @dependencies src/lib/api.js, src/lib/toast.jsx, src/lib/legal-config.js — API: POST /api/orders/:code/dispute
 *
 * <OrderDispute o onDone />  ใช้ใน OrderCard ตอนสถานะ shipped
 */
import { useId, useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { legalHref } from '../../lib/legal-config.js';

const fmtDate = iso => new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });

export default function OrderDispute({ o, onDone }) {
  const toast = useToast();
  const id = useId();
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  // [RULE] ผลตัดสินจากทีมงาน (server/disputes.js): RELEASE = โอนงวดสองให้ร้าน / REFUND = คืนเงินส่วนที่พักไว้
  if (o.dispute?.resolution) return <p className="o-dispute is-done" role="status">ทีมงานตัดสินแล้ว: {o.dispute.resolution === 'REFUND' ? 'คืนเงินให้คุณ' : 'โอนเงินงวดสองให้ร้าน'}{o.dispute.note ? ` — ${o.dispute.note}` : ''}</p>;
  if (o.dispute && o.status === 'shipped') return <p className="o-dispute is-open" role="status">แจ้งปัญหาแล้ว ระงับการโอนเงินงวดสองให้ร้านไว้ ทีมงานจะติดต่อกลับ</p>;
  if (o.dispute) return null;
  if (!o.auto_release_at) return null;
  const send = async e => {
    e.preventDefault();
    if (reason.trim().length < 5) { toast('เล่าปัญหาสั้น ๆ อย่างน้อย 5 ตัวอักษร'); return; }
    setBusy(true);
    try { await api(`/api/orders/${encodeURIComponent(o.order_id)}/dispute`, { body: { reason: reason.trim() } }); toast('แจ้งปัญหาแล้ว ทีมงานจะติดต่อกลับ'); onDone?.(); }
    catch (err) { toast(err.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="o-dispute">
      <span className="o-auto">
        ระบบจะยืนยันรับสินค้าแทนคุณ <b className="mono">{fmtDate(o.auto_release_at)}</b> ถ้ามีปัญหา{' '}
        <button type="button" className="o-dispute-link" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>แจ้งปัญหา</button>
        {' '}ก่อนวันนั้น (<a href={legalHref('terms') + '#a5'} target="_blank" rel="noopener noreferrer">เงื่อนไข</a>)
      </span>
      {open && (
        <form id={id} className="o-dispute-form" onSubmit={send}>
          <label htmlFor={id + '-r'}>เกิดอะไรขึ้นกับคำสั่งซื้อนี้</label>
          <textarea id={id + '-r'} className="input" rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)}
            placeholder="เช่น ยังไม่ได้รับพัสดุ / ชิ้นงานแตก / สีหรือขนาดไม่ตรงที่สั่ง" />
          <div className="o-dispute-btns">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>ยกเลิก</button>
            <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งเรื่องให้ทีมงาน'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
