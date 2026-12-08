/**
 * @file src/components/ScalePanel.jsx
 * @description แผงกำหนดขนาดและสเกลชิ้นงาน (เปิดจากปุ่ม Scale บนแถบเครื่องมือของจอ 3 มิติ)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * - ขนาดจริง X (กว้าง) / Y (ลึก) / Z (สูง) เป็น mm
 * - สเกล % + ปุ่มลัด 50 / 100 / 150 / 200%
 * - ล็อกสัดส่วน (โซ่): เปิด = แก้แกนเดียว อีกสองแกนตามสัดส่วน / ปิด = ยืดเฉพาะแกนนั้น
 * - ปรับพอดีฐานพิมพ์: ใหญ่ที่สุดที่ยังลงเครื่องของร้านได้ (คงสัดส่วน)
 * ค่าเปลี่ยนเมื่อไร หน้า /quote คิดน้ำหนัก เวลาพิมพ์ และราคาใหม่ทันที (ขนาดมาจาก parts[].scale)
 */
import { useEffect, useState } from 'react';

const AX = [['x', 'X', 'กว้าง'], ['y', 'Y', 'ลึก'], ['z', 'Z', 'สูง']];
const r1 = v => String(+v.toFixed(1));

/* ช่องตัวเลขที่พิมพ์ได้อิสระ (ไม่กระโดดระหว่างพิมพ์) และส่งค่าทันทีเมื่อเป็นตัวเลขที่ใช้ได้ */
function NumIn({ value, onCommit, min, label, suffix, id }) {
  const [txt, setTxt] = useState(value);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setTxt(value); }, [value, focus]);
  const push = v => { const n = parseFloat(v); if (Number.isFinite(n) && n >= min) onCommit(n); };
  return (
    <span className="sp-in">
      <input id={id} className="mono" inputMode="decimal" aria-label={label} value={txt}
        onFocus={() => setFocus(true)}
        onChange={e => { setTxt(e.target.value); push(e.target.value); }}
        onBlur={() => { setFocus(false); setTxt(value); }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <i>{suffix}</i>
    </span>
  );
}

const Chain = ({ on }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    {on ? <path d="M8.5 11.5l3-3M7 9.5 5.5 11a2.5 2.5 0 0 0 3.5 3.5l1.5-1.5M13 10.5l1.5-1.5A2.5 2.5 0 0 0 11 5.5L9.5 7" />
      : <path d="M7 9.5 5.5 11a2.5 2.5 0 0 0 3.5 3.5l1.5-1.5M13 10.5l1.5-1.5A2.5 2.5 0 0 0 11 5.5L9.5 7M4 4l2 2M16 16l-2-2" />}
  </svg>
);

export default function ScalePanel({ part, dims, printer, onScale, onFit, onClose }) {
  const [lock, setLock] = useState(true);
  const sc = part.scale;
  const base = { x: dims.x / sc.x, y: dims.y / sc.y, z: dims.z / sc.z };   // ขนาดที่ 100%
  const uniform = Math.abs(sc.x - sc.y) < 1e-6 && Math.abs(sc.y - sc.z) < 1e-6;
  const pct = sc.x * 100;

  const setAxis = (a, mm) => {
    const k = mm / base[a];
    if (lock) { const r = k / sc[a]; onScale({ x: sc.x * r, y: sc.y * r, z: sc.z * r }); }
    else onScale({ ...sc, [a]: k });
  };
  // % ใช้กับทุกแกน: ล็อกอยู่ = คงสัดส่วนที่ยืดไว้ (อิงแกน X) / ปุ่มลัด = ทุกแกนเท่ากันพอดี
  const setPct = p => { const r = p / 100 / sc.x; onScale(lock ? { x: sc.x * r, y: sc.y * r, z: sc.z * r } : { x: p / 100, y: p / 100, z: p / 100 }); };
  const fits = dims.x <= printer.x && dims.y <= printer.y && dims.z <= printer.z;

  return (
    <div className="v-text v-scale" role="dialog" aria-label="กำหนดขนาดและสเกล">
      <h3>ขนาดและสเกล<button type="button" aria-label="ปิด" onClick={onClose}>×</button></h3>
      <div className="sp-dims">
        <div className="sp-axes">
          {AX.map(([a, A, th]) => (
            <label key={a} htmlFor={`sp-${a}`}><span><b className={`ax-${a}`}>{A}</b> {th}</span>
              <NumIn id={`sp-${a}`} value={r1(dims[a])} min={0.1} label={`${A} ${th} มิลลิเมตร`} suffix="mm" onCommit={v => setAxis(a, v)} />
            </label>
          ))}
        </div>
        <button type="button" className={`sp-lock${lock ? ' on' : ''}`} aria-pressed={lock} onClick={() => setLock(v => !v)}
          title={lock ? 'ล็อกสัดส่วนอยู่: แก้แกนหนึ่ง อีกสองแกนตามสัดส่วน' : 'ปลดล็อกแล้ว: ยืดเฉพาะแกนที่แก้'} aria-label="ล็อกสัดส่วน"><Chain on={lock} /></button>
      </div>
      <label htmlFor="sp-pct" className="sp-pct"><span>สเกล{uniform ? '' : ' (อิงแกน X)'}</span>
        <NumIn id="sp-pct" value={r1(pct)} min={1} label="สเกลเปอร์เซ็นต์" suffix="%" onCommit={setPct} />
      </label>
      <div className="sp-quick" role="group" aria-label="สเกลด่วน">
        {[50, 100, 150, 200].map(p => (
          <button key={p} type="button" aria-pressed={uniform && Math.abs(pct - p) < .05} onClick={() => onScale({ x: p / 100, y: p / 100, z: p / 100 })}>{p}%</button>
        ))}
      </div>
      <button type="button" className="btn btn-sm btn-secondary sp-fit" onClick={onFit}>ปรับพอดีฐานพิมพ์ {printer.x} × {printer.y} × {printer.z} mm</button>
      <p className="tip">{fits ? `ขนาดที่ 100%: ${r1(base.x)} × ${r1(base.y)} × ${r1(base.z)} mm` : 'ใหญ่เกินพื้นที่พิมพ์ของร้านนี้ ลองกด "ปรับพอดีฐานพิมพ์"'}</p>
    </div>
  );
}
