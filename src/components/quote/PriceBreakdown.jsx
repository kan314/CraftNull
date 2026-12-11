/**
 * @file src/components/quote/PriceBreakdown.jsx
 * @description ที่มาของราคาในหน้า /quote: ต้นทุนต่อชิ้น 7 หมวด + ค่าพิมพ์ × จำนวน + ค่าส่ง − โค้ดส่วนลด
 * @access Public
 * @dependencies ผลคิดราคาจาก usePrintQuote (src/lib/pricing.js), src/components/DocBits.jsx (VatLines)
 */
import { VatLines } from '../DocBits.jsx';
import { fmtTHB, fmtTHB2 } from '../../data/catalog.js';
import { fmtTime } from '../../lib/pricing.js';

/** ราคามีสตางค์ (เช่น หักโค้ด 12.50) → แสดง 2 ตำแหน่ง / ไม่มี → ปัดเป็นบาท */
export const money = v => (v % 1 ? fmtTHB2(v) : fmtTHB(v));

/**
 * ที่มาของราคา: ต้นทุนต่อชิ้น 7 หมวด + ค่าพิมพ์ × จำนวน + ค่าส่ง − โค้ดส่วนลด
 * [RULE] แสดงต้นทุนจริงให้ลูกค้าเห็น (โปร่งใส) — ตัวเลขมาจากสูตรเดียวกับเซิร์ฟเวอร์
 */
export default function PriceBreakdown({ S, quote, promo, shop }) {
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
