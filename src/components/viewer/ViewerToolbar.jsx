/**
 * @file src/components/viewer/ViewerToolbar.jsx
 * @description แถบเครื่องมือแนวตั้งบนจอ 3 มิติ: ปกติเห็นแค่ ปรับขนาด / รีเซ็ตมุมมอง / ปุ่มกางเครื่องมือ
 *              กางแล้วเห็น วางราบ, หมุน 90°, ไฮไลต์ส่วนยื่น, เพิ่มตัวอักษร, เหรียญเทียบขนาด, โหมดเลื่อนมุมมอง
 * @access Public
 * @dependencies ไม่มี
 */
import { useState } from 'react';

const Icon = ({ d }) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={d} /></svg>;

export default function ViewerToolbar({ layFlat, rotate90, overhang, setOverhang, tool, setTool, coinOn, setCoinOn, panMode, setPanMode, frame }) {
  const [more, setMore] = useState(false);
  const btn = (label, d, onClick, on) => (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={on} className={on ? 'on' : ''}>{typeof d === 'string' ? <Icon d={d} /> : d}</button>
  );
  const pick = k => () => setTool(tool === k ? null : k);
  // [RULE] เครื่องมือที่ซ่อนอยู่แต่เปิดใช้ค้างไว้ → ปุ่มกางมีจุดบอก ลูกค้าหาที่ปิดเจอ
  const active = overhang || tool === 'text' || coinOn || panMode;
  return (
    <div className="v-tools" role="toolbar" aria-label="เครื่องมือจัดวางชิ้นงาน" aria-orientation="vertical">
      {btn('กำหนดขนาดและสเกล', 'M11.5 3.5h5v5M16.5 3.5 11 9M8.5 16.5h-5v-5M3.5 16.5 9 11', pick('scale'), tool === 'scale')}
      {btn('รีเซ็ตมุมมอง', 'M10 2.8 16.5 6.5v7L10 17.2 3.5 13.5v-7L10 2.8ZM3.5 6.5 10 10.2l6.5-3.7M10 10.2v7', () => frame(true))}
      <span className="v-tools-sep" />
      {more && <>
        {btn('จัดวางแนบฐานอัตโนมัติ', 'M3 16h14M6 12.5h8l-1.5-6h-5zM10 3v2', layFlat)}
        {btn('หมุน 90°', 'M15.5 9A5.5 5.5 0 1 0 14 13M15.5 4.5V9H11', rotate90)}
        {btn('ไฮไลต์จุดที่ต้องมีซัพพอร์ต', 'M3 15h14M5 15V8h10M15 8l-3-3M5 11.5h4', () => setOverhang(v => !v), overhang)}
        {btn('เพิ่มตัวอักษรบนผิวชิ้นงาน', <span className="t-ico" aria-hidden="true">T</span>, pick('text'), tool === 'text')}
        {btn('เทียบขนาดกับเหรียญ 10 บาท', <span className="c-ico" aria-hidden="true">10</span>, () => setCoinOn(v => !v), coinOn)}
        {btn('โหมดเลื่อนมุมมอง สำหรับทัชแพด', 'M7 10V4.5a1.2 1.2 0 0 1 2.4 0V9M9.4 9V3.5a1.2 1.2 0 0 1 2.4 0V9M11.8 9V4.5a1.2 1.2 0 0 1 2.4 0V11c0 3.2-2 5.5-5 5.5-2 0-3.2-1-4.3-2.8L3.4 11a1.2 1.2 0 0 1 2-1.3L7 12', () => setPanMode(v => !v), panMode)}
      </>}
      <button type="button" className={`v-more${active && !more ? ' has-on' : ''}`} aria-expanded={more} title={more ? 'ซ่อนเครื่องมือ' : 'เครื่องมือเพิ่มเติม'} aria-label={more ? 'ซ่อนเครื่องมือ' : 'เครื่องมือเพิ่มเติม'}
        onClick={() => setMore(m => !m)}><Icon d={more ? 'M5 12l5-5 5 5' : 'M4.5 10h.01M10 10h.01M15.5 10h.01'} /></button>
    </div>
  );
}
