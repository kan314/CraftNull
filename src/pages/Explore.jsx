/**
 * @file src/pages/Explore.jsx
 * @description หน้าสำรวจ /explore: ฟีดรวม "สินค้าพร้อมขาย" + "ผลงานที่ร้านเคยพิมพ์" จากฐานข้อมูลจริง
 *              ค้นหา/กรอง → จัดการ์ดแบบ Masonry → โหลดเพิ่มเมื่อเลื่อนลง → เปิดลิ้นชักผลงาน หรือไปหน้าสินค้า
 * @access Public
 * @dependencies GET /api/explore (ฟีดรวม), GET /api/showcase (ลิ้นชักรายละเอียด), src/lib/explore-filter.js,
 *               src/hooks/useExploreFeed.js, src/components/explore/*, src/components/ShowcaseDrawer.jsx
 *
 * Workflow:
 *   1. โหลดฟีดจาก GET /api/explore — ไม่มีข้อมูลตัวอย่าง ยังไม่มีใครโพสต์ = หน้าว่างพร้อมปุ่มให้ร้านอัปโหลดผลงานแรก
 *   2. ลูกค้าค้นหา/กรอง หมวด วัสดุ ระดับร้าน ประเภท → คำนวณรายการที่ตรงเงื่อนไขใหม่ (filterFeed)
 *   3. จัดการ์ดลงคอลัมน์ที่ "สั้นที่สุด" ทีละใบ (masonry) → โหลดเพิ่มอัตโนมัติเมื่อเลื่อนใกล้ล่างสุด
 *   4. การ์ดผลงาน → ลิ้นชักรายละเอียด (จำใน URL #item-7 แชร์ลิงก์ได้) / การ์ดสินค้า → /shop/:code/products/:id
 */
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ShowcaseDrawer from '../components/ShowcaseDrawer.jsx';
import { ProductCard, WorkCard } from '../components/explore/ExploreCards.jsx';
import ExploreHero from '../components/explore/ExploreHero.jsx';
import ExploreFinder from '../components/explore/ExploreFinder.jsx';
import { TIERS, filterFeed, masonry } from '../lib/explore-filter.js';
import { useColumns, useExploreFeed, useInfiniteShow } from '../hooks/useExploreFeed.js';
import FeaturedShops from '../components/explore/FeaturedShops.jsx';
import { useShowcase } from '../lib/showcase.js';
import { useAuth } from '../lib/auth.jsx';
import './explore.css';

/** หน้าว่าง/กำลังโหลด/โหลดไม่สำเร็จ (ยังไม่มีฟีดให้แสดง) */
function FeedStatus({ status, none, user }) {
  return (
    <main className="wrap results">
      {status === 'loading' && <div className="more" aria-live="polite"><span className="dots" aria-label="กำลังโหลดผลงาน"><i /><i /><i /></span></div>}
      {status === 'error' && (
        <div className="empty">
          <h2>โหลดผลงานไม่สำเร็จ</h2>
          <p>เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง</p>
        </div>
      )}
      {none && (
        <div className="empty ex-none">
          <h2>ยังไม่มีผลงานที่เผยแพร่ในขณะนี้</h2>
          <p>ผลงานในหน้านี้มาจากร้านพิมพ์ในเครือข่ายเท่านั้น เป็นร้านพิมพ์อยู่แล้ว? โพสต์ชิ้นงานที่เคยพิมพ์ให้ลูกค้าเห็นฝีมือร้านคุณเป็นร้านแรก</p>
          <div className="row">
            {/* [RULE] มีร้านแล้ว → ไปแท็บผลงาน / ล็อกอินแต่ยังไม่มีร้าน → แดชบอร์ด (เปิดร้าน) / ยังไม่ล็อกอิน → ล็อกอินก่อน */}
            <Link className="btn btn-primary" to={user?.shop_code ? '/dashboard?tab=works' : user ? '/dashboard' : '/login?next=/dashboard?tab=works'}>{user?.shop_code ? 'อัปโหลดผลงานแรกของร้าน' : 'เปิดร้านแล้วอัปโหลดผลงานแรก'}</Link>
            <Link className="btn btn-secondary" to="/quote">อัปโหลดไฟล์เพื่อประเมินราคา</Link>
          </div>
        </div>
      )}
    </main>
  );
}

export default function Explore() {
  const { items: SHOWCASE } = useShowcase();   // ผลงานสำหรับลิ้นชักรายละเอียด (#item-7)
  const { items: FEED, featured, counts, status } = useExploreFeed();   // ผลงาน + สินค้าพร้อมขาย จากฐานข้อมูลจริง
  const { user } = useAuth();
  const none = status === 'ready' && FEED.length === 0;
  const shopCount = useMemo(() => new Set(FEED.map(i => i.shop_code)).size, [FEED]);
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const cols = useColumns();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState(null);
  const [mat, setMat] = useState(null);
  const [tier, setTier] = useState(null);
  const [kind, setKind] = useState(null);

  // [PROCESS] ผลงานที่เปิดอยู่เก็บใน URL hash (#item-7) → แชร์ลิงก์ได้ และหน้าอื่นลิงก์มาเปิดตรงชิ้นได้
  const openId = +(hash.match(/item-(\d+)/) || [])[1];
  const openItem = SHOWCASE.find(i => i.showcase_id === openId) || null;
  const openDrawer = it => navigate(`${pathname}#item-${it.showcase_id}`, { replace: true });
  const closeDrawer = () => navigate(pathname, { replace: true });

  const items = useMemo(() => filterFeed(FEED, { q, cat, mat, tier, kind }), [FEED, q, cat, mat, tier, kind]);
  const nProd = useMemo(() => items.filter(i => i.type === 'PRODUCT').length, [items]);
  const { shown, more, loading, sentinel } = useInfiniteShow(items.length, [q, cat, mat, tier, kind]);
  const visible = items.slice(0, shown);
  const columns = useMemo(() => masonry(visible, cols), [visible, cols]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = q || cat || mat || tier || kind;
  const chips = [cat && ['cat', cat, () => setCat(null)], mat && ['mat', mat, () => setMat(null)],
    tier && ['tier', TIERS.find(t => t[0] === tier)[1], () => setTier(null)], q && ['q', `“${q}”`, () => setQ('')]].filter(Boolean);
  const clearAll = () => { setQ(''); setCat(null); setMat(null); setTier(null); setKind(null); };
  const stats = status === 'ready' && FEED.length > 0 ? { products: counts.products, works: counts.works, shops: shopCount } : null;

  return (
    <div className="pg-explore">
      <ExploreHero stats={stats} />
      {/* แถบร้านแนะนำ (ร้านที่เปิด Boost) — แสดงแม้ยังไม่มีผลงานในฟีด */}
      {status === 'ready' && <div className="wrap feat-wrap"><FeaturedShops shops={featured} /></div>}

      {none || status !== 'ready' ? <FeedStatus status={status} none={none} user={user} /> : (<>
        <ExploreFinder f={{ q, setQ, cat, setCat, mat, setMat, tier, setTier, kind, setKind }} count={items.length} active={active} clearAll={clearAll} />

        <main className="wrap results">
          <div className="count-row">
            <p className="count" aria-live="polite">ทั้งหมด <span className="mono">{items.length}</span> รายการ (<span className="mono">{nProd}</span> สินค้าพร้อมสั่ง • <span className="mono">{items.length - nProd}</span> ผลงาน)</p>
            {chips.map(([k, label, clear]) => (
              <button key={k} type="button" className="chip-x" onClick={clear} aria-label={`เอาตัวกรอง ${label} ออก`}>{label}<span aria-hidden="true">×</span></button>
            ))}
            {chips.length > 1 && <button className="clear-btn" type="button" onClick={clearAll}>ล้างตัวกรอง</button>}
          </div>

          {items.length ? (
            <>
              <div className="mason" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                {columns.map((c, ci) => (
                  <div className="mason-col" key={ci}>
                    {c.items.map(([it, i]) => (it.type === 'PRODUCT'
                      ? <ProductCard key={it.key} item={it} index={i} onGo={navigate} />
                      : <WorkCard key={it.key} item={it} index={i} onOpen={openDrawer} />))}
                  </div>
                ))}
              </div>
              <div ref={sentinel} className="more" aria-live="polite">
                {more ? (loading ? <span className="dots" aria-label="กำลังโหลดผลงานเพิ่ม"><i /><i /><i /></span> : <span className="sr-only">เลื่อนลงเพื่อโหลดเพิ่ม</span>)
                  : <span>ดูครบทั้ง <span className="mono">{items.length}</span> รายการแล้ว</span>}
              </div>
            </>
          ) : (
            <div className="empty">
              <h2>ยังไม่มีรายการที่ตรงกับตัวกรองนี้</h2>
              <p>ลองล้างตัวกรอง หรืออัปโหลดไฟล์ของคุณ ระบบจะหาร้านที่พิมพ์ได้ให้</p>
              <div className="row"><button className="btn btn-secondary" onClick={clearAll}>ล้างตัวกรอง</button><Link className="btn btn-primary" to="/quote">อัปโหลดไฟล์เพื่อประเมินราคา</Link></div>
            </div>
          )}
        </main>
      </>)}

      <ShowcaseDrawer item={openItem} onClose={closeDrawer} onPick={openDrawer} />
    </div>
  );
}
