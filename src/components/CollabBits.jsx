/**
 * @file src/components/CollabBits.jsx
 * @description ส่วนแสดงผลงาน Collab (ลูกค้าอนุญาตให้ร้านโชว์งาน — server/collab.js)
 *   <CollabPill item className />      ป้ายเหลือง "[โลโก้] Collab กับ ชื่อ" บนการ์ดผลงาน (/explore, /shop/:code)
 *   <CollabCard item shop />           การ์ด "ผลงานความร่วมมือ" ในหน้าต่างรายละเอียดผลงาน (ShowcaseModal)
 * @access Public
 * @dependencies src/components/ShopBits.jsx (ShopAvatar, ShopLogo), src/components/CraftNullLogo.jsx
 *
 * [RULE] โลโก้คู่ Collab มาจาก item.collab_avatar_url (server/showcase-lib.js) — ไม่มีรูป/ลูกค้าไม่เปิดเผยตัว = อักษรย่อ
 */
import { PlatformBadge } from './CraftNullLogo.jsx';
import { ShopAvatar, ShopLogo } from './ShopBits.jsx';
import './collab-bits.css';

const PARTNER_BG = '#475569';   // พื้นอักษรย่อของคู่ Collab (เทาเข้ม แยกจากสีร้าน)

export const CollabAvatar = ({ item, size = 16 }) => (
  <span className="collab-av" style={{ width: size, height: size }} aria-hidden="true">
    {item.collab_is_platform ? <PlatformBadge size={size} round />
      : <ShopAvatar shopName={item.collab} logoUrl={item.collab_avatar_url} color={PARTNER_BG} size={size} />}
  </span>
);

export function CollabPill({ item, className = 'collab-pill-x' }) {
  if (!item?.collab) return null;
  return <span className={className}><CollabAvatar item={item} />Collab กับ {item.collab}</span>;
}

const HandIcon = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 17l2 2a1.4 1.4 0 002-2M13 15l2.5 2.5a1.4 1.4 0 002-2L14 12M9.5 9.5L12 7l5 5 2-2-5-5-1 1M3 12l5 5 1.5-1.5M7 8L3 12" />
  </svg>
);

export function CollabCard({ item, shop }) {
  if (!item?.collab) return null;
  const ext = !!item.allow_external_print;
  return (
    <section className="collab-card" aria-label="ผลงานความร่วมมือ">
      <div className="collab-card-l">
        <span className="collab-duo" aria-hidden="true">
          <span className="collab-duo-a"><ShopLogo shop={shop} size={32} /></span>
          <span className="collab-duo-b"><CollabAvatar item={item} size={32} /></span>
          <span className="collab-duo-i"><HandIcon /></span>
        </span>
        <span className="collab-card-t">
          <span className="lbl">ผลงานความร่วมมือ (Collaboration)</span>
          <b>{shop.shop_name} × {item.collab}</b>
        </span>
      </div>
      <div className="collab-card-r">
        <span className="collab-tag">ต้นแบบโดย {item.collab}</span>
        <span className={`collab-tag${ext ? ' is-open' : ''}`}>{ext ? 'อนุญาตให้ร้านอื่นพิมพ์ได้' : 'ผลิตโดยร้านต้นทางเท่านั้น'}</span>
      </div>
    </section>
  );
}
