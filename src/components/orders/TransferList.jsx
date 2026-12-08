/**
 * @file src/components/orders/TransferList.jsx
 * @description รายการคำขอให้ร้านอื่นพิมพ์ผลงาน (ขออนุญาตร้านเจ้าของแบบ) พร้อมผลการตัดสิน
 * @access Private (User — ลูกค้าผู้ส่งคำขอ)
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */
import { Link } from 'react-router-dom';

/* คำขอให้ร้านอื่นพิมพ์ผลงาน (ขออนุญาตร้านเจ้าของแบบ) — ผลการตัดสินแจ้งที่นี่และในหน้า /quote */
const XF = { PENDING: ['badge-warn', 'รอร้านเจ้าของแบบตอบ'], APPROVED: ['badge-ok', 'อนุมัติแล้ว สั่งพิมพ์ได้'], REJECTED: ['badge', 'ร้านเจ้าของแบบปฏิเสธ'] };
export function TransferList({ list }) {
  if (!list.length) return null;
  return (
    <section className="card mo-xfer" aria-label="คำขอสั่งพิมพ์กับร้านอื่น">
      <h2>คำขอสั่งพิมพ์ผลงานกับร้านอื่น</h2>
      {list.map(r => (
        <div key={r.id} className={`mo-xf${r.status === 'APPROVED' && !r.seen ? ' is-new' : ''}`}>
          <div><b>{r.title}</b> <span className="muted">ของร้าน {r.source.shop_name} → ให้ {r.target.shop_name} พิมพ์แทน</span></div>
          <span className={`badge ${XF[r.status][0]}`}>{XF[r.status][1]}</span>
          {r.status === 'APPROVED' && <Link className="btn btn-primary btn-sm" to={`/quote?portfolioId=${r.showcase_id}&lockShopId=${encodeURIComponent(r.source.shop_code)}`}>ไปสั่งพิมพ์กับ {r.target.shop_name}</Link>}
        </div>
      ))}
    </section>
  );
}
