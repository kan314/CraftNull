/**
 * @file src/components/dashboard/PrinterBits.jsx
 * @description ชิ้นส่วนของแท็บเครื่องพิมพ์: เลือกรุ่นจากฐานข้อมูลกลาง printer_catalog, การ์ดสเปกวิศวกรรมของรุ่น และตัวแก้หัวฉีดของแต่ละเครื่อง
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/pricing.js
 */
import { useState } from 'react';
import { nKey, NOZZLE_MATS, NOZZLE_RISK, NOZZLE_SIZES, NOZZLE_USE } from '../../lib/pricing.js';

/* รายชื่อรุ่นจากฐานข้อมูลกลาง (printer_catalog) แบบค้นหา + จัดกลุ่มตามยี่ห้อ — value = catalog_id | 'custom' */
export function ModelPicker({ id, models, value, onPick }) {
  const [q, setQ] = useState('');
  const k = q.trim().toLowerCase();
  // [RULE] ร้านเลือกรุ่น SLS ไม่ได้ (เซิร์ฟเวอร์ตอบ 400) — ซ่อนจากรายการ
  const list = models.filter(m => m.technology !== 'SLS' && (m.active || m.id === value) && (!k || m.name.toLowerCase().includes(k) || m.brand.toLowerCase().includes(k) || m.id === value));
  const brands = [...new Set(list.map(m => m.brand))];
  return (
    <div className="prn-pick">
      <input className="input" type="search" aria-label="ค้นหารุ่นเครื่องพิมพ์" placeholder={`ค้นหาจาก ${models.filter(m => m.active).length} รุ่น เช่น P1S, Kobra, Neptune`} value={q}
        onChange={e => setQ(e.target.value)} />
      {k && (
        <div className="prn-hits" aria-label="รุ่นที่ค้นเจอ" aria-live="polite">
          {list.filter(m => m.id !== value).slice(0, 6).map(m => (
            <button type="button" key={m.id} onClick={() => { onPick(m); setQ(''); }}>{m.name}</button>
          ))}
          {!list.some(m => m.id !== value) && <span className="muted">ไม่พบรุ่นนี้ในฐานข้อมูล เลือก "รุ่นอื่น" แล้วพิมพ์ชื่อเอง</span>}
        </div>
      )}
      <select className="input" id={id} value={value ?? 'custom'} onChange={e => onPick(e.target.value === 'custom' ? null : models.find(m => m.id === Number(e.target.value)))}>
        {brands.map(b => (
          <optgroup key={b} label={b}>
            {list.filter(m => m.brand === b).map(m => <option key={m.id} value={m.id}>{m.name.startsWith(b) ? m.name.slice(b.length).trim() || m.name : m.name}{m.technology === 'SLA' ? ' (เรซิน)' : ''}</option>)}
          </optgroup>
        ))}
        {k && !list.length && <option disabled value="">ไม่พบรุ่น "{q}"</option>}
        <option value="custom">รุ่นอื่น (พิมพ์ชื่อเอง)</option>
      </select>
    </div>
  );
}

/* การ์ดสเปกวิศวกรรมของรุ่น (ดึงจาก printer_catalog ทันทีที่เลือก) */
export function SpecCard({ m, size, plan }) {
  if (!m) return null;
  const fdm = m.technology !== 'SLA';
  const diff = size && (size.x !== Math.floor(m.build_x) || size.y !== Math.floor(m.build_y) || size.z !== Math.floor(m.build_z));
  const n = v => Number(v).toLocaleString('th-TH', { maximumFractionDigits: 2 });
  return (
    <dl className="prn-spec">
      <div><dt>ฐานพิมพ์</dt><dd className="mono">{size ? `${size.x} × ${size.y} × ${size.z}` : `${n(m.build_x)} × ${n(m.build_y)} × ${n(m.build_z)}`} mm
        {diff && <span className="prn-diff"> (สเปกรุ่น {n(m.build_x)} × {n(m.build_y)} × {n(m.build_z)})</span>}</dd></div>
      <div><dt>{fdm ? 'Hotend & อุณหภูมิ' : 'ระบบพิมพ์'}</dt>
        <dd>{fdm ? <>{m.hotend_type || 'ไม่ระบุ'} (สูงสุด <span className="mono">{m.max_nozzle_temp_c}°C</span>) • ฐาน <span className="mono">{m.max_bed_temp_c}°C</span>
          {m.chamber_temp_c ? <> • ฮีตเตอร์ตู้ <span className="mono">{m.chamber_temp_c}°C</span></> : null} • {m.is_enclosed ? 'ตู้ปิด' : 'ตู้เปิด'}</> : <>{m.hotend_type} • เรซิน</>}</dd></div>
      <div><dt>วัสดุที่รองรับ</dt><dd className="prn-mats">{m.supported_materials.map(x => <span key={x}>{x}</span>)}</dd></div>
      <div><dt>ต้นทุนมาตรฐานจาก DB</dt>
        <dd>ค่าเสื่อม <span className="mono">฿{m.depr_per_hr.toFixed(2)}</span>/ชม. • ค่าซ่อมหัวฉีด <span className="mono">฿{m.maintenance_per_hr.toFixed(2)}</span>/ชม. • กำลังไฟ <span className="mono">{n(m.power_watts)}W</span> • เผื่อเสีย <span className="mono">{n(m.failure_rate_pct)}%</span>
          <small>{plan === 'free' ? 'ร้าน Free คิดราคาด้วยค่านี้ (ล็อกตามฐานข้อมูลกลาง)' : 'ตั้งสูงกว่านี้ได้ในแท็บต้นทุน แต่ต่ำกว่านี้ไม่ได้'}</small></dd></div>
    </dl>
  );
}

/* หัวฉีดที่เครื่องนี้มีพร้อมเปลี่ยน (shop_machine_nozzles) — ติ๊กได้หลายขนาด + ชนิดหัว + หัวที่ใส่ประจำ
   หน้า /quote ใช้ข้อมูลนี้เปิด/ปิดปุ่มขนาดหัวฉีดในตั้งค่าขั้นสูง และวัสดุผสมคาร์บอนต้องหัวเหล็กแข็ง */
export function NozzleEditor({ p, rows, busy, call }) {
  const cur = rows.length ? rows : [{ d: 0.4, material: 'Brass', is_default: true }];
  const sizes = cur.map(n => nKey(n.d)), material = cur[0].material;
  const def = nKey((cur.find(n => n.is_default) || cur[0]).d);
  const save = (next, msg) => call(`/${p.id}/nozzles`, { method: 'PUT', body: { sizes: sizes, material, default: def, ...next } }, msg);
  const toggle = k => {
    const on = sizes.includes(k);
    if (on && sizes.length === 1) return;
    const list = on ? sizes.filter(x => x !== k) : [...sizes, k];
    save({ sizes: list, default: list.includes(def) ? def : undefined }, on ? `เอาหัว ${k} mm ออกจาก ${p.name} แล้ว` : `เพิ่มหัว ${k} mm ให้ ${p.name} แล้ว`);
  };
  return (
    <fieldset className="nz">
      <legend>ขนาดหัวฉีด (Nozzle) ที่ร้านมีพร้อมเปลี่ยน</legend>
      <div className="nz-pills">
        {NOZZLE_SIZES.map(d => {
          const k = nKey(d), on = sizes.includes(k), last = on && sizes.length === 1;
          return (
            <label key={k} className={`nz-pill${on ? ' on' : ''}`} title={last ? 'ต้องมีหัวฉีดอย่างน้อย 1 ขนาด' : undefined}>
              <input type="checkbox" checked={on} disabled={busy || last} onChange={() => toggle(k)} />
              <span className="mono">{k} mm</span><small>{NOZZLE_USE[k]}{k === def && sizes.length > 1 ? ' • ใส่ประจำ' : ''}</small>
            </label>
          );
        })}
      </div>
      <div className="nz-row">
        <label htmlFor={'nzm-' + p.id}>ชนิดหัวฉีด</label>
        <select id={'nzm-' + p.id} className="input" value={material} disabled={busy} onChange={e => save({ material: e.target.value }, `เปลี่ยนเป็นหัว${NOZZLE_MATS[e.target.value]}แล้ว`)}>
          {Object.entries(NOZZLE_MATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {sizes.length > 1 && <>
          <label htmlFor={'nzd-' + p.id}>หัวที่ใส่ประจำ</label>
          <select id={'nzd-' + p.id} className="input mono" value={def} disabled={busy} onChange={e => save({ default: e.target.value }, `ตั้งหัว ${e.target.value} mm เป็นหัวประจำแล้ว`)}>
            {sizes.map(k => <option key={k} value={k}>{k} mm</option>)}
          </select>
        </>}
      </div>
      <p className="nz-note">วัสดุผสมคาร์บอน (PA-CF / PET-CF) รับได้เฉพาะเครื่องที่มีหัวเหล็กแข็ง • หัว 0.2 mm ระบบบวกเผื่อพิมพ์เสีย +{NOZZLE_RISK['0.2']}% (ตันง่าย)</p>
    </fieldset>
  );
}
