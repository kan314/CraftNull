/**
 * @file src/components/CustomizerThumb.jsx
 * @description ภาพแทนสินค้าปรับแต่งที่ไม่มีรูปผลงาน: แผ่นป้าย/พวงกุญแจ + ข้อความตัวอย่าง (วาดด้วย CSS ไม่ต้องโหลด 3 มิติทุกการ์ด)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */
export default function CustomizerThumb({ cfg, base = '#1E293B', ink = '#FFFFFF', text }) {
  const t = cfg?.template || 'keychain';
  return (
    <span className={`cz-thumb is-${t}`} aria-hidden="true">
      <span className="cz-plate" style={{ background: base, color: ink, aspectRatio: `${cfg?.width_mm || 60} / ${cfg?.height_mm || 22}` }}>
        {t === 'keychain' && <i className="cz-hole" />}
        <b>{text || cfg?.default_text || 'CraftNull'}</b>
      </span>
    </span>
  );
}
