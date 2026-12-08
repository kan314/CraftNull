/**
 * @file src/lib/queues.js
 * @description คิวงานของทุกร้าน (จาก GET /api/queues) + ระยะทางระหว่างจังหวัด
 * @access Public
 * @dependencies src/lib/thai.js
 *               API: /api/queues
 *
 * useQueues()        คิวล่าสุดของทุกร้าน (โหลดใหม่ทุก 60 วินาที) — ข้อมูลปกปิดชื่อลูกค้าแล้วจากเซิร์ฟเวอร์
 * distanceKm(a, b)   ระยะทางตรงโดยประมาณระหว่างจังหวัด (ใช้จัดลำดับร้านที่ใกล้ลูกค้า)
 * transitDays(km)    วันขนส่งพัสดุโดยประมาณตามระยะทาง
 * readyAt(waitH, printH)  วันที่คาดว่าพิมพ์เสร็จพร้อมส่ง (เวลารอคิว + เวลาพิมพ์ + ตรวจ/แพ็ก 2 ชม.)
 */

import { useEffect, useSyncExternalStore } from 'react';
import { kmBetween, provinceByName, PROVINCES_TH } from './thai.js';

let state = { byShop: {}, ready: false };
const subs = new Set();
let timer = null, users = 0;

function load() {
  return fetch('/api/queues', { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(byShop => { state = { byShop, ready: true }; subs.forEach(f => f()); })
    .catch(() => { if (!state.ready) { state = { byShop: {}, ready: true }; subs.forEach(f => f()); } });
}

const subscribe = f => { subs.add(f); return () => subs.delete(f); };
const snapshot = () => state;

export function useQueues() {
  useEffect(() => {
    if (users++ === 0) { load(); timer = setInterval(load, 60000); }
    return () => { if (--users === 0) { clearInterval(timer); timer = null; } };
  }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
export const EMPTY_QUEUE = { wait_h: 0, ahead: 0, printers: 1, jobs: [] };

/* ระยะทางตรงโดยประมาณระหว่างจังหวัด (77 จังหวัด จาก src/lib/thai.js) — พอสำหรับเรียง "ใกล้/ไกล" ไม่ใช่ระยะขับรถจริง */
export const PROVINCES = PROVINCES_TH.map(p => p.name);
export const distanceKm = (a, b) => kmBetween(provinceByName(a), provinceByName(b));   // ร้านซ่อนที่ตั้ง / ไม่รู้จังหวัด = null
export const transitDays = km => (km == null ? 3 : km <= 60 ? 1 : km <= 350 ? 2 : 3);

export function readyAt(waitH, printH) {
  return new Date(Date.now() + (waitH + printH + 2) * 36e5);
}
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const thDay = d => d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'short' });   // "วันอังคารที่ 8 ธ.ค."
export const thShort = d => d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });

/* "~ 18 ชม. 45 นาที" */
export function fmtWait(h) {
  const m = Math.round(h * 60), H = Math.floor(m / 60), M = m % 60;
  return H ? `${H} ชม.${M ? ` ${M} นาที` : ''}` : `${Math.max(1, M)} นาที`;
}
