/**
 * @file src/components/ClientCard.jsx
 * @description ลูกค้า / บริษัทผู้สั่งผลิตของผลงาน (item.client_profile จาก server/clients.js หรือคู่ Collab ที่ยินยอม)
 *   <ClientLogo client size />              โลโก้บริษัท ไม่มีรูป = ไอคอนตึก
 *   <ClientCard item />                     การ์ดในหน้ารายละเอียดผลงาน กดไปหน้าร้านของลูกค้า หรือ /explore?client=ชื่อ
 *   <ClientHeader name works onClear />     หัวหน้า /explore?client=ชื่อ: โลโก้ ประวัติย่อ เว็บไซต์
 * @access Public
 * @dependencies src/components/ShopBits.jsx (SafeImg)
 *
 * [RULE] ป้าย "ลูกค้าองค์กร" ขึ้นเฉพาะรายที่ผู้ดูแลตั้งไว้ (featured) — คู่ Collab เป็นลูกค้าทั่วไป ไม่มีป้ายนี้
 */
import CraftNullLogo from './CraftNullLogo.jsx';
import { Link } from 'react-router-dom';
import { SafeImg } from './ShopBits.jsx';
import './client-card.css';

const BuildingIcon = () => (
  <svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 21V5a1 1 0 011-1h9a1 1 0 011 1v16M15 10h4a1 1 0 011 1v10M2 21h20M8 8h3M8 12h3M8 16h3" />
  </svg>
);

/** ข้อมูลลูกค้าที่แสดงได้ของผลงาน (บริษัทที่ตรวจแล้วมาก่อน แล้วจึงคู่ Collab) */
const shownClient = item => item?.client_profile || (item?.collab ? { name: item.collab, logo_url: item.collab_avatar_url, platform: item.collab_is_platform } : null);

export const ClientLogo = ({ client, size = 40 }) => (
  <span className="cl-logo" style={{ width: size, height: size }} aria-hidden="true">
    {client.platform ? <CraftNullLogo iconOnly size={Math.round(size * 0.7)} /> : <SafeImg src={client.logo_url} fallback={<BuildingIcon />} loading="lazy" />}
  </span>
);

export function ClientCard({ item }) {
  const c = shownClient(item);
  if (!c) return null;
  const to = c.shop_code ? `/shop/${encodeURIComponent(c.shop_code)}` : `/explore?client=${encodeURIComponent(c.name)}`;
  return (
    <Link className="cl-card" to={to}>
      <ClientLogo client={c} />
      <span className="cl-t">
        <small>ผลิตให้ลูกค้า / COLLABORATION</small>
        <b>{c.name}</b>
        {(c.featured || c.industry || item.collab) && (
          <span className="cl-tags">
            {c.featured && <span className="cl-badge">ลูกค้าองค์กร</span>}
            {c.industry && <span>{c.industry}</span>}
            {!item.client_profile && <span>{item.allow_external_print ? 'อนุญาตให้ร้านอื่นพิมพ์ได้' : 'ผลิตโดยร้านต้นทางเท่านั้น'}</span>}
          </span>
        )}
      </span>
      <span className="cl-go">ดูข้อมูลลูกค้า ›</span>
    </Link>
  );
}

export function ClientHeader({ name, works, onClear }) {
  const c = shownClient(works.find(w => w.client_profile) || works[0]) || { name };
  return (
    <section className="cl-head" aria-label="ข้อมูลลูกค้า">
      <ClientLogo client={c} size={64} />
      <div className="cl-t">
        <small>ผลงานที่ผลิตให้ลูกค้า</small>
        <h2>{c.name}</h2>
        <span className="cl-tags">
          {c.featured && <span className="cl-badge">ลูกค้าองค์กร</span>}
          {c.industry && <span>{c.industry}</span>}
          <span><b className="mono">{works.length}</b> ผลงาน</span>
        </span>
        {c.bio && <p>{c.bio}</p>}
      </div>
      <div className="cl-act">
        {c.shop_code && <Link className="btn btn-sm btn-secondary" to={`/shop/${encodeURIComponent(c.shop_code)}`}>ดูหน้าร้าน</Link>}
        {c.website && <a className="btn btn-sm btn-secondary" href={c.website} target="_blank" rel="noopener noreferrer nofollow">เว็บไซต์บริษัท</a>}
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClear}>ดูผลงานทั้งหมด</button>
      </div>
    </section>
  );
}
