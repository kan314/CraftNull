/**
 * @file src/components/shop/MapModal.jsx
 * @description หน้าต่างแผนที่ร้าน: Google Maps แบบฝัง (ไม่ต้องใช้ API key) + ลิงก์เปิดใน Google Maps
 * @access Public
 * @dependencies src/data/catalog.js (mapQuery, locationText — คำนวณจากระดับการเปิดเผยที่ตั้งของร้าน)
 */
import { useEffect, useRef } from 'react';
import { PinIcon } from '../Icons.jsx';
import { locationText, mapQuery } from '../../data/catalog.js';

/**
 * [RULE] ร้านเปิดเผยที่อยู่เต็ม (location_visibility = full_address) → ซูมระดับถนน (z=16)
 *        ไม่เปิดเผย → ปักแค่ระดับเขต/อำเภอ (z=13) เพื่อความเป็นส่วนตัวของร้านที่ทำงานจากบ้าน
 * @param {object} props
 * @param {object} props.shop ร้าน
 * @param {() => void} props.onClose ปิดหน้าต่าง (Esc / คลิกพื้นหลัง / ปุ่ม ×)
 */
export default function MapModal({ shop, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const k = e => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [onClose]);
  const q = mapQuery(shop), full = shop.location_visibility === 'full_address';
  return (
    <div className="map-wrap" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="map-box" role="dialog" aria-modal="true" aria-label={`แผนที่ร้าน ${shop.shop_name}`} tabIndex={-1} ref={ref}>
        <header>
          <div><strong>{shop.shop_name}</strong><span><PinIcon /> {locationText(shop)}</span></div>
          <button type="button" onClick={onClose} aria-label="ปิดแผนที่">×</button>
        </header>
        <iframe title={`แผนที่ Google Maps: ${locationText(shop)}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
          src={`https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=${full ? 16 : 13}&hl=th&output=embed`} />
        <footer>
          <span className="muted">{full ? 'ตำแหน่งตามที่อยู่ที่ร้านเปิดเผย' : 'แสดงตำแหน่งระดับเขต/อำเภอ ร้านไม่ได้เปิดเผยที่อยู่เต็ม'}</span>
          <a className="btn btn-secondary btn-sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`} target="_blank" rel="noopener noreferrer">เปิดใน Google Maps</a>
        </footer>
      </div>
    </div>
  );
}
