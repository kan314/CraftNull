/**
 * @file src/components/quote/ShopCards.jsx
 * @description ส่วน "ร้านที่พิมพ์งานนี้" ในหน้า /quote: การ์ดร้านแนะนำ / ราคาดีที่สุด / ร้านที่ลูกค้าเลือก
 *              พร้อมราคารวมสุทธิ วันพร้อมส่ง ดาวรีวิว คะแนนแนะนำ และตารางคิว
 * @access Public
 * @dependencies ผลจัดอันดับจาก src/lib/shop-recommender.js, คะแนนจาก POST /api/shops/recommend (WEIGHTS / highlight / bonus ใน src/lib/recommend.js)
 */
import { useState } from 'react';
import { QueueBadge, QueueTable } from '../QueueBits.jsx';
import { ShopLogo } from '../ShopBits.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { thDay, thShort } from '../../lib/queues.js';
import { WEIGHTS } from '../../lib/recommend.js';

const STAR = 'M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.1 4.1 13.3l.9-4.3-3.3-3 4.4-.5z';
const TAG = 'M2 2.5h5.2l6.8 6.8-4.7 4.7-6.8-6.8V2.5zM5 5.5h.01';
/** [RULE] แถบ "ราคาถูก" ยาว = ถูกกว่า (ร้านถูกสุดได้เต็ม) ไม่ใช่ราคาสูง */
const SCORE_LBL = { queue: 'คิวว่าง / ทำไว', proximity: 'ใกล้บ้าน', standard: 'มาตรฐานร้าน', quality: 'คุณภาพ', price: 'ราคาถูก' };
/** [RULE] ป้ายการ์ดแนะนำบอกว่าร้านชนะเพราะอะไร (highlight จากเซิร์ฟเวอร์ — src/lib/recommend.js highlightOf) */
const WIN_LBL = { queue: 'คิวว่างพร้อมพิมพ์ทันที', near: 'ใกล้บ้านคุณ', price: 'ราคาดีที่สุด', score: 'คะแนนรวมสูงสุด' };

/** ดาวเฉลี่ยจากรีวิวจริง (ยังไม่มีรีวิว = บอกตรง ๆ ไม่แต่งตัวเลข) */
export function Stars({ value, count }) {
  if (!count) return <span className="of-stars is-new">ยังไม่มีรีวิว</span>;
  return <span className="of-stars" aria-label={`${value.toFixed(1)} จาก 5 ดาว ${count} รีวิว`}><b>★</b> <span className="mono">{value.toFixed(1)}</span> ({count})</span>;
}

/** คะแนนแนะนำ: รวม + แยกแต่ละด้านตามน้ำหนัก WEIGHTS */
function ScoreBar({ sc }) {
  return (
    <div className="of-score">
      <span className="of-lbl">คะแนนแนะนำ <b className="mono">{sc.score.toFixed(1)}</b>/100 <small className="muted">(แถบยาว = ดีกว่า)</small></span>
      <ul>{Object.entries(WEIGHTS).map(([k, w]) => <li key={k} title={`${SCORE_LBL[k]} ${sc.parts[k] ?? 0} คะแนน × น้ำหนัก ${w}%`}><span>{SCORE_LBL[k]}</span><i><em style={{ width: `${sc.parts[k] ?? 0}%` }} /></i></li>)}</ul>
      {(sc.bonus?.incubator > 0 || sc.bonus?.boost > 0) && (
        <p className="of-bonus">{sc.bonus.incubator > 0 && <span>ร้านใหม่ +{sc.bonus.incubator}</span>}{sc.bonus.boost > 0 && <span>ร้านโปรโมต +{sc.bonus.boost}</span>}</p>
      )}
    </div>
  );
}

/**
 * การ์ดร้าน 1 ใบ
 * @param {object} props
 * @param {object} props.m แถวร้านจาก rankShops() { s, q, queue, sc, grand, fee, method, ready, eta }
 * @param {Array<'rec'|'best'>} props.kinds ['rec'] ['best'] ['rec','best'] หรือ [] (ร้านที่ลูกค้าเลือกเอง)
 * @param {number} props.save ถูกกว่าร้านแนะนำกี่บาท
 * @param {string} props.current ร้านที่เลือกอยู่
 * @param {(code:string) => void} [props.onPick] ไม่ส่ง = การ์ดแสดงอย่างเดียว (ร้านถูกล็อก)
 */
export function MatchCard({ m, kinds = ['rec'], save = 0, current, onPick }) {
  const [open, setOpen] = useState(false);
  const { s, queue } = m;
  const rec = kinds.includes('rec'), best = kinds.includes('best'), on = s.shop_code === current;
  const win = m.sc?.highlight || (best ? 'price' : 'score');
  const title = rec ? `แนะนำ • ${rec && best && win === 'score' ? WIN_LBL.price : WIN_LBL[win]}` : best ? 'ราคาดีที่สุด' : 'ร้านที่คุณเลือก';
  return (
    <article className={`offer match ${rec || (!best && on) ? 'is-rec' : 'is-best'}`}>
      {onPick && <header><svg viewBox="0 0 16 16" aria-hidden="true"><path d={best && !rec ? TAG : STAR} /></svg>{title}</header>}
      <div className="of-body">
        <div className="of-row">
          <div><span className="of-lbl">ราคารวมสุทธิ</span><b className="of-price mono">{fmtTHB(m.grand)}</b>{save > 0 && <span className="of-save">ถูกกว่า {fmtTHB(save)}</span>}
            <span className="of-ship">ค่าพิมพ์ <span className="mono">{fmtTHB(m.q.total)}</span> + {m.method === 'dropoff' ? 'นัดรับ' : 'ค่าส่ง'} <span className="mono">{m.fee ? fmtTHB(m.fee) : 'ฟรี'}</span></span></div>
          <div className="of-eta"><span className="of-lbl">คาดว่าพร้อมส่ง</span><b>{thDay(m.ready)}</b><span>ถึงมือคุณราว {thShort(m.eta)}</span></div>
        </div>
        <div className="of-shop">
          <ShopLogo shop={s} size={20} />
          <span className="of-name"><b>{s.shop_name}</b>{s.province ? ` (${s.province})` : ''}</span>
          <span className="of-tier">{s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur'}</span>
          <Stars value={s.rating_avg} count={s.rating_count} />
          {m.sc?.boosted && <span className="of-ad" title="ร้านนี้ใช้เครดิต Boost เพื่อเพิ่มการมองเห็น">ร้านโปรโมต</span>}
        </div>
        {m.sc && <ScoreBar sc={m.sc} />}
        <div className="match-q"><QueueBadge queue={queue} /></div>
        <button type="button" className="qt-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'ซ่อนตารางคิวงาน' : 'ดูตารางคิวงานร้านนี้'}</button>
        {open && <QueueTable queue={queue} />}
        {onPick && (
          <button type="button" className={`btn btn-sm btn-block ${on ? 'btn-primary' : `btn-secondary${best && !rec ? ' of-btn-best' : ''}`}`} style={{ marginTop: 12 }}
            aria-pressed={on} onClick={() => onPick(s.shop_code)}>{on ? '✓ ร้านที่เลือกอยู่' : 'เลือกร้านนี้'}</button>
        )}
      </div>
    </article>
  );
}

/**
 * ส่วน "ร้านที่พิมพ์งานนี้" ทั้งกล่อง
 * [RULE] ร้านถูกล็อก (มาจากหน้าร้าน / ผลงานที่มีลิขสิทธิ์) → แสดงการ์ดร้านนั้นใบเดียว ไม่ชวนไปร้านอื่น
 */
export function ShopSection({ ipLock, isSrc, locked, model, valid, avail, availStatus, noShops, match, cards, shopCode, onPick, lockCode, shop, lockedWhy }) {
  const sub = ipLock ? (isSrc ? 'ร้านเจ้าของแบบ (ไฟล์ 3 มิติเป็นลิขสิทธิ์ของร้านนี้)' : 'ร้านที่ได้รับอนุญาตจากร้านเจ้าของแบบ')
    : locked ? 'ร้านที่คุณเลือกจากหน้าร้าน' : model ? `${valid.length} จาก ${avail.length} ร้านในระบบพิมพ์ได้` : `${avail.length} ร้านในระบบ`;
  const why = availStatus === 'loading' ? 'กำลังโหลดรายชื่อร้าน…' : availStatus === 'error' ? 'โหลดรายชื่อร้านไม่สำเร็จ ลองรีเฟรชหน้านี้'
    : lockCode && shop.stub ? 'ไม่พบร้านนี้ในระบบ'
    : model ? (lockedWhy ? `ร้านนี้พิมพ์งานนี้ไม่ได้: ${lockedWhy}` : 'ยังไม่มีร้านพิมพ์สเปกนี้ได้ ลองเปลี่ยนวัสดุหรือขนาดชิ้นงาน') : 'ใส่ไฟล์เพื่อดูราคา';
  return (
    <div className="opt"><h2>ร้านที่พิมพ์งานนี้ <span>{sub}</span></h2>
      {noShops ? <div className="no-shops"><b>ยังไม่มีร้านค้าเปิดให้บริการในขณะนี้</b><span>ร้านพิมพ์ที่เปิดร้านกับ CraftNull จะแสดงที่นี่ทันที</span></div>
        : locked ? (match ? <MatchCard m={match} /> : null)
        : valid.length ? <div className="offers">{cards.map(c => <MatchCard key={c.m.s.shop_code} {...c} current={shopCode} onPick={onPick} />)}</div>
        : <p className="muted" style={{ fontSize: 14 }}>{why}</p>}
    </div>
  );
}
