/**
 * @file src/components/TransferModal.jsx
 * @description ขออนุญาตร้านต้นทาง ให้ร้านอื่นพิมพ์ผลงานนี้แทน (ใช้ในหน้า /quote)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/api.js, src/lib/auth.jsx, src/lib/queues.js, src/components/Chrome.jsx
 *               API: /api/transfer-requests
 *
 * ลูกค้ากรอกเหตุผล + จังหวัดของตัวเอง + เลือกร้านปลายทาง (หรือให้ระบบเลือกร้านที่ใกล้ที่สุด)
 * → POST /api/transfer-requests (PENDING) → ร้านต้นทางตอบในหลังบ้าน (server/transfers.js)
 * ต้องล็อกอินก่อน เพราะร้านต้นทางต้องรู้ว่าใครขอ และระบบต้องแจ้งผลกลับให้ลูกค้าคนนั้น
 */
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { distanceKm, PROVINCES } from '../lib/queues.js';
import { Modal } from './Chrome.jsx';

export default function TransferModal({ open, onClose, item, source, shops, prov, setProv, onSent }) {
  const { user } = useAuth();
  const loc = useLocation();
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setBusy(false); } }, [open]);

  // ร้านอื่นที่เปิดรับงาน เรียงจากใกล้จังหวัดลูกค้าที่สุด
  const others = shops.filter(s => s.shop_code !== source?.shop_code && s.accepting)
    .map(s => ({ s, km: distanceKm(prov, s.province) })).sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
  const nearest = others[0];
  const chips = ['คิวร้านต้นทางเต็ม รอนานเกินไป', `ต้องการรับของด่วนในจังหวัด${prov}`, 'อยากประหยัดค่าส่ง ร้านใกล้กว่า'];

  const send = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await api('/api/transfer-requests', { body: { showcase_id: item.showcase_id, reason, province: prov, ...(target === 'auto' ? { auto: true } : { target_shop_code: target }) } });
      setReason(''); onSent(r);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} className="modal xfer-modal" labelledBy="xfTitle">
      {open && item && source && (
        <form className="xf" onSubmit={send}>
          <h2 id="xfTitle">ขออนุญาตร้านต้นทาง</h2>
          <p className="xf-rule">ไฟล์ 3 มิติชิ้นนี้เป็นลิขสิทธิ์ของร้าน <b>{source.shop_name}</b> หากต้องการให้ร้านอื่นในเครือข่ายผลิตแทน ต้องส่งคำขออนุญาตไปยังร้านต้นทางก่อน</p>
          {!user ? (
            <div className="xf-login">
              <span>เข้าสู่ระบบก่อน ร้านต้นทางจึงตอบกลับและแจ้งผลถึงคุณได้</span>
              <Link className="btn btn-primary" to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`}>เข้าสู่ระบบเพื่อส่งคำขอ</Link>
            </div>
          ) : !others.length ? (
            <p className="xf-none">ตอนนี้ยังไม่มีร้านอื่นเปิดรับงานในระบบ จึงยังส่งคำขอไม่ได้</p>
          ) : <>
            <div className="field">
              <label htmlFor="xfWhy">เหตุผลสั้น ๆ</label>
              <textarea id="xfWhy" className="input" rows={2} maxLength={300} required value={reason} onChange={e => setReason(e.target.value)} placeholder="เช่น คิวร้านต้นทางเต็ม / ต้องการรับของด่วนในจังหวัดเชียงใหม่" />
              <div className="xf-chips">{chips.map(c => <button key={c} type="button" className="pill" onClick={() => setReason(c)}>{c}</button>)}</div>
            </div>
            <div className="field">
              <label htmlFor="xfProv">จังหวัดของคุณ</label>
              <select id="xfProv" className="input" value={prov} onChange={e => setProv(e.target.value)}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select>
            </div>
            <fieldset className="xf-pick">
              <legend>ร้านที่อยากให้พิมพ์แทน</legend>
              <label className={target === 'auto' ? 'on' : ''}><input type="radio" name="xfT" checked={target === 'auto'} onChange={() => setTarget('auto')} />
                <span><b>ให้ระบบเลือกร้านที่ใกล้ที่สุด</b><small>ตอนนี้คือ {nearest.s.shop_name}{nearest.s.province ? ` (${nearest.s.province}${nearest.km != null ? ` • ~${nearest.km.toLocaleString()} กม.` : ''})` : ''}</small></span></label>
              {others.map(({ s, km }) => (
                <label key={s.shop_code} className={target === s.shop_code ? 'on' : ''}><input type="radio" name="xfT" checked={target === s.shop_code} onChange={() => setTarget(s.shop_code)} />
                  <span><b>{s.shop_name}</b><small>{s.province || 'ไม่เปิดเผยจังหวัด'}{km != null ? ` • ~${km.toLocaleString()} กม.` : ''} • {s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur'}</small></span></label>
              ))}
            </fieldset>
            <p className="xf-note">ร้านต้นทางอนุมัติแล้ว หน้านี้จะปลดล็อกให้สั่งกับร้านปลายทางได้ทันที (ดูผลได้ที่หน้า "คำสั่งซื้อของฉัน" ด้วย) ร้านปลายทางได้รับแค่ไฟล์สั่งเครื่องพิมพ์ (G-code) ที่สไลซ์บนคลาวด์ ไม่ได้ไฟล์ต้นฉบับ</p>
            {err && <p role="alert" className="xf-err">{err}</p>}
            <div className="xf-act">
              <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
              <button className="btn btn-primary" disabled={busy || reason.trim().length < 3}>{busy ? 'กำลังส่ง…' : 'ส่งคำขออนุญาต'}</button>
            </div>
          </>}
        </form>
      )}
      <button type="button" className="modal-close" aria-label="ปิด" onClick={onClose}>×</button>
    </Modal>
  );
}
