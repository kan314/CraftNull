/**
 * @file src/components/explore/ExploreCards.jsx
 * @description การ์ดในฟีด /explore 2 แบบ: WorkCard (ผลงานที่ร้านเคยพิมพ์ → เปิดลิ้นชักรายละเอียด)
 *              และ ProductCard (สินค้าพร้อมขาย → ไปหน้าสินค้าของร้าน)
 * @access Public
 * @dependencies src/components/ArtSVG.jsx, src/components/Motion.jsx (Tilt), src/lib/showcase.js (orderLink)
 */
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Tilt } from '../Motion.jsx';
import ArtSVG from '../ArtSVG.jsx';
import { fmtTHB, provinceText, shopOf } from '../../data/catalog.js';
import { orderLink } from '../../lib/showcase.js';
import { CollabAvatar } from '../CollabBits.jsx';
import { ClientLogo } from '../ClientCard.jsx';   // ลูกค้า/บริษัทผู้สั่งผลิต (server/clients.js)

/** เส้นโค้งการเคลื่อนไหวเดียวกันทั้งหน้า (ออกเร็ว เข้านุ่ม) */
export const EASE = [0.16, 1, 0.3, 1];
const tierLabel = t => (t === 'pro' ? 'Verified Pro' : 'Amateur (AI QC)');
const VIEW = { once: true, margin: '-40px' };
/** [RULE] ผลงาน Collab (ลูกค้าอนุญาตให้ร้านโชว์ — server/collab.js): ป้ายเหลืองอำพัน [โลโก้] Collab กับ … เหนือชื่องานตอนชี้เมาส์ (src/components/CollabBits.jsx) */

/** ลิงก์หน้าสินค้าของร้าน /shop/:code/products/:id (แชร์ต่อได้) */
export const productPath = it => `/shop/${encodeURIComponent(it.shop_code)}/products/${it.product_id}`;
/** [RULE] สินค้ามีหลายตัวเลือกราคา → "เริ่มต้น ฿x" / ราคาเดียว → แสดงราคาตรง ๆ */
export const priceTag = it => (it.price_max > it.price_min ? `เริ่มต้น ${fmtTHB(it.price_min)}` : fmtTHB(it.price_min));

/**
 * การ์ดผลงาน (showcase_items)
 * @param {object} props
 * @param {object} props.item ผลงาน
 * @param {number} props.index ลำดับในฟีด (ใช้หน่วงจังหวะโผล่ ทีละคอลัมน์)
 * @param {(item:object) => void} props.onOpen เปิดลิ้นชักรายละเอียด
 */
export function WorkCard({ item, index, onOpen }) {
  const reduce = useReducedMotion();
  const s = shopOf(item), prov = provinceText(s);
  const order = orderLink(item), client = item.client_profile;
  const d = (index % 4) * 0.08;
  return (
    <motion.article className="xc" data-key={item.key} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={VIEW}
      transition={{ duration: 0.6, ease: EASE, delay: d }}>
      <Tilt className="xc-tilt" depth={5}>
        <div className="xc-media">
          <button className="xc-hit" type="button" onClick={() => onOpen(item)} aria-label={`ดูรายละเอียด ${item.title}`}>
            <ArtSVG item={item} />
          </button>
          {item.has_model && <span className="badge-3d" title="มีโมเดล 3 มิติให้หมุนดู">3D</span>}
          {client && <span className="xc-client"><ClientLogo client={client} size={18} /><span>ผลิตให้: {client.name}</span></span>}
          <i className="xc-sheen" aria-hidden="true" />
          <div className="xc-ov">
            <div className="xc-tags">
              <span className="xc-tag mono">{item.material_used} • {item.layer_height_mm}mm</span>
              <span className={`xc-tag tier-${s.quality_tier}`}>{tierLabel(s.quality_tier)}</span>
            </div>
            <div className="xc-foot">
              <div className="xc-name">
                {item.collab && <span className="xc-collab"><CollabAvatar item={item} />Collab กับ {item.collab}</span>}
                <strong>{item.title}</strong>
                <span className="xc-where">{s.shop_name}{prov && ` • ${prov}`}{client && ` • ผลิตให้ ${client.name}`}</span>
              </div>
              <div className="xc-act">
                <Link className="btn btn-primary btn-sm" to={order}>สั่งพิมพ์ชิ้นงานนี้ (ประเมินราคา)</Link>
                <Link className="btn btn-sm xc-ghost" to={`/shop/${s.shop_code}`}>ดูโปรไฟล์ร้าน</Link>
              </div>
            </div>
          </div>
        </div>
      </Tilt>
      <h3 className="xc-title">{item.title}</h3>
      <p className="xc-sub">{item.material_used} <span aria-hidden="true">·</span> {s.shop_name}{item.collab && <> <span aria-hidden="true">·</span> Collab กับ {item.collab}</>}</p>
    </motion.article>
  );
}

/**
 * การ์ดสินค้าพร้อมขาย (shop_products): ราคามุมซ้ายบน ป้าย "สลักชื่อ/ปรับแต่งได้" มุมขวาบน
 * กดการ์ด หรือปุ่มหลัก → หน้าสินค้าของร้านนั้น
 * @param {object} props
 * @param {(url:string) => void} props.onGo นำทางไปหน้าสินค้า
 */
export function ProductCard({ item, index, onGo }) {
  const reduce = useReducedMotion();
  const s = shopOf(item), prov = provinceText(s);
  const url = productPath(item);
  // สินค้าบางชิ้นไม่มีความสูงชั้น (เช่น ไม่ได้ระบุ) → แสดงแค่วัสดุ
  const spec = item.layer_height_mm ? `${item.material_used} • ${item.layer_height_mm}mm` : item.material_used;
  return (
    <motion.article className="xc xc-prod" data-key={item.key} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={VIEW}
      transition={{ duration: 0.6, ease: EASE, delay: (index % 4) * 0.08 }}>
      <Tilt className="xc-tilt" depth={5}>
        <div className="xc-media">
          <button className="xc-hit xc-go" type="button" onClick={() => onGo(url)} aria-label={`ดูสินค้า ${item.title} ราคา ${priceTag(item)}`}>
            <ArtSVG item={item} />
          </button>
          <span className="xc-price mono">{priceTag(item)}</span>
          {item.customizable ? <span className="xc-custom">สลักชื่อ/ปรับแต่งได้</span>
            : item.has_model && <span className="badge-3d" title="มีโมเดล 3 มิติให้หมุนดู">3D</span>}
          <i className="xc-sheen" aria-hidden="true" />
          <div className="xc-ov">
            <div className="xc-tags">
              <span className="xc-tag mono">{spec}</span>
              <span className={`xc-tag tier-${s.quality_tier}`}>{s.quality_tier === 'pro' ? 'Verified Pro' : 'Amateur'}</span>
            </div>
            <div className="xc-foot">
              <div className="xc-name">
                <strong>{item.title}</strong>
                <span className="xc-where">{s.shop_name}{prov && ` • ${prov}`}</span>
              </div>
              <div className="xc-act">
                <Link className="btn btn-primary btn-sm" to={url}>{item.customizable ? 'ปรับแต่ง & สั่งซื้อ' : 'ดูรายละเอียด & สั่งซื้อ'}</Link>
                <Link className="btn btn-sm xc-ghost" to={`/shop/${s.shop_code}`}>ดูหน้าร้าน</Link>
              </div>
            </div>
          </div>
        </div>
      </Tilt>
      <h3 className="xc-title">{item.title}</h3>
      <p className="xc-sub"><span className="mono">{priceTag(item)}</span> <span aria-hidden="true">·</span> {s.shop_name}</p>
    </motion.article>
  );
}
