/**
 * @file src/components/quote/SpecOptions.jsx
 * @description ตัวเลือกสเปกในหน้า /quote: สีจากสต็อกร้าน, หมายเหตุงาน SLA/SLS และจำนวนชิ้น
 * @access Public
 * @dependencies shop_materials (สีในสต็อกของร้านที่เลือก ผ่าน usePrintQuote)
 */
import { useEffect, useState } from 'react';
import { techOf } from '../../data/catalog.js';

/**
 * สีจากสต็อกของร้านที่เลือก
 * [RULE] สีที่หมดสต็อกแสดงแต่กดไม่ได้ (บอกลูกค้าว่าหมดชั่วคราว)
 */
export function ColorOptions({ shopMats, colorHex, onPick }) {
  const cur = shopMats.find(m => m.color_hex === colorHex), out = shopMats.filter(m => !m.is_in_stock);
  return (
    <div className="ex-color">
      <div className="colors">
        {shopMats.length ? shopMats.map(m => (
          <button key={m.color_hex + m.color_name} style={{ background: m.color_hex }} aria-pressed={m.color_hex === colorHex} disabled={!m.is_in_stock}
            aria-label={m.color_name + (m.is_in_stock ? '' : ' หมดชั่วคราว')} title={m.color_name + (m.is_in_stock ? '' : ' (สีนี้หมดชั่วคราว)')}
            onClick={() => onPick(m.color_hex)} />
        )) : <span className="muted" style={{ fontSize: 14 }}>ร้านที่เลือกไม่มีวัสดุนี้</span>}
      </div>
      <div className="color-name">{(cur ? cur.color_name : '') + (out.length ? ` (${out.map(m => m.color_name).join(', ')} หมดชั่วคราว)` : '')}</div>
    </div>
  );
}

/** [RULE] SLA/SLS ไม่มีคุณภาพให้เลือก: เรซิน 0.05 mm / ผงไนลอน 0.10 mm ชิ้นงานทึบทั้งชิ้น */
export const TechNote = ({ mat }) => (
  <p className="tech-note">{techOf(mat) === 'SLA' ? 'งานเรซินพิมพ์ชั้นละ 0.05 mm ชิ้นงานทึบทั้งชิ้น ร้านเติมตัวค้ำ (Support) ให้ตามรูปทรง' : 'งาน SLS พิมพ์ชั้นละ 0.10 mm ชิ้นงานทึบทั้งชิ้น ไม่ต้องใช้ตัวค้ำ (Support)'}</p>
);

/**
 * จำนวนชิ้น (หลายไฟล์ = จำนวนชุดทั้งฐาน)
 * [RULE] 1–500 ชิ้น / ร้านแพ็กเกจเสียเงินลด 8% เมื่อสั่ง 10 ชิ้นขึ้นไป (คิดใน src/lib/pricing.js)
 */
export function QtyInput({ qty, setQty, multi, plan }) {
  const [qtyText, setQtyText] = useState(String(qty));
  useEffect(() => setQtyText(String(qty)), [qty]);
  return (
    <div className="ex-qty"><span>{multi ? 'จำนวนชุด (ทั้งฐาน)' : 'จำนวนชิ้น'}{plan !== 'free' && <small>ร้านนี้ลด 8% เมื่อสั่ง 10 ชิ้นขึ้นไป</small>}</span>
      <div className="qty">
        <button aria-label="ลดจำนวน" onClick={() => setQty(qty - 1)}>−</button>
        <input value={qtyText} inputMode="numeric" aria-label="จำนวนชิ้น" onChange={e => setQtyText(e.target.value)}
          onBlur={() => { const n = parseInt(qtyText) || 1; setQty(n); setQtyText(String(Math.max(1, Math.min(500, n)))); }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <button aria-label="เพิ่มจำนวน" onClick={() => setQty(qty + 1)}>+</button>
      </div>
    </div>
  );
}
