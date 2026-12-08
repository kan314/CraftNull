/**
 * @file src/components/quote/PromoDelivery.jsx
 * @description กล่อง "โค้ดส่วนลด" และ "วิธีรับสินค้า" (ส่งผ่านขนส่ง / นัดรับกับร้าน) ในหน้า /quote
 * @access Public
 * @dependencies POST /api/promos/check (ผ่าน usePromoCode), ค่าส่งจาก src/lib/shipping.js / POST /api/shops/recommend
 */
import { fmtTHB, fmtTHB2 } from '../../data/catalog.js';
import { PLAN_LABEL_TH } from '../../lib/shipping.js';

/**
 * โค้ดส่วนลด
 * [RULE] ใช้ร่วมกับส่วนลดสั่งหลายชิ้นได้ / หักจากค่าพิมพ์เท่านั้น ไม่หักค่าส่ง
 * @param {object} props
 * @param {object} props.promoState คืนค่าจาก usePromoCode()
 * @param {number} props.disc ส่วนลดที่ใช้จริง (บาท)
 */
export function PromoCodeBox({ promoState, disc }) {
  const { promo, promoText, setPromoText, promoErr, setPromoErr, promoBusy, applyPromo, clearPromo } = promoState;
  return (
    <div className="opt promo-box"><h2>โค้ดส่วนลด <span>ใช้ร่วมกับส่วนลดสั่งหลายชิ้นได้</span></h2>
      {promo ? (
        <div className="promo-tag">
          <span className="mono">{promo.code}</span><span>{promo.label}{disc > 0 && <> • ลด <b className="mono">{fmtTHB2(disc)}</b></>}</span>
          <button type="button" aria-label={`ไม่ใช้โค้ด ${promo.code}`} title="ไม่ใช้โค้ดนี้" onClick={clearPromo}>×</button>
        </div>
      ) : (
        <form className="promo-in" onSubmit={e => { e.preventDefault(); applyPromo(promoText); }}>
          <input value={promoText} maxLength={24} aria-label="โค้ดส่วนลด" placeholder="ใส่โค้ดส่วนลดร้านค้า หรือโค้ดแพลตฟอร์ม" autoComplete="off" spellCheck={false}
            aria-invalid={!!promoErr} onChange={e => { setPromoText(e.target.value.toUpperCase()); setPromoErr(''); }} />
          <button type="submit" className="promo-go" disabled={!promoText.trim() || promoBusy}>{promoBusy ? 'กำลังตรวจ…' : 'ใช้โค้ด'}</button>
        </form>
      )}
      {promoErr && <p className="promo-err" role="alert">{promoErr}</p>}
    </div>
  );
}

/**
 * วิธีรับสินค้า
 * [RULE] ค่าส่งผ่านขนส่งคิดตามโซน + น้ำหนักพัสดุ และลดตามแพ็กเกจของร้าน / นัดรับใช้ราคาที่ร้านตั้ง (0 = ฟรี)
 * [RULE] วิธีที่ร้านไม่เปิดให้บริการ แสดงเป็นสีเทาและเลือกไม่ได้
 * @param {object} props
 * @param {object} props.ship { courier?, dropoff? } ตัวเลือกค่าส่งของร้านที่เลือก
 * @param {'courier'|'dropoff'} props.method วิธีที่ใช้จริง
 */
export function DeliveryOptions({ ship, method, setDeliv, place, prov, plan }) {
  return (
    <div className="opt"><h2>วิธีรับสินค้า <span>ส่งถึง {place.district_name ? `${place.district_name} ` : ''}{prov}</span></h2>
      <div className="dlv" role="radiogroup" aria-label="วิธีรับสินค้า">
        <label className={`dlv-opt${method === 'courier' ? ' is-on' : ''}${ship.courier ? '' : ' is-off'}`}>
          <input type="radio" name="dlv" value="courier" checked={method === 'courier'} disabled={!ship.courier} onChange={() => setDeliv('courier')} />
          <span className="dlv-main"><b>ส่งผ่านขนส่ง</b>
            <span>{ship.courier ? `${ship.courier.zone_label} • พัสดุ ${ship.courier.kg} กก.` : 'ร้านนี้ไม่ส่งผ่านขนส่ง'}</span>
            {ship.courier?.discount > 0 && <span className="dlv-disc">ร้าน {PLAN_LABEL_TH[plan]} ลดค่าส่ง {Math.round(ship.courier.discount_rate * 100)}% (ปกติ {fmtTHB(ship.courier.base)})</span>}
          </span>
          <b className="dlv-fee mono">{ship.courier ? fmtTHB(ship.courier.fee) : '–'}</b>
        </label>
        <label className={`dlv-opt${method === 'dropoff' ? ' is-on' : ''}${ship.dropoff ? '' : ' is-off'}`}>
          <input type="radio" name="dlv" value="dropoff" checked={method === 'dropoff'} disabled={!ship.dropoff} onChange={() => setDeliv('dropoff')} />
          <span className="dlv-main"><b>นัดรับกับร้าน (Drop-off)</b>
            <span>{ship.dropoff ? (ship.dropoff.instructions || 'ร้านจะแจ้งจุดนัดรับหลังพิมพ์เสร็จ') : 'ร้านนี้ไม่มีบริการนัดรับ'}</span>
          </span>
          <b className="dlv-fee mono">{ship.dropoff ? (ship.dropoff.fee ? fmtTHB(ship.dropoff.fee) : 'ฟรี') : '–'}</b>
        </label>
      </div>
    </div>
  );
}
