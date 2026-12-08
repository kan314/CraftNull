/**
 * @file src/components/quote/ShopBar.jsx
 * @description แถบ "ผู้ผลิต" เหนือปุ่มสั่งพิมพ์ในหน้า /quote
 *              - SourceBar: ผลงานมีลิขสิทธิ์ → ล็อกร้านเจ้าของแบบ + ขออนุญาตให้ร้านอื่นพิมพ์ / สลับไปร้านที่ได้รับอนุญาต
 *              - ShopBar: ร้านที่ระบบแนะนำ/ลูกค้าเลือก + ปุ่ม "ดูร้านอื่นทั้งหมด"
 * @access Public (ขออนุญาตต้องล็อกอิน — ทำใน TransferModal)
 * @dependencies print_transfer_requests (ผ่าน useTransferRequests / server/transfers.js)
 */
import { QueueBadge } from '../QueueBits.jsx';
import { ShopLogo } from '../ShopBits.jsx';
import { EMPTY_QUEUE } from '../../lib/queues.js';

const tier = s => (s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur');

/**
 * [RULE] Single-Shop Lock: ผลงานมีไฟล์ 3 มิติ + ร้านยังไม่อนุญาตให้ร้านอื่นพิมพ์ = สั่งได้เฉพาะร้านเจ้าของแบบ
 *        ลูกค้าขออนุญาตได้ → ร้านต้นทางอนุมัติแล้วถึงสลับไปร้านปลายทางนั้นได้ (POST /api/orders ตรวจสิทธิ์ซ้ำ)
 * @param {object} props
 * @param {boolean} props.isSrc กำลังสั่งกับร้านเจ้าของแบบอยู่
 * @param {Array} props.xfers คำขออนุญาตของลูกค้าสำหรับผลงานนี้
 * @param {() => void} props.onAsk เปิดหน้าต่างขออนุญาต
 * @param {(code:string|null) => void} props.onUse สลับร้าน (null = กลับร้านเจ้าของแบบ)
 */
export function SourceBar({ shop, queue, isSrc, xfers, srcName, onAsk, onUse }) {
  const pending = xfers.find(r => r.status === 'PENDING');
  const approved = xfers.filter(r => r.status === 'APPROVED');
  const lastRejected = !pending && !approved.length && xfers.find(r => r.status === 'REJECTED');
  return (
    <div className="shop-bar src-bar">
      <div className="sb-row">
        <span className="sb-lbl">{isSrc ? 'ผู้ผลิตเจ้าของแบบ:' : 'ผู้ผลิตที่ได้รับอนุญาต:'}</span>
        <ShopLogo shop={shop} size={18} />
        <span className="sb-name">{shop.shop_name}{shop.province ? ` (${shop.province})` : ''}</span>
        <span className="sb-tier">• {tier(shop)}</span>
      </div>
      <div className="sb-q"><QueueBadge queue={queue} /></div>
      {!isSrc ? <button type="button" className="sb-req" onClick={() => onUse(null)}>กลับไปสั่งกับร้านเจ้าของแบบ ({srcName})</button>
        : approved.length ? approved.map(r => (
          <button key={r.id} type="button" className="sb-ok" onClick={() => onUse(r.target.shop_code)}>✓ ร้าน {srcName} อนุมัติแล้ว: สลับไปสั่งกับ {r.target.shop_name}{r.target.province ? ` (${r.target.province})` : ''} ›</button>))
        : pending ? <span className="sb-wait">ส่งคำขอแล้ว รอร้าน {srcName} ตอบ (ขอให้ {pending.target.shop_name} พิมพ์แทน)</span>
        : <>
          {lastRejected && <span className="sb-wait">ร้าน {srcName} ปฏิเสธคำขอให้ {lastRejected.target.shop_name} พิมพ์แทน</span>}
          <button type="button" className="sb-req" onClick={onAsk}>ต้องการสั่งพิมพ์กับร้านอื่น? กดขออนุญาตร้านต้นทาง</button>
        </>}
    </div>
  );
}

/**
 * แถบร้านในกล่องสรุปราคา
 * [RULE] ซ่อนปุ่ม "ดูร้านอื่น" เมื่อเข้ามาจากหน้าร้าน / ลิงก์ White-Label (locked) — ไม่ชวนลูกค้าไปร้านคู่แข่ง
 */
export default function ShopBar({ ipLock, shop, byShop, isSrc, xfers, srcName, onAsk, onUse, noShops, match, model, locked, avail, recM, onMore }) {
  if (ipLock) return <SourceBar shop={shop} queue={byShop[shop.shop_code] || EMPTY_QUEUE} isSrc={isSrc} xfers={xfers} srcName={srcName} onAsk={onAsk} onUse={onUse} />;
  if (noShops) return <div className="shop-bar is-empty">ยังไม่มีร้านค้าเปิดให้บริการในขณะนี้</div>;
  if (!(match || (model && !locked && avail.length > 0))) return null;
  return (
    <div className="shop-bar">
      {match ? <>
        <span className="sb-lbl">ผู้ผลิตที่{locked || match !== recM ? 'เลือก' : 'แนะนำ'}:</span>
        <ShopLogo shop={match.s} size={18} />
        <span className="sb-name">{match.s.shop_name}{match.s.province ? ` (${match.s.province})` : ''}</span>
        <span className="sb-tier">• {tier(match.s)}</span>
      </> : <span className="sb-lbl">ยังไม่มีร้านที่พิมพ์สเปกนี้ได้</span>}
      {!locked && (avail.length > 1
        ? <button type="button" className="sb-more" onClick={onMore}>ดูร้านอื่นทั้งหมด ({avail.length} ร้าน) ›</button>
        : match && <span className="sb-one">มีผู้ให้บริการที่รองรับสเปกนี้ 1 ร้านในระบบ</span>)}
    </div>
  );
}
