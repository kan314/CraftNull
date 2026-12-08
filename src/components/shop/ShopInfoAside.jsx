/**
 * @file src/components/shop/ShopInfoAside.jsx
 * @description แผงข้อมูลด้านขวาของหน้าร้าน: คิวงานตอนนี้, เครื่องพิมพ์, วัสดุ/สีในสต็อก, ลูกค้าที่เคยจ้าง,
 *              สถิติความน่าเชื่อถือ และการจัดส่ง — แต่ละส่วนซ่อนได้ตามสวิตช์ที่ร้านตั้ง (visibility)
 * @access Public
 * @dependencies src/lib/pricing.js (machinesOf, machineCan — สเปกจาก printer_catalog), src/components/QueueBits.jsx
 *               (คิวงานจาก GET /api/queues แบบปกปิดชื่อลูกค้า), สถิติจาก shops.* (คำนวณโดย refresh_shop_stats)
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { QueueBadge, QueueTable } from '../QueueBits.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { machineCan, machinesOf } from '../../lib/pricing.js';

/** เครื่องรุ่นเดียวกัน ขนาดฐานเท่ากัน → รวมเป็นแถวเดียว "×n" */
export function groupMachines(machines) {
  return Object.values(machines.reduce((g, m) => {
    const k = `${m.catalog_id ?? m.model}|${m.x}|${m.y}|${m.z}`;
    (g[k] ||= { m, n: 0 }).n++;
    return g;
  }, {}));
}

/**
 * @param {object} props
 * @param {object} props.shop ร้าน
 * @param {object} props.vis สวิตช์การแสดงผล { show_queue, show_location, show_materials, show_stats }
 * @param {object} props.queue คิวงานของร้าน
 * @param {React.ReactNode} props.locBtn ปุ่มที่ตั้ง (null = ไม่มี/ไม่เปิดเผย)
 * @param {boolean} props.owner ผู้ดูเป็นเจ้าของร้าน
 * @param {Array} props.items ผลงานของร้าน
 * @param {boolean} props.wl อยู่ในโหมดลิงก์ส่วนตัว
 * @param {string} props.sub ซับโดเมนของร้าน
 */
export default function ShopInfoAside({ shop, vis, queue, locBtn, owner, items, wl, sub }) {
  const [qOpen, setQOpen] = useState(false);
  const machines = machinesOf(shop);
  const byType = {};
  shop.materials.forEach(m => (byType[m.material_type] ||= []).push(m));
  return (
    <aside className="card info">
      {vis.show_queue && (
        <div className="sh-queue">
          <h3>คิวงานตอนนี้</h3>
          <QueueBadge queue={queue} />
          <p className="sq-meta">เครื่องพิมพ์ {queue.printers} เครื่อง • งานในคิว {queue.jobs.length} งาน</p>
          <button type="button" className="qt-toggle" aria-expanded={qOpen} onClick={() => setQOpen(o => !o)}>{qOpen ? 'ซ่อนตารางคิวงาน' : 'ดูตารางคิวงานร้านนี้'}</button>
          {qOpen && <QueueTable queue={queue} />}
        </div>
      )}
      <div>
        {/* เครื่องทุกเครื่องของร้าน + สเปกจากฐานข้อมูลกลาง printer_catalog */}
        <h3>เครื่องพิมพ์ <span className="sh-count">{machines.length} เครื่อง</span></h3>
        <ul className="sh-machines">
          {groupMachines(machines).map(({ m, n }) => (
            <li key={m.id ?? m.model}>
              <div className="smn"><b>{m.model}</b>{n > 1 && <span className="mono sm-n">×{n}</span>}
                {(m.technology === 'SLA' || m.is_enclosed !== null) && <span className={`sm-tag${m.is_enclosed && m.technology !== 'SLA' ? ' is-on' : ''}`}>{m.technology === 'SLA' ? 'เรซิน' : m.is_enclosed ? 'ตู้ปิด' : 'ตู้เปิด'}</span>}</div>
              <div className="smd"><span className="mono">{m.x} × {m.y} × {m.z} mm</span>
                {m.hotend_type && <> • {m.hotend_type}{m.max_nozzle_temp_c ? <> <span className="mono">{m.max_nozzle_temp_c}°C</span></> : null}</>}</div>
            </li>
          ))}
        </ul>
        <table className="spec-table"><tbody>
          <tr><td>พื้นที่พิมพ์สูงสุด</td><td className="mono">{shop.printer.x} × {shop.printer.y} × {shop.printer.z} mm</td></tr>
          {/* [RULE] ABS/ASA หดตัวและบิดงอเมื่อเจอลม → รับได้เฉพาะร้านที่มีเครื่องตู้ปิด */}
          <tr><td>ABS / ASA</td><td>{machines.some(m => machineCan(m, 'ABS')) ? 'รับพิมพ์ได้' : 'ไม่รับ (ไม่มีเครื่องตู้ปิด)'}</td></tr>
          {vis.show_location && <tr><td>ที่ตั้ง</td><td>{locBtn || <span className="muted">ร้านเลือกไม่เปิดเผย</span>}</td></tr>}
        </tbody></table>
      </div>
      {vis.show_materials && (
        <div>
          <h3>วัสดุและสีพร้อมพิมพ์</h3>
          {Object.keys(byType).length ? (
            <div className="mat-group">
              {Object.entries(byType).map(([t, ms]) => (
                <div key={t} className="mat-line"><span className="t">{t}</span><span className="dots">
                  {ms.map(m => <span key={m.color_name} className={`dot${m.is_in_stock ? '' : ' out'}`} style={{ background: m.color_hex }} title={m.color_name + (m.is_in_stock ? '' : ' (หมดชั่วคราว)')} />)}
                </span></div>
              ))}
            </div>
          ) : <p className="muted" style={{ fontSize: 13.5 }}>{owner ? 'ยังไม่มีเส้นในสต็อก เพิ่มม้วนได้ที่หลังบ้าน > สต็อกเส้น' : 'ร้านกำลังเติมสต็อกเส้น'}</p>}
        </div>
      )}
      {items.some(i => i.client) && (
        <div>
          <h3>ลูกค้าที่เคยจ้างร้านนี้</h3>
          <ul className="clients">{items.filter(i => i.client).map(i => <li key={i.showcase_id}><b>{i.client.name}</b><span>{i.client.type}</span><span className="w">{i.title}</span></li>)}</ul>
        </div>
      )}
      {vis.show_stats && <>
        {/* [RULE] ข้อมูลไม่พอ แสดง "–" แทนตัวเลข ไม่เดาค่าให้ร้านดูดีหรือแย่เกินจริง */}
        <div className="trust">
          <div><b>{shop.rating_count ? shop.rating_avg.toFixed(1) : '–'}</b>ดาวเฉลี่ย{shop.rating_count ? ` (${shop.rating_count})` : ''}</div>
          <div><b>{shop.stats.onTime == null ? '–' : `${Math.round(shop.stats.onTime)}%`}</b>ส่งตรงเวลา</div>
          <div><b>{shop.stats.done}</b>ออเดอร์สำเร็จ</div>
          <div><b>{shop.stats.defect == null ? '–' : `${shop.stats.defect.toFixed(1)}%`}</b>งานพิมพ์เสีย (90 วัน)</div>
        </div>
        {(shop.stats.onTime == null || shop.stats.defect == null) && <p style={{ fontSize: 12.5, marginTop: -12 }} className="muted">– = ยังไม่มีข้อมูลพอ (ส่งตรงเวลาคิดจากรีวิวลูกค้า / งานเสียคิดจากงาน 90 วันล่าสุด)</p>}
      </>}
      {shop.delivery && (
        <div>
          <h3>การจัดส่ง</h3>
          <table className="spec-table"><tbody>
            {/* [RULE] ส่วนลดค่าส่งตามแพ็กเกจร้าน: Pro 15% / Pro Studio 30% */}
            {shop.delivery.courier && <tr><td>ส่งผ่านขนส่ง</td><td>คิดตามจังหวัดปลายทางและน้ำหนัก{shop.saas_plan !== 'free' ? ` • ลดค่าส่ง ${shop.saas_plan === 'pro_studio' ? 30 : 15}%` : ''}</td></tr>}
            {shop.delivery.dropoff && <tr><td>นัดรับกับร้าน</td><td>{shop.delivery.dropoff_fee_thb ? fmtTHB(shop.delivery.dropoff_fee_thb) : 'ฟรี'}{shop.delivery.dropoff_instructions ? <div className="muted" style={{ fontSize: 13 }}>{shop.delivery.dropoff_instructions}</div> : null}</td></tr>}
          </tbody></table>
        </div>
      )}
      {/* [RULE] ซ่อนช่องทางติดต่อจนกว่าจะจ่ายเข้าบัญชีพักเงินกลาง — กันการตกลงซื้อขายนอกระบบที่ลูกค้าไม่ได้รับความคุ้มครอง */}
      <p style={{ fontSize: 13 }} className="muted">ช่องทางติดต่อร้านจะแสดงหลังคุณชำระเงินเข้าบัญชีพักเงินกลาง เพื่อคุ้มครองทั้งสองฝ่าย</p>
      {!wl && shop.saas_plan !== 'free' && <Link to={`/shop/${shop.shop_code}?wl=1`} style={{ fontSize: 13 }}>ดูตัวอย่างลิงก์ส่วนตัว {sub}.craftnull.com</Link>}
    </aside>
  );
}
