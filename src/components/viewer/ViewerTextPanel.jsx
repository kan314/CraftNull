/**
 * @file src/components/viewer/ViewerTextPanel.jsx
 * @description แผง "เพิ่มตัวอักษร" บนจอ 3 มิติ: ข้อความ ฟอนต์ ขนาด ความหนา/ความลึก มุมหมุน ตัวนูน/แกะสลัก และสี
 * @access Public
 * @dependencies src/lib/viewer/text.js
 *
 * [RULE] สีตัวอักษรเลือกได้ไม่เกิน 9 สี (สีพื้นฐาน + สีที่ร้านมี) เพราะพิมพ์หลายสีด้วย AMS ได้จำกัด
 */
import { FONTS } from '../../lib/viewer/text.js';

export default function ViewerTextPanel({ selText, setSelText, tOpts, setT, textTip, textColors, setTextOn, onRemove }) {
  return (
    <div className="v-text" role="dialog" aria-label="เพิ่มตัวอักษร">
      <h3>{selText ? 'แก้ตัวอักษรที่เลือก' : 'เพิ่มตัวอักษร'}<button type="button" aria-label="ปิด" onClick={() => setTextOn(false)}>×</button></h3>
      <input className="input" value={tOpts.text} maxLength={40} aria-label="ข้อความ" placeholder="ข้อความ" onChange={e => setT({ text: e.target.value })} />
      <div className="row2">
        <label>ฟอนต์<select className="input" value={tOpts.font} onChange={e => setT({ font: e.target.value })}>{Object.entries(FONTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>ขนาด (mm)<input className="input mono" type="number" min="1" max="60" step="0.5" value={tOpts.size} onChange={e => setT({ size: e.target.value })} /></label>
        <label>{tOpts.mode === 'deboss' ? 'ความลึก (mm)' : 'ความหนา (mm)'}<input className="input mono" type="number" min="0.2" max="10" step="0.1" value={tOpts.depth} onChange={e => setT({ depth: e.target.value })} /></label>
        <label>หมุน ({tOpts.angle}°)<input type="range" min="-180" max="180" step="5" value={tOpts.angle} onChange={e => setT({ angle: +e.target.value })} /></label>
      </div>
      <div className="seg2" role="group" aria-label="โหมดตัวอักษร">
        <button type="button" aria-pressed={tOpts.mode === 'emboss'} onClick={() => setT({ mode: 'emboss' })}>ตัวนูน (Emboss)</button>
        <button type="button" aria-pressed={tOpts.mode === 'deboss'} onClick={() => setT({ mode: 'deboss' })}>แกะสลัก (Deboss)</button>
      </div>
      <div><span style={{ color: 'var(--text-2)' }}>สีตัวอักษร (พิมพ์หลายสีด้วย AMS)</span>
        <div className="sw">{textColors.map(c => <button key={c} type="button" style={{ background: c }} aria-label={`สี ${c}`} aria-pressed={tOpts.color.toLowerCase() === c.toLowerCase()} onClick={() => setT({ color: c })} />)}</div>
      </div>
      <p className="tip">{textTip || (selText ? 'ลากตัวอักษรเพื่อย้ายตำแหน่งบนผิว' : 'เลื่อนเมาส์บนชิ้นงานเพื่อดูตำแหน่ง แล้วคลิกเพื่อวาง')}</p>
      {selText && <div className="acts">
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSelText(null)}>วางอันใหม่</button>
        <button type="button" className="btn btn-sm btn-ghost" style={{ color: '#B91C1C' }} onClick={() => { onRemove(selText); setSelText(null); }}>ลบตัวอักษรนี้</button>
      </div>}
    </div>
  );
}
