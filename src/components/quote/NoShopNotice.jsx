/**
 * @file src/components/quote/NoShopNotice.jsx
 * @description กล่องแจ้ง "ยังไม่มีร้านให้บริการวัสดุ/เทคโนโลยีนี้" + ปุ่มขอให้แจ้งเตือนเมื่อมีร้านเปิด
 * @access Public (ดูได้ทุกคน / ส่งคำขอต้องล็อกอิน)
 * @dependencies POST /api/material-requests (ตาราง material_requests — server/materials.js ส่งอีเมลเมื่อมีร้านเปิด)
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';

/**
 * @param {object} props
 * @param {string} props.code รหัสวัสดุ
 * @param {object|null} props.user
 * @param {object} props.spec ขนาด/ปริมาตร/จำนวน ที่ส่งไปให้ทีมดูว่าลูกค้าต้องการงานแบบไหน
 */
export default function NoShopNotice({ code, user, spec }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSent(null); setOpen(false); setNote(''); }, [code]);   // เปลี่ยนวัสดุ = เริ่มฟอร์มใหม่
  const send = async () => {
    setBusy(true);
    try {
      const r = await api('/api/material-requests', { body: { material: code, note, spec } });
      setSent(r); setOpen(false);
      // [RULE] ขอซ้ำวัสดุเดิม = เซิร์ฟเวอร์ตอบ already (ไม่สร้างคำขอซ้ำ)
      toast(r.already ? 'คุณขอวัสดุนี้ไว้แล้ว เราจะแจ้งเมื่อมีร้านเปิดให้บริการ' : 'บันทึกคำขอแล้ว เราจะแจ้งทางอีเมลเมื่อมีร้านเปิดให้บริการ');
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="noshop" role="status">
      <p>ยังไม่มีร้านค้าเปิดให้บริการวัสดุ/เทคโนโลยีนี้ในขณะนี้</p>
      <span className="ns-sub">ดูสเปกและราคาประเมินเบื้องต้นได้ แต่ยังสั่งพิมพ์ไม่ได้</span>
      {sent ? <span className="ns-done">{sent.email ? 'บันทึกคำขอแล้ว เราจะแจ้งทางอีเมลเมื่อมีร้านเปิดให้บริการ' : 'บันทึกคำขอแล้ว (บัญชีนี้ยังไม่มีอีเมล จึงแจ้งเตือนทางอีเมลไม่ได้)'}</span>
        : !user ? <Link className="ns-btn" to="/login?next=/quote">เข้าสู่ระบบเพื่อขอแจ้งเตือน / ส่งคำขอพิเศษ</Link>
        : open ? (
          <div className="ns-form">
            <textarea className="input" rows={2} maxLength={500} placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ) เช่น สี จำนวน หรือวันที่ต้องการ" value={note} onChange={e => setNote(e.target.value)} aria-label="รายละเอียดคำขอ" />
            <div className="ns-acts">
              <button type="button" className="ns-btn ghost" onClick={() => setOpen(false)}>ยกเลิก</button>
              <button type="button" className="ns-btn" disabled={busy} onClick={send}>ส่งคำขอ</button>
            </div>
          </div>
        ) : <button type="button" className="ns-btn" onClick={() => setOpen(true)}>แจ้งเตือนเมื่อเปิดให้บริการ / ส่งคำขอพิเศษ</button>}
    </div>
  );
}
