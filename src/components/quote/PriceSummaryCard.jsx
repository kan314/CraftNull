/**
 * @file src/components/quote/PriceSummaryCard.jsx
 * @description แถบสั่งซื้อติดขอบล่างของหน้า /quote (ขั้นที่ 3): ราคารวม + วันถึงมือ ซ้าย / ปุ่มใส่ตะกร้าและสั่งพิมพ์ ขวา
 *              รายละเอียดทั้งหมด (ที่มาของราคา, ใบกำกับภาษี, ใบเสนอราคา, เงินพัก) อยู่ในแผงที่กดเปิดขึ้นมา
 * @access Public
 * @dependencies PriceBreakdown.jsx, src/components/DocBits.jsx (ใบกำกับภาษี / ใบเสนอราคา), src/lib/escrow.js
 */
import { useEffect, useRef, useState } from 'react';
import PriceBreakdown, { money } from './PriceBreakdown.jsx';
import { BagIcon } from '../ProductBits.jsx';
import { ShieldIcon } from '../Icons.jsx';
import { QuotationButton, TaxDocOptions } from '../DocBits.jsx';
import { fmtTHB, fmtTHB2 } from '../../data/catalog.js';
import { thShort } from '../../lib/queues.js';
import { fmtTime } from '../../lib/pricing.js';
import { escrowOf } from '../../lib/escrow.js';

/**
 * @param {object} props
 * @param {object} props.quote คืนค่าจาก usePrintQuote()
 * @param {object} props.checkout คืนค่าจาก useQuoteCheckout()
 * @param {object} props.taxDocProps ค่าที่ส่งให้ TaxDocOptions (null = ไม่แสดง)
 */
export default function PriceSummaryCard({ S, quote, promo, taxDocProps, checkout, quoteSpec, showDocs }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const { ok, phys, match, disc, net, est, shop, noShopMat, q, method } = quote;
  const { addCart, order, carting, editing } = checkout;
  // [RULE] Escrow ตามร้านที่เลือกอยู่: งวดแรก 20–50% ตามระดับยืนยันตัวตน (KYC) + ประวัติ — src/lib/escrow.js
  const { upfrontPct, holdPct } = escrowOf(shop);

  // [PROCESS] กดนอกแผง / Esc = ปิด (ยกเว้นตอนหน้าต่างใบเสนอราคาเปิดซ้อนอยู่)
  useEffect(() => {
    if (!open) return;
    const modal = () => document.querySelector('dialog[open]');
    const key = e => { if (e.key === 'Escape' && !modal()) setOpen(false); };
    const down = e => { if (!box.current?.contains(e.target) && !modal()) setOpen(false); };
    addEventListener('keydown', key); addEventListener('pointerdown', down);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down); };
  }, [open]);

  return (
    <div className="summary ex-bar" ref={box}>
      {/* ซ่อนด้วย hidden ไม่ถอดออก: TaxDocOptions ต้องสลับเป็นใบเสร็จเองเมื่อเปลี่ยนไปร้านที่ไม่จด VAT */}
      <div className="ex-pop" id="ex-pop" role="region" aria-label="รายละเอียดราคาและใบเสนอราคา" hidden={!open}>
        <div className="sum-grid">
          <div>น้ำหนัก<b>{phys ? `${(phys.grams * S.qty).toFixed(0)} g` : '–'}</b></div>
          <div>เวลาพิมพ์<b>{phys ? fmtTime(phys.hours * S.qty) : '–'}</b></div>
          <div>พร้อมส่ง<b>{match ? thShort(match.ready) : '–'}</b></div>
        </div>
        {ok ? <div className="breakdown show"><PriceBreakdown S={S} quote={quote} promo={promo} shop={shop} /></div>
          : <p className="muted ex-none">{est ? 'วัสดุนี้ยังไม่มีร้านรับ ราคาที่เห็นเป็นราคาประเมินเบื้องต้น ไม่รวมค่าส่ง' : 'ใส่ไฟล์ก่อน แล้วที่มาของราคาจะแสดงที่นี่'}</p>}
        {taxDocProps && <TaxDocOptions {...taxDocProps} shop={shop} />}
        {showDocs && <QuotationButton shop={shop} spec={quoteSpec} total={q.total} disabled={!ok} />}
        {/* [RULE] เงินพักไว้กับแพลตฟอร์ม % ตามร้านที่เลือก */}
        <p className="escrow-note"><ShieldIcon />จ่ายเข้าบัญชีพักเงินกลาง ร้านได้ <b className="mono">{upfrontPct}%</b> เมื่อเริ่มพิมพ์ อีก <b className="mono">{holdPct}%</b> เมื่อคุณได้รับของ</p>
      </div>

      <div className="ex-pay">
        <div className="ex-total">
          <b className="mono">{ok ? money(net) : est ? `~${fmtTHB(est.total)}` : '–'}</b>
          {ok && shop.is_vat_registered && <span className="vat-tag">รวม VAT 7%</span>}
          <span>{ok && match ? (method === 'dropoff' ? `นัดรับได้ราว ${thShort(match.ready)}` : `ถึงมือคุณราว ${thShort(match.eta)}`) : est ? 'ราคาประเมิน ไม่รวมค่าส่ง' : 'ใส่ไฟล์เพื่อดูราคา'}
            {disc > 0 && <em> ลดแล้ว {fmtTHB2(disc)}</em>}</span>
        </div>
        <div className="ex-buy">
          <button type="button" className="btn cart-add" disabled={!ok || noShopMat || carting} onClick={addCart}>
            <BagIcon size={18} />{carting ? 'กำลังบันทึก…' : editing ? 'อัปเดตตะกร้า' : 'ใส่ตะกร้า'}</button>
          <button type="button" className="btn btn-primary" disabled={!ok || noShopMat} onClick={order}>สั่งพิมพ์เลย</button>
        </div>
      </div>
      <button type="button" className="ex-link ex-detail" aria-expanded={open} aria-controls="ex-pop" onClick={() => setOpen(o => !o)}>
        รายละเอียดราคา & ใบเสนอราคา <span aria-hidden="true">{open ? '▾' : '▴'}</span></button>
    </div>
  );
}
