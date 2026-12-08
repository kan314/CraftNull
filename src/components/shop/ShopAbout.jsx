/**
 * @file src/components/shop/ShopAbout.jsx
 * @description แท็บ "เกี่ยวกับเรา" ในหน้าร้าน /shop/:code: ประวัติ/ประสบการณ์ งานที่ถนัด เครื่องพิมพ์ทั้งหมด + ขนาดพิมพ์สูงสุด
 *              มาตรฐาน QC การรับประกัน และนโยบายจัดส่ง
 * @access Public (เจ้าของร้านเห็นคำแนะนำให้กรอกผ่านปุ่ม "ตกแต่งหน้าร้าน" เมื่อยังว่าง)
 * @dependencies src/lib/pricing.js (machinesOf), src/components/shop/ShopInfoAside.jsx (groupMachines)
 *               ข้อมูลจาก shop.storefront.about (server/shop-about.js)
 */
import { machinesOf } from '../../lib/pricing.js';
import { groupMachines } from './ShopInfoAside.jsx';

/** หัวข้อข้อความยาว: [คีย์, หัวข้อ] — ร้านไม่กรอก = ไม่แสดงหัวข้อนั้น */
const POLICIES = [['qc_standard', 'มาตรฐานการตรวจคุณภาพ (QC)'], ['warranty', 'การรับประกันงาน'], ['shipping_policy', 'นโยบายการจัดส่ง']];

/**
 * @param {object} props
 * @param {object} props.shop ร้าน
 * @param {object} props.about ข้อมูลเกี่ยวกับเรา { story, experience, specialties[], qc_standard, warranty, shipping_policy }
 * @param {boolean} props.owner ผู้ดูเป็นเจ้าของร้าน
 * @param {() => void} props.onEdit เปิดแถบตกแต่งหน้าร้าน
 */
export default function ShopAbout({ shop, about = {}, owner, onEdit }) {
  const a = { story: '', experience: '', specialties: [], ...about };
  // [RULE] รายชื่อเครื่องพิมพ์ดึงจากเครื่องจริงของร้าน (ร้านไม่ต้องพิมพ์เอง ข้อมูลตรงกับที่ใช้คิดราคา)
  const machines = groupMachines(machinesOf(shop));
  const filled = a.story || a.experience || a.specialties.length || POLICIES.some(([k]) => a[k]);
  return (
    <div className="sh-about">
      <div className="sh-sec-head">
        <h2>เกี่ยวกับเรา</h2>
        {owner && <button type="button" className="btn btn-secondary btn-sm" onClick={onEdit}>แก้ไขข้อมูลร้าน</button>}
      </div>
      {!filled && (
        <p className="muted sa-empty">{owner ? 'ยังไม่ได้เล่าเรื่องร้าน กด "ตกแต่งหน้าร้าน" แล้วกรอกส่วน "เกี่ยวกับเรา" ลูกค้าจะเห็นประสบการณ์ งานที่ถนัด และนโยบายของร้าน'
          : 'ร้านยังไม่ได้กรอกข้อมูลส่วนนี้ ดูเครื่องพิมพ์ที่ร้านมีได้ด้านล่าง'}</p>
      )}
      {(a.story || a.experience) && (
        <section className="sa-block">
          <h3>ประวัติและประสบการณ์</h3>
          {a.experience && <p className="sa-exp">{a.experience}</p>}
          {a.story && <p className="sa-text">{a.story}</p>}
        </section>
      )}
      {a.specialties.length > 0 && (
        <section className="sa-block">
          <h3>งานที่ร้านถนัด</h3>
          <ul className="sa-tags">{a.specialties.map(s => <li key={s}>{s}</li>)}</ul>
        </section>
      )}
      <section className="sa-block">
        <h3>เครื่องพิมพ์ทั้งหมด <span className="sh-count">{machines.reduce((n, g) => n + g.n, 0)} เครื่อง</span></h3>
        {machines.length ? (
          <table className="spec-table sa-mtable">
            <thead><tr><th>รุ่น</th><th>ระบบ</th><th>ขนาดพิมพ์สูงสุด (กว้าง × ลึก × สูง)</th></tr></thead>
            <tbody>
              {machines.map(({ m, n }) => (
                <tr key={`${m.id ?? m.model}-${m.x}`}>
                  <td><b>{m.model}</b>{n > 1 && <span className="mono sm-n"> ×{n}</span>}</td>
                  <td>{m.technology === 'SLA' ? 'เรซิน (SLA)' : `FDM${m.is_enclosed ? ' ตู้ปิด' : m.is_enclosed === false ? ' ตู้เปิด' : ''}`}</td>
                  <td className="mono">{m.x} × {m.y} × {m.z} mm</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">ร้านยังไม่ได้เพิ่มเครื่องพิมพ์</p>}
      </section>
      {POLICIES.filter(([k]) => a[k]).map(([k, label]) => (
        <section key={k} className="sa-block">
          <h3>{label}</h3>
          <p className="sa-text">{a[k]}</p>
        </section>
      ))}
    </div>
  );
}
