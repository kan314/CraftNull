/**
 * @file src/pages/Shop.jsx
 * @description หน้าโปรไฟล์ร้าน /shop/:code: ชื่อ ระดับร้าน ที่ตั้ง (เท่าที่ร้านยอมเปิดเผย) แท็บสินค้า/ผลงาน/รีวิว/เกี่ยวกับเรา
 *              และแผงข้อมูลขวา (คิวงาน เครื่องพิมพ์ วัสดุ สถิติ การจัดส่ง) + โหมดตกแต่งหน้าร้านของเจ้าของ
 * @access Public (ส่วนตกแต่งหน้าร้าน: Shop Owner ของร้านนั้นเท่านั้น)
 * @dependencies src/components/Icons.jsx, src/components/ShopBits.jsx, src/components/ShowcaseModal.jsx, src/components/Tile.jsx,
 *               src/components/Storefront.jsx, src/components/storefront/CoverDialog.jsx, src/components/storefront/StyleDrawer.jsx,
 *               src/components/storefront/AddWorkDialog.jsx, src/components/ProductBits.jsx, src/components/shop/ShopReviews.jsx,
 *               src/components/shop/MapModal.jsx, src/components/shop/ShopInfoAside.jsx, src/components/shop/ShopAbout.jsx, src/data/catalog.js, src/lib/queues.js,
 *               src/lib/showcase.js, src/lib/shops.js, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx, src/hooks/useStorefrontEditor.js
 *               API: /api/shops
 *
 * Query string:
 *   ?tab=products|portfolio|reviews|about  ลิงก์ตรงไปแท็บนั้นได้
 *   ?wl=1  โหมด "ลิงก์ส่วนตัวของร้าน" (แพ็กเกจ Pro/Pro Studio) ซ่อนเมนูของ CraftNull
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PinIcon } from '../components/Icons.jsx';
import { ShopLogo, TierBadge } from '../components/ShopBits.jsx';
import ShowcaseModal from '../components/ShowcaseModal.jsx';
import { Masonry } from '../components/Tile.jsx';
import { CoverBanner, ShopAvatar } from '../components/Storefront.jsx';
import { CoverDialog } from '../components/storefront/CoverDialog.jsx';
import { StyleDrawer } from '../components/storefront/StyleDrawer.jsx';
import { AddWorkDialog } from '../components/storefront/AddWorkDialog.jsx';
import { splitSpecs } from '../components/storefront/AboutFields.jsx';
import { ProductCard } from '../components/ProductBits.jsx';
import ShopReviews, { StarRow } from '../components/shop/ShopReviews.jsx';
import MapModal from '../components/shop/MapModal.jsx';
import ShopInfoAside from '../components/shop/ShopInfoAside.jsx';
import ShopAbout from '../components/shop/ShopAbout.jsx';
import { locationText, SHOPS, shopBy } from '../data/catalog.js';
import { EMPTY_QUEUE, useQueues } from '../lib/queues.js';
import { reloadShowcase, useShowcase } from '../lib/showcase.js';
import { shopOrStub, shopsStatus, useShops } from '../lib/shops.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { useStorefrontEditor } from '../hooks/useStorefrontEditor.js';
import './shop.css';

/* ระหว่างตกแต่ง: แท็บเกี่ยวกับเราแสดงค่าที่กำลังกรอก (เห็นผลทันทีเหมือนสีธีม) */
const draftAbout = f => ({ ...f, specialties: splitSpecs(f.specs_text) });

const PhotoIc = () => (
  <svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="38" height="28" rx="4" /><path d="M17 11l3-5h8l3 5" /><circle cx="24" cy="25" r="7.5" />
    <path d="M24 21.5 27 23.2v3.6L24 28.5l-3-1.7v-3.6zM21 23.2l3 1.7 3-1.7M24 24.9v3.6" />
  </svg>
);

/** กำลังโหลด / โหลดไม่สำเร็จ / ไม่พบร้าน */
function ShopMissing({ code }) {
  const st = shopsStatus();
  return (
    <main className="wrap" style={{ padding: '96px 0', maxWidth: 560 }}>
      <h1 style={{ fontSize: 24 }}>{st === 'loading' ? 'กำลังโหลดข้อมูลร้าน…' : st === 'error' ? 'โหลดข้อมูลร้านไม่สำเร็จ' : 'ไม่พบร้านนี้'}</h1>
      {st !== 'loading' && <p className="muted" style={{ marginTop: 8 }}>{st === 'error' ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง' : `ไม่มีร้านรหัส ${code} ในระบบ หรือร้านปิดบัญชีไปแล้ว`}</p>}
      {st !== 'loading' && <Link className="btn btn-secondary" style={{ marginTop: 20 }} to="/quote">ไปหน้าประเมินราคา</Link>}
    </main>
  );
}

export default function Shop() {
  useShops();   // ร้าน + สต็อกจริงจากฐานข้อมูล (src/lib/shops.js)
  const { code } = useParams();
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState(null);
  useEffect(() => { setProducts(null); api(`/api/shops/${encodeURIComponent(code)}/products`).then(setProducts).catch(() => setProducts([])); }, [code]);
  const found = shopBy(code), shop = found || shopOrStub(code);   // [RULE] ไม่มีร้านสำรอง: ไม่พบ = แจ้งว่าไม่พบ
  const { items: showcase } = useShowcase();
  // [RULE] โหมดลิงก์ส่วนตัวใช้ได้เฉพาะร้านแพ็กเกจเสียเงิน — ร้าน free ใส่ ?wl=1 ก็ยังเห็นหน้าปกติ
  const wl = params.get('wl') === '1' && shop.saas_plan !== 'free';
  const [open, setOpen] = useState(null);
  const [mapOpen, setMapOpen] = useState(false);
  const closeMap = useCallback(() => setMapOpen(false), []);
  const { byShop } = useQueues();
  const queue = byShop[code] || EMPTY_QUEUE;
  useEffect(() => { document.title = `${shop.shop_name || 'ร้านพิมพ์'} — CraftNull`; setOpen(null); }, [shop]);

  // ---------- ตกแต่งหน้าร้าน ----------
  const { user } = useAuth();
  const toast = useToast();
  // [RULE] เป็นเจ้าของ = ร้านมีจริง และรหัสร้านในบัญชีที่ล็อกอินตรงกับร้านนี้
  const owner = !!found && !!user?.shop_code && user.shop_code === shop.shop_code;
  const [coverOpen, setCoverOpen] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  const { base, sf, draft, setDraft, ownerSf, saving, dirty, applyView, openDrawer, cancelDrawer, saveDrawer } = useStorefrontEditor(shop, toast);

  // ร้านต้องมีอยู่จริงในฐานข้อมูล — ระหว่างโหลด / ไม่พบ ไม่เอาร้านอื่นมาแสดงแทน
  if (!found) return <ShopMissing code={code} />;

  const vis = sf.visibility;
  const pubLoc = locationText(shop);
  const loc = vis.show_location ? pubLoc : '';
  // [PROCESS] เจ้าของร้านเพิ่งเปิดสวิตช์ที่ตั้ง (ยังไม่บันทึก) = แสดงตัวอย่างจากที่ตั้งจริงของร้าน
  const previewLoc = vis.show_location && !pubLoc && draft ? ownerSf?.location || '' : '';
  // ชี้เมาส์ที่ตั้ง = บอกเขตและจังหวัดเต็ม / ร้านยังไม่ได้ใส่เขต = บอกตามจริง
  const locTip = loc && `${loc.replace('กรุงเทพฯ', 'กรุงเทพมหานคร')}${shop.district ? '' : ' (ร้านยังไม่ได้ระบุเขต/อำเภอ)'} — คลิกเพื่อดูบน Google Maps`;
  const locBtn = loc ? <button type="button" className="sh-loc" title={locTip} onClick={() => setMapOpen(true)}><PinIcon /> {loc}</button>
    : previewLoc ? <span className="sh-loc is-preview" title="ตัวอย่าง ลูกค้าจะเห็นหลังกดบันทึก"><PinIcon /> {previewLoc}</span> : null;
  const items = showcase.filter(i => i.shop_code === shop.shop_code);
  const sub = shop.subdomain || shop.shop_name.toLowerCase().replace(/[^a-z]/g, '') || shop.shop_code.toLowerCase();
  // [RULE] แท็บ: สินค้า | ผลงาน | รีวิว | เกี่ยวกับเรา — ร้านมีสินค้า = แท็บสินค้าก่อน / ไม่มี = ผลงานก่อน (เจ้าของร้านเห็นแท็บสินค้าเสมอ ไว้ไปจัดการ)
  const hasProducts = !!products?.length;
  const tabs = [...(hasProducts || owner ? [['products', 'สินค้าพร้อมสั่งทำ / ขายหน้าร้าน', products?.length ?? null]] : []),
    ['portfolio', 'ผลงานจริงของร้าน', items.length], ['reviews', 'รีวิวจากลูกค้า', shop.rating_count || 0], ['about', 'เกี่ยวกับเรา', null]];
  const want = params.get('tab');
  const tab = tabs.some(t => t[0] === want) ? want : hasProducts ? 'products' : 'portfolio';
  // [RULE] ร้านปิดรับงาน → แนะนำร้านที่เปิดอยู่และมีวัสดุชนิดเดียวกันอย่างน้อย 1 ชนิด (สูงสุด 3 ร้าน) ลูกค้าไม่หลุดออกจากแพลตฟอร์ม
  const similar = shop.accepting ? [] : SHOPS.filter(s => s !== shop && s.accepting && s.materials.some(m => shop.materials.some(x => x.material_type === m.material_type))).slice(0, 3);

  return (
    <div className="pg-shop" style={{ '--brand': sf.theme_color }}>
      {wl && <div className="wl-note">ตัวอย่างหน้า <span className="mono">{sub}.craftnull.com</span> ไม่มีเมนูและร้านอื่นของ CraftNull <Link to={`/shop/${shop.shop_code}`}>กลับหน้าปกติ</Link></div>}
      <CoverBanner sf={sf} owner={owner} onEdit={() => setCoverOpen(true)} />
      <main className="wrap">
        <div className="sh-head">
          <ShopAvatar shop={shop} sf={sf} owner={owner} onUploaded={applyView} />
          <div className="sh-id">
            <h1>{shop.shop_name}</h1>
            <div className="sh-meta"><span className="mono">{shop.shop_code}</span><TierBadge tier={shop.quality_tier} />
              {shop.rating_count ? <span className="sh-rate"><StarRow value={shop.rating_avg} /> <b className="mono">{shop.rating_avg.toFixed(1)}</b> ({shop.rating_count} รีวิว)</span> : <span className="sh-rate is-new">ยังไม่มีรีวิว</span>}
              {locBtn}</div>
            <p className="sh-bio">{sf.bio}</p>
          </div>
          <div className="sh-cta">
            {owner && <button type="button" className="btn btn-secondary btn-lg" onClick={openDrawer} aria-haspopup="dialog">ตกแต่งหน้าร้าน</button>}
            {shop.accepting
              ? <Link className="btn btn-primary btn-lg" to={`/quote?shop=${shop.shop_code}`}>อัปโหลดไฟล์ประเมินราคากับร้านนี้</Link>
              : <span className="btn btn-lg is-disabled">ร้านนี้ปิดรับงานชั่วคราว</span>}
          </div>
        </div>
        <div className="sh-tabs" role="tablist" aria-label="หมวดหน้าร้าน">
          {tabs.map(([k, label, n]) => (
            <button key={k} type="button" role="tab" id={`sht-${k}`} aria-selected={tab === k} aria-controls="sh-panel"
              onClick={() => setParams(p => { const q = new URLSearchParams(p); q.set('tab', k); return q; }, { replace: true })}>
              {label}{n != null && <span className="mono">{n}</span>}
            </button>
          ))}
        </div>
        <div className="sh-body">
          <section id="sh-panel" role="tabpanel" aria-labelledby={`sht-${tab}`}>
            {tab === 'products' && (
              <>
                <div className="sh-sec-head">
                  <h2>สินค้าพร้อมสั่งทำ / ขายหน้าร้าน</h2>
                  {owner && <Link className="btn btn-secondary btn-sm" to="/dashboard?tab=products">จัดการสินค้า</Link>}
                </div>
                {products?.length ? <div className="pgrid">{products.map(p => <ProductCard key={p.id} p={p} shop={shop} />)}</div>
                  : <p className="muted">{products ? (owner ? 'ยังไม่มีสินค้า กด "จัดการสินค้า" เพื่อนำผลงานมาตั้งขาย' : 'ร้านยังไม่มีสินค้าขายหน้าร้าน') : 'กำลังโหลดสินค้า…'}</p>}
              </>
            )}
            {tab === 'portfolio' && <>
              <div className="sh-sec-head">
                <h2>ผลงานจริงของร้าน</h2>
                {owner && items.length > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWorkOpen(true)}>+ เพิ่มรูปผลงาน</button>}
              </div>
              {items.length ? <Masonry items={items} onOpen={setOpen} /> : (
                <div className="sh-empty">
                  <PhotoIc />
                  <div>
                    <h3>{owner ? 'โชว์ชิ้นงานจริงให้ลูกค้าเห็นฝีมือ' : 'ร้านยังไม่ได้ลงรูปผลงาน'}</h3>
                    <p>{owner ? 'ร้านที่มีรูปชิ้นงานจริงพร้อมระบุวัสดุ ลูกค้าตัดสินใจสั่งง่ายกว่า ถ่ายในที่แสงพอและเห็นรายละเอียดผิวงานชัด'
                      : 'ดูสเปกเครื่องพิมพ์และวัสดุที่ร้านมีได้ทางขวา หรืออัปโหลดไฟล์เพื่อดูราคากับร้านนี้ได้ทันที'}</p>
                    {owner && <button type="button" className="btn btn-primary btn-sm" onClick={() => setWorkOpen(true)}>+ เพิ่มรูปผลงาน</button>}
                  </div>
                </div>
              )}
            </>}
            {tab === 'reviews' && <><h2>รีวิวจากลูกค้า</h2><ShopReviews code={shop.shop_code} /></>}
            {tab === 'about' && <ShopAbout shop={shop} about={draft?.about ? draftAbout(draft.about) : shop.storefront?.about} owner={owner} onEdit={openDrawer} />}
            {!shop.accepting && (
              <div className="closed-box">
                <h2 style={{ marginBottom: 6 }}>ร้านนี้ปิดรับงานชั่วคราว</h2>
                <p className="muted" style={{ marginBottom: 14 }}>ร้านที่พิมพ์วัสดุใกล้เคียงกันและเปิดรับงานอยู่</p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {similar.map(s => <Link key={s.shop_code} className="btn btn-secondary" to={`/shop/${s.shop_code}`}><ShopLogo shop={s} size={22} /> {s.shop_name}</Link>)}
                </div>
              </div>
            )}
          </section>
          <ShopInfoAside shop={shop} vis={vis} queue={queue} locBtn={locBtn} owner={owner} items={items} wl={wl} sub={sub} />
        </div>
      </main>
      {/* [RULE] ลิงก์ส่วนตัว: แพ็กเกจ Pro ยังมีป้าย "Powered by CraftNull" / Pro Studio ไม่มีป้าย (white-label เต็มรูปแบบ) */}
      {wl && shop.saas_plan !== 'pro_studio' && <div className="powered">Powered by CraftNull</div>}
      <ShowcaseModal item={open} onClose={() => setOpen(null)} />
      {mapOpen && loc && <MapModal shop={shop} onClose={closeMap} />}
      {owner && <>
        <CoverDialog open={coverOpen} sf={base} onClose={() => setCoverOpen(false)} onSaved={applyView} />
        <AddWorkDialog open={workOpen} onClose={() => setWorkOpen(false)} onAdded={reloadShowcase} />
        <StyleDrawer open={!!draft} draft={draft || {}} setDraft={setDraft} ownerLocation={ownerSf?.location || ''} dirty={dirty} busy={saving} onCancel={cancelDrawer} onSave={saveDrawer} />
      </>}
    </div>
  );
}
