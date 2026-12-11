/**
 * @file src/components/orders/OrderCard.jsx
 * @description การ์ดคำสั่งซื้อ 1 ใบ: ร้าน รายการ ยอดเงินงวด ไทม์ไลน์การจัดส่ง เอกสาร และปุ่มตามสถานะ (ชำระเงิน / ยืนยันรับของ / รีวิว)
 * @access Private (User — ลูกค้าเจ้าของคำสั่งซื้อ)
 * @dependencies src/lib/shops.js, src/components/orders/orders-shared.jsx, src/lib/toast.jsx, src/data/catalog.js, src/components/ShopBits.jsx,
 *               src/components/Icons.jsx, src/components/ArtSVG.jsx, src/components/DocBits.jsx, src/components/orders/ReviewModal.jsx,
 *               src/components/Chrome.jsx, src/components/orders/OrderDispute.jsx, src/components/orders/OrderCollab.jsx
 *               API: /api/orders
 */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { useId, useState } from 'react';
import { shopOrStub } from '../../lib/shops.js';
import { splitAmount } from '../../lib/escrow.js';
import { CheckIcon, FLOW, ImageIcon, LayersIcon, STATUS, StoreIcon, timeline, TruckIcon } from './orders-shared.jsx';
import { useToast } from '../../lib/toast.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { ShopLogo } from '../ShopBits.jsx';
import { ShieldIcon } from '../Icons.jsx';
import ArtSVG from '../ArtSVG.jsx';
import { DocIcon } from '../DocBits.jsx';
import { ReviewModal } from './ReviewModal.jsx';
import { Modal } from '../Chrome.jsx';
import OrderDispute from './OrderDispute.jsx';
import OrderCollab from './OrderCollab.jsx';

export function OrderCard({ o, isNew, onAction, busy, onReviewed }) {
  const s = shopOrStub(o.shop_code), at = FLOW.indexOf(o.status), st = STATUS[o.status];
  // [RULE] ยอดที่ร้านได้ แบ่ง 2 งวดตาม % ที่ล็อกไว้ในคำสั่งซื้อ (20–50% ตอนเริ่มพิมพ์) — โค้ดแพลตฟอร์ม: แพลตฟอร์มออกส่วนลดให้ร้าน
  const pct = o.escrow_upfront_pct || 50, [a, b] = splitAmount(o.shop_total ?? o.total, pct);
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const toast = useToast();
  const tlId = useId(), phId = useId();
  // ชำระเงินต่อ: เอาข้อมูลใบนี้กลับไปใส่หน้า /checkout (มีเลข code แล้ว จึงไม่สร้างใบใหม่ซ้ำ)
  const payNow = () => {
    sessionStorage.setItem('cn_order', JSON.stringify({ code: o.order_id, file: o.file, shop_code: o.shop_code, material: o.material, color: o.color, color_hex: o.color_hex, quality: o.quality, strength: o.strength, qty: o.qty, grams: o.grams, time: o.time, dims: o.dims, total: o.print_total ?? o.total, grand: o.total, delivery: o.delivery, tax_doc: o.tax_doc, escrow_upfront_pct: pct }));
    navigate('/checkout');
  };
  const done = o.status === 'completed_paid_100', moving = o.status === 'shipped';
  const art = (i = 0) => ({ showcase_id: o.order_id + i, color: o.color_hex, shape: o.shape || 'box', ratio: 1, bg: i ? '#DDE3EA' : '#E9ECF0', layer_height_mm: o.layer || '0.20', title: o.file });

  const banner = {
    awaiting_payment: ['รอชำระเงิน', 'สแกน QR พร้อมเพย์ในหน้าชำระเงิน แล้วร้านจะเห็นงานของคุณ'],
    cancelled: ['ยกเลิกคำสั่งซื้อแล้ว', o.events?.at(-1)?.note || ''],
    escrow_held: ['รอร้านกดยืนยันรับงาน', 'ปกติภายใน 24 ชั่วโมง ถ้าร้านไม่รับงาน ระบบคืนเงินเต็มจำนวน'],
    printing_paid_50: ['ร้านกำลังพิมพ์ชิ้นงานของคุณ', 'ร้านจะอัปโหลดรูปชิ้นงานจริงให้ดูก่อนส่ง'],
    shipped: ['ร้านส่งพัสดุแล้ว กำลังเดินทางถึงคุณ', `${o.carrier || 'Flash Express'} • ${o.tracking}`],
    completed_paid_100: ['จัดส่งพัสดุสำเร็จแล้ว', `${o.carrier || 'Flash Express'} ${o.tracking}`],
  }[o.status];
  const escrow = o.status === 'cancelled'
    ? <>คำสั่งซื้อนี้ถูกยกเลิก ไม่มีการโอนเงินให้ร้าน</>
    : o.status === 'awaiting_payment'
    ? <>ระบบพักเงินกลาง ({pct}/{100 - pct}): เมื่อชำระ <b className="mono">{fmtTHB(o.total)}</b> เงินจะพักไว้ที่ CraftNull ก่อน ร้านยังไม่ได้รับทันที</>
    : done
    ? <>โอนเงินส่วนที่เหลือให้ร้านครบ 100% แล้ว (<b className="mono">{fmtTHB(o.total)}</b>)</>
    : at >= 1
      ? <>ระบบพักเงินกลาง: โอนงวดแรก {pct}% ให้ร้านแล้ว <b className="mono">{fmtTHB(a)}</b> • คงเหลือพักในระบบ <b className="mono">{fmtTHB(b)}</b> (อีก {100 - pct}% โอนเมื่อคุณกดรับของ)</>
      : <>ระบบพักเงินกลาง: พักเงินไว้ในระบบ <b className="mono">{fmtTHB(o.total)}</b> ร้านจะได้งวดแรก {pct}% เมื่อเริ่มพิมพ์</>;
  const wait = <span className="o-auto">ร้านจะอัปเดตสถานะจากหลังบ้านร้าน</span>;

  return (
    <article className={`card order${isNew ? ' is-new' : ''}`}>
      {/* 1 — shop and status */}
      <header className="o-shop">
        <div className="o-shop-l">
          <ShopLogo shop={s} size={28} />
          <strong>{s.shop_name}</strong>
          {s.quality_tier === 'pro'
            ? <span className="o-tier pro"><ShieldIcon />Verified Pro</span>
            : <span className="o-tier">Amateur</span>}
          <Link className="o-visit" to={`/shop/${s.shop_code}`}><StoreIcon />ดูหน้าร้าน</Link>
        </div>
        <div className="o-shop-r">
          {o.test && <span className="badge-test">ออเดอร์ทดลองระบบ</span>}
          <span className="mono o-id">{o.order_id}</span>
          <span className={`o-status ${st.tone}`}>{st.label}</span>
        </div>
      </header>

      {/* 2 — the printed file and its spec */}
      <div className="o-item">
        <div className="o-thumb"><ArtSVG item={art()} label={`พรีวิว ${o.file}`} /></div>
        <div className="o-meta">
          <strong className="mono">{o.file}</strong>
          <span>วัสดุ: {o.material} สี{o.color} • ความละเอียด <span className="mono">{o.layer || '0.20'} mm</span> • จำนวน <span className="mono">x{o.qty}</span></span>
          {o.delivery && <span>{o.delivery.method === 'dropoff' ? 'นัดรับกับร้าน' : 'ส่งผ่านขนส่ง'} • {o.delivery.fee ? <>ค่า{o.delivery.method === 'dropoff' ? 'บริการ' : 'ส่ง'} <span className="mono">{fmtTHB(o.delivery.fee)}</span></> : 'ไม่มีค่าส่ง'}{o.delivery.instructions ? ` • ${o.delivery.instructions}` : ''}</span>}
        </div>
        <span className="o-price mono">{fmtTHB(o.total)}</span>
      </div>

      {/* 3 — delivery status (opens the timeline) and the escrow line */}
      <div className="o-track">
        <button type="button" className={`o-ship ${done ? 'ok' : ''}`} aria-expanded={open} aria-controls={tlId} onClick={() => setOpen(v => !v)}>
          <span className={`o-ship-ic${moving ? ' moving' : ''}`}>{done ? <CheckIcon /> : at >= 2 ? <TruckIcon /> : <LayersIcon />}</span>
          <span className="o-ship-t"><strong>{banner[0]}</strong><span className="mono">{banner[1]}</span></span>
          <svg className="o-chev" viewBox="0 0 20 20" aria-hidden="true"><path d="m7.5 5 5 5-5 5" /></svg>
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div id={tlId} className="o-tl-wrap" initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: .28, ease: [0.16, 1, 0.3, 1] }}>
              <ol className="o-tl">
                {timeline(o).map((e, i) => (
                  <li key={e.title} className={i === 0 ? 'latest' : ''}>
                    <time className="mono">{e.t}</time>
                    <div><strong>{e.title}</strong><span>{e.sub}</span></div>
                  </li>
                ))}
              </ol>
            </motion.div>
          )}
        </AnimatePresence>
        <p className={`o-escrow${done ? ' ok' : ''}`}><ShieldIcon /><span>{escrow}</span></p>
      </div>

      {/* 4 — actions */}
      <footer className="o-foot">
        <div className="o-foot-l">
          {at >= 2 && (
            <button type="button" className="o-photos" onClick={() => setPhotos(true)}>
              <span className="o-photos-th"><ArtSVG item={art(1)} label="" /></span>
              <ImageIcon />ดูรูปชิ้นงานจริงก่อนส่ง ({o.photos || 2} รูป)
            </button>
          )}
          {(moving || o.dispute) && <OrderDispute o={o} onDone={onReviewed} />}
          {/* Collab: ลูกค้าอนุญาตให้ร้านโชว์งาน แลกโค้ดส่วนลด (server/collab.js) */}
          {o.collab && <OrderCollab o={o} onDone={onReviewed} />}
          {/* ใบเสร็จ / ใบกำกับภาษี (server/taxdocs.js) — ออกเมื่อระบบยืนยันการชำระเงิน */}
          {o.tax_doc?.status === 'ISSUED' && (
            <a className="btn btn-secondary btn-sm doc-dl" href={`/api/orders/${o.order_id}/tax-doc?print=1`} target="_blank" rel="noopener">
              <DocIcon />ดาวน์โหลด{o.tax_doc.type === 'TAX_INVOICE' ? 'ใบกำกับภาษี' : 'ใบเสร็จ'} <span className="mono">{o.tax_doc.doc_no}</span></a>
          )}
          {o.tax_doc?.status === 'PENDING_PAYMENT' && <span className="doc-pending">{o.tax_doc.type === 'TAX_INVOICE' ? 'ใบกำกับภาษี' : 'ใบเสร็จรับเงิน'}จะออกให้หลังชำระเงิน</span>}
        </div>
        <div className="o-foot-r">
          <span className="o-total">ยอดคำสั่งซื้อทั้งหมด: <b className="mono">{fmtTHB(o.total)}</b></span>
          <div className="o-btns">
            {o.status === 'awaiting_payment' && <><button className="btn btn-secondary" disabled={busy} onClick={() => onAction('cancel')}>ยกเลิกคำสั่งซื้อ</button><button className="btn btn-primary" onClick={payNow}>ชำระเงิน</button></>}
            {moving && <><button className="btn btn-secondary" aria-expanded={open} aria-controls={tlId} onClick={() => setOpen(v => !v)}>ติดตามพัสดุ</button><button className="btn btn-primary" disabled={busy} onClick={() => onAction('confirm')}>ยืนยันได้รับสินค้า</button></>}
            {done && <>{o.review
                ? <span className="o-rated" title={o.review.comment || ''}>คุณให้คะแนนแล้ว <b>★ <span className="mono">{o.review.rating.toFixed(1)}</span></b></span>
                : <button className="btn btn-secondary" onClick={() => setReviewOpen(true)}>ให้คะแนนร้านค้า</button>}<button className="btn btn-primary" onClick={() => navigate(`/quote?shop=${s.shop_code}`)}>สั่งพิมพ์อีกครั้ง</button></>}
            {o.status === 'escrow_held' && <>{wait}<button className="btn btn-secondary" disabled={busy} onClick={() => onAction('cancel')}>ขอยกเลิกคำสั่งซื้อ</button></>}
            {o.status === 'printing_paid_50' && wait}
          </div>
        </div>
      </footer>

      {o.can_review && <ReviewModal o={o} shop={s} open={reviewOpen} onClose={() => setReviewOpen(false)} onDone={() => { setReviewOpen(false); onReviewed(); }} />}
      <Modal open={photos} onClose={() => setPhotos(false)} className="modal o-modal" labelledBy={phId}>
        <div className="o-modal-in">
          <h2 id={phId}>รูปชิ้นงานจริงจากร้าน {s.shop_name}</h2>
          <p>ถ่ายก่อนแพ็กส่ง {o.file} • {o.material} สี{o.color}</p>
          <div className="o-gallery">
            {Array.from({ length: o.photos || 2 }, (_, i) => <figure key={i}><ArtSVG item={art(i)} label={`รูปที่ ${i + 1}`} /><figcaption>รูปที่ {i + 1} {i ? 'ด้านข้าง' : 'ด้านหน้า'}</figcaption></figure>)}
          </div>
          <button className="btn btn-secondary" onClick={() => setPhotos(false)} autoFocus>ปิด</button>
        </div>
      </Modal>
    </article>
  );
}
