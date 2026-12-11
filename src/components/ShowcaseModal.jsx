/**
 * @file src/components/ShowcaseModal.jsx
 * @description ป๊อปอัปผลงาน (ใช้ในหน้าร้าน)
 * @access Public
 * @dependencies src/lib/showcase.js, src/components/ModelMini.jsx, src/data/catalog.js, src/components/ArtSVG.jsx, src/components/Chrome.jsx,
 *               src/components/Icons.jsx, src/components/ShopBits.jsx, src/components/ProductBits.jsx
 *
 * บอกว่าใครพิมพ์ ใครจ้าง สเปกเป็นอย่างไร และปุ่มไปประเมินราคาไฟล์ของเราเองกับร้านนี้
 */

import { Link } from 'react-router-dom';
import { orderLink } from '../lib/showcase.js';
import ModelMini from './ModelMini.jsx';
import { MATERIAL_NOTE, provinceText, shopOf } from '../data/catalog.js';
import ArtSVG from './ArtSVG.jsx';
import { Modal } from './Chrome.jsx';
import { CubeIcon, PinIcon } from './Icons.jsx';
import { ShopLogo, TierBadge } from './ShopBits.jsx';
import { ClientCard } from './ClientCard.jsx';
import { CollabCard } from './CollabBits.jsx';   // ผลงานความร่วมมือกับลูกค้า (server/collab.js)

/* Popup for one showcase piece: who printed it, who hired them, the spec, and a jump to the 3D quote. */
import { HeartButton } from './ProductBits.jsx';
export default function ShowcaseModal({ item, onClose, onSameCategory }) {
  const s = item && shopOf(item);
  const loc = s && provinceText(s);
  return (
    <Modal open={!!item} onClose={onClose} labelledBy="mTitle">
      {item && (
        <div className="modal-grid">
          <div className="modal-art">{item.has_mesh ? <ModelMini key={item.showcase_id} meshId={item.showcase_id} color={item.color} height={420} label={`โมเดล 3 มิติของ ${item.title} หมุนดูได้`} /> : <ArtSVG item={item} />}</div>
          <div className="modal-body">
            <Link className="m-shop" to={`/shop/${s.shop_code}`}>
              <ShopLogo shop={s} size={40} />
              <span className="m-shop-t"><span className="nm">{s.shop_name}</span><span className="sub"><TierBadge tier={s.quality_tier} />{loc && <><PinIcon /> {loc}</>}</span></span>
              <span className="go">ดูโปรไฟล์ร้าน ›</span>
            </Link>
            {item.collab ? <CollabCard item={item} shop={s} /> : <ClientCard item={item} />}
            <div className="m-title"><h2 id="mTitle" style={{ fontSize: 24 }}>{item.title}</h2>
              <HeartButton className="m-heart" entry={{ kind: 'work', id: item.showcase_id, shop_code: s.shop_code, title: item.title, image: item.image_url || null }} /></div>
            {item.client && (
              <div className="m-client">
                <span className="lbl">ลูกค้าที่จ้างงานนี้</span>
                <b>{item.client.name}</b>
                <span>{item.client.type} · สั่ง {item.client.qty} ชิ้น · {item.client.date}</span>
              </div>
            )}
            <dl className="spec-list">
              <dt>หมวดหมู่</dt><dd>{item.category}</dd>
              <dt>วัสดุ</dt><dd>{item.material_used}</dd>
              <dt>ความละเอียดชั้น</dt><dd className="mono">{item.layer_height_mm} mm</dd>
              <dt>เครื่องพิมพ์</dt><dd>{s.printer.model}</dd>
            </dl>
            <p className="muted" style={{ fontSize: 14.5 }}>{MATERIAL_NOTE[item.material_used]}</p>
            <div style={{ marginTop: 'auto', display: 'grid', gap: 8 }}>
              <Link className="btn btn-primary btn-lg" to={orderLink(item)}><CubeIcon /> สั่งพิมพ์ชิ้นงานนี้ (ประเมินราคา)</Link>
              <span className="m-hint">{item.has_model && !item.allow_external_print ? `ไฟล์ 3 มิติเป็นลิขสิทธิ์ของร้าน ${s.shop_name} สั่งพิมพ์กับร้านนี้โดยตรง` : s.accepting ? 'เปิดชิ้นงานนี้ในหน้าประเมินราคา ด้วยวัสดุและความละเอียดเดียวกับที่ร้านพิมพ์' : 'ร้านนี้ปิดรับงานชั่วคราว ระบบจะเลือกร้านอื่นที่พิมพ์ได้ให้'}</span>
              {!s.accepting && onSameCategory && <button className="btn btn-secondary" onClick={() => onSameCategory(item.category)}>ดูผลงานอื่นในหมวด{item.category}</button>}
            </div>
          </div>
        </div>
      )}
      <button className="modal-close" autoFocus aria-label="ปิด" onClick={onClose}>×</button>
    </Modal>
  );
}
// หน้าต่างป๊อปอัปแสดงผลงานร้านในรูปแบบ Modal พร้อมตัวเลือกดูชิ้นงานอื่น
