/**
 * @file src/components/viewer/ViewerToolbar.jsx
 * @description แถบเครื่องมือแนวตั้งบนจอ 3 มิติ: วางราบ, หมุน 90°, ไฮไลต์ส่วนยื่น, เพิ่มตัวอักษร, ปรับขนาด, โหมดเลื่อนมุมมอง, มุมมอง Isometric
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */

const Icon = ({ d }) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={d} /></svg>;

export default function ViewerToolbar({ layFlat, rotate90, overhang, setOverhang, textOn, setTextOn, scaleOn, onScaleToggle, panMode, setPanMode, frame }) {
  return (
    <div className="v-tools" role="toolbar" aria-label="เครื่องมือจัดวางชิ้นงาน" aria-orientation="vertical">
      <button type="button" onClick={layFlat} title="จัดวางแนบฐานอัตโนมัติ" aria-label="จัดวางแนบฐานอัตโนมัติ"><Icon d="M3 16h14M6 12.5h8l-1.5-6h-5zM10 3v2" /></button>
      <button type="button" onClick={rotate90} title="หมุน 90°" aria-label="หมุน 90 องศา"><Icon d="M15.5 9A5.5 5.5 0 1 0 14 13M15.5 4.5V9H11" /></button>
      <button type="button" onClick={() => setOverhang(v => !v)} aria-pressed={overhang} className={overhang ? 'on' : ''} title="ไฮไลต์จุดที่ต้องมีซัพพอร์ต (Overhang)" aria-label="เปิดหรือปิดไฮไลต์จุดรองรับ"><Icon d="M3 15h14M5 15V8h10M15 8l-3-3M5 11.5h4" /></button>
      <button type="button" onClick={() => setTextOn(v => !v)} aria-pressed={textOn} className={textOn ? 'on' : ''} title="เพิ่มตัวอักษรบนผิวชิ้นงาน (Add Text)" aria-label="เพิ่มตัวอักษรบนผิวชิ้นงาน"><span className="t-ico" aria-hidden="true">T</span></button>
      <button type="button" onClick={() => onScaleToggle?.(!scaleOn)} aria-pressed={scaleOn} className={scaleOn ? 'on' : ''} title="กำหนดขนาดและสเกล (Scale / Resize)" aria-label="กำหนดขนาดและสเกล"><Icon d="M11.5 3.5h5v5M16.5 3.5 11 9M8.5 16.5h-5v-5M3.5 16.5 9 11" /></button>
      <span className="v-tools-sep" />
      <button type="button" onClick={() => setPanMode(v => !v)} aria-pressed={panMode} className={panMode ? 'on' : ''} title="โหมดเลื่อนมุมมอง (Pan) สำหรับทัชแพด" aria-label="โหมดเลื่อนมุมมอง"><Icon d="M7 10V4.5a1.2 1.2 0 0 1 2.4 0V9M9.4 9V3.5a1.2 1.2 0 0 1 2.4 0V9M11.8 9V4.5a1.2 1.2 0 0 1 2.4 0V11c0 3.2-2 5.5-5 5.5-2 0-3.2-1-4.3-2.8L3.4 11a1.2 1.2 0 0 1 2-1.3L7 12" /></button>
      <button type="button" onClick={() => frame(true)} title="มุมมอง Isometric (รีเซ็ตมุมกล้อง)" aria-label="รีเซ็ตเป็นมุมมอง Isometric"><Icon d="M10 2.8 16.5 6.5v7L10 17.2 3.5 13.5v-7L10 2.8ZM3.5 6.5 10 10.2l6.5-3.7M10 10.2v7" /></button>
    </div>
  );
}
