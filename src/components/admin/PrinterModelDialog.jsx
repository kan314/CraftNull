/**
 * @file src/components/admin/PrinterModelDialog.jsx
 * @description ฟอร์มเพิ่ม/แก้รุ่นเครื่องพิมพ์ในฐานข้อมูลกลาง (/admin/printers): ครบ 19 ช่องของ printer_catalog
 *              รหัสรุ่นสร้างจากยี่ห้อ + ชื่อรุ่นอัตโนมัติ (แก้เองได้) และคำนวณค่าเสื่อม/ชม. สด ๆ ก่อนบันทึก
 * @access Private (SUPER_ADMIN — หน้า AdminPrinters ส่งไป POST/PATCH /api/admin/printers พร้อมยืนยันรหัสผู้ดูแล)
 * @dependencies ไม่มี (ค่าที่รับต้องตรงกับ server/admin-catalog.js cleanCatalog)
 */
import { useEffect, useRef, useState } from 'react';

/** วัสดุให้ติ๊กตามเทคโนโลยี (รหัสตรงกับ materials_catalog.code) */
const MATS = {
  FDM: ['PLA', 'PETG', 'TPU', 'ABS', 'ASA', 'PC', 'PA', 'PA-CF', 'PET-CF', 'PLA-CF', 'PETG-CF'],
  SLA: ['Resin'],
  SLS: ['PA12-SLS', 'PA11-SLS'],
};
const TECHS = [['FDM', 'FDM (เส้นพลาสติก)'], ['SLA', 'SLA (เรซิน)'], ['SLS', 'SLS (ผงไนลอน)']];
/* ค่าตั้งต้นเมื่อสลับเทคโนโลยี: เรซิน/ผง = ตู้ปิดเสมอ ไม่มีหัวฉีด */
const TECH_DEFAULTS = { FDM: { supported_materials: ['PLA', 'PETG', 'TPU'] }, SLA: { supported_materials: ['Resin'], is_enclosed: true }, SLS: { supported_materials: ['PA12-SLS'], is_enclosed: true } };
const HOT = {
  FDM: ['หัวพิมพ์และอุณหภูมิ', 'ชนิดหัวพิมพ์ (Hotend)', 'เช่น All-Metal Hardened Steel', 'ฮีตเตอร์ในตู้ (°C)'],
  SLA: ['ระบบฉายแสง', 'จอ / ความละเอียด', 'เช่น 14K MSLA UV Resin', 'อุ่นถังเรซิน (°C)'],
  SLS: ['ระบบเลเซอร์', 'ชนิดเลเซอร์ / ระบบเผาผง', 'เช่น Fiber Laser 30W', 'อุ่นห้องพิมพ์ (°C)'],
};

export const BLANK = { seed_key: '', name: '', brand: '', technology: 'FDM', build_x: '256', build_y: '256', build_z: '256', hotend_type: '', default_nozzle_mm: '0.4',
  max_nozzle_temp_c: '300', max_bed_temp_c: '100', chamber_temp_c: '', is_enclosed: false, supported_materials: ['PLA', 'PETG', 'TPU'],
  baseline_price_thb: '15000', lifespan_hours: '2500', power_watts: '130', maintenance_per_hr: '4', failure_rate_pct: '10', active: true };
const NUMS = ['build_x', 'build_y', 'build_z', 'default_nozzle_mm', 'max_nozzle_temp_c', 'max_bed_temp_c', 'chamber_temp_c', 'baseline_price_thb', 'lifespan_hours', 'power_watts', 'maintenance_per_hr', 'failure_rate_pct'];
export const toForm = m => ({ ...BLANK, ...m, seed_key: m.seed_key || '', seed_key_saved: !!m.seed_key, ...Object.fromEntries(NUMS.map(k => [k, m[k] === null || m[k] === undefined ? '' : String(m[k])])) });
export const toBody = f => ({ ...f, seed_key: f.seed_key.trim() || null, ...Object.fromEntries(NUMS.map(k => [k, f[k] === '' ? null : Number(f[k])])) });

/**
 * รหัสรุ่นจากยี่ห้อ + ชื่อรุ่น เช่น ("Bambu Lab", "Bambu Lab H2C (Vortek)") → "bambu-h2c-vortek"
 * [RULE] ตรงกับรูปแบบที่เซิร์ฟเวอร์รับ: a-z 0-9 คั่นด้วย - ยาวไม่เกิน 40
 */
export function slugify(brand, name) {
  const b = brand.trim(), n = name.trim();
  const rest = b && n.toLowerCase().startsWith(b.toLowerCase()) ? n.slice(b.length) : n;
  return `${b.split(/\s+/)[0] || ''} ${rest}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '');
}

/**
 * @param {object} props
 * @param {?object} props.form ค่าที่กำลังแก้ (null = ปิดฟอร์ม)
 * @param {Function} props.setForm
 * @param {string[]} props.brands ยี่ห้อที่มีอยู่ (ให้เลือกจากรายการ)
 * @param {(e: Event) => void} props.onSubmit
 */
export function PrinterModelDialog({ form, setForm, brands, onSubmit }) {
  const dlg = useRef(null);
  const [custom, setCustom] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);   // แก้รหัสเองแล้ว = หยุดสร้างอัตโนมัติ
  const isNew = !!form && !form.id, lockedSlug = !!form?.id && !!form.seed_key_saved;
  useEffect(() => { const d = dlg.current; if (!d) return; if (form && !d.open) d.showModal(); if (!form && d.open) d.close(); }, [form]);
  useEffect(() => { if (isNew) { setSlugEdited(false); setCustom(''); } }, [isNew]);
  if (!form) return <dialog ref={dlg} className="apc-dlg" onClose={() => setForm(null)} />;

  const tech = form.technology, fdm = tech === 'FDM', [hotLegend, hotLabel, hotPh, chamberLabel] = HOT[tech];
  const set = patch => setForm(f => {
    const next = { ...f, ...patch };
    // [PROCESS] รุ่นใหม่: รหัสรุ่นตามยี่ห้อ + ชื่อรุ่นไปเรื่อย ๆ จนกว่าแอดมินจะแก้รหัสเอง
    if (isNew && !slugEdited && ('brand' in patch || 'name' in patch)) next.seed_key = slugify(next.brand, next.name);
    return next;
  });
  const toggleMat = k => set({ supported_materials: form.supported_materials.includes(k) ? form.supported_materials.filter(x => x !== k) : [...form.supported_materials, k] });
  // [RULE] ค่าเสื่อมต่อชั่วโมง = ราคาเครื่อง ÷ อายุคืนทุน (สูตรเดียวกับ VIEW printer_catalog.depreciation_per_hr_thb)
  const depr = +form.lifespan_hours > 0 ? +form.baseline_price_thb / +form.lifespan_hours : 0;
  const num = (id, k, p) => <input id={id} className="input mono" type="number" value={form[k]} onChange={e => set({ [k]: e.target.value })} {...p} />;

  return (
    <dialog ref={dlg} className="apc-dlg" onClose={() => setForm(null)} aria-labelledby="apc-dlg-h">
      <form onSubmit={onSubmit} className="apc-form">
        <div className="apc-dlg-h">
          <h2 id="apc-dlg-h">{isNew ? 'เพิ่มรุ่นเครื่องพิมพ์ใหม่' : `แก้ไข ${form.name}`}</h2>
          <button type="button" className="apr-x" aria-label="ปิด" onClick={() => setForm(null)}>×</button>
        </div>

        <fieldset><legend>รุ่น</legend>
          <div className="apc-g3">
            <div className="field"><label htmlFor="apc-brand">ยี่ห้อ</label>
              <input id="apc-brand" className="input" list="apc-brands" required maxLength={30} value={form.brand} onChange={e => set({ brand: e.target.value })} />
              <datalist id="apc-brands">{brands.map(b => <option key={b} value={b} />)}</datalist></div>
            <div className="field apc-span2"><label htmlFor="apc-name">ชื่อรุ่น (รวมยี่ห้อ)</label>
              <input id="apc-name" className="input" required minLength={2} maxLength={60} placeholder="เช่น Bambu Lab P1S" value={form.name} onChange={e => set({ name: e.target.value })} /></div>
          </div>
          <div className="field"><label htmlFor="apc-id">รหัสรุ่น (id)</label>
            <input id="apc-id" className="input mono" maxLength={40} pattern="[a-z0-9]+(-[a-z0-9]+)*" readOnly={lockedSlug} aria-describedby="apc-id-h"
              placeholder="เช่น bambu-x1c" value={form.seed_key} onChange={e => { setSlugEdited(true); set({ seed_key: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }); }} />
            <small id="apc-id-h" className="muted">{lockedSlug ? 'รหัสของรุ่นที่บันทึกแล้วแก้ไม่ได้' : 'สร้างจากยี่ห้อ + ชื่อรุ่นให้อัตโนมัติ แก้เองได้ (a-z 0-9 และ -)'}</small></div>
          <div className="apc-seg" role="radiogroup" aria-label="เทคโนโลยี">
            {TECHS.map(([k, l]) => (
              <button type="button" key={k} role="radio" aria-checked={tech === k} onClick={() => tech !== k && set({ technology: k, ...TECH_DEFAULTS[k] })}>{l}</button>
            ))}
          </div>
          {tech === 'SLS' && <p className="apc-warn">เครื่อง SLS เก็บไว้ในฐานข้อมูลกลางเท่านั้น ร้านยังเลือกรุ่นนี้มาคิดราคาไม่ได้</p>}
        </fieldset>

        <fieldset><legend>ขนาดฐานพิมพ์ (Build Volume)</legend>
          <div className="apc-g3">
            {['build_x', 'build_y', 'build_z'].map((k, i) => <div className="field" key={k}><label htmlFor={'apc-' + k}>{'XYZ'[i]} (mm)</label>
              {num('apc-' + k, k, { required: true, min: 50, max: 2000, step: 0.01 })}</div>)}
          </div>
        </fieldset>

        <fieldset><legend>{hotLegend}</legend>
          <div className="field"><label htmlFor="apc-hot">{hotLabel}</label>
            <input id="apc-hot" className="input" maxLength={60} placeholder={hotPh} value={form.hotend_type} onChange={e => set({ hotend_type: e.target.value })} /></div>
          <div className="apc-g4">
            {fdm && <>
              <div className="field"><label htmlFor="apc-nz">หัวฉีดมาตรฐาน (mm)</label>{num('apc-nz', 'default_nozzle_mm', { min: 0.1, max: 2, step: 0.05 })}</div>
              <div className="field"><label htmlFor="apc-nt">หัวฉีดสูงสุด (°C)</label>{num('apc-nt', 'max_nozzle_temp_c', { required: true, min: 150, max: 500 })}</div>
              <div className="field"><label htmlFor="apc-bt">ฐานสูงสุด (°C)</label>{num('apc-bt', 'max_bed_temp_c', { required: true, min: 0, max: 200 })}</div>
            </>}
            <div className="field"><label htmlFor="apc-ct">{chamberLabel}</label>{num('apc-ct', 'chamber_temp_c', { min: 0, max: 150, placeholder: 'ไม่มี' })}</div>
          </div>
          {fdm && <label className="apc-check"><input type="checkbox" checked={form.is_enclosed} onChange={e => set({ is_enclosed: e.target.checked })} /> ตู้ปิดคุมอุณหภูมิ (พิมพ์ ABS/ASA ได้)</label>}
        </fieldset>

        <fieldset><legend>วัสดุที่รองรับ</legend>
          <div className="apc-chips">
            {[...new Set([...MATS[tech], ...form.supported_materials])].map(k => (
              <button type="button" key={k} aria-pressed={form.supported_materials.includes(k)} onClick={() => toggleMat(k)}>{k}</button>
            ))}
            {tech !== 'SLA' && <span className="apc-addmat">
              <input className="input" aria-label="เพิ่มวัสดุอื่น" placeholder={fdm ? 'วัสดุอื่น เช่น PPS-CF' : 'วัสดุอื่น เช่น TPU-SLS'} maxLength={12} value={custom} onChange={e => setCustom(e.target.value.replace(/[^A-Za-z0-9-]/g, ''))} />
              <button type="button" className="btn btn-secondary btn-sm" disabled={custom.length < 2} onClick={() => { if (!form.supported_materials.includes(custom)) toggleMat(custom); setCustom(''); }}>เพิ่ม</button>
            </span>}
          </div>
          {fdm && !form.is_enclosed && form.supported_materials.some(k => ['ABS', 'ASA'].includes(k)) && <p className="apc-warn">เครื่องตู้เปิดพิมพ์ ABS/ASA มักบิดงอ หน้าประเมินราคาจะเปิดให้ลูกค้าสั่ง ABS/ASA กับเครื่องนี้ตามที่ติ๊กไว้</p>}
        </fieldset>

        <fieldset><legend>ต้นทุนและค่าเสื่อมราคามาตรฐาน</legend>
          <div className="apc-g3">
            <div className="field"><label htmlFor="apc-pr">ราคาเครื่องอ้างอิง (฿)</label>{num('apc-pr', 'baseline_price_thb', { required: true, min: 1000, max: 5000000, step: 100 })}</div>
            <div className="field"><label htmlFor="apc-lf">อายุคืนทุน (ชม.)</label>{num('apc-lf', 'lifespan_hours', { required: true, min: 100, max: 100000, step: 100 })}</div>
            <div className="field"><label htmlFor="apc-dp">ค่าเสื่อม (คำนวณให้)</label>
              <output id="apc-dp" className="input mono apc-out" aria-live="polite">{depr ? depr.toFixed(2) : '–'} ฿/ชม.</output></div>
            <div className="field"><label htmlFor="apc-w">กำลังไฟเฉลี่ยขณะพิมพ์ (W)</label>{num('apc-w', 'power_watts', { required: true, min: 1, max: 3000 })}</div>
            <div className="field"><label htmlFor="apc-mt">ค่าซ่อม/สึกหรอ (฿/ชม.)</label>{num('apc-mt', 'maintenance_per_hr', { required: true, min: 0, max: 200, step: 0.1 })}</div>
            <div className="field"><label htmlFor="apc-fr">เสี่ยงพิมพ์เสียพื้นฐาน (%)</label>{num('apc-fr', 'failure_rate_pct', { required: true, min: 0, max: 49, step: 0.5 })}</div>
          </div>
          <p className="apc-formula mono">{depr ? `${Number(form.baseline_price_thb).toLocaleString('th-TH')} ÷ ${Number(form.lifespan_hours).toLocaleString('th-TH')} ชม. = ${depr.toFixed(2)} ฿/ชม.` : 'ใส่ราคาเครื่องและอายุคืนทุนเพื่อคำนวณค่าเสื่อม'}</p>
        </fieldset>

        <label className="apc-check"><input type="checkbox" checked={form.active} onChange={e => set({ active: e.target.checked })} /> เปิดให้ร้านเลือกรุ่นนี้</label>
        {form.id && form.shops_using > 0 && <p className="apr-note">มี {form.shops_using} ร้านใช้รุ่นนี้อยู่ ค่าที่แก้จะมีผลกับราคาของร้านเหล่านั้นทันที</p>}

        <div className="apc-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>ยกเลิก</button>
          <button className="btn btn-primary">{isNew ? 'เพิ่มรุ่น' : 'บันทึกสเปก'}</button>
        </div>
      </form>
    </dialog>
  );
}
