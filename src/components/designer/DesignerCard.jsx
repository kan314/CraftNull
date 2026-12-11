/**
 * @file src/components/designer/DesignerCard.jsx
 * @description การ์ดดีไซเนอร์ 1 ราย (ใช้ในผลจับคู่และหน้า /designers) พร้อมปุ่มติดต่อเฉพาะช่องทางที่ตั้งไว้
 * @access Public
 * @dependencies src/components/ShopBits.jsx, src/components/SocialIcon.jsx, src/lib/designers.js, src/components/designer/designer.css
 */
import { Link } from 'react-router-dom';
import { ShopAvatar } from '../ShopBits.jsx';
import { PinIcon } from '../Icons.jsx';
import SocialIcon from '../SocialIcon.jsx';
import { CAPABILITIES, CHANNELS } from '../../lib/designers.js';
import './designer.css';

export default function DesignerCard({ d, onNavigate }) {
  const links = CHANNELS.filter(c => d.contacts[c.key]);
  const shop = d.shop && `/shop/${d.shop.shop_code}`;
  return (
    <article className="card dz-card">
      <ShopAvatar shopName={d.name} logoUrl={d.shop?.logo_url} color={d.shop?.logo} size={44} />
      <div className="dz-main">
        <h3>{shop ? <Link to={shop} onClick={onNavigate}>{d.name}</Link> : d.name}</h3>
        <p className="dz-meta">
          {d.shop && <span className="badge badge-plan">มีร้านปริ้นในตัว</span>}
          {d.near && <span className="badge badge-ok">จังหวัดเดียวกับคุณ</span>}
          {d.province && <span><PinIcon /> {d.province}</span>}
          {d.rating && <span className="mono">★ {d.rating.toFixed(1)} ({d.reviews})</span>}
        </p>
        <p className="dz-caps">{d.capabilities.map(c => CAPABILITIES[c]).filter(Boolean).join(' · ')}</p>
      </div>
      {/* [RULE] แสดงปุ่มเฉพาะช่องทางที่ดีไซเนอร์ใส่ไว้ · ไม่ใส่เลยแต่มีร้าน → ให้ไปหน้าร้านแทน */}
      <div className="dz-acts">
        {links.map(c => (
          <a key={c.key} className={`btn btn-sm dz-${c.key}`} href={d.contacts[c.key]} target="_blank" rel="noopener noreferrer nofollow" aria-label={`ติดต่อ ${d.name} ทาง ${c.label}`}>
            {c.key === 'line' && <SocialIcon id="line" color="#06C755" size={20} />}{c.label}</a>
        ))}
        {!links.length && shop && <Link className="btn btn-secondary btn-sm" to={shop} onClick={onNavigate}>ดูหน้าร้าน</Link>}
      </div>
    </article>
  );
}
