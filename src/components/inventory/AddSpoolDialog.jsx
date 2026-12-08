/**
 * @file src/components/inventory/AddSpoolDialog.jsx
 * @description หน้าต่างเพิ่มม้วนเส้นพลาสติกเข้าสต็อกของร้าน: วัสดุ ยี่ห้อ สี น้ำหนัก ราคา และอุณหภูมิหัวฉีด/ฐาน (ค่าเริ่มต้นจากฐานข้อมูลวัสดุกลาง)
 * @access Private (Shop Owner — แพ็กเกจที่มีระบบสต็อก)
 * @dependencies src/lib/spool-spec.js, src/lib/toast.jsx, src/lib/materials.js, src/lib/api.js, src/lib/shops.js, src/data/catalog.js
 *               API: /api/seller/materials
 */
import { useRef, useState } from 'react';
import { BRANDS, MATS, matSpec, nf, perGram, SWATCHES, WEIGHTS } from '../../lib/spool-spec.js';
import { useToast } from '../../lib/toast.jsx';
import { useMaterials } from '../../lib/materials.js';
import { api } from '../../lib/api.js';
import { reloadShops } from '../../lib/shops.js';
import { MATERIAL_LIST, techOf, TECHS } from '../../data/catalog.js';

/* ---------- เพิ่มม้วนใหม่ ---------- */
const freshForm = (type = 'PLA', keep = {}) => ({
  type, brand: keep.brand ?? '', color_name: '', color_hex: '#F8FAFC', clear: false,
  grams: keep.grams ?? 1000, price: String(Math.round(matSpec(type).kg * (keep.grams ?? 1000) / 1000)), priceTouched: false,
  nozzle: matSpec(type).nozzle ?? '', bed: matSpec(type).bed ?? '', showTemp: false,
});

export function AddSpoolDialog({ dlgRef, shop, setData }) {
  const toast = useToast();
  useMaterials();
  const [f, setF] = useState(() => freshForm());
  const [busy, setBusy] = useState(false);
  const colorIn = useRef(null);
  const floorKg = shop.pricing?.baseline?.material_floor_per_kg?.[f.type] || 0;
  const grams = Math.round(Number(f.grams) || 0), price = Number(f.price) || 0;
  const ppg = perGram(price, grams), tooLow = grams > 0 && price > 0 && ppg + 1e-9 < floorKg / 1000;
  const brandOther = f.brand !== '' && !BRANDS.includes(f.brand);

  const set = patch => setF(x => ({ ...x, ...patch }));
  const pickType = t => setF(x => ({ ...freshForm(t, { brand: x.brand, grams: x.grams }), color_name: x.color_name, color_hex: x.color_hex, clear: x.clear }));
  const pickWeight = g => setF(x => ({ ...x, grams: g, price: x.priceTouched ? x.price : String(Math.round(matSpec(x.type).kg * g / 1000)) }));

  const submit = async e => {
    e.preventDefault();
    const next = e.nativeEvent.submitter?.value === 'next';
    if (tooLow) return;
    setBusy(true);
    try {
      const temps = matSpec(f.type).nozzle ? { nozzle_c: f.nozzle ? +f.nozzle : undefined, bed_c: f.bed !== '' ? +f.bed : undefined } : {};
      setData(await api('/api/seller/materials', { body: {
        material_type: f.type, color_name: f.color_name.trim(), color_hex: f.color_hex, grams, price_per_gram_thb: ppg,
        brand: f.brand || undefined, ...temps,
      } }));
      reloadShops();
      toast(`เพิ่ม ${f.type} ${f.color_name.trim()} ${nf(grams)} g เข้าสต็อกแล้ว`);
      if (next) { setF(x => ({ ...x, color_name: '', color_hex: '#F8FAFC', clear: false })); colorIn.current?.focus(); }
      else dlgRef.current.close();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };

  return (
    <dialog className="fl sp-dlg" ref={dlgRef} aria-labelledby="sp-add-h" onClose={() => setF(x => ({ ...x, color_name: '', showTemp: false }))}>
      <form className="sp-form" onSubmit={submit}>
        <h2 id="sp-add-h">เพิ่มม้วนใหม่</h2>

        <fieldset className="sp-set">
          <legend>วัสดุ</legend>
          {/* วัสดุทุกชนิดในฐานข้อมูลกลาง แยกตามเทคโนโลยี */}
          {Object.keys(TECHS).map(tech => {
            const list = (MATERIAL_LIST.length ? MATERIAL_LIST : Object.keys(MATS)).filter(t => techOf(t) === tech);
            return list.length > 0 && (
              <div key={tech} className="sp-tech">
                <span className="sp-tech-l">{TECHS[tech]}</span>
                <div className="sp-seg sp-seg-wrap" role="radiogroup" aria-label={`วัสดุ ${TECHS[tech]}`}>
                  {list.map(t => (
                    <button key={t} type="button" role="radio" aria-checked={f.type === t} className={f.type === t ? 'on' : ''} onClick={() => pickType(t)}>{t}</button>
                  ))}
                </div>
              </div>
            );
          })}
          {techOf(f.type) === 'SLA' && <small className="sp-note">ลูกค้าสั่งงานเรซินได้เมื่อร้านมีเครื่องเรซิน (SLA/MSLA) ในแท็บเครื่องพิมพ์</small>}
          {techOf(f.type) === 'SLS' && <small className="sp-note">ฐานข้อมูลเครื่องพิมพ์ยังไม่มีรุ่นเครื่อง SLS ลูกค้าจึงยังสั่งงาน SLS กับร้านไม่ได้ เก็บสต็อกไว้ก่อนได้</small>}
        </fieldset>

        <fieldset className="sp-set">
          <legend>ยี่ห้อ</legend>
          <div className="sp-chips">
            {BRANDS.map(b => <button key={b} type="button" aria-pressed={f.brand === b} className={f.brand === b ? 'on' : ''} onClick={() => set({ brand: b })}>{b}</button>)}
            <button type="button" aria-pressed={f.brand === ''} className={f.brand === '' ? 'on' : ''} onClick={() => set({ brand: '' })}>ไม่ระบุ</button>
            <input className={`input sp-brand${brandOther ? ' on' : ''}`} aria-label="ยี่ห้ออื่น" placeholder="ยี่ห้ออื่น…" maxLength={40}
              value={brandOther ? f.brand : ''} onChange={e => set({ brand: e.target.value })} />
          </div>
        </fieldset>

        <fieldset className="sp-set">
          <legend>สี</legend>
          <div className="sp-swatches">
            {SWATCHES.map(([name, hex, clear]) => {
              const on = f.color_hex.toLowerCase() === hex.toLowerCase() && f.clear === !!clear;
              return (
                <button key={name} type="button" className={`sp-sw${clear ? ' is-clear' : ''}${on ? ' on' : ''}`} style={clear ? undefined : { background: hex }}
                  aria-label={name} aria-pressed={on} title={name} onClick={() => set({ color_name: name, color_hex: hex, clear: !!clear })} />
              );
            })}
          </div>
          <div className="sp-color">
            <label className="sr-only" htmlFor="sp-cname">ชื่อสี</label>
            <input ref={colorIn} className="input" id="sp-cname" required maxLength={30} placeholder="ชื่อสี เช่น ดำด้าน (Matte)" value={f.color_name}
              onChange={e => set({ color_name: e.target.value })} />
            <input type="color" aria-label="เลือกสีเอง" value={f.color_hex} onChange={e => set({ color_hex: e.target.value, clear: false })} />
          </div>
        </fieldset>

        <div className="two-col sp-two">
          <div className="field">
            <label htmlFor="sp-g">น้ำหนัก (กรัม)</label>
            <div className="sp-chips sp-mini">
              {WEIGHTS.map(([g, label]) => <button key={g} type="button" aria-pressed={grams === g} className={grams === g ? 'on' : ''} onClick={() => pickWeight(g)}>{label}</button>)}
            </div>
            <input className="input mono" id="sp-g" type="number" min="1" max="100000" step="1" required value={f.grams} onChange={e => set({ grams: e.target.value })} aria-describedby="sp-g-h" />
            <small id="sp-g-h" className="sp-hint">{grams > 0 ? `= ${(grams / 1000).toLocaleString('en-US', { maximumFractionDigits: 2 })} กก.` : 'กรอกน้ำหนักเป็นกรัม'}</small>
          </div>
          <div className="field">
            <label htmlFor="sp-p">ราคาซื้อม้วนนี้ (บาท)</label>
            <input className="input mono" id="sp-p" type="number" min="1" step="1" required value={f.price} aria-describedby="sp-p-h" aria-invalid={tooLow}
              onChange={e => set({ price: e.target.value, priceTouched: true })} />
            <small id="sp-p-h" className={tooLow ? 'sp-err' : 'sp-blue'}>
              {tooLow ? `ต่ำกว่าเกณฑ์ ${f.type} ขั้นต่ำ ฿${(floorKg / 1000).toFixed(2)} / กรัม (฿${nf(Math.ceil(floorKg * grams / 1000))} ต่อ ${nf(grams)} g)`
                : `เฉลี่ย ฿${ppg.toFixed(2)} / กรัม`}
            </small>
          </div>
        </div>

        {matSpec(f.type).nozzle && (
          <div className="sp-acc">
            <button type="button" className="sp-acc-btn" aria-expanded={f.showTemp} aria-controls="sp-temp" onClick={() => set({ showTemp: !f.showTemp })}>
              {f.showTemp ? '−' : '+'} ตั้งค่าอุณหภูมิพิมพ์ <span>(ไม่บังคับ — ระบบใส่ค่ามาตรฐานให้แล้ว)</span>
            </button>
            {f.showTemp && (
              <div className="two-col" id="sp-temp">
                <div className="field"><label htmlFor="sp-n">อุณหภูมิหัวฉีด °C</label><input className="input mono" id="sp-n" type="number" min="150" max="350" value={f.nozzle} onChange={e => set({ nozzle: e.target.value })} /></div>
                <div className="field"><label htmlFor="sp-b">อุณหภูมิฐาน °C</label><input className="input mono" id="sp-b" type="number" min="0" max="130" value={f.bed} onChange={e => set({ bed: e.target.value })} /></div>
              </div>
            )}
          </div>
        )}

        <div className="sp-actions">
          <button type="button" className="btn btn-secondary" onClick={() => dlgRef.current.close()}>ยกเลิก</button>
          <button className="btn btn-secondary sp-next" value="next" disabled={busy}>บันทึก &amp; เพิ่มม้วนถัดไป</button>
          <button className="btn btn-primary" value="ok" disabled={busy}>เพิ่มเข้าสต็อก</button>
        </div>
      </form>
    </dialog>
  );
}
