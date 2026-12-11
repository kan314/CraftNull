/**
 * @file src/lib/personal.js
 * @description ตัวกลางเล็ก ๆ ของ "ฟีดส่วนตัว": สั่งเปิดหน้าต่างความชอบ, แจ้งว่าความชอบ/ที่อยู่เปลี่ยน, ส่งความสนใจให้เซิร์ฟเวอร์เรียนรู้
 * @access Public (trackInterest ทำงานเฉพาะผู้ที่ล็อกอิน)
 * @dependencies POST /api/user/track-interest (server/onboarding.js)
 */
import { useEffect, useState } from 'react';

const OPEN = 'cn-onboarding-open', CHANGED = 'cn-personal-changed';
const fire = name => window.dispatchEvent(new Event(name));
const listen = name => fn => { window.addEventListener(name, fn); return () => window.removeEventListener(name, fn); };

/** เปิดหน้าต่างเลือกความชอบ (ปุ่ม "ปรับความชอบ") */
export const openOnboarding = () => fire(OPEN);
export const onOnboardingOpen = listen(OPEN);
/** บันทึกความชอบ/ที่อยู่แล้ว → หน้า /explore และ /quote โหลดข้อมูลใหม่ทันที */
export const personalChanged = () => fire(CHANGED);

/** เลขที่เพิ่มขึ้นทุกครั้งที่ความชอบ/ที่อยู่เปลี่ยน — ใส่ใน deps ของ useEffect เพื่อโหลดใหม่ */
export function usePersonalRev() {
  const [rev, setRev] = useState(0);
  useEffect(() => listen(CHANGED)(() => setRev(n => n + 1)), []);
  return rev;
}

const viewed = new Set();   // ดูชิ้นเดิมซ้ำในหน้าเดียวกัน นับครั้งเดียว
/**
 * บอกเซิร์ฟเวอร์ว่าลูกค้าสนใจชิ้นนี้
 * [RULE] ยังไม่ล็อกอิน = ไม่ส่งอะไรเลย · ส่งไม่สำเร็จไม่รบกวนผู้ใช้ (ไม่ใช่งานหลัก)
 * @param {'work'|'product'} type
 * @param {'view'|'cart'} action
 */
export function trackInterest(type, id, action) {
  const key = `${type}-${id}`;
  if (!id || !localStorage.getItem('cn_user') || (action === 'view' && viewed.has(key))) return;
  if (action === 'view') viewed.add(key);
  fetch('/api/user/track-interest', { method: 'POST', credentials: 'same-origin', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, id, action }) }).catch(() => {});
}
