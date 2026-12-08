/**
 * @file src/components/storefront/CoverDialog.jsx
 * @description หน้าต่างเปลี่ยนภาพปกหน้าร้าน: เลือกภาพสำเร็จรูป 4 แบบ หรืออัปโหลดรูปของร้านเอง (PNG/JPG/WebP)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/components/Storefront.jsx, src/lib/api.js
 *               API: /api/seller/storefront/banner, /api/seller/storefront
 */
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { CoverBanner, IMG_TYPES, ImgIc, isPreset, PRESETS, rawUpload } from '../Storefront.jsx';
import { api } from '../../lib/api.js';

/* ---------- หน้าต่างเปลี่ยนภาพปก ---------- */
export function CoverDialog({ open, sf, onClose, onSaved }) {
  const toast = useToast();
  const ref = useRef(null), input = useRef(null);
  const [sel, setSel] = useState(sf.banner_url);
  const [file, setFile] = useState(null);       // { file, url } รูปใหม่ที่ยังไม่ได้อัปโหลด
  const [pos, setPos] = useState(sf.banner_position);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { setSel(sf.banner_url); setFile(null); setPos(sf.banner_position); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => file && URL.revokeObjectURL(file.url), [file]);

  const pickFile = e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!IMG_TYPES.includes(f.type)) return toast('ภาพปกต้องเป็นไฟล์ PNG, JPG หรือ WebP');
    if (f.size > 5 * 1024 * 1024) return toast('ภาพปกต้องไม่เกิน 5 MB');
    setFile({ file: f, url: URL.createObjectURL(f) }); setSel('upload'); setPos(50);
  };
  const photo = sel === 'upload' ? file?.url : !isPreset(sel) ? sel : null;
  const save = async () => {
    setBusy(true);
    try {
      let d;
      if (sel === 'upload' && file) d = await rawUpload(`/api/seller/storefront/banner?position=${pos}`, file.file);
      else d = await api('/api/seller/storefront', { method: 'PATCH', body: { banner_url: sel, banner_position: pos } });
      onSaved(d); toast('เปลี่ยนรูปปกแล้ว'); onClose();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };

  return (
    <dialog ref={ref} className="sf-dlg" aria-labelledby="sf-cover-h" onClose={onClose}>
      <div className="sf-dlg-body">
        <h2 id="sf-cover-h">เปลี่ยนรูปปก</h2>
        <div className="sf-preview">
          <CoverBanner sf={{ banner_url: photo || (isPreset(sel) ? sel : 'preset:blueprint'), banner_position: pos }} />
        </div>
        {photo && (
          <div className="field">
            <label htmlFor="sf-pos">เลื่อนตำแหน่งรูปแนวตั้ง</label>
            <input id="sf-pos" type="range" min="0" max="100" value={pos} onChange={e => setPos(+e.target.value)} aria-valuetext={`${pos}% จากด้านบน`} />
          </div>
        )}
        <fieldset className="sf-set">
          <legend>ภาพปกสำเร็จรูป</legend>
          <div className="sf-presets">
            {PRESETS.map(([k, label]) => (
              <button key={k} type="button" className={`sf-preset${sel === 'preset:' + k ? ' on' : ''}`} aria-pressed={sel === 'preset:' + k} onClick={() => setSel('preset:' + k)}>
                <span className={`sf-thumb sf-cover is-${k}`} /><span>{label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="sf-upload-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current.click()}><ImgIc /> อัปโหลดรูปจากเครื่อง</button>
          <span className="muted">PNG, JPG, WebP ไม่เกิน 5 MB แนะนำ 1600 × 400 px</span>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickFile} />
        </div>
        <div className="sf-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" disabled={busy || (sel === sf.banner_url && pos === sf.banner_position)} onClick={save}>{busy ? 'กำลังบันทึก…' : 'ใช้ภาพปกนี้'}</button>
        </div>
      </div>
    </dialog>
  );
}
