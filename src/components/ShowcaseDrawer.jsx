/**
 * @file src/components/ShowcaseDrawer.jsx
 * @description ลิ้นชักรายละเอียดผลงาน
 * @access Public
 * @dependencies src/data/catalog.js, src/lib/showcase.js, src/components/ModelMini.jsx, src/components/ArtSVG.jsx, src/components/Icons.jsx,
 *               src/components/ShopBits.jsx
 *
 * ในหน้า /explore กดการ์ดผลงาน → ลิ้นชักเลื่อนออกมาจากขวา (บนมือถือเลื่อนขึ้นจากล่าง)
 * แสดงรูปใหญ่ (หรือโมเดล 3 มิติหมุนดูได้ ถ้าร้านแนบไฟล์ไว้ — ไม่มีปุ่มดาวน์โหลดไฟล์ต้นฉบับ) สเปกการพิมพ์ ร้านที่พิมพ์
 * และปุ่ม "สั่งพิมพ์ชิ้นงานนี้ (ประเมินราคา)" → /quote?portfolioId=&lockShopId= (ล็อกร้านต้นทาง ดู Quote.jsx)
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MATERIAL_NOTE, provinceText, shopOf } from '../data/catalog.js';
import { orderLink, useShowcase } from '../lib/showcase.js';
import ModelMini from './ModelMini.jsx';
import ArtSVG from './ArtSVG.jsx';
import { PinIcon } from './Icons.jsx';
import { ShopLogo } from './ShopBits.jsx';
import { ClientCard } from './ClientCard.jsx';   // ลูกค้า/บริษัทผู้สั่งผลิต หรือคู่ Collab

const tierLabel = t => (t === 'pro' ? 'Verified Pro' : 'Amateur (AI QC)');

/* Side drawer (bottom sheet on phones) for one showcase piece: big picture, print spec,
   and the order button, without leaving the gallery. */
export default function ShowcaseDrawer({ item, onClose, onPick }) {
  const ref = useRef(null);
  const bodyRef = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (item && !d.open) d.showModal();
    if (!item && d.open) d.close();
    if (item) bodyRef.current?.scrollTo(0, 0);
  }, [item]);

  const s = item && shopOf(item);
  const { items: SHOWCASE } = useShowcase();
  const prov = s && provinceText(s);
  const similar = item ? SHOWCASE.filter(i => i.category === item.category && i.showcase_id !== item.showcase_id).slice(0, 4) : [];
  const order = item && orderLink(item);
  const [view, setView] = useState('3d');   // ผลงานที่มีไฟล์ 3 มิติ: เปิดมาเป็นโมเดลหมุนดูได้ก่อน
  useEffect(() => setView('3d'), [item]);
  const show3d = item?.has_mesh && view === '3d';

  return (
    <dialog ref={ref} className="drawer" aria-labelledby="dwTitle" onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      {item && (
        <div className="dw">
          <div className="dw-scroll" ref={bodyRef}>
            {show3d ? <ModelMini key={item.showcase_id} meshId={item.showcase_id} color={item.color} height={360} label={`โมเดล 3 มิติของ ${item.title} หมุนดูได้`} />
              : <div className="dw-art" style={{ background: item.bg }}><ArtSVG item={item} /></div>}
            {item.has_mesh && (
              <div className="dw-view" role="group" aria-label="มุมมอง">
                <button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>โมเดล 3 มิติ</button>
                <button type="button" aria-pressed={view === 'photo'} onClick={() => setView('photo')}>รูปถ่าย</button>
                <span>ดูได้รอบทิศทาง ไฟล์ต้นฉบับเป็นลิขสิทธิ์ของร้าน ไม่เปิดให้ดาวน์โหลด</span>
              </div>
            )}
            <div className="dw-body">
              <p className="dw-cat">{item.category}</p>
              <h2 id="dwTitle">{item.title}</h2>

              <Link className="dw-shop" to={`/shop/${s.shop_code}`}>
                <ShopLogo shop={s} size={40} />
                <span><b>{s.shop_name}</b><small><span className={`dw-tier tier-${s.quality_tier}`}>{tierLabel(s.quality_tier)}</span>{prov && <><PinIcon /> {prov}</>}</small></span>
                <span className="dw-go">ดูโปรไฟล์ร้าน</span>
              </Link>
              <ClientCard item={item} />

              <dl className="dw-spec">
                <div><dt>วัสดุ</dt><dd className="mono">{item.material_used}</dd></div>
                <div><dt>ความละเอียดชั้น</dt><dd className="mono">{item.layer_height_mm} mm</dd></div>
                <div><dt>เครื่องพิมพ์</dt><dd>{item.material_used === 'Resin' ? 'เครื่องเรซิ่น MSLA' : s.printer.model}</dd></div>
                {item.client && <div><dt>ลูกค้าสั่ง</dt><dd><span className="mono">{item.client.qty}</span> ชิ้น</dd></div>}
              </dl>
              <p className="dw-note">{MATERIAL_NOTE[item.material_used]}</p>
              {item.client && <p className="dw-client">งานของ <b>{item.client.name}</b> {item.client.type} เดือน{item.client.date}</p>}

              {similar.length > 0 && (
                <section className="dw-sim">
                  <h3>งานในหมวดเดียวกัน</h3>
                  <div>
                    {similar.map(i => (
                      <button key={i.showcase_id} type="button" onClick={() => onPick(i)} aria-label={i.title}>
                        <ArtSVG item={i} />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
          <div className="dw-foot">
            <Link className="btn btn-primary btn-lg" to={order}>สั่งพิมพ์ชิ้นงานนี้ (ประเมินราคา)</Link>
            <span>{item.has_model && !item.allow_external_print ? `ไฟล์ของร้าน ${s.shop_name} สั่งพิมพ์ได้กับร้านนี้โดยตรง` : s.accepting ? `ประเมินราคากับ ${s.shop_name} ด้วยวัสดุและความละเอียดเดียวกัน` : 'ร้านนี้ปิดรับงานชั่วคราว ระบบจะเลือกร้านอื่นที่พิมพ์ได้ให้'}</span>
          </div>
          <button className="dw-close" type="button" autoFocus aria-label="ปิด" onClick={onClose}>×</button>
        </div>
      )}
    </dialog>
  );
}
// ลิ้นชักด้านขวาสำหรับหน้าค้นหา ใช้แสดงรายละเอียดผลงานโดยไม่ต้องเปลี่ยนหน้า
