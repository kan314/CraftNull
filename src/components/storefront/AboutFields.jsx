/**
 * @file src/components/storefront/AboutFields.jsx
 * @description ช่องกรอกแท็บ "เกี่ยวกับเรา" ในแถบตกแต่งหน้าร้าน: ประสบการณ์ ประวัติร้าน งานที่ถนัด QC รับประกัน จัดส่ง
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies ไม่มี (ความยาวสูงสุดตรงกับ server/shop-about.js ABOUT_LIMITS)
 */

/** [RULE] ความยาวต้องตรงกับ server/shop-about.js — เกินกว่านี้เซิร์ฟเวอร์ตอบ 400 */
const FIELDS = [
  ['experience', 'ประสบการณ์ (สั้น ๆ)', 120, 1, 'เช่น พิมพ์งานต้นแบบให้ลูกค้าโรงงานมา 5 ปี'],
  ['story', 'ประวัติและประสบการณ์ของร้าน', 1200, 5, 'ร้านเริ่มต้นอย่างไร ทีมงาน งานที่เคยทำ'],
  ['qc_standard', 'มาตรฐานการตรวจคุณภาพ (QC)', 600, 3, 'เช่น วัดขนาดด้วยเวอร์เนียร์ทุกชิ้น ถ่ายรูปก่อนแพ็ก'],
  ['warranty', 'การรับประกันงาน', 600, 3, 'เช่น ชิ้นงานผิดสเปก พิมพ์ใหม่ให้ฟรีภายใน 7 วัน'],
  ['shipping_policy', 'นโยบายการจัดส่ง', 600, 3, 'เช่น ส่งภายใน 1 วันหลังพิมพ์เสร็จ ห่อกันกระแทก 2 ชั้น'],
];
export const MAX_SPECIALTIES = 8;

/** แปลงข้อความ "งานที่ถนัด" (คั่นด้วย , หรือขึ้นบรรทัดใหม่) → รายการ */
export const splitSpecs = s => [...new Set(String(s || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean))];

/**
 * @param {object} props
 * @param {object} props.about ค่าที่กำลังแก้ { story, experience, ..., specs_text }
 * @param {(fn: Function) => void} props.onChange setDraft ของแถบตกแต่ง
 */
export function AboutFields({ about, onChange }) {
  const set = (k, v) => onChange(d => ({ ...d, about: { ...d.about, [k]: v } }));
  const specs = splitSpecs(about.specs_text);
  return (
    <section>
      <h3>เกี่ยวกับเรา</h3>
      <p className="muted">แสดงในแท็บ "เกี่ยวกับเรา" ช่องที่ว่างไว้จะไม่แสดง รายชื่อเครื่องพิมพ์ดึงจากเครื่องของร้านให้อัตโนมัติ</p>
      {FIELDS.slice(0, 2).map(f => <Field key={f[0]} f={f} value={about[f[0]] || ''} set={set} />)}
      <label htmlFor="sf-ab-specs" className="sf-ab-label">งานที่ร้านถนัด</label>
      <input id="sf-ab-specs" className="input" value={about.specs_text || ''} placeholder="เช่น ต้นแบบวิศวกรรม, งานละเอียดสูง, อะไหล่ทดแทน"
        onChange={e => set('specs_text', e.target.value)} aria-describedby="sf-ab-specs-h" />
      <small id="sf-ab-specs-h" className="muted" style={specs.length > MAX_SPECIALTIES ? { color: 'var(--danger, #B91C1C)' } : undefined}>
        คั่นด้วยเครื่องหมายจุลภาค ( , ) ได้สูงสุด {MAX_SPECIALTIES} หัวข้อ หัวข้อละไม่เกิน 40 ตัวอักษร ({specs.length}/{MAX_SPECIALTIES})</small>
      {FIELDS.slice(2).map(f => <Field key={f[0]} f={f} value={about[f[0]] || ''} set={set} />)}
    </section>
  );
}

function Field({ f: [k, label, max, rows, ph], value, set }) {
  const id = `sf-ab-${k}`;
  return <>
    <label htmlFor={id} className="sf-ab-label">{label}</label>
    {rows > 1
      ? <textarea id={id} className="input" rows={rows} maxLength={max} value={value} placeholder={ph} onChange={e => set(k, e.target.value)} aria-describedby={`${id}-h`} />
      : <input id={id} className="input" maxLength={max} value={value} placeholder={ph} onChange={e => set(k, e.target.value)} aria-describedby={`${id}-h`} />}
    <small id={`${id}-h`} className="muted">{value.length}/{max} ตัวอักษร</small>
  </>;
}
