/**
 * @file src/components/shop/ShopReviews.jsx
 * @description แท็บ "รีวิวจากลูกค้า" ในหน้าร้าน: คะแนนเฉลี่ย, การกระจายดาว, คะแนนแยกหัวข้อ, รายการรีวิวพร้อมรูป
 *              และ StarRow (ดาว 5 ดวงแบบเติมตามค่า) ที่ส่วนหัวร้านใช้ร่วมด้วย
 * @access Public
 * @dependencies GET /api/shops/:code/reviews (ตาราง shop_reviews + review_photos)
 */
import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';

/** ดาว 5 ดวงแบบเติมตามค่า (เช่น 4.3 = เต็ม 4 ดวง + ดวงที่ 5 เติม 30%) */
export function StarRow({ value, size = 16 }) {
  return (
    <span className="stars" style={{ '--s': `${size}px` }} aria-label={`${(value || 0).toFixed(1)} จาก 5 ดาว`}>
      {[0, 1, 2, 3, 4].map(i => <i key={i}><em style={{ width: `${Math.max(0, Math.min(1, (value || 0) - i)) * 100}%` }} /></i>)}
    </span>
  );
}

const thDate = d => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
/** หัวข้อคะแนนย่อยที่ลูกค้าให้ในแต่ละรีวิว */
const ASPECTS = [['rating_quality', 'คุณภาพงานพิมพ์'], ['rating_accuracy', 'ขนาดตรงสเปก'], ['rating_on_time', 'ส่งตรงเวลา']];

/**
 * รีวิวจากลูกค้าจริง
 * [RULE] รีวิวได้เฉพาะลูกค้าที่ซื้อและยืนยันรับของแล้วเท่านั้น (ตรวจที่เซิร์ฟเวอร์) — กันรีวิวปลอม
 * @param {object} props
 * @param {string} props.code รหัสร้าน
 */
export default function ShopReviews({ code }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(null);
  useEffect(() => { setD(null); api(`/api/shops/${encodeURIComponent(code)}/reviews`).then(setD).catch(e => setErr(e.message)); }, [code]);
  if (err) return <p className="muted">โหลดรีวิวไม่สำเร็จ: {err}</p>;
  if (!d) return <p className="muted">กำลังโหลดรีวิว…</p>;
  const n = d.summary.rating_count, max = Math.max(1, ...d.distribution.map(x => x.count));
  // ค่าเฉลี่ยแยกหัวข้อ คิดจากรีวิวที่โหลดมา
  const avg = k => d.reviews.length ? d.reviews.reduce((s, r) => s + r[k], 0) / d.reviews.length : 0;
  return (
    <div className="rv">
      {n ? (
        <div className="rv-sum">
          <div className="rv-big"><b className="mono">{d.summary.rating_avg.toFixed(1)}</b><StarRow value={d.summary.rating_avg} size={18} /><span>{n} รีวิวจากลูกค้าที่ได้รับของแล้ว</span></div>
          <ul className="rv-dist">{d.distribution.map(x => <li key={x.stars}><span>{x.stars} ดาว</span><i><em style={{ width: `${x.count / max * 100}%` }} /></i><span className="mono">{x.count}</span></li>)}</ul>
          <ul className="rv-asp">{ASPECTS.map(([k, l]) => <li key={k}><span>{l}</span><b className="mono">{avg(k).toFixed(1)}</b></li>)}</ul>
        </div>
      ) : <p className="muted">ยังไม่มีรีวิว — ลูกค้าให้คะแนนได้หลังยืนยันรับสินค้าในหน้า "คำสั่งซื้อของฉัน"</p>}
      <ol className="rv-list">
        {d.reviews.map(r => (
          <li key={r.id}>
            <header><StarRow value={r.rating} /><b>{r.buyer}</b><time>{thDate(r.created_at)}</time>{r.material && <span className="rv-mat">{r.material}</span>}</header>
            <div className="rv-asp-line">{ASPECTS.map(([k, l]) => <span key={k}>{l} <b className="mono">{r[k]}</b>/5</span>)}</div>
            {r.comment && <p>{r.comment}</p>}
            {r.photos.length > 0 && <div className="rv-pics">{r.photos.map(u => <button key={u} type="button" onClick={() => setZoom(u)} aria-label="ดูรูปขนาดใหญ่"><img decoding="async" src={u} alt="รูปชิ้นงานจากลูกค้า" loading="lazy" /></button>)}</div>}
          </li>
        ))}
      </ol>
      {zoom && <div className="map-wrap" onPointerDown={() => setZoom(null)}><img loading="lazy" decoding="async" className="rv-zoom" src={zoom} alt="รูปชิ้นงานจากลูกค้า" /></div>}
    </div>
  );
}
