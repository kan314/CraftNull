/**
 * @file src/components/explore/FeaturedShops.jsx
 * @description แถบ "ร้านแนะนำ" หน้า /explore — ร้านที่เปิด Boost (สุ่มลำดับจากเซิร์ฟเวอร์) ติดป้าย "ร้านโปรโมต" ชัดเจน
 * @access Public
 * @dependencies ผลจาก GET /api/explore (featured — server/explore.js), src/lib/boost-click.js, src/components/ShopBits.jsx
 *
 * [RULE] กดร้าน = ไปหน้าร้าน + แจ้งหักเครดิต Boost ของร้านนั้น (เซิร์ฟเวอร์กันกดซ้ำเอง)
 * [RULE] ไม่มีร้าน Boost = ไม่แสดงแถบเลย
 */
import { Link } from 'react-router-dom';
import { ShopLogo } from '../ShopBits.jsx';
import { boostClick } from '../../lib/boost-click.js';

export default function FeaturedShops({ shops }) {
  if (!shops?.length) return null;
  return (
    <section className="feat-shops" aria-labelledby="featT">
      <h2 id="featT">ร้านแนะนำ <span className="feat-ad">ร้านโปรโมต</span></h2>
      <ul>
        {shops.map(s => (
          <li key={s.shop_code}>
            <Link to={`/shop/${s.shop_code}`} onClick={() => boostClick(s.shop_code, 'explore')}>
              <ShopLogo shop={s} size={36} />
              <span className="feat-t"><b>{s.shop_name}</b>
                <small>{s.province || 'ไม่ระบุจังหวัด'} • {s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur'}
                  {s.rating_count ? <> • <span className="mono">★ {Number(s.rating_avg).toFixed(1)}</span></> : ' • ร้านใหม่'}</small></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
