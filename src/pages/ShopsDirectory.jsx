/**
 * @file src/pages/ShopsDirectory.jsx (เส้นทาง /shops/province/:slug และ /shops/material/:slug)
 * @description หน้ารวมร้านรับพิมพ์ 3D ตามจังหวัด / ตามวัสดุ — ร้านคิวว่างและร้านเล็กในพื้นที่ขึ้นก่อน
 *              (เซิร์ฟเวอร์ใส่ title / meta / JSON-LD และ HTML ให้ Google ไว้แล้ว — server/seo.js — หน้านี้แทนที่ด้วยหน้าตาเต็ม)
 * @access Public
 * @dependencies GET /api/directory/(province|material)/:slug (server/seo-pages.js), src/components/ShopBits.jsx
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShopLogo } from '../components/ShopBits.jsx';
import { MATERIAL_INFO } from '../data/catalog.js';
import './directory.css';

const queueText = s => (!s.accepting ? 'ปิดรับงานชั่วคราว' : s.queue_free ? 'คิวว่าง พร้อมพิมพ์ทันที' : `รอคิว ~${Math.ceil(s.wait_h)} ชม.`);

/** การ์ดร้าน 1 ใบ */
function ShopRow({ s }) {
  return (
    <li className="dir-shop">
      <Link to={`/shop/${s.shop_code}`}>
        <ShopLogo shop={s} size={44} />
        <div className="dir-main">
          <div className="dir-top"><b>{s.shop_name}</b>
            <span className="dir-tier">{s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur'}</span>
            {s.is_new && <span className="dir-new">ร้านใหม่</span>}</div>
          <div className="dir-meta">
            <span className={`dir-q${s.queue_free && s.accepting ? ' is-free' : ''}`}>{queueText(s)}</span>
            {s.province && <span>{s.district ? `${s.district} ` : ''}{s.province}{s.km != null ? ` • ห่าง ~${s.km} กม.` : ''}</span>}
            <span>{s.rating_count ? <><span className="mono">★ {Number(s.rating_avg).toFixed(1)}</span> ({s.rating_count} รีวิว)</> : 'ยังไม่มีรีวิว'}</span>
          </div>
          {s.materials.length > 0 && <div className="dir-mats">{s.materials.map(m => <span key={m}>{MATERIAL_INFO[m]?.name || m}</span>)}</div>}
        </div>
      </Link>
    </li>
  );
}

const LinkRow = ({ list, base }) => <p className="dir-links">{list.map(o => <Link key={o.slug} to={`${base}${o.slug}`}>{o.name}{o.n ? ` (${o.n})` : ''}</Link>)}</p>;

export default function ShopsDirectory({ kind }) {
  const { slug } = useParams();
  const [page, setPage] = useState({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setPage({ status: 'loading' });
    fetch(`/api/directory/${kind}/${encodeURIComponent(slug)}`, { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { if (live) { setPage({ status: 'ready', d }); document.title = d.title; } })
      .catch(code => live && setPage({ status: code === 404 ? 'none' : 'error' }));
    return () => { live = false; };
  }, [kind, slug]);

  if (page.status !== 'ready') {
    return (
      <main className="wrap pg-dir">
        {page.status === 'loading' ? <p className="muted">กำลังโหลดรายชื่อร้าน…</p> : <>
          <h1>{page.status === 'none' ? 'ยังไม่มีร้านในหน้านี้' : 'โหลดรายชื่อร้านไม่สำเร็จ'}</h1>
          <p className="muted">{page.status === 'none' ? 'ลองดูร้านทั้งหมด หรืออัปโหลดไฟล์ ระบบจะหาร้านที่พิมพ์ได้ให้' : 'ลองรีเฟรชหน้านี้อีกครั้ง'}</p>
          <p className="dir-cta"><Link className="btn btn-secondary" to="/explore">ดูร้านทั้งหมด</Link> <Link className="btn btn-primary" to="/quote">อัปโหลดไฟล์เพื่อประเมินราคา</Link></p>
        </>}
      </main>
    );
  }
  const d = page.d, prov = d.kind === 'province';
  return (
    <main className="wrap pg-dir">
      <nav className="dir-crumb" aria-label="เส้นทาง"><Link to="/">CraftNull</Link> › <Link to="/explore">ร้านพิมพ์ 3D</Link> › <span>{d.name}</span></nav>
      <h1>{d.h1}</h1>
      <p className="dir-lede">{d.description}</p>
      {d.intro && <p className="muted dir-intro">{d.intro}</p>}
      <p className="dir-cta"><Link className="btn btn-primary" to="/quote">อัปโหลดไฟล์เพื่อเทียบราคาทุกร้าน</Link></p>

      <h2 className="dir-h">ร้านทั้งหมด <span className="mono">{d.shops.length}</span> ร้าน <small className="muted">เรียงตามคิวว่างก่อน แล้วร้านใหม่ / ร้านเล็กในพื้นที่</small></h2>
      <ul className="dir-list">{d.shops.map(s => <ShopRow key={s.shop_code} s={s} />)}</ul>

      {prov && d.nearby.length > 0 && <>
        <h2 className="dir-h">ร้านใกล้เคียงที่ส่งถึง{d.name}</h2>
        <ul className="dir-list">{d.nearby.map(s => <ShopRow key={s.shop_code} s={s} />)}</ul>
      </>}
      {prov && d.materials.length > 0 && <><h2 className="dir-h">วัสดุที่ร้านใน{d.name}พิมพ์ได้</h2><LinkRow list={d.materials} base="/shops/material/" /></>}
      {!prov && d.provinces.length > 0 && <><h2 className="dir-h">ร้านพิมพ์ {d.name} แยกตามจังหวัด</h2><LinkRow list={d.provinces} base="/shops/province/" /></>}
      {prov && d.others.length > 0 && <><h2 className="dir-h">ร้านรับพิมพ์ 3D จังหวัดอื่น</h2><LinkRow list={d.others} base="/shops/province/" /></>}
    </main>
  );
}
