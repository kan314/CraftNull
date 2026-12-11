/**
 * @file src/components/designer/BriefLink.jsx
 * @description ลิงก์ใต้กล่องอัปโหลดไฟล์ (หน้า / และ /quote) เปิดหน้าต่างบรีฟงานออกแบบ / สแกน 3 มิติ
 * @access Public
 * @dependencies src/components/designer/BriefModal.jsx (โหลดเมื่อกดครั้งแรก), src/lib/toast.jsx · สไตล์ .brief-link อยู่ใน src/styles/components.css
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { ENABLE_DESIGNER_BETA } from '../../lib/feature-flags.js';

// [RULE] หน้าต่างอยู่ในกล่องลากไฟล์ 3D ของ /quote — กันรูปที่ลากมาวางไหลไปเป็นไฟล์โมเดล
const hold = e => { e.preventDefault(); e.stopPropagation(); };

export default function BriefLink() {
  const toast = useToast();
  const [Modal, setModal] = useState(null);
  const [open, setOpen] = useState(false);
  // [PROCESS] กดครั้งแรกค่อยโหลดโค้ดหน้าต่าง → หน้าแรกไม่หนักขึ้น · ปิดแล้วเปิดใหม่ ข้อความที่พิมพ์ไว้ยังอยู่
  const show = async () => {
    try {
      if (!Modal) { const m = await import('./BriefModal.jsx'); setModal(() => m.default); }
      setOpen(true);
    } catch { toast('เปิดหน้าต่างบรีฟไม่สำเร็จ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง'); }
  };
  if (!ENABLE_DESIGNER_BETA) return null;   // [FEATURE_FLAG] ปิดโมดูล = ไม่แสดงลิงก์
  return (
    <>
      <button type="button" className="brief-link" onClick={show}>
        ยังไม่มีไฟล์ 3D? <span>บรีฟงานออกแบบ / สแกน 3 มิติ</span> <i className="beta-pill">BETA</i> <b aria-hidden="true">→</b>
      </button>
      {Modal && <div onDragEnter={hold} onDragOver={hold} onDragLeave={hold} onDrop={hold}><Modal open={open} onClose={() => setOpen(false)} /></div>}
    </>
  );
}
