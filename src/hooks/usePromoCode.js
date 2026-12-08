/**
 * @file src/hooks/usePromoCode.js
 * @description โค้ดส่วนลดในหน้า /quote: ตรวจโค้ดกับเซิร์ฟเวอร์ และตรวจซ้ำอัตโนมัติเมื่อร้าน/ค่าพิมพ์เปลี่ยน
 * @access Public (ตรวจโค้ดได้โดยไม่ล็อกอิน — เซิร์ฟเวอร์ตรวจสิทธิ์จริงอีกครั้งตอนสร้างคำสั่งซื้อ)
 * @dependencies POST /api/promos/check (ตาราง promo_codes, promo_redemptions — server/promos.js)
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

/**
 * @param {object} o
 * @param {boolean} o.ok ได้ราคาแล้วหรือยัง
 * @param {string|null} o.shopCode ร้านที่เลือก
 * @param {number} o.total ค่าพิมพ์ (หลังส่วนลดสั่งหลายชิ้น) ที่ใช้คิดส่วนลด
 * @param {(msg:string) => void} o.toast
 */
export function usePromoCode({ ok, shopCode, total, toast }) {
  // promo = { code, discount_thb, label, funded_by, k } — k = "ร้าน|ค่าพิมพ์" ตอนตรวจ (เปลี่ยน → ตรวจซ้ำ)
  const [promo, setPromo] = useState(null);
  const [promoText, setPromoText] = useState('');
  const [promoErr, setPromoErr] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const pendingPromo = useRef(null);   // โค้ดจากรายการในตะกร้า รอให้ได้ราคาก่อนแล้วค่อยตรวจ
  const promoKey = `${shopCode}|${total || 0}`;

  /**
   * ตรวจและใช้โค้ด
   * @param {string} raw โค้ดที่ลูกค้าพิมพ์ (ตัดช่องว่าง + ตัวพิมพ์ใหญ่ให้)
   * @param {boolean} quiet ตรวจซ้ำเบื้องหลัง → ไม่ผ่านแจ้งด้วย toast แทนข้อความใต้ช่อง
   */
  const applyPromo = async (raw, quiet = false) => {
    const code = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return;
    if (!ok) { setPromoErr('เลือกสเปกให้ได้ราคาก่อน แล้วค่อยใช้โค้ด'); return; }
    setPromoBusy(true); setPromoErr('');
    try {
      const d = await api('/api/promos/check', { body: { code, shop_code: shopCode, amount: total } });
      setPromo({ ...d, k: promoKey }); setPromoText('');
      if (!quiet) toast(`ใช้โค้ด ${d.code} แล้ว: ${d.label}`);
    } catch (e) {
      setPromo(null);
      if (quiet) toast(`โค้ด ${code} ใช้กับสเปกนี้ไม่ได้แล้ว: ${e.message}`);
      else setPromoErr(e.message);
    } finally { setPromoBusy(false); }
  };

  // [RULE] เปลี่ยนร้าน / จำนวน / สเปก (ค่าพิมพ์เปลี่ยน) → ตรวจโค้ดซ้ำ เพราะส่วนลดแบบ % ต้องคิดใหม่ และยอดขั้นต่ำอาจไม่ถึงแล้ว
  useEffect(() => {
    if (!ok) return;
    const code = promo && promo.k !== promoKey ? promo.code : !promo && pendingPromo.current;
    if (!code) return;
    pendingPromo.current = null;
    const t = setTimeout(() => applyPromo(code, true), 350);
    return () => clearTimeout(t);
  }, [promoKey, ok, promo?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearPromo = () => { setPromo(null); setPromoErr(''); };
  return { promo, promoText, setPromoText, promoErr, setPromoErr, promoBusy, applyPromo, clearPromo, pendingPromo };
}
