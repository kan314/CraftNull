/**
 * @file src/hooks/useQuoteCheckout.js
 * @description ปุ่มท้ายหน้า /quote: "สั่งพิมพ์ชิ้นงานนี้" (ไป /checkout) และ "ใส่ตะกร้าไว้ก่อน / อัปเดตตะกร้า"
 *              (เก็บ Snapshot การตั้งค่าทั้งหมด เพื่อกด "แก้ไขสเปก" กลับมาได้ครบ)
 * @access Public (ผู้เยี่ยมชม = ตะกร้าในคุกกี้ + IndexedDB / ล็อกอิน = ตาราง cart_items + ไฟล์บนเซิร์ฟเวอร์)
 * @dependencies src/lib/cart.js (putPrint, printByKey, openCart), src/lib/files.js (CartFiles, FileStore),
 *               sessionStorage 'cn_order' (หน้า /checkout อ่านไปสร้างคำสั่งซื้อจริงผ่าน POST /api/orders)
 */
import { useState } from 'react';
import { openCart, printByKey, putPrint, useCart } from '../lib/cart.js';
import { CartFiles, FileStore } from '../lib/files.js';
import { UNITS } from '../lib/geometry.js';
import { isUniform, scaleLabel } from '../lib/plate.js';
import { fmtTime, qualityText } from '../lib/pricing.js';
import { techOf } from '../data/catalog.js';

/**
 * @param {object} o ค่าทั้งหมดที่ใช้สร้างคำสั่งซื้อ/รายการตะกร้า (มาจาก Quote.jsx และ usePrintQuote)
 */
export function useQuoteCheckout(o) {
  const { parts, texts, S, quote, model, dims, strengthText, isFdm, promo, srcItem, lockShopParam, taxDoc, deliv,
    user, cartKey, patchPart, toast, navigate } = o;
  const { q, eff, shop, method, ship, shipFee, net, disc, colorHex, qualityOn, lh, ok } = quote;
  useCart();   // ตะกร้าโหลดเสร็จ/เปลี่ยนบัญชี → ปุ่ม "ใส่ตะกร้า / อัปเดตตะกร้า" อัปเดตตาม
  const [savedKey, setSavedKey] = useState(null);   // ใส่ตะกร้าแล้วจากหน้านี้ → กดอีกครั้ง = อัปเดตรายการเดิม
  const [carting, setCarting] = useState(false);
  const editing = [savedKey, cartKey].find(k => k && printByKey(k)) || null;

  /** ชื่อไฟล์ + สเกล + หน่วย + ตัวอักษร 3 มิติ (ร้านอ่านในคิวงาน) */
  const fileLabel = () => parts.map(p => p.name + (isUniform(p.scale) && p.scale.x === 1 ? '' : ` (${scaleLabel(p.scale)})`) + (p.unit !== 'mm' ? ` [หน่วยไฟล์: ${UNITS[p.unit].label}]` : '')).join(', ')
    + (texts.length ? ' + ตัวอักษร: ' + texts.map(x => `"${x.text}" ${x.mode === 'deboss' ? 'แกะ' : 'นูน'} ${x.size}/${x.depth}mm ${x.color}`).join(', ') : '');

  /**
   * ข้อมูลงานที่หน้า /checkout ใช้สร้างคำสั่งซื้อ (ใช้ทั้งปุ่มสั่งพิมพ์ และเก็บไว้ในรายการตะกร้า)
   * [RULE] เซิร์ฟเวอร์คิดราคา ค่าส่ง ส่วนลด และสิทธิ์ร้านเจ้าของแบบซ้ำทั้งหมดตอนสร้างคำสั่งซื้อ — ไม่เชื่อตัวเลขจากหน้าเว็บ
   */
  const orderPayload = () => ({
    file: fileLabel(), shop_code: shop.shop_code,
    material: S.mat, color: q.mat.color_name, color_hex: q.mat.color_hex, quality: qualityText(eff), strength: strengthText,
    qty: S.qty, grams: Math.round(q.grams * S.qty), time: fmtTime(q.hours * S.qty), dims, total: q.total,
    delivery: { method, fee: shipFee, instructions: ship.dropoff?.instructions || '' }, grand: net, province_code: o.place.province_code,
    portfolio_id: srcItem?.showcase_id || null,   // server/transfers.js ตรวจสิทธิ์ร้านเจ้าของแบบซ้ำ
    tax_doc: taxDoc ? { type: taxDoc.type } : null,   // หน้า /checkout กรอกข้อมูลผู้เสียภาษีต่อ
    promo: disc > 0 ? { code: promo.code, discount_thb: disc, label: promo.label, funded_by: promo.funded_by } : null,
  });

  /**
   * กด "สั่งพิมพ์"
   * [PROCESS] ไฟล์ต้นฉบับ → IndexedDB (หน้า /checkout อัปโหลดให้ร้านหลังสร้างคำสั่งซื้อ) → งาน → sessionStorage → /checkout
   * [RULE] ยังไม่สร้างคำสั่งซื้อตรงนี้ เพราะลูกค้าต้องล็อกอินและกรอกที่อยู่ก่อน
   */
  const order = async () => {
    if (!ok) return;
    await FileStore.putOrder(parts.filter(p => p.file).map(p => p.file)).catch(() => {});
    // เปิดมาจากตะกร้าแล้วกดสั่งพิมพ์เลย → สั่งเสร็จแล้วเอารายการนั้นออกจากตะกร้า (cart_print_key)
    sessionStorage.setItem('cn_order', JSON.stringify({ ...orderPayload(), cart_print_key: editing || undefined }));
    navigate('/checkout');
  };

  /**
   * กด "ใส่ตะกร้าไว้ก่อน" / "อัปเดตตะกร้า"
   * [RULE] ไฟล์ของลูกค้า: ล็อกอินแล้ว → อัปโหลดขึ้นเซิร์ฟเวอร์ทันที (ไม่ผ่าน = แจ้ง error) / ยังไม่ล็อกอิน → เก็บในเบราว์เซอร์นี้
   * [RULE] ไฟล์ที่ลบออกจากฐานระหว่างแก้ไข → ลบสำเนาในตะกร้าทิ้ง ไม่ให้ค้าง
   */
  const addCart = async () => {
    if (!ok || carting) return;
    setCarting(true);
    try {
      const old = editing ? printByKey(editing) : null;
      const files = [];
      for (const p of parts) {
        let ref = p.cartRef || null;
        if (!ref && p.file) { ref = await CartFiles.save(p.file, !!user); patchPart(p.id, { cartRef: ref }); }
        files.push({ name: p.name, file_url: ref ? CartFiles.url(ref) : null, ref, unit: p.unit, scale: p.scale, x: p.x, z: p.z });
      }
      const keep = new Set(files.map(f => f.ref && (f.ref.token || f.ref.id)));
      old?.files?.forEach(f => f.ref && !keep.has(f.ref.token || f.ref.id) && CartFiles.remove(f.ref));
      const key = putPrint({
        key: editing || undefined,
        file_name: parts.map(p => p.name).join(', '), files,
        model_dimensions_mm: { x: +model.dims.x.toFixed(1), y: +model.dims.y.toFixed(1), z: +model.dims.z.toFixed(1) },
        estimated_weight_g: Math.round(q.grams * S.qty), estimated_time_mins: Math.round(q.hours * S.qty * 60),
        shop_id: shop.shop_code, shop_name: shop.shop_name,
        technology: techOf(S.mat), material_code: S.mat, filament_color_name: q.mat.color_name, filament_color_hex: q.mat.color_hex,
        quality_preset: qualityOn || 'custom', strength_preset: isFdm ? S.strength : 'solid',
        advanced_settings: {
          nozzle_diameter_mm: S.nozzle, exact_layer_height_mm: lh, infill_percent: isFdm ? S.infill : 100, infill_pattern: S.pattern,
          wall_loops: S.walls, supports: S.supports,
          custom_text_3d: texts.map(t => ({ ...t, part: parts.findIndex(p => p.id === t.part) })).filter(t => t.part >= 0),
        },
        quantity: S.qty, applied_promo_code: disc > 0 ? promo.code : null, promo_discount_thb: disc,
        unit_price_thb: Math.round(q.total / S.qty * 100) / 100, total_price_thb: q.total,
        shipping: { method, fee: shipFee },
        state: { S: { ...S, colorHex }, deliv, taxDoc },   // ค่าหน้าเว็บทั้งหมด → "แก้ไขสเปก" ได้ครบ
        source: srcItem?.showcase_id ? { portfolio_id: srcItem.showcase_id, lock_shop: lockShopParam || null } : null,
        order: orderPayload(),
      });
      toast(editing ? 'อัปเดตรายการในตะกร้าแล้ว' : files.some(f => f.ref?.where === 'browser')
        ? 'ใส่ตะกร้าแล้ว (ไฟล์เก็บไว้ในเบราว์เซอร์นี้ เข้าสู่ระบบเพื่อเก็บบนเซิร์ฟเวอร์)' : 'ใส่ตะกร้าแล้ว');
      // [PROCESS] จำว่างานนี้อยู่ในตะกร้าแล้ว (?cart=KEY ใน URL — รีเฟรชแล้วเปิดรายการเดิม) โดยไม่โหลดหน้าใหม่
      if (!editing) {
        setSavedKey(key);
        const url = new URL(window.location.href); url.searchParams.set('cart', key); url.searchParams.delete('from');
        if (srcItem?.showcase_id) url.searchParams.set('portfolioId', srcItem.showcase_id);
        window.history.replaceState(window.history.state, '', url.pathname + url.search);
      }
      openCart('cart');
    } catch (e) { toast(`ใส่ตะกร้าไม่สำเร็จ: ${e.message}`); }
    finally { setCarting(false); }
  };

  return { fileLabel, order, addCart, carting, editing };
}
