/**
 * @file src/components/ShopBits.jsx
 * @description ชิ้นส่วนเล็ก ๆ ที่ใช้แสดงร้าน
 * @access Public
 * @dependencies src/components/Icons.jsx, src/components/CraftNullLogo.jsx
 *
 *   ShopAvatar  โลโก้ร้าน: รูป (logoUrl) → ถ้าไม่มี/ลิงก์เสีย แสดงอักษรย่อบนสีร้านแทน (ไม่มีไอคอนรูปแตก)
 *   ShopLogo    ตัวห่อ ShopAvatar สำหรับวัตถุร้าน { shop_name, logo, logo_url }
 *   SafeImg     รูปที่สลับไปแสดง fallback เองเมื่อโหลดไม่ได้ (onError)
 *   TierBadge ป้าย "Verified Pro" (ร้านผ่านการตรวจ) หรือ "Amateur"
 *   Location  แสดงที่ตั้งร้าน (ตามที่ร้านเลือกเปิดเผย)
 */

import { useState } from 'react';
import { PlatformBadge } from './CraftNullLogo.jsx';
import { PinIcon, ShieldIcon } from './Icons.jsx';

/* อักษรย่อร้าน: หลายคำ = ตัวแรกของ 2 คำแรก / คำเดียว = 2 ตัวแรก (Anything → AN) */
export function shopInitials(name) {
  const words = String(name || '').replace(/^CraftNull /, '').replace(/[^A-Za-z0-9ก-๙ ]/g, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/* [RULE] รูปเสีย / ถูกบล็อก / หมดอายุ (เช่นรูปโปรไฟล์ Google) → แสดง fallback แทน ไม่ปล่อยไอคอนรูปแตก
   key={src} ทำให้ลองโหลดใหม่ทุกครั้งที่ลิงก์เปลี่ยน */
export function SafeImg({ src, fallback = null, ...props }) {
  const [bad, setBad] = useState('');
  if (!src || bad === src) return fallback;
  return <img loading="lazy" decoding="async" key={src} src={src} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} {...props} />;
}

export function ShopAvatar({ shopName, logoUrl, color = '#1D4ED8', size = 24, platform = false }) {
  // [RULE] ร้านทดสอบของแพลตฟอร์ม หรือไม่มีทั้งรูปและชื่อ = เครื่องหมาย Ø / ร้านทั่วไปที่ไม่มีรูป = อักษรย่อ (แยกร้านออกจากกันได้)
  if (!logoUrl && (platform || shopInitials(shopName) === '?')) return <PlatformBadge size={size} />;
  return (
    <span className="shop-logo" style={{ background: color || '#1D4ED8', width: size, height: size, fontSize: Math.round(size * 0.42), borderRadius: Math.round(size / 4), overflow: 'hidden' }}>
      <SafeImg src={logoUrl} fallback={shopInitials(shopName)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </span>
  );
}

/* โลโก้ = ที่ร้านอัปโหลด > รูปโปรไฟล์เจ้าของ (server/showcase-lib.js) / ไม่มีหรือเสีย = สีร้าน + อักษรย่อ */
export function ShopLogo({ shop, size = 24 }) {
  return <ShopAvatar shopName={shop.shop_name} logoUrl={shop.logo_url} color={shop.logo} size={size} platform={shop.shop_code === 'ADMIN-SANDBOX'} />;
}

export function TierBadge({ tier }) {
  return tier === 'pro'
    ? <span className="badge badge-pro"><ShieldIcon />Verified Pro Studio</span>
    : <span className="badge badge-amateur">Amateur</span>;
}

export function Location({ text }) {
  return text ? <span><PinIcon /> {text}</span> : null;
}
// ส่วนประกอบย่อยของหน้าร้าน ได้แก่ โลโก้ร้าน ป้ายระดับร้าน ตำแหน่ง และตัวแสดงข้อมูลร้าน
