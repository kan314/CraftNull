/**
 * @file src/components/PaymentQR.jsx
 * @description กล่อง "จ่ายเงินด้วย QR พร้อมเพย์ + ตรวจสลิปอัตโนมัติ"
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/lib/api.js, src/components/FilePick.jsx
 *               API: /api/orders
 *
 * ใช้ในหน้า /checkout หลังสร้างคำสั่งซื้อแล้ว (มีเลขคำสั่งซื้อ code)
 *
 * Workflow:
 *   1. เปิดกล่อง ─► GET /api/orders/:code/payment-qr
 *        เซิร์ฟเวอร์ "จอง" ยอดเงินพร้อมเศษสตางค์ที่ไม่ซ้ำใคร เช่น ฿350 → ฿350.14
 *        (เศษ .14 คือ "ลายนิ้วมือ" ของคำสั่งซื้อนี้ ใช้แยกว่าเงินก้อนไหนของใคร)
 *        แล้วส่งข้อความ QR พร้อมเพย์ (payload) ที่ฝังยอดนี้ไว้แล้วกลับมา
 *   2. วาด QR จริงด้วย QRCodeSVG + นับถอยหลัง 15 นาที
 *        หมดเวลา (00:00) ─► คำสั่งซื้อ: POST /api/orders/:code/check-expiration ทันที
 *                              เซิร์ฟเวอร์ยกเลิกแบบ Soft-Cancel (PAYMENT_TIMEOUT) คืนเศษสตางค์ → กล่องเปลี่ยนเป็น "ยกเลิกแล้ว"
 *                         ─► ร้านจ่ายแพ็กเกจ: QR เบลอ + ปุ่ม "สร้าง QR ใหม่" ─► POST payment-qr (ได้ยอด/เวลาใหม่)
 *   3. ลูกค้าโอนแล้วลากสลิป (jpg/png) มาวาง ─► POST /api/orders/:code/verify-slip
 *        เซิร์ฟเวอร์ส่งสลิปให้ SlipOK/EasySlip อ่าน แล้วเช็ก 3 ข้อ:
 *          ① สลิปจริงและไม่เคยใช้  ② โอนเข้าบัญชีกลาง CraftNull  ③ ยอดตรงทศนิยมเป๊ะ
 *        ผ่าน ─► onPaid() (หน้า checkout พาไปหน้าติดตามคำสั่งซื้อ)
 *        ไม่ผ่าน ─► แสดงเหตุผลเป็นภาษาไทย ให้แก้แล้วอัปโหลดใหม่ได้
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api.js';
import './payment-qr.css';
import FilePick from './FilePick.jsx';


const MAX_SLIP = 4 * 1024 * 1024;          // 4 MB เท่ากับที่เซิร์ฟเวอร์รับ
const OK_TYPES = ['image/jpeg', 'image/png'];

// mm:ss เช่น 899 วินาที → "14:59"
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// แยกยอดเป็น "ส่วนบาท" กับ "ส่วนสตางค์" เพื่อทำไฮไลต์ทศนิยม เช่น 1350.14 → ['1,350', '14']
const splitAmount = n => {
  const [b, s] = n.toFixed(2).split('.');
  return [Number(b).toLocaleString('en-US'), s];
};

export default function PaymentQR({ code, base = `/api/orders/${code}`, badge = 'ระบบพักเงินกลาง (Escrow)', okText = 'ชำระเงินแล้ว ระบบพักเงินไว้ 100%', onPaid, onSimulate, onCancelled }) {
  const isOrder = base.startsWith('/api/orders/');   // คำสั่งซื้อ = หมดเวลาแล้วยกเลิก / ร้าน = สร้าง QR ใหม่ได้
  const [cancelled, setCancelled] = useState(false);
  const [qr, setQr] = useState(null);          // คำตอบจากเซิร์ฟเวอร์ (ดู server/payments.js → qrOut)
  const [loadErr, setLoadErr] = useState('');
  const [left, setLeft] = useState(0);         // วินาทีที่เหลือ
  const [renewing, setRenewing] = useState(false);
  const [slip, setSlip] = useState({ state: null, msg: '' });   // state: 'wait' | 'bad' | 'ok'
  const [slipFile, setSlipFile] = useState(null);   // ไฟล์สลิปล่าสุดที่เลือก (แสดงชื่อ/รูปย่อในกล่อง)
  const skew = useRef(0);                      // นาฬิกาเครื่องลูกค้ากับเซิร์ฟเวอร์อาจไม่ตรงกัน เก็บส่วนต่างไว้
  const qrBox = useRef(null);
  const fileInput = useRef(null);

  // รับข้อมูล QR จากเซิร์ฟเวอร์ แล้วตั้งนาฬิกา
  const take = useCallback(d => {
    skew.current = Date.parse(d.now) - Date.now();
    setQr(d);
  }, []);

  // ขั้นที่ 1: ขอ QR (GET = ใช้อันเดิมถ้ายังไม่หมดอายุ)
  useEffect(() => {
    let alive = true;
    api(`${base}/payment-qr`)
      .then(d => alive && take(d))
      .catch(e => alive && setLoadErr(e.message));
    return () => { alive = false; };
  }, [base, take]);

  // ขั้นที่ 2: นับถอยหลังทุก 1 วินาที
  useEffect(() => {
    if (!qr) return;
    const tick = () => setLeft(Math.max(0, Math.round((Date.parse(qr.expires_at) - (Date.now() + skew.current)) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [qr]);

  const expired = qr && (qr.expired || left <= 0);

  // [PROCESS] นับถึง 00:00 → ให้เซิร์ฟเวอร์ตัดสิน (ใช้นาฬิกาฐานข้อมูล) ถ้ายังไม่หมดจริง (นาฬิกาคลาด) ลองใหม่ทุก 5 วินาที
  useEffect(() => {
    if (!isOrder || !expired || cancelled) return;
    let alive = true, retry;
    const check = () => api(`${base}/check-expiration`, { body: {} })
      .then(d => {
        if (!alive) return;
        if (d.cancelled) { setCancelled(true); onCancelled?.(d); }
        else if (d.status === 'awaiting_payment') retry = setTimeout(check, 5000);
      })
      .catch(() => { if (alive) retry = setTimeout(check, 5000); });
    check();
    return () => { alive = false; clearTimeout(retry); };
  }, [isOrder, expired, cancelled, base, onCancelled]);

  // ปุ่ม "สร้าง QR ใหม่" (POST = บังคับจองยอดใหม่ เวลานับใหม่ 15 นาที)
  const renew = async () => {
    setRenewing(true);
    try { take(await api(`${base}/payment-qr`, { body: {} })); setSlip({ state: null, msg: '' }); }
    catch (e) { setSlip({ state: 'bad', msg: e.message }); }
    finally { setRenewing(false); }
  };

  // ปุ่ม "บันทึกรูป QR": วาด QR + ยอดเงินลงผืนผ้าใบ (canvas) แล้วดาวน์โหลดเป็น PNG
  // เอาไว้เปิดในแอปธนาคารแบบ "สแกนจากรูปในเครื่อง" เวลาจ่ายจากมือถือเครื่องเดียวกัน
  const saveImage = () => {
    const svg = qrBox.current?.querySelector('svg');
    if (!svg) return;
    const W = 720, H = 880, pad = 60;
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const g = cv.getContext('2d');
      g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
      g.drawImage(img, pad, pad, W - pad * 2, W - pad * 2);
      g.fillStyle = '#0F172A'; g.textAlign = 'center';
      g.font = '600 52px "JetBrains Mono", monospace';
      g.fillText(`฿${qr.amount.toFixed(2)}`, W / 2, W + 40);
      g.fillStyle = '#475569';
      g.font = '26px "IBM Plex Sans Thai", sans-serif';
      g.fillText(`CraftNull • ${code} • โอนตรงตามยอดทศนิยม`, W / 2, W + 96);
      const a = document.createElement('a');
      a.download = `CraftNull-${code}-${qr.amount.toFixed(2)}.png`;
      a.href = cv.toDataURL('image/png');
      a.click();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  };

  // ขั้นที่ 3: ส่งรูปสลิปให้เซิร์ฟเวอร์ตรวจ
  // ส่ง "ไฟล์ดิบ" ตรง ๆ (ไม่ห่อเป็น JSON) จึงใช้ fetch เอง แทน api()
  const upload = async file => {
    setSlipFile(file);
    if (!file) { setSlip({ state: null, msg: '' }); return; }
    if (!OK_TYPES.includes(file.type)) { setSlip({ state: 'bad', msg: 'รองรับเฉพาะรูปสลิป .jpg หรือ .png' }); return; }
    if (file.size > MAX_SLIP) { setSlip({ state: 'bad', msg: 'รูปสลิปใหญ่เกิน 4 MB' }); return; }
    setSlip({ state: 'wait', msg: '' });
    try {
      const r = await fetch(`${base}/verify-slip`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'ตรวจสลิปไม่สำเร็จ ลองใหม่อีกครั้ง');
      setSlip({ state: 'ok', msg: '' });
      setTimeout(onPaid, 1100);
    } catch (e) {
      setSlip({ state: 'bad', msg: e.message });
    } finally {
      if (fileInput.current) fileInput.current.value = '';   // เลือกไฟล์เดิมซ้ำได้
    }
  };

  if (loadErr) return <div className="status bad">{loadErr}</div>;
  if (!qr) return <div className="status wait"><span className="spin" />กำลังสร้าง QR สำหรับโอน</div>;
  if (cancelled) return (
    <div className="status bad" role="alert">
      <strong>คำสั่งซื้อ {code} ถูกยกเลิกแล้ว</strong> เพราะไม่ชำระเงินภายใน 15 นาที
      ถ้าโอนเงินไปแล้ว ติดต่อแอดมินพร้อมสลิป (ยอด ฿{qr.amount.toFixed(2)}) • <Link to="/orders">ดูคำสั่งซื้อของฉัน</Link>
    </div>
  );

  const [baht, satang] = splitAmount(qr.amount);
  const busy = slip.state === 'wait' || slip.state === 'ok';

  return (
    <div className="pq">
      <div className="pq-card">
        {/* ซ้าย: ภาพ QR */}
        <div className={`pq-code${expired ? ' is-expired' : ''}`} ref={qrBox}>
          {qr.payload
            ? <QRCodeSVG value={qr.payload} size={168} level="M" marginSize={0} bgColor="#FFFFFF" fgColor="#0F172A" title={`QR พร้อมเพย์ ยอด ${qr.amount.toFixed(2)} บาท`} />
            : <p className="pq-missing">ยังไม่ได้ตั้งค่าบัญชีพร้อมเพย์ของระบบ (CLEARING_PROMPTPAY_ID)</p>}
          {expired && (
            <div className="pq-over">
              <span>QR หมดอายุ</span>
              {isOrder
                ? <span className="spin" aria-label="กำลังตรวจสถานะคำสั่งซื้อ" />
                : <button type="button" className="btn btn-primary" onClick={renew} disabled={renewing}>{renewing ? 'กำลังสร้าง…' : 'สร้าง QR ใหม่'}</button>}
            </div>
          )}
        </div>

        {/* ขวา: ชื่อบัญชี ยอดเงิน เวลา */}
        <div className="pq-info">
          <div className="pq-title"><strong>บัญชีพักเงินกลาง CraftNull</strong><span className="pq-badge">{badge}</span></div>
          <div className="pq-amount" aria-label={`ยอดโอน ${qr.amount.toFixed(2)} บาท`}>฿{baht}<em>.{satang}</em></div>
          <p className="pq-hint">สแกนด้วยแอปธนาคารใดก็ได้ ยอดถูกกำหนดไว้ใน QR แล้ว (กรุณาโอนตรงตามยอดทศนิยม)</p>
          <div className="pq-foot">
            <span className={`pq-timer${expired ? ' is-over' : left < 120 ? ' is-low' : ''}`} role="timer" aria-live="off">
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8.5" r="5.8" stroke="currentColor" strokeWidth="1.3" /><path d="M8 5.6v3l2 1.3M6.3 1.5h3.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
              {expired ? 'หมดเวลา' : clock(left)}
            </span>
            <button type="button" className="btn btn-sm pq-save" onClick={saveImage} disabled={expired || !qr.payload}>บันทึกรูป QR</button>
          </div>
        </div>
      </div>

      {/* กล่องอัปโหลดสลิป: ลากวาง หรือ คลิกเลือกไฟล์ */}
      <div className="pq-slip">
        <FilePick id="pq-slip" inputRef={fileInput} kind="photo" accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          file={slipFile} onPick={upload} busy={busy} busyText={slip.state === 'ok' ? 'ตรวจสลิปผ่านแล้ว' : 'กำลังตรวจสลิป…'} disabled={expired}
          title="อัปโหลดรูปสลิปโอนเงิน" types=".JPG .PNG ไม่เกิน 4 MB" />
        <small className="muted">ระบบตรวจสลิป บัญชีผู้รับ และยอดเงินให้อัตโนมัติ</small>
      </div>

      <div aria-live="polite">
        {slip.state === 'wait' && <div className="status wait"><span className="spin" />กำลังตรวจสลิปกับธนาคาร</div>}
        {slip.state === 'bad' && <div className="status bad">{slip.msg} สถานะยังเป็นรอชำระเงิน</div>}
        {slip.state === 'ok' && <div className="status ok"><strong>{okText}</strong></div>}
        {!qr.slip_ready && !qr.simulate && <div className="status bad">ระบบตรวจสลิปยังไม่พร้อม (ผู้ดูแลต้องตั้งค่า SLIP_PROVIDER)</div>}
      </div>

      {/* โหมดทดลองบนเครื่องนักพัฒนาเท่านั้น (ยังไม่ได้ตั้งค่าบริการตรวจสลิป) — เซิร์ฟเวอร์จริงจะไม่แสดงปุ่มนี้ */}
      {qr.simulate && <p className="demo-link">โหมดทดลอง: <button type="button" onClick={onSimulate}>จำลองสลิปผ่าน</button></p>}
    </div>
  );
}
