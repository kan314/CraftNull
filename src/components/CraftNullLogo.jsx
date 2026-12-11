/**
 * @file src/components/CraftNullLogo.jsx
 * @description โลโก้ CraftNull ตัวเดียวที่ใช้ทั้งเว็บ: เครื่องหมาย Ø + คำว่า CraftNull
 * @access Public
 * @dependencies src/lib/brand-mark.js, src/components/craftnull-logo.css
 *
 *   <CraftNullLogo />                 เครื่องหมาย + ชื่อ สีเข้ม (พื้นสว่าง)
 *   <CraftNullLogo theme="light" />   สีขาว (พื้นมืด เช่นแถบข้างหลังบ้านร้าน)
 *   <CraftNullLogo iconOnly size />   เฉพาะเครื่องหมาย Ø
 *   <PlatformBadge size />            Ø ในกรอบขาว ใช้แทนรูปโปรไฟล์ของแพลตฟอร์ม
 * ธีม Cyber (พื้นดำ) สลับเป็นสีขาวเอง และกลับเป็นดำในกล่องพื้นสว่าง (ตัวแปร --logo)
 */
import { MARK_BOX, MARK_RING, MARK_SLASH } from '../lib/brand-mark.js';
import './craftnull-logo.css';

export default function CraftNullLogo({ iconOnly = false, theme = 'dark', size = 28, className = '' }) {
  return (
    <span className={`cn-logo is-${theme}${className ? ` ${className}` : ''}`}>
      <svg viewBox={MARK_BOX} width={size} height={size} fill="currentColor" role={iconOnly ? 'img' : undefined} aria-label={iconOnly ? 'CraftNull' : undefined} aria-hidden={iconOnly ? undefined : true}>
        <path fillRule="evenodd" d={MARK_RING} /><path d={MARK_SLASH} />
      </svg>
      {!iconOnly && <span className="cn-logo-t">CraftNull</span>}
    </span>
  );
}

export const PlatformBadge = ({ size = 24, round = false }) => (
  <span className="cn-badge" style={{ width: size, height: size, borderRadius: round ? '50%' : Math.round(size / 4) }}>
    <CraftNullLogo iconOnly size={Math.round(size * 0.72)} />
  </span>
);
