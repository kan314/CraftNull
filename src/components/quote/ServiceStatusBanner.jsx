/**
 * @file src/components/quote/ServiceStatusBanner.jsx
 * @description แถบแจ้งเตือนบนหน้า /quote เมื่อเครื่องหลังบ้าน (PC ลำปาง: ฐานข้อมูล / ไฟล์ / AI) ใช้งานไม่ได้ชั่วคราว
 * @access Public
 * @dependencies GET /api/health (server/outage.js)
 *
 * [RULE] ไม่ทำให้หน้าพัง: ถ้าเช็กสถานะไม่ได้ (เว็บตอบ 503 / เน็ตหลุด) ก็แค่แสดงแถบ — ส่วนอื่นของหน้ายังใช้ได้ (คิดราคาฝั่งเบราว์เซอร์)
 * [PROCESS] เช็กตอนเปิดหน้า แล้วเช็กซ้ำทุก 30 วินาที → ระบบกลับมาแล้วแถบหายเอง
 */
import { useEffect, useState } from 'react';

const FALLBACK = 'ระบบคำนวณราคาและ AI กำลังอัปเดตชั่วคราว กรุณารอสักครู่';

export default function ServiceStatusBanner() {
  const [message, setMessage] = useState(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      let msg = null;
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) msg = body.error || FALLBACK;
        else if (body.degraded) msg = body.message || FALLBACK;
      } catch {
        msg = FALLBACK;   // ต่อเว็บไม่ได้เลย
      }
      if (alive) setMessage(msg);
    };
    check();
    const t = setInterval(check, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  if (!message) return null;
  return (
    <div className="svc-banner" role="status" aria-live="polite">
      <span className="svc-dot" aria-hidden="true" />
      {message}
    </div>
  );
}
