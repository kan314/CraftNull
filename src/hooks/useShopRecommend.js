/**
 * @file src/hooks/useShopRecommend.js
 * @description ที่อยู่ลูกค้า (ไว้หาร้านใกล้บ้าน/คิดค่าส่ง) + ขอคะแนนแนะนำร้านจากเซิร์ฟเวอร์สำหรับสเปกปัจจุบัน
 * @access Public (ล็อกอินแล้วใช้ที่อยู่ในโปรไฟล์เป็นค่าเริ่มต้น)
 * @dependencies GET /api/profile (ตาราง addresses), POST /api/shops/recommend (server/recommend.js — Weight Score),
 *               localStorage 'cn_prov' (จังหวัดที่ลูกค้าเลือก จำไว้ในเครื่องนี้เท่านั้น)
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { provinceByName } from '../lib/thai.js';
import { usePersonalRev } from '../lib/personal.js';

/**
 * จังหวัด / ที่อยู่ลูกค้า
 * [RULE] ใช้ที่อยู่ในโปรไฟล์ก็ต่อเมื่อจังหวัดตรงกับที่ลูกค้าเลือก ไม่งั้นใช้แค่จังหวัดที่เลือก (ไม่มีอำเภอ)
 * @param {{id:number}|null} user
 */
export function useCustomerPlace(user) {
  const [prov, setProvState] = useState(() => localStorage.getItem('cn_prov') || 'กรุงเทพมหานคร');
  const setProv = v => { setProvState(v); localStorage.setItem('cn_prov', v); };
  const [myAddr, setMyAddr] = useState(null);
  const rev = usePersonalRev();   // เพิ่งบันทึกที่อยู่ในหน้าต้อนรับ → อ่านใหม่
  useEffect(() => {
    if (!user) { setMyAddr(null); return; }
    api('/api/profile').then(p => { if (p.address?.province_code) { setMyAddr(p.address); setProv(p.address.province_name); } }).catch(() => {});
  }, [user?.id, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const provCode = provinceByName(prov)?.code || '';
  const place = myAddr?.province_code && myAddr.province_code === provCode
    ? { province_code: myAddr.province_code, district_name: myAddr.district_name } : { province_code: provCode, district_name: '' };
  return { prov, setProv, place };
}

/**
 * คะแนนแนะนำร้าน (คิว 25 • ใกล้บ้าน 25 • ราคา 20 • คุณภาพ 15 • มาตรฐานร้าน 15 + โบนัสร้านใหม่ / Boost)
 * [PROCESS] รอให้ลูกค้าหยุดแก้สเปก 0.4 วินาทีก่อนถาม (debounce) / คำตอบเก่าที่มาช้าถูกทิ้ง (alive)
 * [RULE] ใช้คะแนนเฉพาะเมื่อ key ตรงกับสเปกปัจจุบัน — สเปกเปลี่ยนแล้วคะแนนเก่าใช้ไม่ได้
 * @returns {Record<string, object>|null} คะแนนรายร้าน (key = shop_code) หรือ null ถ้ายังไม่มี/ไม่ตรงสเปก
 */
export function useShopRecommend({ S, model, place, deliv, avail }) {
  const [rec, setRec] = useState(null);
  const recKey = model ? JSON.stringify([S.mat, S.quality, S.strength, S.qty, S.supports, S.nozzle, S.layer, S.infill, S.walls, S.pattern, Math.round(model.volume), Math.round(model.area),
    +model.dims.x.toFixed(1), +model.dims.y.toFixed(1), +model.dims.z.toFixed(1), place, deliv, avail.length]) : null;
  useEffect(() => {
    if (!recKey || !avail.length) return;
    let alive = true;
    const t = setTimeout(() => {
      api('/api/shops/recommend', { body: {
        address: place, delivery: deliv,
        spec: { mat: S.mat, quality: S.quality, strength: S.strength, qty: S.qty, supports: S.supports,
          nozzle: S.nozzle, layer: S.layer ?? undefined, infill: S.infill, walls: S.walls, pattern: S.pattern,
          volume: model.volume, area: model.area, x: model.dims.x, y: model.dims.y, z: model.dims.z },
      } }).then(d => { if (alive) setRec({ key: recKey, by: Object.fromEntries(d.shops.map(r => [r.shop_code, r])) }); })
        .catch(() => { if (alive) setRec(null); });
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [recKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return rec && rec.key === recKey ? rec.by : null;
}
