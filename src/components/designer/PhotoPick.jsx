/**
 * @file src/components/designer/PhotoPick.jsx
 * @description กล่องแนบรูปอ้างอิงในหน้าต่างบรีฟ (ลากวางหรือเลือก ไม่เกิน 3 รูป) พร้อมย่อรูปในเบราว์เซอร์
 * @access Public
 * @dependencies src/lib/designers.js, src/lib/toast.jsx
 *
 * [RULE] ย่อด้านยาวไม่เกิน 1600 px และแปลงเป็น JPEG ก่อนส่ง → ส่งเร็ว และตัดพิกัด GPS ที่ติดมากับรูปถ่ายออก
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { MAX_PHOTOS } from '../../lib/designers.js';

const MAX_SIDE = 1600;

async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d');
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);   // PNG พื้นใส → พื้นขาว
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return { id: crypto.randomUUID?.() || String(Math.random()), name: file.name, url: c.toDataURL('image/jpeg', 0.85) };
}

export default function PhotoPick({ photos, setPhotos }) {
  const toast = useToast();
  const [drag, setDrag] = useState(false), [busy, setBusy] = useState(false);
  const left = MAX_PHOTOS - photos.length;

  // [PROCESS] เลือก/ลากรูป → ตัดให้เหลือเท่าที่ว่าง → ย่อทีละรูป → แสดงตัวอย่าง
  const add = async files => {
    const list = [...files];
    if (!list.length || busy) return;
    if (list.length > left) toast(`แนบรูปได้ไม่เกิน ${MAX_PHOTOS} รูป`);
    setBusy(true);
    const ok = [];
    for (const f of list.slice(0, left)) {
      try { ok.push(await shrink(f)); } catch { toast(`เปิดรูป ${f.name} ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP`); }
    }
    setPhotos(p => [...p, ...ok].slice(0, MAX_PHOTOS));
    setBusy(false);
  };
  const over = on => e => { e.preventDefault(); setDrag(on); };

  return (
    <div className="bf-photos">
      {photos.map(p => (
        <span key={p.id} className="bf-thumb"><img src={p.url} alt={p.name} decoding="async" />
          <button type="button" aria-label={`ลบรูป ${p.name}`} onClick={() => setPhotos(list => list.filter(x => x.id !== p.id))}>×</button></span>
      ))}
      {left > 0 && (
        <label className={`bf-drop${drag ? ' is-drag' : ''}`} onDragEnter={over(true)} onDragOver={over(true)} onDragLeave={over(false)}
          onDrop={e => { over(false)(e); add(e.dataTransfer.files); }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4" /></svg>
          <span>{busy ? 'กำลังเตรียมรูป…' : photos.length ? `เพิ่มรูป (อีก ${left})` : `แนบรูปภาพอ้างอิง / รูปชิ้นงานจริง (ไม่เกิน ${MAX_PHOTOS} รูป)`}</span>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="แนบรูปอ้างอิง" onChange={e => { add(e.target.files); e.target.value = ''; }} />
        </label>
      )}
    </div>
  );
}
