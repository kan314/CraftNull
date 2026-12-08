/**
 * @file src/hooks/useStorefrontEditor.js
 * @description สถานะ "ตกแต่งหน้าร้าน" (เจ้าของร้านเท่านั้น): ภาพปก โลโก้ สีธีม คำแนะนำร้าน สวิตช์การแสดงผล ข้อมูล "เกี่ยวกับเรา"
 *              ลองค่าในแถบตกแต่งแล้วเห็นผลบนหน้าทันที → กดบันทึกจึงส่งไปเซิร์ฟเวอร์
 * @access Private (Shop Owner) — ลูกค้าทั่วไปได้แค่ค่าที่ร้านบันทึกไว้ (sf)
 * @dependencies GET/PATCH /api/seller/storefront (server/storefront.js), src/lib/shops.js (reloadShops), src/components/storefront/AboutFields.jsx
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { reloadShops } from '../lib/shops.js';
import { splitSpecs } from '../components/storefront/AboutFields.jsx';

export const DEFAULT_BIO = 'รับพิมพ์ชิ้นงาน 3D คุณภาพสูง ขึ้นรูปต้นแบบและอะไหล่ตามแบบ พร้อมตรวจสอบชิ้นงานก่อนจัดส่งทุกออเดอร์';
/** [RULE] ร้านที่ยังไม่เคยตกแต่ง = ธีมน้ำเงินหลัก + ภาพปก blueprint + เปิดแสดงทุกส่วน */
const DEFAULT_SF = { theme_color: '#1D4ED8', banner_url: 'preset:blueprint', banner_position: 50, avatar_url: null, bio: DEFAULT_BIO,
  visibility: { show_location: true, show_queue: true, show_stats: true, show_materials: true } };
const fromView = v => ({ theme_color: v.theme_color, banner_url: v.banner_url, banner_position: v.banner_position, avatar_url: v.avatar_url,
  bio: (v.bio || '').trim() || DEFAULT_BIO, visibility: v.visibility });
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* ข้อมูล "เกี่ยวกับเรา" ↔ ค่าในฟอร์ม (งานที่ถนัด = ข้อความคั่นด้วย , ) */
const ABOUT_KEYS = ['story', 'experience', 'qc_standard', 'warranty', 'shipping_policy'];
const aboutForm = a => ({ ...Object.fromEntries(ABOUT_KEYS.map(k => [k, a?.[k] || ''])), specs_text: (a?.specialties || []).join(', ') });
const aboutBody = f => ({ ...Object.fromEntries(ABOUT_KEYS.map(k => [k, f[k]])), specialties: splitSpecs(f.specs_text) });

/**
 * @param {object} shop ร้านที่กำลังดู
 * @param {(msg:string) => void} toast
 * @returns {{base:object, sf:object, draft:?object, setDraft:Function, ownerSf:?object, saving:boolean, dirty:boolean,
 *            applyView:Function, openDrawer:Function, cancelDrawer:Function, saveDrawer:Function}}
 *          base = ค่าที่บันทึกแล้ว / sf = ค่าที่แสดงบนหน้า (draft ทับ base ระหว่างลองตกแต่ง)
 */
export function useStorefrontEditor(shop, toast) {
  const [local, setLocal] = useState(null);          // ค่าล่าสุดหลังบันทึก (ระหว่างรอโหลดข้อมูลร้านใหม่)
  const [draft, setDraft] = useState(null);          // ค่าที่กำลังลองในแถบตกแต่ง (เห็นผลทันที)
  const [ownerSf, setOwnerSf] = useState(null);      // GET /api/seller/storefront (มีที่ตั้งจริงไว้แสดงตัวอย่าง)
  const [saving, setSaving] = useState(false);
  const pubSf = JSON.stringify(shop.storefront || null);
  // [PROCESS] ข้อมูลร้านชุดใหม่มาถึงแล้ว → ทิ้งค่าชั่วคราวหลังบันทึก ใช้ค่าจากเซิร์ฟเวอร์แทน
  useEffect(() => { setLocal(null); }, [pubSf]);
  const base = local || (shop.storefront ? fromView(shop.storefront) : DEFAULT_SF);
  const sf = draft ? { ...base, theme_color: draft.theme_color, visibility: draft.visibility, bio: draft.bio_edit.trim() || DEFAULT_BIO } : base;
  const applyView = v => { setOwnerSf(v); setLocal(fromView(v)); reloadShops(); };
  const openDrawer = async () => {
    try {
      const v = ownerSf || await api('/api/seller/storefront');
      setOwnerSf(v);
      setDraft({ theme_color: base.theme_color, visibility: { ...base.visibility }, bio_edit: v.bio || '', default_bio: DEFAULT_BIO, start_bio: v.bio || '', about: aboutForm(v.about), start_about: aboutForm(v.about) });
    } catch (err) { toast(err.message); }
  };
  const cancelDrawer = useCallback(() => setDraft(null), []);
  // [RULE] ปุ่มบันทึกกดได้เมื่อมีอะไรเปลี่ยนจริงเท่านั้น
  const dirty = !!draft && (draft.theme_color !== base.theme_color || !sameJson(draft.visibility, base.visibility) || draft.bio_edit.trim() !== draft.start_bio.trim()
    || !sameJson(aboutBody(draft.about), aboutBody(draft.start_about)));
  const saveDrawer = async () => {
    setSaving(true);
    try {
      applyView(await api('/api/seller/storefront', { method: 'PATCH', body: { theme_color: draft.theme_color, bio: draft.bio_edit, visibility_settings: draft.visibility, about: aboutBody(draft.about) } }));
      setDraft(null); toast('บันทึกการตั้งค่าหน้าร้านแล้ว ลูกค้าเห็นทันที');
    } catch (err) { toast(err.message); } finally { setSaving(false); }
  };
  return { base, sf, draft, setDraft, ownerSf, saving, dirty, applyView, openDrawer, cancelDrawer, saveDrawer };
}
