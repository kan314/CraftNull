/**
 * @file src/components/onboarding/InterestGrid.jsx
 * @description ขั้นที่ 1 ของหน้าต้อนรับ: ตารางการ์ดความสนใจ 8 หมวด กดเลือกได้หลายใบ
 * @access Private (User)
 * @dependencies src/lib/interests.js
 */
import { INTERESTS } from '../../lib/interests.js';

/* ไอคอนเส้นต่อหมวด (24×24 เส้นหนา 1.6 เท่ากันทุกใบ) */
const ICONS = {
  SMART_HOME: 'M4 11 12 4l8 7v9H4v-9ZM9.5 20v-5h5v5M12 9.5v.01',
  ENGINEERING_PARTS: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2',
  DESK_SETUP: 'M4 5h16v10H4V5ZM9 19h6M12 15v4',
  ROBOTICS_MAKER: 'M6 9h12v9H6V9ZM12 9V5M12 5a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM9.5 13v.01M14.5 13v.01M3.5 12v3M20.5 12v3',
  FIGURINES_ART: 'M12 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM8 18c0-4 1.5-6 4-6s4 2 4 6M5 21h14v-3H5v3Z',
  CUSTOM_GIFTS: 'M4 10h16v10H4V10ZM3 7h18v3H3V7ZM12 7v13M12 7c-3 0-4.5-1-4.5-2.4C7.500 3.200 10.500 3 12 7ZM12 7c3 0 4.500-1 4.500-2.400C16.500 3.200 13.500 3 12 7Z',
  MIXED_MEDIA: 'M12 3 20 7.500 12 12 4 7.500 12 3ZM4 12l8 4.500L20 12M4 16.500 12 21l8-4.500',
  PROTOTYPE_B2B: 'M4 8h16v12H4V8ZM9 8V5h6v3M4 13h16M12 12v2',
};

/**
 * @param {string[]} props.value รหัสหมวดที่เลือก
 * @param {(update:(codes:string[]) => string[]) => void} props.onChange setState แบบฟังก์ชัน
 */
export default function InterestGrid({ value, onChange }) {
  const toggle = c => onChange(v => (v.includes(c) ? v.filter(x => x !== c) : [...v, c]));   // แบบฟังก์ชัน: กดเร็ว ๆ หลายใบไม่ตกหล่น
  return (
    <div className="ob-grid" role="group" aria-label="สิ่งที่คุณสนใจ">
      {INTERESTS.map(i => (
        <button key={i.code} type="button" className="ob-card" aria-pressed={value.includes(i.code)} onClick={() => toggle(i.code)}>
          <span className="ob-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[i.code]} /></svg>
          </span>
          <span className="ob-name">{i.label}</span>
          <span className="ob-check" aria-hidden="true"><svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.500 6.200 2.400 2.400 4.600-5" /></svg></span>
        </button>
      ))}
    </div>
  );
}
