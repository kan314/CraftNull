/**
 * @file src/components/Storefront.jsx
 * @description ชิ้นส่วนตกแต่งหน้าร้าน (ใช้ใน src/pages/Shop.jsx)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx
 *               API: /api/seller/storefront/avatar
 *
 *   CoverBanner     ภาพปก: สำเร็จรูป 4 แบบ (Blueprint / Dark Carbon / Studio Light / Minimal Grid) หรือรูปที่ร้านอัปโหลด
 *   ShopAvatar      โลโก้ร้าน: รูปที่อัปโหลด หรือโลโก้เริ่มต้น (ลูกบาศก์ + หัวฉีด บนสีธีม) / เจ้าของร้านกดเปลี่ยนได้
 *   CoverDialog     เลือกภาพปกสำเร็จรูป หรืออัปโหลดรูป + เลื่อนตำแหน่งแนวตั้ง
 *   StyleDrawer     แถบด้านขวา "ตกแต่งหน้าร้าน": สีธีม 5 สี คำแนะนำร้าน สวิตช์เปิด/ปิดการแสดงผล (เห็นผลทันทีบนหน้า)
 *   AddWorkDialog   เพิ่มรูปผลงานจริง + วัสดุ (POST /api/seller/works แล้วอัปโหลดรูป)
 * API: server/storefront.js (/api/seller/storefront), server/showcase.js (/api/seller/works)
 */
import { useRef, useState } from 'react';
import { useToast } from '../lib/toast.jsx';
import { SafeImg } from './ShopBits.jsx';
import './storefront.css';

export const THEMES = [
  ['#1D4ED8', 'CraftNull Blue'], ['#EA580C', 'Industrial Orange'], ['#059669', 'Emerald Tech'],
  ['#1E293B', 'Slate Monochrome'], ['#6D28D9', 'Violet Studio'],
];
export const PRESETS = [['blueprint', 'Blueprint น้ำเงิน'], ['carbon', 'Dark Carbon'], ['light', 'Studio Light'], ['grid', 'Minimal Grid']];
export const TOGGLES = [
  ['show_location', 'แสดงที่ตั้งร้านค้า (จังหวัด)', 'ปิดแล้วลูกค้าจะไม่เห็นจังหวัดทั้งในหัวร้านและกล่องข้อมูล'],
  ['show_queue', 'แสดงสถานะคิวงานปัจจุบัน', 'กล่อง "พร้อมเริ่มพิมพ์ทันที" และจำนวนงานในคิว'],
  ['show_stats', 'แสดงสถิติความแม่นยำ (ดาวเฉลี่ย & ส่งตรงเวลา)', 'ร้านเปิดใหม่ซ่อนไว้ก่อนได้ จนกว่าจะได้รีวิวแรก'],
  ['show_materials', 'แสดงรายการวัสดุและสีในสต็อก', 'จุดสีของเส้นที่พร้อมพิมพ์ ดึงจากสต็อกร้านอัตโนมัติ'],
];
export const IMG_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const isPreset = u => !u || u.startsWith('preset:');

export async function rawUpload(path, file) {
  const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || 'อัปโหลดไม่สำเร็จ');
  return d;
}
const CamIc = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z" /><circle cx="12" cy="13.2" r="3.4" /></svg>;
export const ImgIc = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m4 17 5-5 4 4 2.5-2.5L20 17" /><circle cx="15.5" cy="9.5" r="1.5" /></svg>;

/* ---------- ภาพปก ---------- */
/* ลายเส้นตกแต่งของภาพปกสำเร็จรูป: ลูกบาศก์ไอโซเมตริก + หัวฉีดกำลังวางเส้น (เส้นบาง โปร่งแสง) */
function CoverArt() {
  return (
    <svg className="sf-art" viewBox="0 0 420 180" aria-hidden="true" preserveAspectRatio="xMaxYMid meet">
      <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
        <path d="M210 150 290 104 370 150 290 196Z" opacity=".35" />
        <path d="M250 120 290 97 330 120 290 143Z" />
        <path d="M250 120v-40l40-23 40 23v40" />
        <path d="M290 143v-40M250 80l40 23 40-23" />
        {[0, 1, 2, 3, 4, 5].map(i => <path key={i} d={`M250 ${114 - i * 6}l40 23 40-23`} opacity=".35" />)}
        <path d="M282 20h16v14l-8 9-8-9z" />
        <path d="M290 43v14" strokeDasharray="2 3" />
        <path d="M262 20h56" opacity=".6" />
      </g>
    </svg>
  );
}

export function CoverBanner({ sf, owner, onEdit }) {
  const preset = isPreset(sf.banner_url) ? (sf.banner_url || 'preset:blueprint').slice(7) : null;
  return (
    <div className={`sf-cover${preset ? ' is-' + preset : ' is-photo'}`}>
      {preset ? <CoverArt /> : <img src={sf.banner_url} alt="" decoding="async" fetchpriority="high" style={{ objectPosition: `50% ${sf.banner_position}%` }} />}
      {owner && <button type="button" className="sf-glass sf-cover-btn" onClick={onEdit}><ImgIc /> เปลี่ยนรูปปก</button>}
    </div>
  );
}

/* ---------- โลโก้ร้าน ---------- */
function DefaultMark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="sf-mark">
      <g fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        <path d="M18 40 32 32l14 8-14 8z" fill="rgba(255,255,255,.18)" />
        <path d="M18 40V27l14-8 14 8v13M32 48V35M18 27l14 8 14-8" />
        <path d="M27 6h10v6l-5 5-5-5z" fill="#fff" />
        <path d="M32 17v5" strokeDasharray="1.5 2.5" />
      </g>
    </svg>
  );
}
export function ShopAvatar({ shop, sf, owner, onUploaded }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!IMG_TYPES.includes(f.type)) return toast('โลโก้ต้องเป็นไฟล์ PNG, JPG หรือ WebP');
    if (f.size > 2 * 1024 * 1024) return toast('โลโก้ต้องไม่เกิน 2 MB');
    setBusy(true);
    try { onUploaded(await rawUpload('/api/seller/storefront/avatar', f)); toast('เปลี่ยนโลโก้ร้านแล้ว'); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  const img = sf.avatar_url;   // หน้าร้านใช้เฉพาะโลโก้ที่ร้านอัปโหลด (ไม่ใช้รูปโปรไฟล์ส่วนตัวของเจ้าของ)
  const face = (
    <span className="sf-avatar" aria-hidden={owner || undefined}>
      <SafeImg src={img} fallback={<DefaultMark />} />
    </span>
  );
  if (!owner) return <span role="img" aria-label={`โลโก้ร้าน ${shop.shop_name}`} className="sf-avatar-wrap">{face}</span>;
  return (
    <span className="sf-avatar-wrap is-owner">
      <button type="button" className="sf-avatar-btn" onClick={() => input.current.click()} disabled={busy} aria-label="อัปโหลดโลโก้ร้าน (PNG, JPG, WebP ไม่เกิน 2 MB)">
        {face}
        <span className="sf-avatar-cam"><CamIc /><span>{busy ? 'กำลังอัปโหลด…' : 'อัปโหลดโลโก้ร้าน'}</span></span>
      </button>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
    </span>
  );
}

