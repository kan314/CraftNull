/**
 * @file src/lib/boost-click.js
 * @description แจ้งเซิร์ฟเวอร์ว่าลูกค้ากดเลือกร้านที่ Boost อยู่ (หักเครดิตร้าน) — ไม่รอผล ไม่ขวางการใช้งาน
 * @access Public (โค้ดฝั่งเบราว์เซอร์)
 * @dependencies POST /api/shops/:code/boost-click (server/boost.js), src/lib/api.js
 *
 * [RULE] ส่งเฉพาะร้านที่ boosted = true เท่านั้น / เซิร์ฟเวอร์กันกดซ้ำเอง (คนเดิมร้านเดิม 1 ครั้งต่อ 24 ชม.)
 */
import { api } from './api.js';

const sent = new Set();   // หน้านี้ส่งไปแล้ว ไม่ต้องส่งซ้ำ

/** @param {string} code รหัสร้าน @param {'quote'|'explore'} source */
export function boostClick(code, source) {
  const k = `${code}|${source}`;
  if (!code || sent.has(k)) return;
  sent.add(k);
  api(`/api/shops/${encodeURIComponent(code)}/boost-click`, { body: { source } }).catch(() => sent.delete(k));
}
