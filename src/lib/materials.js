/**
 * @file src/lib/materials.js
 * @description ฐานข้อมูลวัสดุกลางในหน้าเว็บ (GET /api/materials)
 * @access Public
 * @dependencies src/data/catalog.js
 *               API: /api/materials
 *
 * useMaterials()  โหลดครั้งเดียวต่อการเปิดเว็บ แล้วเติม MATERIALS / MATERIAL_INFO / MATERIAL_LIST ใน catalog.js
 *                 คืน { ver, ready, estimate } — estimate = ต้นทุนมาตรฐานต่อเทคโนโลยี (ราคาประเมินของวัสดุที่ยังไม่มีร้านรับ)
 */
import { useEffect, useSyncExternalStore } from 'react';
import { applyMaterials } from '../data/catalog.js';

let state = { ver: 0, ready: false, estimate: null };
let loading = null;
const subs = new Set();

export function loadMaterials() {
  if (loading) return loading;
  loading = fetch('/api/materials', { credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(d => {
      applyMaterials(d.materials);
      state = { ver: state.ver + 1, ready: true, estimate: d.estimate || null };
      subs.forEach(f => f());
    })
    .catch(() => { loading = null; });
  return loading;
}

export function useMaterials() {
  useEffect(() => { loadMaterials(); }, []);
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
}
