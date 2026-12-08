/**
 * @file src/components/Icons.jsx
 * @description กล่องไอคอนรวม
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * ไอคอนเล็ก ๆ ที่ใช้หลายหน้า (โล่ หมุด ลูกบาศก์ ค้นหา เมนู ...) เขียนเป็น SVG ในโค้ด จึงไม่ต้องโหลดไฟล์รูปเพิ่ม
 */

/* Inline SVG icons used across pages */

export const ShieldIcon = props => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" {...props}>
    <path d="M8 1.5 2.5 3.6v4.1c0 3.2 2.3 5.8 5.5 6.8 3.2-1 5.5-3.6 5.5-6.8V3.6L8 1.5Z" fill="currentColor" opacity=".18" />
    <path d="M8 1.5 2.5 3.6v4.1c0 3.2 2.3 5.8 5.5 6.8 3.2-1 5.5-3.6 5.5-6.8V3.6L8 1.5Z" stroke="currentColor" strokeWidth="1.3" />
    <path d="m5.5 8 1.8 1.8L10.8 6.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PinIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
    <path d="M8 14.5s4.5-4.2 4.5-7.8A4.5 4.5 0 0 0 3.5 6.7c0 3.6 4.5 7.8 4.5 7.8Z" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="8" cy="6.6" r="1.6" fill="currentColor" />
  </svg>
);

export const LogoMark = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <defs><clipPath id="lm"><circle cx="16" cy="16" r="11" /></clipPath></defs>
    <g clipPath="url(#lm)" fill="currentColor">
      {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <rect key={i} x="3" y={5.2 + i * 2.8} width="26" height="1.7" rx=".8" opacity={0.35 + i * 0.09} />)}
    </g>
    <path d="M7 25 25 7" stroke="var(--blue)" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

export const ThemeIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2 5 5 2h9v6l-3 3v3H2V5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M5 8h4M5 11h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const CubeIcon = ({ size = 18, width = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4l8-4.6Z" stroke="currentColor" strokeWidth={width} strokeLinejoin="round" />
    <path d="M4 7.4 12 12l8-4.6M12 12v9.2" stroke="currentColor" strokeWidth={width} strokeLinejoin="round" />
  </svg>
);

export const SparkIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.8" />
    <path d="m14 14 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const ChevronIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path d="m3 5 4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const BurgerIcon = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
    <path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
// กลุ่มไอคอน SVG แบบตัวอักษรโค้ดที่ใช้ซ้ำในเมนู ปุ่ม ความปลอดภัย และช่องค้นหา
