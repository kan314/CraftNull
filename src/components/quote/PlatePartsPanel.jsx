/**
 * @file src/components/quote/PlatePartsPanel.jsx
 * @description รายการ "ชิ้นงานบนฐาน" ในแผงขวาของหน้า /quote: เลือกชิ้น, ลบ, ย่อ/ขยาย %, ตำแหน่ง X/Y, ขนาดเดิม, จัดเรียงอัตโนมัติ
 * @access Public
 * @dependencies src/lib/plate.js
 */
import { clampPos, fmtDims, isUniform, partDims } from '../../lib/plate.js';

/**
 * [RULE] แถบเลื่อนสเกล 10–400% / ช่องพิมพ์ตัวเลข 1–1000% (ย่อ/ขยายแบบคงสัดส่วน)
 * [RULE] ตำแหน่ง X/Y นับจากกลางฐาน และถูกจำกัดไม่ให้ชิ้นงานล้นฐานของร้านที่เลือก
 * @param {object} props
 * @param {object} props.plate คืนค่าจาก usePlateParts()
 * @param {object} props.selPart ชิ้นที่เลือกอยู่
 * @param {{x:number,y:number}} props.printer ขนาดฐานของร้าน
 * @param {string} props.dims กรอบรวมทั้งฐาน (ข้อความ)
 */
export default function PlatePartsPanel({ plate, selPart, printer, dims }) {
  const { parts, setSel, removePart, scaleBy, scalePart, patchPart, arrangeAll } = plate;
  return (
    <div className="opt plate"><h2>ชิ้นงานบนฐาน <span>{parts.length} ไฟล์ • กรอบรวม {dims}</span></h2>
      <ul className="plist">
        {parts.map(p => (
          <li key={p.id} className={p.id === selPart.id ? 'on' : ''}>
            <button type="button" className="pick" aria-pressed={p.id === selPart.id} onClick={() => setSel(p.id)}>
              <span className="nm">{p.name}</span><span className="mono">{fmtDims(partDims(p))}</span>
            </button>
            <button type="button" className="rm" aria-label={`เอา ${p.name} ออกจากฐาน`} onClick={() => removePart(p.id)}>×</button>
          </li>
        ))}
      </ul>
      <div className="ptools">
        <div className="range-row"><label htmlFor="pScale">ย่อ/ขยาย {selPart.name}</label>
          <span className="scale-in"><input className="mono" type="number" min="1" max="1000" step="1" aria-label="สเกลเปอร์เซ็นต์" value={Math.round(selPart.scale.x * 100)}
            onChange={e => { const v = +e.target.value; if (v >= 1 && v <= 1000) scaleBy(selPart, v / 100); }} />%</span>
          <input type="range" id="pScale" min="10" max="400" step="1" value={Math.min(400, Math.max(10, Math.round(selPart.scale.x * 100)))} onChange={e => scaleBy(selPart, +e.target.value / 100)} />
        </div>
        <div className="pos">
          <label>X <input className="input mono" type="number" step="1" value={Math.round(selPart.x)} onChange={e => patchPart(selPart.id, { x: clampPos(+e.target.value, printer.x - partDims(selPart).x) })} /></label>
          <label>Y <input className="input mono" type="number" step="1" value={Math.round(-selPart.z)} onChange={e => patchPart(selPart.id, { z: -clampPos(+e.target.value, printer.y - partDims(selPart).y) })} /></label>
          <span className="muted">mm จากกลางฐาน</span>
        </div>
        <div className="prow">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => scalePart(selPart.id, { x: 1, y: 1, z: 1 })} disabled={isUniform(selPart.scale) && selPart.scale.x === 1}>ขนาดเดิม 100%</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => arrangeAll(printer)}>จัดเรียงอัตโนมัติ</button>
        </div>
      </div>
    </div>
  );
}
