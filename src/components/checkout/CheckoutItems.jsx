/**
 * @file src/components/checkout/CheckoutItems.jsx
 * @description กล่อง "รายการที่จะพิมพ์ / สินค้า" ในหน้าชำระเงิน: รายการจากตะกร้าหรือสเปกงานพิมพ์ และสถานะการแนบไฟล์ 3 มิติให้ร้าน
 * @access Private (User — ต้องล็อกอิน, เจ้าของคำสั่งซื้อ)
 * @dependencies src/components/ShopBits.jsx, src/data/catalog.js, src/lib/cart.js
 */
import { Link } from 'react-router-dom';
import { TierBadge } from '../ShopBits.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { lineSummary } from '../../lib/cart.js';

export default function CheckoutItems({ cart, o, shop, files, up, upBusy, uploadFiles }) {
  return (
    <section className="card blk">
      <h2>{cart ? `สินค้า ${o.items.length} รายการ` : 'รายการที่จะพิมพ์'}</h2>
      {cart ? (
        <>
          <p className="muted" style={{ fontSize: 14, margin: '0 0 8px' }}>ร้าน <Link to={`/shop/${shop.shop_code}`}>{shop.shop_name || shop.shop_code}</Link> <TierBadge tier={shop.quality_tier} /></p>
          <ul className="co-items">
            {o.items.map(i => (
              <li key={i.key}>
                <div className="thumb">{i.image ? <img loading="lazy" decoding="async" src={i.image} alt="" /> : <i style={{ backgroundColor: i.colors?.base?.hex || '#94A3B8' }} />}</div>
                <div><strong>{i.title}</strong>{lineSummary(i) && <div className="muted" style={{ fontSize: 13.5 }}>{lineSummary(i)}</div>}
                  <div className="muted mono" style={{ fontSize: 13 }}>{fmtTHB(i.unit_price)} × {i.qty}</div></div>
                <b className="mono">{fmtTHB(i.unit_price * i.qty)}</b>
              </li>
            ))}
          </ul>
          <p className="muted" style={{ fontSize: 13 }}>ราคาและสต็อกยืนยันอีกครั้งตอนกดสร้างรายการชำระเงิน{o.items.some(i => i.cz) ? ' • ระบบสร้างไฟล์ 3 มิติจากข้อความ/รูปที่คุณออกแบบ แนบให้ร้านอัตโนมัติ' : ''}</p>
        </>
      ) : <>
      <div className="item">
        <div className="thumb"><i style={{ backgroundColor: o.color_hex }} /></div>
        <div><strong>{o.file}</strong><div className="muted" style={{ fontSize: 14 }}>ร้าน <span className="mono">{shop.shop_code}</span> <TierBadge tier={shop.quality_tier} /></div></div>
      </div>
      <dl className="kv">
        <dt>วัสดุ</dt><dd>{o.material} {o.color}</dd>
        <dt>ความละเอียด</dt><dd>{o.quality}</dd>
        <dt>ความแข็งแรง</dt><dd>{o.strength}</dd>
        <dt>ขนาด</dt><dd className="mono">{o.dims}</dd>
        <dt>จำนวน</dt><dd>{o.qty} ชิ้น</dd>
        <dt>น้ำหนักรวม</dt><dd className="mono">{o.grams} g</dd>
        <dt>เวลาพิมพ์</dt><dd>{o.time}</dd>
      </dl>
      </>}
      {files.length > 0 && (
        <div className={`co-files${up?.failed.length ? ' is-err' : ''}`}>
          {!up ? <>ไฟล์ 3 มิติต้นฉบับ {files.length} ไฟล์จะแนบไปกับคำสั่งซื้อ ร้านที่รับงานดาวน์โหลดไปสไลซ์ได้หลังคุณชำระเงินแล้วเท่านั้น</>
            : !up.failed.length ? <>แนบไฟล์ 3 มิติให้ร้านแล้ว {up.done} ไฟล์ (ไม่มีลิงก์สาธารณะ เฉพาะร้านที่รับงานดาวน์โหลดได้)</>
            : <>แนบไฟล์ได้ {up.done} จาก {up.total} ไฟล์ — {up.failed.join(', ')}
                <button type="button" className="btn btn-secondary btn-sm" disabled={upBusy} onClick={() => uploadFiles(o.code)}>{upBusy ? 'กำลังอัปโหลด…' : 'ลองอัปโหลดอีกครั้ง'}</button></>}
        </div>
      )}
      {!o.code && o.cart_files?.length > 0 && (
        <div className="co-files">ไฟล์ 3 มิติ {o.cart_files.length} ไฟล์ที่เก็บไว้ในบัญชีของคุณ (จากตะกร้า) จะแนบไปกับคำสั่งซื้อ ร้านที่รับงานดาวน์โหลดไปสไลซ์ได้หลังคุณชำระเงินแล้วเท่านั้น</div>
      )}
    </section>
  );
}
