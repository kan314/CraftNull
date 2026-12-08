/**
 * @file src/components/checkout/CheckoutSummary.jsx
 * @description กล่องสรุปยอดด้านขวาของหน้าชำระเงิน: ค่าพิมพ์/สินค้า ส่วนลด ค่าส่ง ยอดสุทธิ (VAT) เงินที่ร้านได้ 2 งวด และ QR พร้อมเพย์
 * @access Private (User — ต้องล็อกอิน, เจ้าของคำสั่งซื้อ)
 * @dependencies src/components/PaymentQR.jsx, src/components/DocBits.jsx, src/data/catalog.js
 *
 * [RULE] เงินพักที่ระบบกลาง: ร้านได้งวดแรก pct% (20–50% ตามระดับร้าน) เมื่อเริ่มพิมพ์ ที่เหลือเมื่อลูกค้ายืนยันรับของ
 * [RULE] โค้ดส่วนลดของแพลตฟอร์ม (funded_by = platform) แพลตฟอร์มออกส่วนลดเอง ร้านยังได้ยอดเต็ม
 */
import PaymentQR from '../PaymentQR.jsx';
import { VatLines } from '../DocBits.jsx';
import { fmtTHB, fmtTHB2 } from '../../data/catalog.js';

export default function CheckoutSummary({ cart, o, setO, disc, method, fee, shop, grand, h1, pct = 50, shopGets, unlocked, paid, simulate }) {
  return (
    <aside className="card pay">
      <div className="protect">
        <svg viewBox="0 0 16 16" fill="none"><path d="M8 1.5 2.5 3.6v4.1c0 3.2 2.3 5.8 5.5 6.8 3.2-1 5.5-3.6 5.5-6.8V3.6L8 1.5Z" fill="currentColor" opacity=".15" stroke="currentColor" strokeWidth="1.1" /><path d="m5.5 8 1.8 1.8L10.8 6.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
        <div><strong>คุ้มครองด้วยระบบพักเงินกลาง {pct}/{100 - pct}</strong>เงินของคุณถูกพักไว้อย่างปลอดภัย แบ่งจ่ายให้ร้าน {pct}% เมื่อเริ่มผลิต และ {100 - pct}% เมื่อคุณได้รับของ</div>
      </div>
      <dl className="co-lines">
        <div><dt>{cart ? 'ค่าสินค้า' : 'ค่าพิมพ์'}</dt><dd className="mono">{fmtTHB(cart && o.code && o.grand ? o.grand - (o.delivery?.fee || 0) : o.total)}</dd></div>
        {disc > 0 && <div className="co-promo"><dt>ส่วนลดโค้ด ({o.promo.code})
          {!o.code && <button type="button" className="co-promo-x" aria-label={`ไม่ใช้โค้ด ${o.promo.code}`} title="ไม่ใช้โค้ดนี้"
            onClick={() => { const next = { ...o, promo: null }; sessionStorage.setItem('cn_order', JSON.stringify(next)); setO(next); }}>×</button>}</dt>
          <dd className="mono">-{fmtTHB2(disc)}</dd></div>}
        <div><dt>{method === 'dropoff' ? 'ค่าบริการนัดรับ' : 'ค่าจัดส่ง'}</dt><dd className="mono">{fee ? fmtTHB(fee) : 'ฟรี'}</dd></div>
      </dl>
      <div className="total"><span>ยอดรวมสุทธิ{shop.is_vat_registered && <span className="vat-tag">รวม VAT 7%</span>}</span><span className="mono">{fmtTHB(grand)}</span></div>
      {shop.is_vat_registered && <div className="vat-box"><VatLines shop={shop} total={grand} /></div>}
      <div className="split"><div>ร้านได้เมื่อเริ่มพิมพ์<b>{fmtTHB(h1)}</b></div><div>ร้านได้เมื่อคุณรับของ<b>{fmtTHB(shopGets - h1)}</b></div></div>
      {disc > 0 && o.promo.funded_by === 'platform' && <p className="co-promo-note">CraftNull ออกส่วนลดโค้ดนี้ให้ ร้านยังได้ค่าพิมพ์เต็มจำนวน</p>}
      {unlocked
        ? <PaymentQR code={o.code} onPaid={paid} onSimulate={simulate} />
        : <div className="locked pq-placeholder" aria-hidden="true"><div className="pq-card"><div className="pq-code" /><div className="pq-info"><strong>บัญชีพักเงินกลาง CraftNull</strong><span className="muted">QR พร้อมยอดโอนจะปรากฏที่นี่</span></div></div></div>}
      {!unlocked && <p className="muted" style={{ fontSize: 13 }}>กรอกที่อยู่จัดส่งก่อน แล้ว QR สำหรับโอนจะปรากฏที่นี่</p>}
    </aside>
  );
}
