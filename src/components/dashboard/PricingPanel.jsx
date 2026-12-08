/**
 * @file src/components/dashboard/PricingPanel.jsx
 * @description แท็บ "ตั้งค่าราคา": รุ่นเครื่อง + ต้นทุนต่อชั่วโมง/ต่องาน + ระดับกำไร พร้อมตัวอย่างราคาสด — ต่ำกว่าราคากลางของ Admin ไม่ได้
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/lib/pricing.js, src/lib/api.js, src/lib/shops.js, src/lib/shipping.js, src/data/catalog.js
 *               API: /api/seller/pricing
 */
import { useEffect, useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { costBreakdown } from '../../lib/pricing.js';
import { api } from '../../lib/api.js';
import { reloadShops } from '../../lib/shops.js';
import { PLAN_LABEL_TH } from '../../lib/shipping.js';
import { fmtTHB } from '../../data/catalog.js';

/* ตั้งค่าต้นทุนและราคา (/dashboard?tab=pricing — ลิงก์ /dashboard/pricing-settings ก็มาที่นี่)
   ทุกค่าต่ำกว่าเกณฑ์ของ Admin ไม่ได้ (server/pricingBaseline.js ตรวจซ้ำ)
     Free         เลือกรุ่นเครื่อง + ค่าไฟ (≥ 3.00) + ค่าแรง + เผื่อพิมพ์เสีย (ไม่ต่ำกว่าเกณฑ์) + ระดับกำไร 3 ระดับ / ที่เหลือล็อกตามค่ากลาง
     Starter/Pro  ปรับได้ทุกช่อง ไม่ต่ำกว่าค่ากลางของรุ่นเครื่องและ Admin
   PATCH /api/seller/pricing { model_id, electricity_rate_thb, margin_level | labor_rate_per_hr, depr_per_hr, ... } */
const COST_FIELDS = [
  ['labor_rate_per_hr', 'labor_rate', 'ค่าแรง', 'บาท/ชม.', 1],
  ['depr_per_hr', 'depr_per_hr', 'ค่าเสื่อมเครื่อง', 'บาท/ชม.', 0.1],
  ['maintenance_per_hr', 'maint_per_hr', 'ค่าบำรุงรักษาและหัวฉีด', 'บาท/ชม.', 0.1],
  ['failure_rate_pct', 'fail_pct', 'เผื่อพิมพ์เสีย', '%', 0.5],
  ['misc_per_order_thb', 'misc_per_order', 'ค่าแพ็กเกจจิ้งและวัสดุสิ้นเปลือง', 'บาท/ออเดอร์', 1],
];
const ELEC_FLOOR = 3;
const FREE_EDIT = ['labor_rate_per_hr', 'failure_rate_pct'];   // ร้าน Free ปรับเองได้ (ไม่ต่ำกว่าเกณฑ์) นอกจากค่าไฟ
const LockIc = () => <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>;

export function PricingPanel({ shop, setData, go }) {
  const toast = useToast();
  const P = shop.pricing, plan = shop.saas_plan, free = plan === 'free';
  const init = () => ({
    model_id: P.model_id, electricity_rate_thb: shop.cost.elec_rate.toFixed(2), margin_level: shop.cost.margin_level || 'standard',
    margin_pct: String(shop.cost.margin_pct), ...Object.fromEntries(COST_FIELDS.map(([k, ck]) => [k, String(shop.cost[ck])])),
  });
  const [f, setF] = useState(init);
  const [warn, setWarn] = useState({});   // ช่องที่ถูกปัดกลับเป็นค่าขั้นต่ำ
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF(init()); setWarn({}); }, [shop.cost, P.model_id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const model = P.models.find(m => m.id === Number(f.model_id)) || P.models[0];
  // เกณฑ์ขั้นต่ำของรุ่นที่เลือกอยู่ในฟอร์ม (ค่าแรง/แพ็กเกจจิ้ง/กำไร มาจาก Admin, ที่เหลือมาจากรุ่นเครื่อง)
  const floors = { ...P.floors, depr_per_hr: model.depr_per_hr, maintenance_per_hr: model.maintenance_per_hr, failure_rate_pct: model.failure_rate_pct };
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setWarn(w => ({ ...w, [k]: false })); };
  // ต่ำกว่าเกณฑ์ = เตือนสีแดง แล้วปัดกลับเป็นค่าขั้นต่ำทันทีที่ออกจากช่อง
  const snap = (k, floor) => {
    const v = Number(f[k]);
    if (f[k] === '' || !Number.isFinite(v) || v < floor) { setF(x => ({ ...x, [k]: floor.toFixed(2) })); setWarn(w => ({ ...w, [k]: true })); }
  };
  const pickModel = id => {
    const m = P.models.find(x => x.id === Number(id));
    setF(x => {
      const next = { ...x, model_id: Number(id) };
      for (const [k, floor] of [['depr_per_hr', m.depr_per_hr], ['maintenance_per_hr', m.maintenance_per_hr], ['failure_rate_pct', m.failure_rate_pct]])
        if (Number(next[k]) < floor) next[k] = String(floor);   // เปลี่ยนรุ่นแล้วค่าเดิมต่ำกว่าเกณฑ์ของรุ่นใหม่ → ยกขึ้นให้
      if (free) { next.depr_per_hr = String(m.depr_per_hr); next.maintenance_per_hr = String(m.maintenance_per_hr); }   // ช่องที่ล็อก = ค่ากลางของรุ่นใหม่
      return next;
    });
  };

  const elec = Math.max(ELEC_FLOOR, Number(f.electricity_rate_thb) || 0);
  const marginPct = free ? P.free_margins[f.margin_level].pct : Math.max(P.floors.margin_pct, Number(f.margin_pct) || 0);
  const sampleCost = {
    watts: model.power_watts, elec_rate: elec, depr_per_hr: Math.max(floors.depr_per_hr, +f.depr_per_hr || 0), maint_per_hr: Math.max(floors.maintenance_per_hr, +f.maintenance_per_hr || 0),
    fail_pct: Math.max(floors.failure_rate_pct, +f.failure_rate_pct || 0), labor_rate: Math.max(floors.labor_rate_per_hr, +f.labor_rate_per_hr || 0),
    prep_mins: P.baseline.prep_mins, support_mins: P.baseline.support_mins, support_trigger: 0.1,
    misc_per_order: Math.max(floors.misc_per_order_thb, +f.misc_per_order_thb || 0), margin_pct: marginPct, min_margin_pct: P.baseline.min_margin_pct, mat_floor_kg: P.baseline.material_floor_per_kg,
  };
  const ex = costBreakdown(sampleCost, { mat: 'PLA', grams: 86, hours: 3.2, supportRatio: 0, ppg: 0.75, qty: 1 });

  const save = async e => {
    e.preventDefault();
    const body = { model_id: Number(f.model_id), electricity_rate_thb: Number(f.electricity_rate_thb) };
    if (free) { body.margin_level = f.margin_level; for (const k of FREE_EDIT) body[k] = Number(f[k]); }
    else { for (const [k] of COST_FIELDS) body[k] = Number(f[k]); body.margin_pct = Number(f.margin_pct); }
    setBusy(true);
    try { setData(await api('/api/seller/pricing', { method: 'PATCH', body })); toast('บันทึกต้นทุนแล้ว ลูกค้าเห็นราคาใหม่ทันที'); reloadShops(); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };

  const numField = (k, label, unit, step, floor, hint) => (
    <div className={`field pz-f${warn[k] ? ' is-warn' : ''}`} key={k}>
      <label htmlFor={'pz-' + k}>{label}</label>
      <div className="pz-in">
        <input className="input mono" id={'pz-' + k} type="number" inputMode="decimal" min={floor.toFixed(2)} step={step} required value={f[k]}
          onChange={e => set(k, e.target.value)} onBlur={() => snap(k, floor)} aria-describedby={`pz-${k}-h`} aria-invalid={warn[k] || Number(f[k]) < floor} />
        <span className="pz-unit">{unit}</span>
      </div>
      <small id={`pz-${k}-h`} className={warn[k] || Number(f[k]) < floor ? 'pz-err' : 'pz-hint'}>
        {warn[k] || Number(f[k]) < floor ? `ต่ำกว่าเกณฑ์ขั้นต่ำ ระบบปรับกลับเป็น ${floor.toFixed(2)} ${unit}` : hint}
      </small>
    </div>
  );

  return (
    <form className="pz" onSubmit={save}>
      <section className="card panel pz-card">
        <div className="pz-top">
          <div><h2>เครื่องพิมพ์ที่ใช้คิดราคา</h2><p className="muted">เครื่องที่เลือกรุ่นจากฐานข้อมูลในแท็บเครื่องพิมพ์ คิดค่าไฟ ค่าเสื่อม ค่าซ่อม และเผื่อเสียตามรุ่นของเครื่องนั้นเอง รุ่นที่เลือกตรงนี้ใช้เป็นเกณฑ์ขั้นต่ำของช่องด้านล่าง และใช้กับเครื่องที่พิมพ์ชื่อรุ่นเอง</p></div>
          <span className={`pz-plan is-${plan}`}>แพ็กเกจ {PLAN_LABEL_TH[plan]}</span>
        </div>
        <div className="field">
          <label htmlFor="pz-model">รุ่นเครื่องพิมพ์</label>
          <select className="input" id="pz-model" value={f.model_id} onChange={e => pickModel(e.target.value)}>
            {[...new Set(P.models.map(m => m.brand))].map(b => (
              <optgroup key={b} label={b}>
                {P.models.filter(m => m.brand === b).map(m => <option key={m.id} value={m.id}>{m.name}{m.active ? '' : ' (ปิดรับเลือกใหม่แล้ว)'}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <dl className="pz-spec">
          <div><dt>กำลังไฟ</dt><dd className="mono">{model.power_watts} W</dd></div>
          <div><dt>ค่าเสื่อม</dt><dd className="mono">{model.depr_per_hr.toFixed(2)} ฿/ชม.</dd></div>
          <div><dt>ค่าสึกหรอ</dt><dd className="mono">{model.maintenance_per_hr.toFixed(2)} ฿/ชม.</dd></div>
          <div><dt>ความเสี่ยงพิมพ์เสีย</dt><dd className="mono">{model.failure_rate_pct}%</dd></div>
        </dl>
      </section>

      <section className="card panel pz-card">
        <div className="pz-top"><div><h2>ต้นทุนของร้าน</h2><p className="muted">ทุกช่องต่ำกว่าเกณฑ์ขั้นต่ำของระบบไม่ได้ เพื่อป้องกันการตัดราคา</p></div></div>
        <div className="cost-grid pz-grid">
          <div className={`field pz-f${warn.electricity_rate_thb ? ' is-warn' : ''}`}>
            <label htmlFor="pz-elec">ค่าไฟฟ้า</label>
            <div className="pz-in">
              <input className="input mono" id="pz-elec" type="number" inputMode="decimal" min="3.00" step="0.01" required value={f.electricity_rate_thb}
                onChange={e => set('electricity_rate_thb', e.target.value)} onBlur={() => snap('electricity_rate_thb', ELEC_FLOOR)}
                aria-describedby="pz-elec-h" aria-invalid={warn.electricity_rate_thb || Number(f.electricity_rate_thb) < ELEC_FLOOR} />
              <span className="pz-unit">บาท/หน่วย</span>
            </div>
            <small id="pz-elec-h" className={warn.electricity_rate_thb || Number(f.electricity_rate_thb) < ELEC_FLOOR ? 'pz-err' : 'pz-blue'}>
              {warn.electricity_rate_thb || Number(f.electricity_rate_thb) < ELEC_FLOOR ? 'ต่ำกว่าเกณฑ์ระบบ ปรับกลับเป็น 3.00 บาท/หน่วยแล้ว' : 'ปรับได้ตามจริง (ขั้นต่ำตามเกณฑ์ระบบ 3.00 บาท/หน่วย)'}
            </small>
          </div>
          {COST_FIELDS.map(([k, , label, unit, step]) => (free && !FREE_EDIT.includes(k)
            ? <div className="field pz-f is-locked" key={k}>
                <label htmlFor={'pz-' + k}>{label}</label>
                <div className="pz-in">
                  <input className="input mono" id={'pz-' + k} value={Number(f[k]).toFixed(2)} readOnly aria-describedby="pz-lock-h" />
                  <span className="pz-unit"><LockIc />{unit}</span>
                </div>
              </div>
            : numField(k, label, unit, step, floors[k], k === 'labor_rate_per_hr'
              ? <>ขั้นต่ำ {floors[k].toFixed(2)} {unit}<br />คิดต่อชิ้น: เตรียมงาน {P.baseline.prep_mins} นาที = ฿{(P.baseline.prep_mins / 60 * sampleCost.labor_rate).toFixed(2)} (มี Support มาก +{P.baseline.support_mins} นาที = ฿{((P.baseline.prep_mins + P.baseline.support_mins) / 60 * sampleCost.labor_rate).toFixed(2)})</>
              : `ขั้นต่ำ ${floors[k].toFixed(2)} ${unit}`)))}
          {!free && numField('margin_pct', 'กำไรร้าน', '%', 1, P.floors.margin_pct, `ขั้นต่ำ ${P.floors.margin_pct}% (กำไรขั้นต่ำของระบบ)`)}
        </div>
        {free && (
          <div className="pz-upsell">
            <p id="pz-lock-h">ค่าเสื่อม ค่าบำรุงรักษา และค่าแพ็กเกจจิ้งใช้ค่ากลางของรุ่นเครื่องและของระบบ</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => go('plan')}>อัปเกรดเป็น Starter เพื่อปรับแต่งตัวเลขเหล่านี้เอง</button>
          </div>
        )}
      </section>

      {free && (
        <section className="card panel pz-card">
          <div className="pz-top"><div><h2>ระดับกำไร</h2><p className="muted">กำไรบวกเพิ่มจากต้นทุนรวม</p></div></div>
          <div className="pz-levels" role="radiogroup" aria-label="ระดับกำไร">
            {Object.entries(P.free_margins).map(([k, m]) => (
              <label key={k} className={`pz-level${f.margin_level === k ? ' is-on' : ''}`}>
                <input type="radio" name="pz-margin" value={k} checked={f.margin_level === k} onChange={() => set('margin_level', k)} />
                <b>{m.label}</b><span className="mono">+{m.pct}%</span>
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="card panel pz-card">
        <div className="pz-top"><div><h2>ตัวอย่างราคาขาย</h2><p className="muted">งาน PLA 86 g พิมพ์ 3 ชม. 12 นาที (ราคาเส้น ฿0.75/g) 1 ชิ้น</p></div></div>
        <dl className="pz-bd">
          <div><dt>ค่าเส้น</dt><dd>{ex.material.toFixed(2)}</dd></div>
          <div><dt>ค่าไฟ ({model.power_watts} W × {elec.toFixed(2)} บาท/หน่วย)</dt><dd>{ex.elec.toFixed(2)}</dd></div>
          <div><dt>ค่าเสื่อมเครื่อง</dt><dd>{ex.depr.toFixed(2)}</dd></div>
          <div><dt>ค่าบำรุงรักษาและหัวฉีด</dt><dd>{ex.maint.toFixed(2)}</dd></div>
          <div><dt>เผื่อพิมพ์เสีย {sampleCost.fail_pct}%</dt><dd>{ex.risk.toFixed(2)}</dd></div>
          <div><dt>ค่าแรง {ex.laborMins} นาที</dt><dd>{ex.labor.toFixed(2)}</dd></div>
          <div><dt>ค่าแพ็กเกจจิ้ง</dt><dd>{ex.misc.toFixed(2)}</dd></div>
          <div><dt>กำไร {marginPct}%</dt><dd>{ex.margin.toFixed(2)}</dd></div>
          <div className="is-total"><dt>ราคาขายต่อชิ้น <small>(ราคาพื้นของระบบ {fmtTHB(ex.floor)})</small></dt><dd>{fmtTHB(Math.ceil(ex.unit / 5) * 5)}</dd></div>
        </dl>
        <div className="pz-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setF(init()); setWarn({}); }}>คืนค่าที่บันทึกไว้</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกต้นทุน'}</button>
        </div>
      </section>
    </form>
  );
}
