/**
 * @file src/components/AddressFields.jsx
 * @description ช่องกรอกที่อยู่แบบละเอียด (ใช้ในหน้า /profile และ /checkout)
 * @access Public
 * @dependencies src/lib/thai.js
 *
 * value = { address_line, subdistrict_name, district_name, province_code, postal_code }
 * วางในฟอร์ม .form-grid เดิม: บ้านเลขที่/ถนน เต็มแถว แล้ว แขวง/ตำบล • เขต/อำเภอ • จังหวัด • รหัสไปรษณีย์ แถวละ 2 ช่อง
 * กรุงเทพฯ ใช้คำว่า แขวง / เขต — จังหวัดอื่นใช้ ตำบล / อำเภอ (ป้ายเปลี่ยนตามจังหวัดที่เลือก)
 */
import { PROVINCES_TH, REGIONS } from '../lib/thai.js';

export const EMPTY_ADDRESS = { address_line: '', subdistrict_name: '', district_name: '', province_code: '', postal_code: '' };
export const addressOf = a => ({ ...EMPTY_ADDRESS, ...Object.fromEntries(Object.keys(EMPTY_ADDRESS).map(k => [k, a?.[k] || ''])) });
export const sameAddress = (a, b) => Object.keys(EMPTY_ADDRESS).every(k => (a?.[k] || '') === (b?.[k] || ''));
/* กรอกครบพอส่งของได้ไหม (ตรวจซ้ำที่เซิร์ฟเวอร์อีกชั้น) */
export const addressComplete = a => !!(a && a.address_line.trim().length >= 3 && a.subdistrict_name.trim() && a.district_name.trim() && a.province_code && /^[1-9]\d{4}$/.test(a.postal_code));

// จังหวัดเรียงตามภาค (กรุงเทพฯ ขึ้นก่อน)
const GROUPS = Object.entries(REGIONS).map(([k, label]) => [label, PROVINCES_TH.filter(p => p.region === k).sort((a, b) => (a.code === '10' ? -1 : b.code === '10' ? 1 : a.name.localeCompare(b.name, 'th')))]);

export default function AddressFields({ value, onChange, id = 'ad', disabled = false }) {
  const v = addressOf(value), bkk = v.province_code === '10';
  const bind = k => ({ id: `${id}-${k}`, value: v[k], disabled, onChange: e => onChange({ ...v, [k]: k === 'postal_code' ? e.target.value.replace(/\D/g, '').slice(0, 5) : e.target.value }) });
  return (
    <>
      <div className="field full">
        <label htmlFor={`${id}-address_line`}>บ้านเลขที่ / หมู่บ้าน / ซอย / ถนน</label>
        <input className="input" autoComplete="address-line1" maxLength={200} placeholder="เช่น 99/12 หมู่บ้านสุขใจ ซ.อารีย์ 2 ถ.พหลโยธิน" {...bind('address_line')} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-province_code`}>จังหวัด</label>
        <select className="input" autoComplete="address-level1" {...bind('province_code')}>
          <option value="">เลือกจังหวัด</option>
          {GROUPS.map(([label, list]) => <optgroup key={label} label={label}>{list.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</optgroup>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-district_name`}>{bkk ? 'เขต' : 'อำเภอ / เขต'}</label>
        <input className="input" autoComplete="address-level2" maxLength={60} placeholder={bkk ? 'เช่น พญาไท' : 'เช่น เมืองเชียงใหม่'} {...bind('district_name')} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-subdistrict_name`}>{bkk ? 'แขวง' : 'ตำบล / แขวง'}</label>
        <input className="input" autoComplete="address-level3" maxLength={60} placeholder={bkk ? 'เช่น สามเสนใน' : 'เช่น ช้างเผือก'} {...bind('subdistrict_name')} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-postal_code`}>รหัสไปรษณีย์</label>
        <input className="input mono" inputMode="numeric" autoComplete="postal-code" placeholder="10400" {...bind('postal_code')} />
      </div>
    </>
  );
}
