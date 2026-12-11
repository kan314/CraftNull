/**
 * @file src/components/quote/ShopDrawer.jsx
 * @description ลิ้นชัก "เปลี่ยนร้านพิมพ์เอง" ในหน้า /quote: ลูกค้าเปลี่ยนจังหวัดและเลือกร้านพิมพ์เอง
 * @access Public
 * @dependencies รายการร้านที่จัดอันดับแล้วจาก src/lib/shop-recommender.js (rankShops)
 */
import { useEffect, useRef } from 'react';
import { MatchCard } from './ShopCards.jsx';
import { QueueBadge } from '../QueueBits.jsx';
import { ShopLogo } from '../ShopBits.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { PROVINCES, thShort } from '../../lib/queues.js';

/**
 * [RULE] เรียงตามคะแนนแนะนำเดียวกับการ์ด (ไม่มีคะแนน = ตามเวลาได้ของ) / ร้านที่พิมพ์สเปกนี้ไม่ได้กดเลือกไม่ได้
 * @param {object} props
 * @param {boolean} props.open
 * @param {Array} props.list ร้านทั้งหมดที่จัดอันดับแล้ว
 * @param {Array} props.cards การ์ดร้านแนะนำ / ราคาดีที่สุด (pickShopCards) — มีคะแนนและตารางคิว
 * @param {string} props.current ร้านที่เลือกอยู่
 * @param {string} props.prov จังหวัดลูกค้า
 */
export default function ShopDrawer({ open, onClose, list, cards = [], current, prov, setProv, onPick }) {
  const ref = useRef(null);
  useEffect(() => { if (open) ref.current?.focus(); }, [open]);
  useEffect(() => {   // กด Esc = ปิด
    if (!open) return;
    const k = e => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  const others = list.filter(m => !cards.some(c => c.m.s.shop_code === m.s.shop_code));   // ไม่ให้ร้านเดิมโผล่สองที่
  return (
    <div className="sd-wrap" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="sd" role="dialog" aria-modal="true" aria-label="เลือกร้านพิมพ์" tabIndex={-1} ref={ref}>
        <header><strong>ร้านพิมพ์ในระบบ ({list.length} ร้าน)</strong><button type="button" onClick={onClose} aria-label="ปิด">×</button></header>
        <div className="sd-prov">
          <label htmlFor="sdProv">จังหวัดของคุณ</label>
          <select id="sdProv" className="input" value={prov} onChange={e => setProv(e.target.value)}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select>
          <p>เรียงตามคะแนนแนะนำ: ใกล้บ้าน 30% • มาตรฐานร้าน 25% • คุณภาพและดาว 25% • ราคารวมค่าส่ง 20%</p>
        </div>
        <ul className="sd-list">
          {cards.length > 0 && <li className="sd-cards"><div className="offers">{cards.map(c => <MatchCard key={c.m.s.shop_code} {...c} current={current} onPick={onPick} />)}</div></li>}
          {others.map(m => (
            <li key={m.s.shop_code} className={m.s.shop_code === current ? 'on' : ''}>
              <div className="sd-head">
                <ShopLogo shop={m.s} size={28} />
                <div><strong>{m.s.shop_name}</strong>
                  <span>{m.s.province || 'ไม่เปิดเผยจังหวัด'}{m.km != null ? ` • ~${m.km.toLocaleString()} กม.` : ''}</span></div>
                <span className="of-tier">{m.s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur'}</span>
              </div>
              <QueueBadge queue={m.queue} />
              {m.q.total ? (
                <div className="sd-foot">
                  <span>พร้อมส่ง <b>{thShort(m.ready)}</b> • ถึงราว <b>{thShort(m.eta)}</b>{m.sc ? <> • คะแนน <b className="mono">{m.sc.score.toFixed(1)}</b></> : null}</span>
                  <b className="mono" title="รวมค่าส่งแล้ว">{fmtTHB(m.grand)}</b>
                </div>
              ) : <p className="sd-why">พิมพ์สเปกนี้ไม่ได้: {m.q.why || 'ใส่ไฟล์เพื่อดูราคา'}</p>}
              <button type="button" className={`btn btn-sm btn-block ${m.s.shop_code === current || !m.q.total ? 'btn-secondary' : 'btn-primary'}`} disabled={m.s.shop_code === current || !m.q.total} onClick={() => onPick(m.s.shop_code)}>
                {m.s.shop_code === current ? 'ร้านที่เลือกอยู่' : m.q.total ? 'เลือกร้านนี้' : 'เลือกไม่ได้กับสเปกนี้'}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
