/**
 * @file src/components/designer/CategoryPicker.jsx
 * @description การ์ดเลือกประเภทงาน 3 แบบในหน้าต่างบรีฟ: พับไว้ก่อน กางนุ่ม ๆ เมื่อ AI เลือกให้หรือลูกค้ากดเลือกเอง
 * @access Public
 * @dependencies src/lib/designers.js · สไตล์ .bf-reveal, .bf-cats ใน designer.css
 */
import { forwardRef } from 'react';
import { CATEGORIES } from '../../lib/designers.js';

const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
const ICONS = {
  '3D_MODELING': <><path d="M12 3 4.5 7v10L12 21l7.5-4V7L12 3Z" /><path d="M4.5 7 12 11l7.5-4M12 11v10" /></>,
  CAD_PARTS: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="6.5" /></>,
  '3D_SCANNING': <><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" /><path d="M3 12h18" /></>,
};

/**
 * @param {object} props
 * @param {boolean} props.open กางอยู่ไหม (พับ = ซ่อนจากคีย์บอร์ดและโปรแกรมอ่านหน้าจอด้วย)
 * @param {?string} props.value ประเภทที่เลือกอยู่
 * @param {?{category:string, source:'ai'|'rules'}} props.pick ประเภทที่ระบบแนะนำ
 * @param {(key:string) => void} props.onPick
 */
const CategoryPicker = forwardRef(function CategoryPicker({ open, value, pick, onPick }, ref) {
  return (
    <div ref={ref} id="bf-cats" className={`bf-reveal${open ? ' is-open' : ''}`}><div>
      <fieldset className="bf-cats"><legend className="sr-only">ประเภทงาน</legend>
        {Object.entries(CATEGORIES).map(([k, c]) => (
          <label key={k} className={value === k ? 'on' : ''}>
            <input type="radio" name="bf-cat" value={k} checked={value === k} onChange={() => onPick(k)} />
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...s}>{ICONS[k]}</svg>
            <strong>{c.label}</strong><small>{c.hint}</small>
            {/* [RULE] บอกตามจริงว่าใครเลือกให้: AI หรือกติกาคำสำคัญของระบบ */}
            {pick?.category === k && <span className="bf-pick">✨ {pick.source === 'ai' ? 'AI แนะนำหัวข้อนี้' : 'ระบบแนะนำหัวข้อนี้'}</span>}
          </label>
        ))}
      </fieldset>
    </div></div>
  );
});
export default CategoryPicker;
