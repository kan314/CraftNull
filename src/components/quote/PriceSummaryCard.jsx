/**
 * @file src/components/quote/PriceSummaryCard.jsx
 * @description แถบสรุปราคาที่ติดขอบล่างของแผงขวาในหน้า /quote: น้ำหนัก/เวลา/วันพร้อมส่ง, ราคารวมสุทธิ,
 *              ที่มาของราคา 7 หมวด, แถบร้าน, ใบเสร็จ/ใบกำกับภาษี, ปุ่ม "ใส่ตะกร้า" / "สั่งพิมพ์" และใบเสนอราคา
 * @access Public
 *              ปุ่ม "ย่อแถบราคา ▾ / แสดงรายละเอียด ▴" ซ่อนแถบร้าน ใบกำกับภาษี ใบเสนอราคา และข้อความเงินพัก ชั่วคราว
 * @dependencies ผลคิดราคาจาก usePrintQuote (src/lib/pricing.js costBreakdown), src/components/DocBits.jsx (VAT / ใบเสนอราคา),
 *               src/lib/escrow.js (สัดส่วนเงินพักของร้านที่เลือก)
 */
import { useState } from 'react';
import { BagIcon } from '../ProductBits.jsx';
import { ShieldIcon } from '../Icons.jsx';
import { QuotationButton, TaxDocOptions, VatLines } from '../DocBits.jsx';
import { fmtTHB, fmtTHB2 } from '../../data/catalog.js';
import { thShort } from '../../lib/queues.js';
import { fmtTime } from '../../lib/pricing.js';
import { escrowOf } from '../../lib/escrow.js';

/** ลูกศรของปุ่มย่อ/ขยายแถบ (▾ ย่อลง / ▴ ขยายขึ้น) */
const Chevron = ({ up }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" style={{ transform: up ? 'rotate(180deg)' : 'none' }}>
    <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** ราคามีสตางค์ (เช่น หักโค้ด 12.50) → แสดง 2 ตำแหน่ง / ไม่มี → ปัดเป็นบาท */
const money = v => (v % 1 ? fmtTHB2(v) : fmtTHB(v));

/**
 * ที่มาของราคา: ต้นทุนต่อชิ้น 7 หมวด + ค่าพิมพ์ × จำนวน + ค่าส่ง − โค้ดส่วนลด
 * [RULE] แสดงต้นทุนจริงให้ลูกค้าเห็น (โปร่งใส) — ตัวเลขมาจากสูตรเดียวกับเซิร์ฟเวอร์
 */
function PriceBreakdown({ S, quote, promo, shop }) {
  const { q, method, ship, shipFee, disc, net } = quote;
  return <>
    <div><span>เส้น {S.mat} {q.grams.toFixed(0)} g × ฿{q.ppg.toFixed(2)}</span><span>{q.material.toFixed(2)}</span></div>
    <div className="bd-machine"><span>พิมพ์ด้วย {q.machine.model}{q.machine.name ? ` (${q.machine.name})` : ''}</span><span /></div>
    <div><span>ค่าไฟ {fmtTime(q.hours)} ({q.c.watts} W × ฿{q.c.elec_rate.toFixed(2)}/หน่วย)</span><span>{q.elec.toFixed(2)}</span></div>
    <div><span>ค่าเสื่อมเครื่อง</span><span>{q.depr.toFixed(2)}</span></div>
    <div><span>ค่าบำรุงรักษาและหัวฉีด</span><span>{q.maint.toFixed(2)}</span></div>
    <div><span>เผื่อพิมพ์เสีย {q.c.fail_pct}%</span><span>{q.risk.toFixed(2)}</span></div>
    <div><span>ค่าแรงเตรียมงาน{q.supportAdd ? 'และแกะ Support' : ''} {q.laborMins} นาที</span><span>{q.labor.toFixed(2)}</span></div>
    <div><span>ค่าแพ็กเกจจิ้ง{S.qty > 1 ? ` (เฉลี่ย ${S.qty} ชิ้น)` : ''}</span><span>{q.misc.toFixed(2)}</span></div>
    <div><span>กำไรร้าน</span><span>{q.margin.toFixed(2)}</span></div>
    <div><span>ค่าพิมพ์ ต่อชิ้น × {S.qty}{q.batch ? ' ลด 8%' : ''}</span><span>{fmtTHB(q.total)}</span></div>
    <div><span>{method === 'dropoff' ? 'ค่าบริการนัดรับ' : `ค่าจัดส่ง ${ship.courier ? `${ship.courier.zone_label} ${ship.courier.kg} กก.` : ''}`}{method === 'courier' && ship.courier?.discount ? ` (ลด ${Math.round(ship.courier.discount_rate * 100)}%)` : ''}</span><span>{shipFee ? fmtTHB(shipFee) : 'ฟรี'}</span></div>
    {disc > 0 && <div className="bd-promo"><span>ส่วนลดโค้ด ({promo.code}){promo.funded_by === 'platform' ? ' CraftNull ออกให้' : ''}</span><span>-{fmtTHB2(disc)}</span></div>}
    <div className="bd-total"><span>ราคารวมสุทธิ</span><span>{money(net)}</span></div>
    <VatLines shop={shop} total={net} />
  </>;
}

/**
 * @param {object} props
 * @param {object} props.quote คืนค่าจาก usePrintQuote()
 * @param {object} props.checkout คืนค่าจาก useQuoteCheckout()
 * @param {React.ReactNode} props.shopBar แถบร้าน (ShopBar)
 * @param {object} props.taxDocProps ค่าที่ส่งให้ TaxDocOptions (null = ไม่แสดง)
 */
/* จำว่าลูกค้าย่อแถบไว้ไหม (ภายในแท็บนี้) — เปิดหน้าใหม่ในแท็บเดิมยังย่ออยู่ */
const MIN_KEY = 'cn_quote_bar_min';
const readMin = () => { try { return sessionStorage.getItem(MIN_KEY) === '1'; } catch { return false; } };

export default function PriceSummaryCard({ S, quote, promo, partsCount, shopBar, taxDocProps, checkout, quoteSpec, showDocs }) {
  const [showBd, setShowBd] = useState(false);
  // [PROCESS] ย่อแถบ = เหลือราคารวม + ปุ่มใส่ตะกร้า/สั่งพิมพ์ ให้เห็นตัวเลือกหัวฉีด/ตั้งค่าขั้นสูงด้านบนได้กว้างขึ้น
  const [isMinimized, setMinimized] = useState(readMin);
  const toggleMin = () => setMinimized(m => { try { sessionStorage.setItem(MIN_KEY, m ? '0' : '1'); } catch { /* โหมดส่วนตัว */ } return !m; });
  const { ok, phys, match, disc, net, est, shop, noShopMat, q } = quote;
  const { addCart, order, carting, editing } = checkout;
  // [RULE] Escrow ตามร้านที่เลือกอยู่: งวดแรก 20–50% ตามระดับยืนยันตัวตน (KYC) + ประวัติ — src/lib/escrow.js
  const { upfrontPct, holdPct } = escrowOf(shop);
  return (
    <div className={`summary${isMinimized ? ' is-min' : ''}`}>
      {!isMinimized && <div className="sum-grid">
        <div>น้ำหนัก<b>{phys ? `${(phys.grams * S.qty).toFixed(0)} g` : '–'}</b></div>
        <div>เวลาพิมพ์<b>{phys ? fmtTime(phys.hours * S.qty) : '–'}</b></div>
        <div>พร้อมส่ง<b>{match ? thShort(match.ready) : '–'}</b></div>
      </div>}
      {!isMinimized && disc > 0 && <div className="sum-promo"><span>ส่วนลดโค้ด ({promo.code}):</span><b className="mono">-{fmtTHB2(disc)}</b></div>}
      {/* [RULE] วัสดุที่ยังไม่มีร้าน → "~ราคาประเมินเบื้องต้น ไม่รวมค่าส่ง" / ร้านจด VAT → ป้าย "รวม VAT 7%" */}
      <div className="sum-price"><span className="big">{ok ? money(net) : est ? <>~{fmtTHB(est.total)}<span className="vat-tag est-tag">ราคาประเมินเบื้องต้น ไม่รวมค่าส่ง</span></> : '–'}{ok && shop.is_vat_registered && <span className="vat-tag">รวม VAT 7%</span>}</span>
        <span className="sum-acts">
          {!isMinimized && <button type="button" aria-expanded={showBd} onClick={() => setShowBd(b => !b)}>{showBd ? 'ซ่อนที่มาของราคา' : 'ดูที่มาของราคา'}</button>}
          <button type="button" className="sum-min" aria-expanded={!isMinimized} aria-controls="sum-more" onClick={toggleMin}>
            {isMinimized ? 'แสดงรายละเอียด' : 'ย่อแถบราคา'}<Chevron up={isMinimized} /></button>
        </span>
      </div>
      <div id="sum-more" hidden={isMinimized}>
      <div className={`breakdown${showBd ? ' show' : ''}`}>
        {ok && <PriceBreakdown S={S} quote={quote} promo={promo} shop={shop} />}
      </div>
      {shopBar}
      {taxDocProps && <TaxDocOptions {...taxDocProps} shop={shop} />}
      </div>
      <div className="buy-row">
        <button type="button" className="btn btn-lg cart-add" disabled={!ok || noShopMat || carting} onClick={addCart}>
          <BagIcon size={18} />{carting ? 'กำลังบันทึก…' : editing ? 'อัปเดตตะกร้า' : 'ใส่ตะกร้าไว้ก่อน'}</button>
        <button type="button" className="btn btn-primary btn-lg" disabled={!ok || noShopMat} onClick={order}>{noShopMat ? 'ยังไม่มีร้านให้บริการวัสดุนี้' : partsCount > 1 ? `สั่งพิมพ์ ${partsCount} ไฟล์นี้` : 'สั่งพิมพ์ชิ้นงานนี้'}</button>
      </div>
      {!isMinimized && showDocs && <QuotationButton shop={shop} spec={quoteSpec} total={q.total} disabled={!ok} />}
      {/* [RULE] Escrow: เงินพักไว้กับแพลตฟอร์ม % ตามร้านที่เลือก (Verified Pro ประวัติดี 50/50 … ร้านยังไม่ยืนยันตัวตน 20/80) */}
      {!isMinimized && <p className="escrow-note"><ShieldIcon />จ่ายเข้าบัญชีพักเงินกลาง ร้านได้ <b className="mono">{upfrontPct}%</b> เมื่อเริ่มพิมพ์ อีก <b className="mono">{holdPct}%</b> เมื่อคุณได้รับของ</p>}
    </div>
  );
}
