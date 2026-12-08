/**
 * @file src/lib/shops.js
 * @description ร้านพิมพ์จริงจากฐานข้อมูล (ไม่มีร้านจำลองในโค้ด)
 * @access Public
 * @dependencies src/data/catalog.js
 *               API: /api/shops, /api/shops/available
 *
 * useShops()           ร้านทั้งหมดที่มีบัญชีผู้ใช้จริงเป็นเจ้าของ (GET /api/shops) — เติมลงกล่อง SHOPS ใน catalog.js
 *                      ทุกหน้าที่ใช้ shopBy() / SHOPS จึงเห็นข้อมูลจริงพร้อมกัน / คืนเลขรุ่นข้อมูลไว้ใส่ใน useMemo
 * shopsStatus()        'loading' | 'ready' | 'error'  (ไว้แยก "กำลังโหลด" กับ "ไม่มีร้าน")
 * useAvailableShops()  ร้านที่เปิดรับงานอยู่ทุกร้าน + คิวปัจจุบัน (GET /api/shops/available) โหลดใหม่ทุก 60 วินาที
 * shopOrStub(code)     ร้านตามรหัส หรือ "ตัวแทนชั่วคราว" ระหว่างรอข้อมูล (มีแค่รหัสร้าน ไม่ใช่ร้านปลอมที่ลูกค้าเลือกได้)
 * ถ้าเซิร์ฟเวอร์ไม่ตอบ: รายการว่าง + status 'error' — ไม่มีข้อมูลสำรองปลอม
 */
import { useEffect, useSyncExternalStore } from 'react';
import { SHOPS } from '../data/catalog.js';

let version = 0, status = 'loading';
const subs = new Set();
let loading = null;
const notify = () => { version++; subs.forEach(f => f()); };

/* โหลดรายชื่อร้านใหม่ (เรียกซ้ำได้ เช่น หลังร้านตัดสต็อก) */
export function reloadShops() {
  loading ??= fetch('/api/shops', { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(list => { SHOPS.splice(0, SHOPS.length, ...(Array.isArray(list) ? list : [])); status = 'ready'; notify(); })
    .catch(() => { if (status !== 'ready') { status = 'error'; notify(); } })
    .finally(() => { loading = null; });
  return loading;
}

let started = false;
const subscribe = f => { subs.add(f); if (!started) { started = true; reloadShops(); } return () => subs.delete(f); };
const snapshot = () => version;
export const useShops = () => useSyncExternalStore(subscribe, snapshot, snapshot);
export const shopsStatus = () => status;

const STUB = { shop_name: '', logo: '#94A3B8', quality_tier: 'amateur', saas_plan: 'free', location_visibility: 'hidden', province: '', full_address: '', bio: '',
  printer: { model: '', x: 256, y: 256, z: 256 }, cost: { depr: 0, elec: 0, nozzle: 0, fail: 0, margin: 0 }, stats: {}, accepting: false, materials: [], stub: true };
export const shopOrStub = code => SHOPS.find(s => s.shop_code === code) || { ...STUB, shop_code: code || '', shop_name: code || '' };

/* ---------- ร้านที่เปิดรับงาน + คิว ---------- */
let avail = { list: [], status: 'loading' };
const asubs = new Set();
let atimer = null, ausers = 0;
function loadAvailable() {
  return fetch('/api/shops/available', { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(list => { avail = { list: Array.isArray(list) ? list : [], status: 'ready' }; asubs.forEach(f => f()); })
    .catch(() => { if (avail.status !== 'ready') { avail = { list: [], status: 'error' }; asubs.forEach(f => f()); } });
}
export function useAvailableShops() {
  useEffect(() => {
    if (ausers++ === 0) { loadAvailable(); atimer = setInterval(loadAvailable, 60000); }
    return () => { if (--ausers === 0) { clearInterval(atimer); atimer = null; } };
  }, []);
  return useSyncExternalStore(f => { asubs.add(f); return () => asubs.delete(f); }, () => avail, () => avail);
}
