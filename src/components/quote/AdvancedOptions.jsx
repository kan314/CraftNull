/**
 * @file src/components/quote/AdvancedOptions.jsx
 * @description ปุ่มพับ "ปรับแต่งเพิ่มเติม" ในหน้า /quote: ตั้งค่า Slicer, เครื่องมือ 3 มิติ, ไฟล์บนฐาน, เลือกร้านเอง, โค้ดส่วนลด, วิธีรับสินค้า
 * @access Public
 * @dependencies AdvancedPrintSettings, PlatePartsPanel, ShopCards (MatchCard), PromoDelivery
 */
import { useState } from 'react';
import AdvancedPrintSettings from './AdvancedPrintSettings.jsx';
import PlatePartsPanel from './PlatePartsPanel.jsx';
import { MatchCard } from './ShopCards.jsx';
import { DeliveryOptions, PromoCodeBox } from './PromoDelivery.jsx';

/**
 * @param {object} props
 * @param {object} props.view { tool, setTool, coinOn, setCoinOn } เครื่องมือบนจอ 3 มิติ (ใช้ร่วมกับ ViewerToolbar)
 * @param {boolean} props.locked ร้านถูกล็อก (/shop/..., lockShopId) → ไม่มีปุ่มเปลี่ยนร้าน
 * @param {() => void} props.onShops เปิดลิ้นชักเลือกร้าน
 */
export default function AdvancedOptions({ S, set, quote, isFdm, plate, selPart, dims, view, locked, availCount, onShops, promoState, setDeliv, place, prov }) {
  const [isAdvancedOpen, setAdvancedOpen] = useState(false);
  const { shop, ok, match, noShopMat } = quote;
  const has = plate.parts.length > 0;
  // [PROCESS] เปิดเครื่องมือบนจอ 3 มิติ แล้วเลื่อนไปให้เห็น (มือถือ: จออยู่ด้านบนของหน้า)
  const show = fn => () => { fn(); document.querySelector('.pg-quote .viewer')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  return (
    <section className="ex-adv">
      <button type="button" className="ex-adv-btn" aria-expanded={isAdvancedOpen} aria-controls="ex-adv-in" onClick={() => setAdvancedOpen(o => !o)}>
        <span aria-hidden="true">⚙️</span>
        <span>ปรับแต่งเพิ่มเติม <small>(ขนาดหัวฉีด, Infill ละเอียด, สลักข้อความ 3D, เลือกร้านเอง)</small></span>
        <span aria-hidden="true">{isAdvancedOpen ? '▴' : '▾'}</span>
      </button>
      {isAdvancedOpen && <div className="ex-adv-in" id="ex-adv-in">
        {isFdm && <AdvancedPrintSettings S={S} set={set} haveNz={quote.haveNz} lh={quote.lh} shopName={shop.shop_name} />}

        {has && <div className="opt"><h2>ข้อความและขนาด 3D</h2>
          <div className="ex-tools">
            <button type="button" className="btn btn-secondary btn-sm" aria-pressed={view.tool === 'text'} onClick={show(() => view.setTool('text'))}>สลักข้อความบนชิ้นงาน</button>
            <button type="button" className="btn btn-secondary btn-sm" aria-pressed={view.coinOn} onClick={show(() => view.setCoinOn(v => !v))}>{view.coinOn ? 'เอาเหรียญออก' : 'เทียบกับเหรียญ 10 บาท'}</button>
          </div></div>}
        {has && <PlatePartsPanel plate={plate} selPart={selPart} printer={shop.printer} dims={dims} />}

        {/* [RULE] มาจากหน้าร้าน / ผลงานที่ล็อกร้าน → เห็นแค่การ์ดร้านนั้น ไม่ชวนไปร้านอื่น */}
        {locked ? match && <div className="opt"><h2>ร้านที่พิมพ์งานนี้</h2><MatchCard m={match} /></div>
          : availCount > 0 && <div className="opt"><h2>ร้านพิมพ์</h2>
            <button type="button" className="btn btn-secondary btn-block" onClick={onShops}>เปลี่ยนร้านพิมพ์เอง ({availCount} ร้าน)</button></div>}
        {ok && !noShopMat && <PromoCodeBox promoState={promoState} disc={quote.disc} />}
        {ok && <DeliveryOptions ship={quote.ship} method={quote.method} setDeliv={setDeliv} place={place} prov={prov} plan={shop.saas_plan} />}
      </div>}
    </section>
  );
}
