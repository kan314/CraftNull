/**
 * @file src/components/orders/ReviewModal.jsx
 * @description หน้าต่างให้คะแนนร้านหลังได้รับของ: ดาว 1–5 สามหัวข้อ (คุณภาพ / ขนาดตรงสเปก / ตรงเวลา) + ความเห็น + รูปประกอบ
 * @access Private (User — ลูกค้าเจ้าของคำสั่งซื้อที่ได้รับของแล้ว)
 * @dependencies src/lib/toast.jsx, src/lib/api.js, src/components/Chrome.jsx
 *               API: /api/orders, /api/reviews
 */
import { useId, useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { api } from '../../lib/api.js';
import { Modal } from '../Chrome.jsx';

/* ฟอร์มให้คะแนนร้าน: ดาว 1–5 ทั้ง 3 หัวข้อ + ความเห็น + รูปประกอบ (ไม่บังคับ) */
const REVIEW_ROWS = [['rating_quality', 'คุณภาพงานพิมพ์', 'ผิวงาน ความเรียบร้อย ไม่มีเส้นใยเกิน'], ['rating_accuracy', 'ขนาดตรงสเปก', 'ขนาดและรูประกอบได้ตามไฟล์'], ['rating_on_time', 'ส่งตรงเวลา', 'ได้ของตามวันที่ร้านแจ้ง']];
const STAR_WORD = ['', 'แย่มาก', 'พอใช้', 'ปานกลาง', 'ดี', 'ดีมาก'];
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export function ReviewModal({ o, shop, open, onClose, onDone }) {
  const toast = useToast();
  const hid = useId();
  const [r, setR] = useState({ rating_quality: 0, rating_accuracy: 0, rating_on_time: 0 });
  const [comment, setComment] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = list => {
    const ok = [...list].filter(f => PHOTO_TYPES.includes(f.type) && f.size <= 5 * 1024 * 1024);
    if (ok.length < list.length) toast('แนบได้เฉพาะรูป JPEG / PNG / WebP ไม่เกิน 5 MB');
    setFiles(f => [...f, ...ok].slice(0, 3));
  };
  const submit = async e => {
    e.preventDefault();
    if (REVIEW_ROWS.some(([k]) => !r[k])) { setErr('ให้ดาวให้ครบทั้ง 3 หัวข้อ'); return; }
    setBusy(true); setErr('');
    try {
      const out = await api(`/api/orders/${o.order_id}/review`, { body: { ...r, comment } });
      let failed = 0;
      for (const f of files) {
        const res = await fetch(`/api/reviews/${out.id}/photos`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f }).catch(() => null);
        if (!res?.ok) failed++;
      }
      toast(failed ? `บันทึกรีวิวแล้ว แต่แนบรูปไม่สำเร็จ ${failed} รูป` : `ขอบคุณที่ให้คะแนน ${shop.shop_name}`);
      onDone();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} className="modal o-modal" labelledBy={hid}>
      <form className="o-modal-in rv-form" onSubmit={submit}>
        <h2 id={hid}>ให้คะแนนร้าน {shop.shop_name}</h2>
        <p>คำสั่งซื้อ <span className="mono">{o.order_id}</span> • {o.file}</p>
        {REVIEW_ROWS.map(([k, label, sub]) => (
          <fieldset key={k} className="rv-row">
            <legend><b>{label}</b><small>{sub}</small></legend>
            <div className="rv-stars" role="radiogroup" aria-label={label}>
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" role="radio" aria-checked={r[k] === n} aria-label={`${n} ดาว`} className={n <= r[k] ? 'on' : ''} onClick={() => setR(v => ({ ...v, [k]: n }))}>★</button>
              ))}
              <span className="rv-word">{STAR_WORD[r[k]]}</span>
            </div>
          </fieldset>
        ))}
        <label className="rv-field" htmlFor={`${hid}-c`}>ความเห็นเพิ่มเติม (ไม่บังคับ)</label>
        <textarea id={`${hid}-c`} className="input" rows={3} maxLength={1000} value={comment} onChange={e => setComment(e.target.value)} placeholder="เล่าให้ลูกค้าคนอื่นฟัง เช่น งานเนียน ขนาดพอดี แพ็กมาดี" />
        <div className="rv-photos">
          {files.map((f, i) => <span key={i} className="rv-ph"><img loading="lazy" decoding="async" src={URL.createObjectURL(f)} alt="" /><button type="button" aria-label="เอารูปนี้ออก" onClick={() => setFiles(l => l.filter((_, j) => j !== i))}>×</button></span>)}
          {files.length < 3 && <label className="rv-add">+ รูปชิ้นงาน<input type="file" accept={PHOTO_TYPES.join(',')} multiple onChange={e => { pick(e.target.files); e.target.value = ''; }} /></label>}
        </div>
        {err && <p className="rv-err" role="alert">{err}</p>}
        <div className="rv-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'ส่งรีวิว'}</button>
        </div>
      </form>
    </Modal>
  );
}
