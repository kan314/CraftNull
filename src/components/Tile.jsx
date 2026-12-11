/**
 * @file src/components/Tile.jsx
 * @description การ์ดผลงาน
 * @access Public
 * @dependencies src/data/catalog.js, src/components/ArtSVG.jsx, src/components/Icons.jsx, src/components/ShopBits.jsx
 *
 * Tile = การ์ด 1 ใบ (กดรูป/ชื่อ = เปิดดูผลงาน, กดชื่อร้าน = ไปหน้าร้าน)
 * Masonry = เรียงการ์ดหลายใบเป็นคอลัมน์ ใช้ในหน้าร้าน
 */

import { CollabPill } from './CollabBits.jsx';
import { Link } from 'react-router-dom';
import { locationText, provinceText, shopOf } from '../data/catalog.js';
import ArtSVG from './ArtSVG.jsx';
import { ShieldIcon } from './Icons.jsx';
import { ShopLogo } from './ShopBits.jsx';

/* Gallery card: art + title open the item, the shop name links to the shop profile. */
export function Tile({ item, onOpen }) {
  const shop = shopOf(item), prov = provinceText(shop), c = item.client;
  return (
    <div className="tile">
      <button className="tile-hit" type="button" aria-label={`ดูรายละเอียด ${item.title}`} onClick={() => onOpen(item)}>
        <span className="tile-art"><ArtSVG item={item} />{item.has_model && <span className="badge-3d" title="มีโมเดล 3 มิติให้หมุนดู">3D</span>}</span>
        <span className="tile-title">{item.title}</span>
      </button>
      {c && <div className="tile-client">ลูกค้า <b>{c.name}</b> · {c.type}</div>}
      {item.collab && <div className="tile-collab-row"><CollabPill item={item} /></div>}   {/* ผลงานที่ลูกค้าอนุญาตให้โชว์ (server/collab.js) */}
      <div className="tile-meta">
        <Link className="tile-shop" to={`/shop/${shop.shop_code}`} title={`ดูโปรไฟล์ร้าน ${shop.shop_name}`}>
          <ShopLogo shop={shop} size={20} /><span>{shop.shop_name}</span>
        </Link>
        {shop.quality_tier === 'pro' && <span className="badge badge-pro" style={{ padding: '0 7px' }} title="Verified Pro Studio"><ShieldIcon />Pro</span>}
        <span className="badge badge-mat">{item.material_used}</span>
        {prov && <span className="where" title={locationText(shop) || prov}>{prov}</span>}
      </div>
    </div>
  );
}

export function Masonry({ items, onOpen }) {
  return <div className="masonry">{items.map(it => <Tile key={it.showcase_id} item={it} onOpen={onOpen} />)}</div>;
}
// ชุดแสดงผลงานแบบการ์ดและ Masonry ที่จัดชิ้นงานหลายแผ่นให้เรียงลำดับสวยงาม
