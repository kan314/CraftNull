/**
 * @file src/components/product/ProductOptions.jsx
 * @description ชิ้นส่วนของหน้าสินค้า: แกลเลอรีรูป/โมเดล 3 มิติ, ปุ่มตัวเลือก, จานสี, แถบเลื่อนค่า และคำนวณความสว่างของสี (เลือกสีตัวอักษรให้อ่านออก)
 * @access Public
 * @dependencies src/components/ModelMini.jsx (โหลดแบบ lazy)
 */
import { lazy, Suspense, useState } from 'react';

// โมเดล 3 มิติโหลดแบบ lazy — เปิดหน้าสินค้าเร็ว ไม่ต้องรอ three.js จนกว่าผู้ใช้กดดู 3D
const ModelMini = lazy(() => import('../ModelMini.jsx'));

export function Gallery({ p }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(null);          // { x, y } % ตำแหน่งเมาส์
  const [full, setFull] = useState(false);
  const [show3d, setShow3d] = useState(false);
  const imgs = p.images;
  return (
    <div className="pd-gal">
      <div className="pd-main">
        {show3d ? <Suspense fallback={<div className="pd-ph" />}><ModelMini meshId={p.mesh_id} color={p.color} height={460} /></Suspense>
          : imgs.length ? (
            <button type="button" className="pd-zoom" onClick={() => setFull(true)} aria-label="ดูรูปเต็มจอ"
              onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setZoom({ x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }); }}
              onPointerLeave={() => setZoom(null)}>
              <img src={imgs[i]} alt={p.title} decoding="async" fetchpriority="high" style={zoom ? { transform: 'scale(2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined} />
            </button>
          ) : <div className="pd-ph">ร้านยังไม่ได้ใส่รูปสินค้า</div>}
      </div>
      {(imgs.length > 1 || p.mesh_id) && (
        <div className="pd-thumbs" role="tablist" aria-label="รูปสินค้า">
          {imgs.map((u, k) => <button key={u} type="button" role="tab" aria-selected={!show3d && k === i} onClick={() => { setShow3d(false); setI(k); }}><img loading="lazy" decoding="async" src={u} alt={`มุมที่ ${k + 1}`} /></button>)}
          {p.mesh_id && <button type="button" role="tab" aria-selected={show3d} className="pd-3d" onClick={() => setShow3d(true)}>3D<small>หมุนดู</small></button>}
        </div>
      )}
      {full && <div className="pd-full" onPointerDown={() => setFull(false)} role="dialog" aria-label="รูปสินค้าเต็มจอ"><img loading="lazy" decoding="async" src={imgs[i]} alt={p.title} /><button type="button" aria-label="ปิด">×</button></div>}
    </div>
  );
}

export function Pills({ label, items, value, onPick }) {
  return (
    <div className="pd-opt">
      <span className="pd-l">{label}</span>
      <div className="pd-pills" role="radiogroup" aria-label={label}>
        {items.map(([k, t, sub]) => <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? 'is-on' : ''} onClick={() => onPick(k)}>{t}{sub && <small>{sub}</small>}</button>)}
      </div>
    </div>
  );
}

export function Swatches({ label, colors, value, onPick }) {
  return (
    <div className="pd-opt">
      <span className="pd-l">{label} <b>{colors.find(c => c.color_hex === value)?.color_name || ''}</b></span>
      <div className="pd-sw" role="radiogroup" aria-label={label}>
        {colors.map(c => <button key={c.color_hex} type="button" role="radio" aria-checked={value === c.color_hex} title={c.color_name} aria-label={c.color_name}
          className={value === c.color_hex ? 'is-on' : ''} style={{ '--c': c.color_hex }} onClick={() => onPick(c.color_hex)} />)}
      </div>
    </div>
  );
}

export const Range = ({ id, label, unit, min, max, step, value, onChange }) => (
  <div className="cz-range">
    <label htmlFor={id}>{label} <b className="mono">{value}{unit}</b></label>
    <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
  </div>
);

export function lum(hex) {
  const n = parseInt(String(hex).slice(1, 7), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
}
