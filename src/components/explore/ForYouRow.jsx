/**
 * @file src/components/explore/ForYouRow.jsx
 * @description แถว "สำหรับคุณ" ในหน้าแรก: 4 ชิ้นแรกตามลำดับเดียวกับแท็บ "สำหรับคุณ" ใน /explore
 * @access Public (ยังไม่ล็อกอิน หรือยังไม่บอกความชอบ → แสดงแถบชวนแทน)
 * @dependencies GET /api/explore (personal.order), src/components/Tile.jsx, src/lib/personal.js
 */
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth.jsx';
import { useExploreFeed } from '../../hooks/useExploreFeed.js';
import { sortForYou } from '../../lib/explore-filter.js';
import { openOnboarding, trackInterest } from '../../lib/personal.js';
import { Tile } from '../Tile.jsx';
import { priceTag, productPath } from './ExploreCards.jsx';
import { InviteBanner } from './PersonalBanner.jsx';

const SHOW = 4;

const Strip = ({ user }) => <section className="fy-home"><div className="wrap"><InviteBanner user={user} next="/" /></div></section>;

function Row({ user }) {
  const navigate = useNavigate();
  const { items, personal, status } = useExploreFeed(user.id);
  // [RULE] โหลดไม่ได้ หรือยังไม่มีของในระบบ → ซ่อนทั้งแถว ไม่เอาข้อมูลปลอมมาแทน
  if (status !== 'ready' || !items.length) return null;
  if (!personal) return <Strip user={user} />;
  const open = it => {
    const product = it.type === 'PRODUCT';
    trackInterest(product ? 'product' : 'work', product ? it.product_id : it.showcase_id, 'view');
    navigate(product ? productPath(it) : `/explore#item-${it.showcase_id}`);
  };
  const { categories: c, province } = personal;
  const why = [c.length && `หมวด ${c.join(', ')}`, province && `ร้านใกล้${province}`].filter(Boolean).join(' และ');
  return (
    <section className="fy-home" aria-labelledby="fy-home-h">
      <div className="wrap">
        <div className="fy-head">
          <div><h2 id="fy-home-h">สำหรับคุณ</h2>{why && <p>จัดจาก{why}</p>}</div>
          <button type="button" className="fy-edit" onClick={openOnboarding}>ปรับความชอบ</button>
          <Link className="btn btn-secondary btn-sm" to="/explore">ดูทั้งหมด</Link>
        </div>
        <div className="fy-grid">
          {sortForYou(items, personal.order).slice(0, SHOW).map(it => (
            <div className="fy-cell" key={it.key}>
              {it.type === 'PRODUCT' && <span className="fy-price mono">{priceTag(it)}</span>}
              <Tile item={it} onOpen={open} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function ForYouRow() {
  const { user } = useAuth();
  return user ? <Row user={user} /> : <Strip user={null} />;
}
