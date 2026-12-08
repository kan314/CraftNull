/**
 * @file src/hooks/useOrderActions.js
 * @description การทำงานกับคำสั่งซื้อในหลังบ้านร้าน: เปิดหน้าต่าง เริ่มพิมพ์ / ส่งของ / บันทึกงานเสีย / AI QC แล้วส่งคำสั่งไปเซิร์ฟเวอร์
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/api.js, src/lib/shops.js, src/lib/toast.jsx, src/data/catalog.js, src/components/dashboard/dash-shared.jsx
 *               API: /api/orders, /api/seller/failures
 *
 * [PROCESS] กดปุ่มในตาราง → act() เปิดหน้าต่างที่ตรงกัน → ปิดหน้าต่างด้วยปุ่ม "ok" → ส่งคำสั่ง → โหลดหลังบ้านใหม่
 * [RULE] เริ่มพิมพ์ = ร้านได้เงินงวดแรก 20–50% ตามระดับร้าน (src/lib/escrow.js) + (Starter ขึ้นไป) ระบบตัดสต็อกเส้นอัตโนมัติ
 * [RULE] ออเดอร์ทดลองของผู้ดูแล (o.test) ไม่ตัดสต็อก ไม่โอนเงิน และกดส่งได้ทันทีโดยไม่ต้องมีเลขพัสดุ
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { reloadShops } from '../lib/shops.js';
import { useToast } from '../lib/toast.jsx';
import { fmtTHB } from '../data/catalog.js';
import { CARRIERS, FAIL_REASONS } from '../components/dashboard/dash-shared.jsx';

/**
 * @param {object} o
 * @param {object} o.can ฟีเจอร์ตามแพ็กเกจ (plan.features)
 * @param {number} o.labelFee ค่าใบปะหน้าต่อใบ (หักจากกระเป๋าค่าส่ง)
 * @param {() => Promise} o.reload โหลดข้อมูลหลังบ้านใหม่
 * @param {(d:object) => void} o.setData
 */
export function useOrderActions({ can, labelFee, reload, setData }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const startDlg = useRef(null), shipDlg = useRef(null), dlg = useRef(null);
  const [startFor, setStartFor] = useState(null);
  const [printerId, setPrinterId] = useState('');
  const [shipFor, setShipFor] = useState(null);
  const [qcFor, setQcFor] = useState(null);   // งานที่กำลังเปิดหน้าต่าง AI ตรวจคุณภาพ
  const [shipForm, setShipForm] = useState({ mode: 'label', carrier: CARRIERS[0], tracking: '' });
  const [failFor, setFailFor] = useState(null);
  const [failForm, setFailForm] = useState({ reason: FAIL_REASONS[0], g: 35 });
  // เปิดหน้าต่างเมื่อมีงานที่เลือก
  useEffect(() => { if (failFor && !dlg.current.open) dlg.current.showModal(); }, [failFor]);
  useEffect(() => { if (startFor && !startDlg.current.open) startDlg.current.showModal(); }, [startFor]);
  useEffect(() => { if (shipFor && !shipDlg.current.open) shipDlg.current.showModal(); }, [shipFor]);

  // ส่งคำสั่งเปลี่ยนสถานะไปเซิร์ฟเวอร์ แล้วโหลดหลังบ้านใหม่
  const send = async (o, action, body, msg) => {
    setBusy(o.id);
    try { await api(`/api/orders/${o.id}/${action}`, { body }); toast(msg); await reload(); reloadShops(); }
    catch (err) { toast(err.message); reload(); }
    finally { setBusy(null); }
  };
  const act = (a, o) => {
    if (a === 'start') { setPrinterId(''); setStartFor(o); }
    // ออเดอร์ทดลอง: ไม่ต้องจัดส่งจริง กดแล้วเปลี่ยนสถานะเป็น "ส่งแล้ว" ทันที (ไม่ต้องกรอกเลขพัสดุ/ไม่ออกใบปะหน้า)
    if (a === 'ship' && o.test) return send(o, 'ship', {}, 'ออเดอร์ทดลองเปลี่ยนเป็น "ส่งแล้ว" (ไม่ต้องจัดส่งจริง)');
    if (a === 'ship') { setShipForm(f => ({ ...f, mode: can.ship_labels ? 'label' : 'manual', tracking: '' })); setShipFor(o); }
    if (a === 'fail') setFailFor(o);
    if (a === 'qc') setQcFor(o);
  };
  const onStartClose = () => {
    const o = startFor; setStartFor(null);
    if (startDlg.current.returnValue !== 'ok' || !o) return;
    const stock = can.auto_stock ? `ตัดสต็อก ${o.type} ${o.color} ${o.g} g ` : '';
    send(o, 'start', printerId ? { printer_id: printerId } : {}, o.test ? 'ออเดอร์ทดลองเข้าคิวเครื่องพิมพ์แล้ว (ไม่ตัดสต็อก ไม่มีการโอนเงิน)'
      : `${stock}เข้าคิวเครื่องพิมพ์ และปลดล็อกงวดแรก ${fmtTHB(Math.floor(o.total / 2))} แล้ว`);
  };
  const onShipClose = () => {
    const o = shipFor; setShipFor(null);
    if (shipDlg.current.returnValue !== 'ok' || !o) return;
    if (shipForm.mode === 'label') send(o, 'ship', { label: true }, `ออกใบปะหน้าแล้ว หักกระเป๋าค่าส่ง ${fmtTHB(labelFee)} เลขพัสดุส่งถึงลูกค้าอัตโนมัติ`);
    else send(o, 'ship', { carrier: shipForm.carrier, tracking: shipForm.tracking }, 'บันทึกเลขพัสดุแล้ว ลูกค้าเห็นทันที');
  };
  const onFailClose = async () => {
    const o = failFor; setFailFor(null);
    if (dlg.current.returnValue !== 'ok' || !o) return;
    const g = Math.max(1, Math.round(+failForm.g || 0));
    try { setData(await api('/api/seller/failures', { body: { order_code: o.id, grams: g, reason: failForm.reason } })); toast(`บันทึกงานเสียแล้ว ตัดสต็อก ${o.type} ${o.color} ${g} g`); }
    catch (err) { toast(err.message); }
  };
  return { busy, act, startDlg, shipDlg, dlg, startFor, printerId, setPrinterId, shipFor, shipForm, setShipForm,
    qcFor, setQcFor, failFor, setFailFor, failForm, setFailForm, onStartClose, onShipClose, onFailClose };
}
