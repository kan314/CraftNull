/**
 * @file src/hooks/useQuoteBoot.js
 * @description โหลดชิ้นงานเริ่มต้นของหน้า /quote ครั้งเดียวตอนเปิดหน้า จาก 1 ใน 3 ทาง:
 *              (1) "แก้ไขสเปก" จากตะกร้า ?cart=KEY  (2) ไฟล์ที่ส่งต่อมาจากหน้าแรก ?from=upload
 *              (3) ผลงานจากหน้าสำรวจ ?portfolioId=&lockShopId=  — ไม่มีทั้ง 3 = รอลูกค้าใส่ไฟล์ (ไม่มีโมเดลตัวอย่าง)
 * @access Public
 * @dependencies GET /api/showcase/:id, GET /api/showcase/:id/mesh, ตะกร้า (src/lib/cart.js: cookie หรือ cart_items),
 *               src/lib/files.js (CartFiles / FileStore ใน IndexedDB)
 */
import { useEffect, useRef } from 'react';
import { printByKey, whenCartReady } from '../lib/cart.js';
import { CartFiles, FileStore } from '../lib/files.js';
import { itemGeometry, loadShowcaseMesh, parseModelFile } from '../lib/geometry.js';
import { MATERIALS, shopBy } from '../data/catalog.js';
import { STRENGTH } from '../lib/pricing.js';

/**
 * สร้างค่าหน้าเว็บ (S) จาก Snapshot ในตะกร้า — ใช้เมื่อรายการไม่มีค่าหน้าเว็บเต็ม ๆ
 * (ตะกร้าผู้เยี่ยมชมที่ข้อมูลส่วนใหญ่ในเครื่องหายไป)
 */
function stateFromSnapshot(line) {
  const a = line.advanced_settings || {};
  return { S: { mat: line.material_code, colorHex: line.filament_color_hex, qty: line.quantity, shop: line.shop_id,
    strength: ['display', 'functional'].includes(line.strength_preset) ? line.strength_preset : 'display',
    quality: ['fast', 'standard', 'fine'].includes(line.quality_preset) ? line.quality_preset : 'standard',
    nozzle: a.nozzle_diameter_mm ?? 0.4, layer: line.quality_preset === 'custom' ? a.exact_layer_height_mm : null,
    infill: a.infill_percent ?? 15, walls: a.wall_loops ?? 2, pattern: a.infill_pattern || 'grid', supports: a.supports ?? true } };
}

/**
 * @param {object} o
 * @param {string|null} o.cartKey ?cart=KEY
 * @param {boolean} o.fromUpload ?from=upload
 * @param {number|null} o.portfolioId ผลงานต้นทาง
 * @param {string|null} o.lockShopParam ร้านที่ล็อกจากลิงก์
 * @param {(patch:object) => void} o.set ตั้งค่าสเปก (S)
 */
export function useQuoteBoot({ cartKey, fromUpload, portfolioId, lockShopParam, set, setDeliv, setTaxDoc, pendingPromo,
  addPart, loadFile, setAlert, setSrcItem, setRestore, toast }) {
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;   // [RULE] ทำครั้งเดียว (React StrictMode เรียก effect ซ้ำในโหมดพัฒนา)
    booted.current = true;
    (async () => {
      // [PROCESS] (1) แก้ไขสเปกจากตะกร้า: ตะกร้าของผู้ใช้ปัจจุบัน (คุกกี้ หรือ ฐานข้อมูล) ต้องโหลดเสร็จก่อน
      if (cartKey) await whenCartReady();
      const line = cartKey ? printByKey(cartKey) : null;
      const textsBack = ids => {   // ตัวอักษร 3 มิติที่วางไว้ → ผูกกลับกับชิ้นงานที่โหลดใหม่
        const tx = (line.advanced_settings?.custom_text_3d || []).filter(t => ids[t.part]).map(t => ({ ...t, part: ids[t.part] }));
        if (tx.length) setRestore({ texts: tx, key: `${cartKey}:${Date.now()}` });
      };
      if (cartKey && !line) setAlert({ text: 'ไม่พบรายการนี้ในตะกร้าแล้ว (อาจสั่งซื้อหรือลบไปแล้ว)' });
      if (line) {
        const st = line.state || stateFromSnapshot(line);
        if (st.S) set(Object.fromEntries(Object.entries(st.S).filter(([, v]) => v !== undefined)));
        if (st.deliv) setDeliv(st.deliv);
        if (st.taxDoc !== undefined) setTaxDoc(st.taxDoc);
        if (line.applied_promo_code) pendingPromo.current = line.applied_promo_code;   // ตรวจโค้ดซ้ำหลังได้ราคา
        if (line.files?.some(f => f.ref)) {
          const ids = [];
          for (const f of line.files) {
            if (!f.ref) { ids.push(null); continue; }
            try {
              const file = await CartFiles.load(f.ref);
              ids.push(addPart(await parseModelFile(file), f.name, false, file, f));
            } catch (e) { ids.push(null); setAlert({ text: `เปิดไฟล์ ${f.name} ไม่ได้: ${e.message}` }); }
          }
          textsBack(ids);
          toast('เปิดสเปกจากตะกร้าแล้ว แก้ไขได้เลย แล้วกด "อัปเดตตะกร้า"');
          return;
        }
      }
      // [PROCESS] (2) ไฟล์ที่ลูกค้าลากใส่จากหน้าแรก (ฝากไว้ใน IndexedDB)
      const handed = fromUpload ? await FileStore.get() : null;
      // [PROCESS] (3) ผลงานจากหน้าสำรวจ: ถามฐานข้อมูลตรง ๆ (ไม่มีรายการผลงานฝังในโค้ด)
      const item = !handed && portfolioId ? await fetch(`/api/showcase/${portfolioId}`).then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
      if (handed) { loadFile(handed); return; }
      if (portfolioId && !item) { setSrcItem({ missing: true }); setAlert({ text: 'ไม่พบผลงานนี้ หรือร้านซ่อนผลงานไปแล้ว ใส่ไฟล์ของคุณเองเพื่อประเมินราคา' }); return; }
      if (!item) return;
      setSrcItem(item);
      // ใส่สเปกเดียวกับที่ร้านพิมพ์ผลงานนี้จริง (วัสดุ ความละเอียด ความแข็งแรง สีที่ร้านมีในสต็อก)
      const functional = item.category === 'อะไหล่วิศวกรรม';
      const shop = lockShopParam || null;
      const sm = (shopBy(shop) || shopBy(item.shop_code))?.materials.find(m => m.material_type === item.material_used && m.is_in_stock && m.color_hex.toLowerCase() === item.color.toLowerCase());
      if (!line) set({
        mat: MATERIALS[item.material_used] ? item.material_used : 'PLA', shop,
        quality: +item.layer_height_mm >= 0.28 ? 'fast' : +item.layer_height_mm <= 0.12 ? 'fine' : 'standard',
        ...(functional ? { strength: 'functional', infill: STRENGTH.functional.infill, walls: STRENGTH.functional.walls } : {}),
        ...(sm ? { colorHex: sm.color_hex } : {}),
      });
      // [RULE] มีไฟล์ 3 มิติ → ใช้ "เมชแสดงผล" จากเซิร์ฟเวอร์ (ขนาดจริง ไม่ใช่ไฟล์ต้นฉบับ) / ไม่มี → ทรงจำลองตามหมวด
      const real = item.has_mesh ? await loadShowcaseMesh(item.showcase_id).catch(() => null) : null;
      const f0 = line?.files?.[0];
      const pid = addPart(real || itemGeometry(item), `ผลงาน: ${item.title}`, false, null, f0 ? { scale: f0.scale, x: f0.x, z: f0.z } : null);
      if (line) textsBack([pid]);
      setAlert(real
        ? { text: `โมเดล 3 มิติจากผลงาน "${item.title}" ของร้าน ${item.shop.shop_name} ใช้สเปกเดียวกับที่ร้านพิมพ์จริง ไฟล์ต้นฉบับเป็นลิขสิทธิ์ของร้าน ไม่เปิดให้ดาวน์โหลด`, info: true }
        : { text: `โมเดลจำลองจากผลงาน "${item.title}" ของร้าน ${item.shop.shop_name} ใช้สเปกเดียวกับที่ร้านพิมพ์จริง ขนาดและราคาเป็นค่าประมาณ อัปโหลดไฟล์ของคุณเพื่อราคาที่แน่นอน`, info: true });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
