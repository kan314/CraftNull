/**
 * @file src/components/Consent.jsx
 * @description ช่องติ๊กยอมรับเงื่อนไข (Clickwrap) — เริ่มต้นไม่ติ๊ก ต้องติ๊กก่อนส่งฟอร์ม ลิงก์เปิดเอกสารในแท็บใหม่
 * @access Public
 * @dependencies src/lib/legal-config.js, src/components/consent.css
 *
 * <Consent id kind="seller"|"checkout" checked onChange error />
 * [RULE] ฟอร์มที่ใช้ต้องเช็ก checked เองก่อนส่ง (ฟอร์มบางหน้าใช้ noValidate) — ช่องนี้ใส่ required ไว้ด้วย
 */
import { legalHref } from '../lib/legal-config.js';
import './consent.css';

const L = (slug, label) => <a href={legalHref(slug)} target="_blank" rel="noopener noreferrer">{label}</a>;

const TEXT = {
  seller: <>ข้าพเจ้ายอมรับ {L('seller-agreement', 'ข้อตกลงสำหรับผู้ผลิตและร้านค้า')}, {L('terms', 'เงื่อนไขการใช้บริการ')} และ {L('privacy', 'นโยบาย PDPA')}</>,
  checkout: <>ข้าพเจ้ายอมรับ {L('terms', 'เงื่อนไขการใช้บริการ')} (ระบบพักเงินกลาง 20/80–50/50 และเงื่อนไขการรับประกันตาม Tier) และ {L('privacy', 'นโยบายคุ้มครองข้อมูลส่วนบุคคล')}</>,
};

export const CONSENT_ERR = 'กรุณาติ๊กยอมรับเงื่อนไขก่อนดำเนินการต่อ';

export default function Consent({ id, kind, checked, onChange, error, disabled }) {
  return (
    <div>
      <label className={`consent${error ? ' is-err' : ''}`} htmlFor={id}>
        <input type="checkbox" id={id} required checked={checked} disabled={disabled}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-err` : undefined}
          onChange={e => onChange(e.target.checked)} />
        <span>{TEXT[kind]}</span>
      </label>
      {error && <p className="consent-err" id={`${id}-err`} role="alert">{CONSENT_ERR}</p>}
    </div>
  );
}
