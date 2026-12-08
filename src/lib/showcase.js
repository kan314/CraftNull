/**
 * @file src/lib/showcase.js
 * @description รายการผลงานจากฐานข้อมูล (ไม่มีข้อมูลตัวอย่างฝังในโค้ด)
 * @access Public
 * @dependencies API: /api/showcase
 *
 * Workflow:
 *   1. เริ่มด้วยรายการว่าง สถานะ loading
 *   2. ถาม GET /api/showcase → ได้เฉพาะผลงานที่เผยแพร่ของผู้ใช้จริง (INNER JOIN users + shops)
 *   3. แจ้งทุกหน้าที่ใช้ useShowcase() ให้วาดใหม่ (status = 'ready')
 * ถ้าเซิร์ฟเวอร์ไม่ตอบ: status = 'error' และรายการยังว่าง — ไม่มีการเอาข้อมูลปลอมมาแสดงแทน
 * reloadShowcase() เรียกหลังร้านเพิ่ม/ซ่อน/ลบผลงาน เพื่อให้ทุกหน้าเห็นของใหม่ทันที
 */
import { useSyncExternalStore } from 'react';

let state = { items: [], status: 'loading' };
const subs = new Set();
let started = false;

const set = next => { state = next; subs.forEach(f => f()); };

export function reloadShowcase() {
  started = true;
  return fetch('/api/showcase', { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(items => set({ items: Array.isArray(items) ? items : [], status: 'ready' }))
    .catch(() => set({ items: state.items, status: state.status === 'ready' ? 'ready' : 'error' }));
}

const subscribe = f => { subs.add(f); if (!started) reloadShowcase(); return () => subs.delete(f); };
const snapshot = () => state;

export function useShowcase() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/* for code outside components (e.g. deep links read once) */
export const showcaseNow = () => state.items;

/* ปุ่ม "สั่งพิมพ์ชิ้นงานนี้ (ประเมินราคา)": ส่งผลงาน + ร้านต้นทางไปหน้า /quote
   หน้า /quote ล็อกให้สั่งได้เฉพาะร้านต้นทาง ถ้าผลงานมีไฟล์ 3 มิติที่ร้านยังไม่อนุญาตให้ร้านอื่นพิมพ์ */
export const orderLink = item => `/quote?portfolioId=${item.showcase_id}&lockShopId=${encodeURIComponent(item.shop_code)}`;
