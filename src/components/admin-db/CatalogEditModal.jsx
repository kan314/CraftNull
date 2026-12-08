/**
 * @file src/components/admin-db/CatalogEditModal.jsx
 * @description หน้าต่างแก้ไข / เพิ่มแถวของแคตตาล็อกกลาง (materials_catalog, printer_catalog) ในคอนโซลฐานข้อมูล
 *              ป้าย (tags / วัสดุที่รองรับ) ใช้ช่องแบบป้าย กด Enter หรือ , เพื่อเพิ่ม
 * @access Private (SUPER_ADMIN — บันทึกต้องใส่รหัสผ่านผู้ดูแล Sudo ทุกครั้ง)
 * @dependencies src/components/Chrome.jsx
 *               API (เรียกจากหน้าแม่ AdminDatabase.jsx): POST/PATCH /api/admin/database/catalog/:table[/:key]
 *
 * [RULE] รหัสหลัก (code / id) แก้ไม่ได้ตอนแก้ไข — ร้าน ตะกร้า และออเดอร์อ้างรหัสนี้อยู่
 * [RULE] โหมดแก้ไขส่งไปเฉพาะช่องที่เปลี่ยน / โหมดเพิ่มใหม่ส่งทุกช่อง
 */
import { useEffect, useId, useState } from 'react';
import { Modal } from '../Chrome.jsx';

export const CATALOG_TABLES = ['materials_catalog', 'printer_catalog'];
const TECHS = ['FDM', 'SLA', 'SLS'];

/* ช่องในฟอร์ม: k = คอลัมน์, t = ชนิดช่อง (text / area / num / bool / tech / tags) */
const SPEC = {
  materials_catalog: {
    pk: 'code', noun: 'วัสดุ',
    fields: [
      { k: 'technology', l: 'เทคโนโลยี', t: 'tech' }, { k: 'name', l: 'ชื่อวัสดุ', t: 'text' },
      { k: 'full_name', l: 'ชื่อเต็ม', t: 'text' }, { k: 'density', l: 'ความหนาแน่น (g/cm³)', t: 'num' },
      { k: 'description', l: 'คำอธิบาย', t: 'area' }, { k: 'guide', l: 'คำแนะนำการใช้งาน', t: 'area' },
      { k: 'tags', l: 'ป้าย (tags)', t: 'tags' },
      { k: 'typical_price_per_kg', l: 'ราคาเริ่มต้น (บาท/กก.)', t: 'num' }, { k: 'floor_price_per_kg', l: 'ราคาขั้นต่ำ (บาท/กก.)', t: 'num' },
      { k: 'rate_strength', l: 'คะแนนแข็งแรง (1–5)', t: 'num' }, { k: 'rate_heat', l: 'คะแนนทนร้อน (1–5)', t: 'num' },
      { k: 'rate_uv', l: 'คะแนนทนแดด (1–5)', t: 'num' }, { k: 'rate_flex', l: 'คะแนนยืดหยุ่น (1–5)', t: 'num' },
      { k: 'is_active', l: 'เปิดใช้งาน', t: 'bool' },
    ],
    blank: { technology: 'FDM', density: '1.24', typical_price_per_kg: '', floor_price_per_kg: '', rate_strength: '3', rate_heat: '3', rate_uv: '3', rate_flex: '3', tags: '[]', is_active: true },
  },
  printer_catalog: {
    pk: 'id', noun: 'รุ่นเครื่องพิมพ์',
    fields: [
      { k: 'brand', l: 'ยี่ห้อ', t: 'text' }, { k: 'model_name', l: 'ชื่อรุ่น', t: 'text' }, { k: 'technology', l: 'เทคโนโลยี', t: 'tech' },
      { k: 'hotend_type', l: 'ชนิดหัวพิมพ์', t: 'text' },
      { k: 'build_x_mm', l: 'ฐานพิมพ์ X (mm)', t: 'num' }, { k: 'build_y_mm', l: 'ฐานพิมพ์ Y (mm)', t: 'num' }, { k: 'build_z_mm', l: 'ความสูง Z (mm)', t: 'num' },
      { k: 'default_nozzle_mm', l: 'หัวฉีดมาตรฐาน (mm)', t: 'num' }, { k: 'max_nozzle_temp_c', l: 'หัวฉีดร้อนสุด (°C)', t: 'num' },
      { k: 'max_bed_temp_c', l: 'ฐานร้อนสุด (°C)', t: 'num' }, { k: 'chamber_temp_c', l: 'อุณหภูมิตู้ (°C, ว่าง = ไม่มี)', t: 'num' },
      { k: 'supported_materials', l: 'วัสดุที่รองรับ', t: 'tags' },
      { k: 'baseline_price_thb', l: 'ราคาเครื่อง (บาท)', t: 'num' }, { k: 'lifespan_hours', l: 'อายุคืนทุน (ชม.)', t: 'num' },
      { k: 'power_watts', l: 'กำลังไฟ (วัตต์)', t: 'num' }, { k: 'maintenance_per_hr_thb', l: 'ค่าสึกหรอ (บาท/ชม.)', t: 'num' },
      { k: 'base_failure_rate_pct', l: 'ความเสี่ยงพิมพ์เสีย (%)', t: 'num' },
      { k: 'is_enclosed', l: 'ตู้ปิด', t: 'bool' }, { k: 'is_active', l: 'เปิดใช้งาน', t: 'bool' },
    ],
    blank: { technology: 'FDM', hotend_type: '', supported_materials: '["PLA","PETG"]', default_nozzle_mm: '0.4', max_nozzle_temp_c: '300', max_bed_temp_c: '100',
      lifespan_hours: '3000', power_watts: '150', maintenance_per_hr_thb: '5', base_failure_rate_pct: '8', is_enclosed: false, is_active: true },
  },
};

const tagsOf = v => { try { const a = typeof v === 'string' ? JSON.parse(v) : v; return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
const norm = (f, v) => (f.t === 'tags' ? JSON.stringify(tagsOf(v)) : f.t === 'bool' ? v === true || v === 'true' : v === null || v === undefined ? '' : String(v));

/* ช่องใส่ป้ายแบบ pill: Enter / , = เพิ่ม, Backspace ตอนช่องว่าง = ลบป้ายสุดท้าย */
function TagsInput({ id, value, onChange, upper }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = (upper ? draft.toUpperCase() : draft).trim();
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft('');
  };
  return (
    <div className="cat-tags">
      {value.map(t => (
        <span key={t} className="cat-pill">{t}<button type="button" aria-label={`ลบป้าย ${t}`} onClick={() => onChange(value.filter(x => x !== t))}>×</button></span>
      ))}
      <input id={id} value={draft} placeholder={value.length ? '' : 'พิมพ์แล้วกด Enter'} onChange={e => setDraft(e.target.value)} onBlur={add}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
          else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }} />
    </div>
  );
}

/** target = { table, row } — row = null คือเพิ่มแถวใหม่ */
export default function CatalogEditModal({ target, onClose, onSave }) {
  const hid = useId();
  const spec = target && SPEC[target.table];
  const [vals, setVals] = useState({});
  const [code, setCode] = useState('');
  useEffect(() => {
    if (!spec) return;
    const src = target.row || spec.blank;
    setVals(Object.fromEntries(spec.fields.map(f => [f.k, norm(f, src[f.k])])));
    setCode('');
  }, [target, spec]);
  if (!spec) return <Modal open={false} onClose={onClose} className="modal adm-edit" />;

  const create = !target.row;
  const init = Object.fromEntries(spec.fields.map(f => [f.k, norm(f, (target.row || spec.blank)[f.k])]));
  const changed = spec.fields.filter(f => create || vals[f.k] !== init[f.k]);
  const n = changed.length;
  const set = (k, v) => setVals(x => ({ ...x, [k]: v }));
  const submit = e => {
    e.preventDefault();
    if (!n) return;
    const body = Object.fromEntries(changed.map(f => [f.k, f.t === 'tags' ? tagsOf(vals[f.k]) : f.t === 'bool' ? vals[f.k] === true : vals[f.k]]));
    if (create && spec.pk === 'code') body.code = code.trim().toUpperCase();
    onSave(body);
  };

  return (
    <Modal open onClose={onClose} className="modal adm-edit" labelledBy={hid}>
      <form className="adm-edit-in" onSubmit={submit}>
        <h2 id={hid}>{create ? `เพิ่ม${spec.noun}ใหม่` : `แก้ไข${spec.noun}`} <span className="mono adm-pk">{target.table}</span></h2>
        <div className="adm-fields">
          <div className="field adm-field is-ro">
            <label htmlFor={`${hid}-pk`}><span className="mono">{spec.pk}</span> <small>{create ? (spec.pk === 'code' ? 'รหัสใหม่ A-Z 0-9 และ - เช่น TPU-95A' : 'ระบบออกให้อัตโนมัติ') : 'แก้ไม่ได้ (รหัสหลักที่ระบบอื่นอ้างอยู่)'}</small></label>
            {create && spec.pk === 'code'
              ? <input id={`${hid}-pk`} className="input mono" required maxLength={12} pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,11}" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="ASA-CF" />
              : <input id={`${hid}-pk`} className="input mono" disabled readOnly value={create ? 'อัตโนมัติ' : String(target.row[spec.pk])} />}
          </div>
          {spec.fields.map(f => {
            const id = `${hid}-${f.k}`, v = vals[f.k];
            const cls = `field adm-field${f.t === 'area' || f.t === 'tags' ? ' cat-wide' : ''}${!create && v !== init[f.k] ? ' is-changed' : ''}`;
            return (
              <div key={f.k} className={cls}>
                <label htmlFor={id}>{f.l} <small className="mono">{f.k}</small></label>
                {f.t === 'tech' ? (
                  <select id={id} className="input" value={v ?? 'FDM'} onChange={e => set(f.k, e.target.value)}>{TECHS.map(t => <option key={t}>{t}</option>)}</select>
                ) : f.t === 'bool' ? (
                  <select id={id} className="input" value={v ? 'true' : 'false'} onChange={e => set(f.k, e.target.value === 'true')}>
                    <option value="true">ใช่ (true)</option><option value="false">ไม่ (false)</option>
                  </select>
                ) : f.t === 'tags' ? (
                  <TagsInput id={id} value={tagsOf(v)} upper={f.k === 'supported_materials'} onChange={a => set(f.k, JSON.stringify(a))} />
                ) : f.t === 'area' ? (
                  <textarea id={id} className="input" rows={3} value={v ?? ''} onChange={e => set(f.k, e.target.value)} />
                ) : (
                  <input id={id} className={`input${f.t === 'num' ? ' mono' : ''}`} inputMode={f.t === 'num' ? 'decimal' : undefined} value={v ?? ''} onChange={e => set(f.k, e.target.value)} />
                )}
              </div>
            );
          })}
        </div>
        <div className="adm-edit-foot">
          <span className="muted">{n ? `${create ? 'เพิ่มแถวใหม่' : `แก้ ${n} ช่อง`} • ต้องใส่รหัสผ่านผู้ดูแลก่อนบันทึก • จดลง admin_audit_logs` : 'ยังไม่มีการเปลี่ยนแปลง'}</span>
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary" disabled={!n}>{create ? `เพิ่ม${spec.noun}` : 'บันทึกการแก้ไข'}</button>
        </div>
      </form>
    </Modal>
  );
}
