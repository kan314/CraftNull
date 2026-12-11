/**
 * @file src/components/quote/ModelStage.jsx
 * @description พื้นที่พรีวิว 3 มิติด้านซ้ายของหน้า /quote: ลากวางไฟล์, ชิปขนาด, แถบเตือนหน่วยผิด, แผง Scale,
 *              ข้อความเตือน, ลายน้ำ PREVIEW และแถบ "กำลังผ่าชิ้นงาน"
 * @access Public
 * @dependencies src/components/ModelViewer.jsx (three.js), src/lib/geometry.js (หน่วยไฟล์)
 */
import { useState } from 'react';
import ModelViewer from '../ModelViewer.jsx';
import ScalePanel from '../ScalePanel.jsx';
import BriefLink from '../designer/BriefLink.jsx';
import { CubeIcon } from '../Icons.jsx';
import { ACCEPT_ATTR } from '../../lib/files.js';
import { UNITS } from '../../lib/geometry.js';
import { fmtDims, fmtRaw, partDims } from '../../lib/plate.js';

/** [RULE] ลายน้ำ "CraftNull PREVIEW" เต็มพื้นที่ — กันนำภาพพรีวิวไปใช้ต่อ */
const WATERMARK = Array.from({ length: 72 }, (_, i) => <span key={i}>CraftNull PREVIEW</span>);

/** ปุ่ม/ช่องเลือกไฟล์ (เลือกได้หลายไฟล์) */
const FileInput = ({ label, onFiles }) => (
  <input type="file" multiple accept={ACCEPT_ATTR} aria-label={label} onChange={e => { if (e.target.files.length) onFiles(e.target.files); e.target.value = ''; }} />
);

/**
 * @param {object} props
 * @param {object} props.plate คืนค่าจาก usePlateParts()
 * @param {object|null} props.selPart ชิ้นที่เลือกอยู่
 * @param {object} props.shop ร้านที่เลือก (ขนาดฐาน printer)
 * @param {object|null} props.model งานรวม 1 ฐาน
 * @param {object} props.view { tool: null|'scale'|'text', setTool, coinOn, setCoinOn } ใช้ร่วมกับ AdvancedOptions
 * @param {object|null} props.alert ข้อความเตือนที่จะแสดง
 */
export default function ModelStage({ plate, selPart, shop, model, alert, fits, palette, colorHex, cyber, restore, onTexts, view }) {
  const { parts, slicing, fitKey, setSel, patchPart, measured, setUnit, scalePart, fitToPlate, loadFiles, removePart } = plate;
  const [dragOver, setDragOver] = useState(false);
  const drag = on => e => { e.preventDefault(); setDragOver(on); };
  // แถบเตือนหน่วยผิดของชิ้นที่เลือก (ปิดแล้วไม่แสดงอีก)
  const warnPart = parts.find(p => p.id === selPart?.id && p.unitWarn && !p.unitWarn.closed);
  return (
    <section className={`viewer${dragOver ? ' drag-over' : ''}`} aria-label="พรีวิวโมเดล 3 มิติ"
      onDragEnter={drag(true)} onDragOver={drag(true)} onDragLeave={drag(false)}
      onDrop={e => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) loadFiles(e.dataTransfer.files); }}>
      <ModelViewer parts={parts} selected={selPart?.id} onSelect={setSel} onMove={(id, x, z) => patchPart(id, { x, z })} onTexts={onTexts} onMeasure={measured} fitKey={fitKey} tool={view.tool} setTool={view.setTool} coinOn={view.coinOn} setCoinOn={view.setCoinOn} palette={palette} color={colorHex} printer={shop.printer} fits={fits} cyber={cyber} restoreTexts={restore?.texts} restoreKey={restore?.key} />
      {!parts.length && !slicing && (
        <div className="v-start">
          <label className="v-empty">
            <strong>ใส่ไฟล์</strong>
            <span className="muted">.STL .3MF .OBJ .STEP ใส่ได้หลายไฟล์</span>
            <FileInput label="ใส่ไฟล์โมเดล" onFiles={loadFiles} />
          </label>
          <BriefLink />
        </div>
      )}
      <div className="wm" aria-hidden="true">{WATERMARK}</div>
      {parts.length > 0 && <div className="v-top">
        <span className="chip" id="fileChip"><CubeIcon size={16} /><span title={selPart.name}>{selPart.name}</span>
          <button type="button" className="v-chip-x" aria-label={`เอา ${selPart.name} ออกจากฐาน`} onClick={() => removePart(selPart.id)}>×</button></span>
        <span className="chip"><span className="muted">ขนาด</span><span className="mono">{fmtDims(partDims(selPart))}</span></span>
        <span className="grow" />
        <label className="btn btn-secondary btn-sm">เพิ่มไฟล์
          <FileInput label="เพิ่มไฟล์โมเดลลงฐาน" onFiles={loadFiles} />
        </label>
      </div>}
      {/* [RULE] ขนาดผิดปกติ (เล็กกว่า 2 mm / ใหญ่กว่า 1 m) → เดาหน่วยให้อัตโนมัติ แต่ให้ลูกค้าเลือกหน่วยเองได้ */}
      {warnPart && <div className="v-unit" role="status">
        <p>{warnPart.unitWarn.auto && !warnPart.unitWarn.picked
          ? <>ตรวจพบขนาดโมเดลผิดปกติ (ตัวเลขในไฟล์ {fmtRaw(warnPart.unitWarn.raw)}) ระบบปรับหน่วยเป็นมิลลิเมตรให้แล้ว โดยถือว่าไฟล์เป็นหน่วย<b>{UNITS[warnPart.unit].label}</b></>
          : <>ตรวจพบขนาดโมเดลผิดปกติ ตอนนี้อ่านไฟล์เป็นหน่วย <b>{UNITS[warnPart.unit].label}</b> ถ้าขนาดยังไม่ถูก เลือกหน่วยของไฟล์ใหม่</>}</p>
        <div className="u-pick" role="group" aria-label="หน่วยของตัวเลขในไฟล์">
          <span>หน่วยในไฟล์:</span>
          {['mm', 'cm', 'm', 'in'].map(u => <button key={u} type="button" aria-pressed={warnPart.unit === u} onClick={() => setUnit(warnPart.id, u)}>{UNITS[u].label}</button>)}
        </div>
        <button type="button" className="u-x" aria-label="ปิดแถบแจ้งเตือน" onClick={() => patchPart(warnPart.id, { unitWarn: { ...warnPart.unitWarn, closed: true } })}>×</button>
      </div>}
      {view.tool === 'scale' && selPart && <ScalePanel part={selPart} dims={partDims(selPart)} printer={shop.printer}
        onScale={sc => scalePart(selPart.id, sc)} onFit={() => fitToPlate(selPart.id)} onClose={() => view.setTool(null)} />}
      <div className={`v-alert${alert ? ' show' : ''}${alert?.info ? ' info' : ''}`} role="alert">{alert?.text}</div>
      {parts.length > 0 && <div className="v-bottom">
        <span className="chip"><span className="muted">ปริมาตร</span><span className="mono">{model ? `${(model.volume / 1000).toFixed(1)} cm³` : '–'}</span></span>
        <span className="chip" id="fitChip" style={{ borderColor: fits ? undefined : 'var(--err)' }}><span className="muted">พื้นที่พิมพ์ร้าน</span><span className="mono">{shop.printer.x} × {shop.printer.y} × {shop.printer.z} mm</span></span>
        <span className="hint">ลากซ้าย = หมุน · ปุ่มกลาง / Shift+ลาก = เลื่อน · ล้อเมาส์ = ซูมตามเคอร์เซอร์ · ลากชิ้นงาน = ย้าย</span>
      </div>}
      <div className={`slicing${slicing ? ' show' : ''}`} aria-live="polite">
        <div className="box"><strong>กำลังผ่าชิ้นงานด้วย OrcaSlicer</strong>
          <div className="muted" style={{ fontSize: 13.5 }}>{slicing?.name || 'คำนวณน้ำหนักและเวลาพิมพ์จริง'}</div>
          <div className="track"><i style={{ width: `${slicing?.p || 0}%` }} /></div>
        </div>
      </div>
    </section>
  );
}
