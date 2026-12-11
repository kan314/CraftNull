/**
 * @file src/components/FilePick.jsx
 * @description ช่องเลือกไฟล์แบบกล่อง (คลิกหรือลากไฟล์มาวาง)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * แทน <input type="file"> หน้าตาเดิมของเบราว์เซอร์ — input จริงยังอยู่ข้างใน (ซ่อนด้วย sr-only)
 * จึงกด Tab / Enter / Space ได้ และ inputRef ใช้ล้างค่าได้เหมือนเดิม
 */
import { useEffect, useState } from 'react';
import './file-pick.css';

const ICONS = {
  model: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></svg>,
  photo: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m3 17 5-5 4 4 3-3 6 6" /></svg>,
};
const size = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function FilePick({ id, inputRef, accept, file, onPick, kind = 'model', title, types, busy, busyText = 'กำลังอ่านไฟล์…', disabled }) {
  const [over, setOver] = useState(false);
  const [thumb, setThumb] = useState(null);
  useEffect(() => {
    if (kind !== 'photo' || !file) { setThumb(null); return; }
    const u = URL.createObjectURL(file); setThumb(u);
    return () => URL.revokeObjectURL(u);
  }, [file, kind]);
  const clear = () => { if (inputRef?.current) inputRef.current.value = ''; onPick(null); };
  const drop = e => {
    e.preventDefault(); setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f && !disabled && !busy) onPick(f);
  };
  return (
    <div className={`fpick${file ? ' has-file' : ''}${over ? ' is-over' : ''}${disabled ? ' is-off' : ''}${busy ? ' is-busy' : ''}`}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <label className="fpick-main" htmlFor={id}>
        <span className="fpick-ic" aria-hidden="true">{thumb ? <img loading="lazy" decoding="async" src={thumb} alt="" /> : ICONS[kind]}</span>
        <span className="fpick-txt">
          {file ? <>
            <b className="fpick-name">{file.name}</b>
            <span className="fpick-sub mono">{busy ? busyText : size(file.size)}</span>
          </> : <>
            <b>{title}</b>
            <span className="fpick-sub">คลิกเพื่อเลือก หรือลากไฟล์มาวาง · <span className="mono">{types}</span></span>
          </>}
        </span>
        <span className="btn btn-sm btn-secondary fpick-btn" aria-hidden="true">{file ? 'เปลี่ยนไฟล์' : 'เลือกไฟล์'}</span>
        <input id={id} ref={inputRef} className="sr-only" type="file" accept={accept} disabled={disabled || busy}
          onChange={e => onPick(e.target.files[0] || null)} />
      </label>
      {file && !busy && <button type="button" className="fpick-x" onClick={clear} aria-label={`เอาไฟล์ ${file.name} ออก`}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m4 4 8 8M12 4l-8 8" /></svg>
      </button>}
    </div>
  );
}
