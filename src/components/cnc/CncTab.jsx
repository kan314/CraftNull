/**
 * @file src/components/cnc/CncTab.jsx
 * @description แท็บ "CNC Machining [เร็วๆ นี้]" ข้างแท็บเทคโนโลยีพิมพ์ 3D ในหน้า /quote — กดแล้วเปิดหน้าต่างแนะนำ ไม่เปลี่ยนงานที่กำลังประเมิน
 * @access Public
 * @dependencies src/components/Chrome.jsx (Modal), src/components/cnc/CncShowcase.jsx (โหลดเมื่อกด), src/lib/toast.jsx
 */
import { useState } from 'react';
import { Modal } from '../Chrome.jsx';
import { useToast } from '../../lib/toast.jsx';

export default function CncTab() {
  const toast = useToast();
  const [Show, setShow] = useState(null), [open, setOpen] = useState(false);
  const go = async () => {
    try {
      if (!Show) { const m = await import('./CncShowcase.jsx'); setShow(() => m.default); }
      setOpen(true);
    } catch { toast('เปิดข้อมูล CNC ไม่สำเร็จ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง'); }
  };
  return (
    <>
      <button type="button" className="cnc-tab" aria-haspopup="dialog" onClick={go}><b>CNC Machining</b><i className="beta-pill">เร็วๆ นี้</i></button>
      {Show && <Modal open={open} onClose={() => setOpen(false)} className="modal sn-modal" labelledBy="cnc-title">
        <button type="button" className="sn-close" aria-label="ปิด" onClick={() => setOpen(false)}>×</button><Show as="h2" /></Modal>}
    </>
  );
}
