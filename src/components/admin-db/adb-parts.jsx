/**
 * @file src/components/admin-db/adb-parts.jsx
 * @description ชิ้นส่วนของคอนโซลฐานข้อมูล: ตัวอย่างคำสั่ง SQL, ตารางอ่านอย่างเดียว (Grid), นับถอยหลังสิทธิ์ Sudo, หน้าต่างแก้ไข 1 แถว และตัวช่วยแสดงค่า
 * @access Private (SUPER_ADMIN — หลังยืนยัน Sudo PIN แล้ว)
 * @dependencies src/components/Chrome.jsx
 */
import { useEffect, useId, useState } from 'react';
import { Modal } from '../Chrome.jsx';

export const EXAMPLES = [
  ['คำสั่งซื้อล่าสุด', "SELECT order_code, status, total_thb, is_test_order, locked_amount, created_at\nFROM orders ORDER BY id DESC LIMIT 20"],
  ['ผู้ใช้ทั้งหมด', 'SELECT id, provider, name, email, phone, role, created_at FROM users ORDER BY id'],
  ['สต็อกใกล้หมด', 'SELECT shop_code, material_type, color_name, stock_remaining_grams\nFROM shop_materials WHERE stock_remaining_grams < low_stock_alert_grams'],
  ['ยอดตามสถานะ (ไม่รวมออเดอร์ทดลอง)', 'SELECT status, count(*) AS orders, sum(total_thb) AS baht\nFROM orders WHERE NOT is_test_order GROUP BY status ORDER BY orders DESC'],
  ['บันทึกผู้ดูแลล่าสุด', 'SELECT log_id, admin_id, action_type, target_table, target_id, ip_address, created_at\nFROM admin_audit_logs ORDER BY log_id DESC LIMIT 50'],
];

/* ตาราง (แท็บ "ทุกตาราง" และผล SQL) — rows เป็นอาร์เรย์ของค่าตามลำดับคอลัมน์
   onEdit = ส่งมาเฉพาะตารางที่แก้ได้ (แคตตาล็อกกลาง) → มีปุ่มแก้ไขหน้าแถว ส่งแถวเป็น object */
export function Grid({ columns, rows, onEdit }) {
  if (!columns.length) return <p className="adb-empty">คำสั่งนี้ไม่ได้คืนข้อมูลเป็นตาราง</p>;
  if (!rows.length) return <p className="adb-empty">ไม่มีข้อมูล (0 แถว)</p>;
  return (
    <div className="adb-grid-wrap">
      <table className="adb-grid">
        <thead><tr>{onEdit && <th aria-label="แก้ไข" />}{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{onEdit && <td><button type="button" className="btn btn-sm btn-secondary adm-edit-btn" onClick={() => onEdit(Object.fromEntries(columns.map((c, j) => [c, r[j]])))}>แก้ไข</button></td>}{r.map((v, j) => (
              <td key={j} className={v === null ? 'is-null' : typeof v === 'number' ? 'is-num' : ''} title={v === null ? 'NULL' : String(v)}>
                {v === null ? 'NULL' : typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v)}
              </td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export const isNum = t => /^(integer|smallint|bigint|numeric|real|double)/.test(t);
export const show = v => (v === null || v === undefined ? 'NULL' : typeof v === 'boolean' ? String(v) : String(v));

export function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!until) return null;
  const s = Math.max(0, Math.round((new Date(until) - now) / 1000));
  return <span className="mono">{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</span>;
}

/* หน้าต่างแก้ไข 1 แถว: เฉพาะช่องที่เซิร์ฟเวอร์บอกว่าแก้ได้ ส่งไปเฉพาะช่องที่เปลี่ยน */
/* คำอธิบายภาษาไทยของค่าใน dropdown (ค่าที่ไม่มีในนี้แสดงเป็นค่าดิบ) */
const OPT_LABEL = {
  pro: 'ร้านมืออาชีพ', amateur: 'ร้านมือสมัครเล่น',
  free: 'ฟรี', starter: 'Starter', pro_studio: 'Pro Studio',
  hidden: 'ซ่อนที่อยู่', province_only: 'แสดงแค่จังหวัด', full_address: 'แสดงที่อยู่เต็ม',
  buyer: 'ผู้ซื้อ', seller: 'ร้านค้า', admin: 'แอดมิน', SUPER_ADMIN: 'ผู้ดูแลสูงสุด',
  local: 'อีเมล/รหัสผ่าน', google: 'Google', line: 'LINE', facebook: 'Facebook (เลิกใช้แล้ว)', demo: 'บัญชีเดโม',
  awaiting_payment: 'รอชำระเงิน', escrow_held: 'ชำระแล้ว (พักเงิน)', printing_paid_50: 'กำลังพิมพ์ (จ่ายร้านงวดแรก)',
  shipped: 'จัดส่งแล้ว', completed_paid_100: 'สำเร็จ (จ่ายร้านครบ)', cancelled: 'ยกเลิก',
  courier: 'ส่งพัสดุ', dropoff: 'รับเองที่ร้าน',
  stl: 'STL', '3mf': '3MF', obj: 'OBJ', step: 'STEP',
};

export function EditModal({ view, row, onClose, onSave }) {
  const hid = useId();
  const [vals, setVals] = useState({});
  useEffect(() => { if (row) setVals(Object.fromEntries(view.columns.map(c => [c.name, row[c.name]]))); }, [row, view]);
  if (!row) return <Modal open={false} onClose={onClose} className="modal adm-edit" />;
  const changes = Object.fromEntries(view.columns.filter(c => c.editable && vals[c.name] !== row[c.name]).map(c => [c.name, vals[c.name]]));
  const n = Object.keys(changes).length;
  const set = (k, v) => setVals(x => ({ ...x, [k]: v }));
  return (
    <Modal open onClose={onClose} className="modal adm-edit" labelledBy={hid}>
      <form className="adm-edit-in" onSubmit={e => { e.preventDefault(); if (n) onSave(changes); }}>
        <h2 id={hid}>แก้ไข <span className="mono">{view.table}</span> <span className="mono adm-pk">{view.pk} = {show(row[view.pk])}</span></h2>
        <div className="adm-fields">
          {view.columns.map(c => {
            const v = vals[c.name], id = `${hid}-${c.name}`, isNull = v === null;
            const long = /json/.test(c.type) || (typeof v === 'string' && v.length > 70);
            return (
              <div key={c.name} className={`field adm-field${c.editable ? '' : ' is-ro'}${changes[c.name] !== undefined ? ' is-changed' : ''}`}>
                <label htmlFor={id}><span className="mono">{c.name}</span> <small className="mono">{c.type}{c.editable ? '' : ' • อ่านอย่างเดียว'}</small></label>
                {c.options && c.editable ? (
                  <select id={id} className="input" value={isNull ? '' : String(v)} onChange={e => set(c.name, e.target.value === '' && c.nullable ? null : e.target.value)}>
                    {c.nullable && <option value="">NULL</option>}
                    {!isNull && !c.options.includes(String(v)) && <option value={String(v)}>{String(v)} (ค่าปัจจุบัน)</option>}
                    {c.options.map(o => <option key={o} value={o}>{OPT_LABEL[o] ? `${o} — ${OPT_LABEL[o]}` : o}</option>)}
                  </select>
                ) : c.type === 'boolean' && c.editable ? (
                  <select id={id} className="input" value={isNull ? '' : String(v)} onChange={e => set(c.name, e.target.value === '' ? null : e.target.value === 'true')}>
                    {c.nullable && <option value="">NULL</option>}<option value="true">true</option><option value="false">false</option>
                  </select>
                ) : long ? (
                  <textarea id={id} className="input mono" rows={3} disabled={!c.editable || isNull} value={isNull ? '' : show(v)} onChange={e => set(c.name, e.target.value)} />
                ) : (
                  <input id={id} className={`input${isNum(c.type) ? ' mono' : ''}`} disabled={!c.editable || isNull} value={isNull ? '' : show(v)} onChange={e => set(c.name, e.target.value)} placeholder={isNull ? 'NULL' : ''} />
                )}
                {c.editable && c.nullable && c.type !== 'boolean' && !c.options && (
                  <label className="adm-null"><input type="checkbox" checked={isNull} onChange={e => set(c.name, e.target.checked ? null : (row[c.name] ?? ''))} /> ว่าง (NULL)</label>
                )}
              </div>
            );
          })}
        </div>
        <div className="adm-edit-foot">
          <span className="muted">{n ? `แก้ ${n} ช่อง • ต้องใส่รหัสผ่านผู้ดูแลก่อนบันทึก` : 'ยังไม่มีการเปลี่ยนแปลง'}</span>
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary" disabled={!n}>บันทึกการแก้ไข</button>
        </div>
      </form>
    </Modal>
  );
}
