/**
 * @file src/components/storefront/AddWorkDialog.jsx
 * @description หน้าต่างเพิ่มรูปผลงานของร้าน: รูป ชื่อ หมวด วัสดุ และรายละเอียด
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/components/Storefront.jsx, src/lib/api.js
 *               API: /api/seller/works
 */
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { IMG_TYPES, ImgIc, rawUpload } from '../Storefront.jsx';
import { api } from '../../lib/api.js';

/* ---------- เพิ่มรูปผลงาน ---------- */
const WORK_CATS = ['อะไหล่วิศวกรรม', 'โมเดลตั้งโชว์', 'Smart Home', 'Mixed Media'];
const WORK_MATS = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'Resin'];
export function AddWorkDialog({ open, onClose, onAdded }) {
  const toast = useToast();
  const ref = useRef(null), input = useRef(null);
  const blank = { title: '', material_used: 'PLA', category: WORK_CATS[0], color_hex: '#334155' };
  const [f, setF] = useState(blank);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { setF(blank); setPhoto(null); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  const pick = e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!IMG_TYPES.includes(file.type)) return toast('รูปผลงานต้องเป็นไฟล์ PNG, JPG หรือ WebP');
    if (file.size > 5 * 1024 * 1024) return toast('รูปผลงานต้องไม่เกิน 5 MB');
    setPhoto({ file, url: URL.createObjectURL(file) });
  };
  const submit = async e => {
    e.preventDefault();
    if (!photo) return toast('เลือกรูปถ่ายชิ้นงานก่อน');
    setBusy(true);
    try {
      const w = await api('/api/seller/works', { body: { ...f, layer_height_mm: 0.2, is_public: true } });
      let dims = '';
      try { const b = await createImageBitmap(photo.file); dims = `?width=${b.width}&height=${b.height}`; b.close(); } catch { /* ไม่จำเป็น */ }
      await rawUpload(`/api/seller/works/${w.showcase_id}/image${dims}`, photo.file);
      toast('เพิ่มรูปผลงานแล้ว ลูกค้าเห็นทันที'); onAdded(); onClose();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };

  return (
    <dialog ref={ref} className="sf-dlg" aria-labelledby="sf-work-h" onClose={onClose}>
      <form className="sf-dlg-body" onSubmit={submit}>
        <h2 id="sf-work-h">เพิ่มรูปผลงาน</h2>
        <button type="button" className={`sf-drop${photo ? ' has' : ''}`} onClick={() => input.current.click()}>
          {photo ? <img src={photo.url} alt="รูปผลงานที่เลือก" /> : <><ImgIc /><span>เลือกรูปถ่ายชิ้นงานจริง</span><small>PNG, JPG, WebP ไม่เกิน 5 MB</small></>}
        </button>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
        <div className="field"><label htmlFor="sf-w-t">ชื่อผลงาน</label>
          <input id="sf-w-t" className="input" required minLength={3} maxLength={120} placeholder="เช่น ขายึดกล้องติดหมวก" value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} /></div>
        <fieldset className="sf-set">
          <legend>วัสดุที่ใช้</legend>
          <div className="sf-pills">
            {WORK_MATS.map(m => <button key={m} type="button" aria-pressed={f.material_used === m} className={f.material_used === m ? 'on' : ''} onClick={() => setF(x => ({ ...x, material_used: m }))}>{m}</button>)}
          </div>
        </fieldset>
        <div className="two-col sf-two">
          <div className="field"><label htmlFor="sf-w-c">หมวดหมู่</label>
            <select id="sf-w-c" className="input" value={f.category} onChange={e => setF(x => ({ ...x, category: e.target.value }))}>{WORK_CATS.map(c => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label htmlFor="sf-w-h">สีชิ้นงาน</label>
            <input id="sf-w-h" type="color" className="sf-color" value={f.color_hex} onChange={e => setF(x => ({ ...x, color_hex: e.target.value }))} /></div>
        </div>
        <div className="sf-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังอัปโหลด…' : 'เพิ่มผลงาน'}</button>
        </div>
      </form>
    </dialog>
  );
}
