/**
 * @file src/pages/AdminPricing.jsx
 * @description /admin/pricing-baseline ราคากลางขั้นต่ำของทั้งระบบ (Super Admin)
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies src/components/SudoPasswordModal.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/pricing.js, src/lib/toast.jsx, src/data/catalog.js
 *               API: /api/admin/pricing-baseline
 *
 * ส่วนที่ 1  รุ่นเครื่องพิมพ์: ย้ายไปจัดการที่ /admin/printers (ฐานข้อมูลกลางสเปกเครื่องพิมพ์ src/pages/AdminPrinters.jsx)
 * ส่วนที่ 2  ราคากลาง: ค่าไฟเริ่มต้น (เพดานต่ำสุด 3.00 ล็อกไว้) ค่าแรง เวลาเตรียมงาน เวลาแกะ Support
 *           ค่าแพ็กเกจจิ้ง กำไรขั้นต่ำ ราคาเส้นขั้นต่ำต่อกิโลกรัม
 * บันทึกทั้งสองส่วนพร้อมกัน → ใส่รหัสผู้ดูแลทุกครั้ง → PUT /api/admin/pricing-baseline
 * เซิร์ฟเวอร์เขียน admin_audit_logs (ค่าเดิม → ค่าใหม่) และทุกร้าน/หน้าประเมินราคาใช้ค่าใหม่ทันที
 */

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { costBreakdown } from '../lib/pricing.js';
import { useToast } from '../lib/toast.jsx';
import { fmtTHB } from '../data/catalog.js';
import '../components/admin.css';
import './admin-db.css';
import './admin-pricing.css';

// วัสดุทุกชนิดตามที่เซิร์ฟเวอร์ส่งมา (materials_catalog) — ไม่ฝังรายการในโค้ด
const matsOf = b => Object.keys(b.material_floor_per_kg || {});
const BASE_FIELDS = [
  ['electricity_default_thb', 'ค่าไฟฟ้ามาตรฐานเริ่มต้น', 'บาท/หน่วย', 0.01, 'ร้านที่ยังไม่ได้ตั้งค่าไฟเองใช้ค่านี้'],
  ['labor_rate_per_hr', 'ค่าแรงขั้นต่ำ', 'บาท/ชม.', 1, 'ทุกร้านตั้งต่ำกว่านี้ไม่ได้ คิดต่อชิ้นตามเวลาเตรียมงาน (+ เวลาแกะ Support)'],
  ['base_prep_mins', 'เวลาเตรียมไฟล์และเก็บงานเริ่มต้น', 'นาที/ชิ้น', 1, 'สไลซ์ไฟล์ ตั้งเครื่อง แกะชิ้นงานออกจากฐาน'],
  ['support_extra_mins', 'เวลาบวกเพิ่มกรณีมี Support', 'นาที', 1, 'บวกเมื่อ Support หนักเกิน 10% ของชิ้นงาน'],
  ['misc_overhead_per_order', 'ค่าอุปกรณ์สิ้นเปลืองและแพ็กเกจจิ้งขั้นต่ำ', 'บาท/ออเดอร์', 1, 'กล่อง กันกระแทก กาว/สเปรย์ติดฐาน ค่าจัดการ'],
  ['min_margin_pct', 'กำไรขั้นต่ำของระบบ (ราคาพื้น)', '%', 1, 'ราคาที่ลูกค้าเห็นจะไม่ต่ำกว่าต้นทุนรวม + กำไรนี้'],
];
const ACTION_TH = { UPDATE_BASELINE: 'แก้ราคากลาง', ADD_PRINTER_MODEL: 'เพิ่มรุ่นเครื่อง', UPDATE_PRINTER_MODEL: 'แก้รุ่นเครื่อง' };
const thTime = d => new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const Lock = () => <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>;

/* ข้อมูลจากเซิร์ฟเวอร์ → ค่าในฟอร์ม (เก็บเป็นข้อความ ให้พิมพ์ทศนิยมได้ระหว่างพิมพ์) */
const toForm = d => ({
  baseline: { ...Object.fromEntries(BASE_FIELDS.map(([k]) => [k, String(d.baseline[k])])),
    material_floor_per_kg: Object.fromEntries(matsOf(d.baseline).map(k => [k, String(d.baseline.material_floor_per_kg[k] ?? 0)])) },
  models: d.models,   // อ่านอย่างเดียว (แก้ที่ /admin/printers) ใช้ทำตัวอย่างราคาพื้น
});
const toBody = f => ({
  baseline: { ...Object.fromEntries(BASE_FIELDS.map(([k]) => [k, Number(f.baseline[k])])),
    material_floor_per_kg: Object.fromEntries(matsOf(f.baseline).map(k => [k, Number(f.baseline.material_floor_per_kg[k])])) },
});

export default function AdminPricing() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState('');

  const load = () => api('/api/admin/pricing-baseline').then(d => { setData(d); setForm(toForm(d)); }).catch(e => setErr(e.message));
  useEffect(() => { if (ready && user?.role === 'SUPER_ADMIN') load(); }, [ready, user?.role]);   // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = useMemo(() => data && form && JSON.stringify(toBody(form)) !== JSON.stringify(toBody(toForm(data))), [data, form]);
  useEffect(() => {
    if (!dirty) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ตัวอย่างราคาพื้น: งาน PLA 86 g พิมพ์ 3 ชม. 12 นาที บนรุ่นแรกที่เปิดใช้ (ค่าไฟตามค่าเริ่มต้น กำไรขั้นต่ำของระบบ)
  const sample = useMemo(() => {
    if (!form) return null;
    const m = form.models.find(x => x.active && +x.lifespan_hours > 0) || null;
    if (!m) return null;
    const b = form.baseline;
    const c = { watts: +m.power_watts, elec_rate: Math.max(3, +b.electricity_default_thb), depr_per_hr: +m.baseline_price_thb / +m.lifespan_hours,
      maint_per_hr: +m.maintenance_per_hr, fail_pct: +m.failure_rate_pct, labor_rate: +b.labor_rate_per_hr, prep_mins: +b.base_prep_mins,
      support_mins: +b.support_extra_mins, support_trigger: 0.1, misc_per_order: +b.misc_overhead_per_order, margin_pct: +b.min_margin_pct,
      min_margin_pct: +b.min_margin_pct, mat_floor_kg: { PLA: +b.material_floor_per_kg.PLA } };
    return { model: m.name, ...costBreakdown(c, { mat: 'PLA', grams: 86, hours: 3.2, supportRatio: 0, ppg: 0, qty: 1 }) };
  }, [form]);

  const setB = (k, v) => setForm(f => ({ ...f, baseline: { ...f.baseline, [k]: v } }));
  const setMat = (k, v) => setForm(f => ({ ...f, baseline: { ...f.baseline, material_floor_per_kg: { ...f.baseline.material_floor_per_kg, [k]: v } } }));

  const save = e => {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    sudo.run(async () => {
      const d = await api('/api/admin/pricing-baseline', { method: 'PUT', body: toBody(form) });
      setData(d); setForm(toForm(d));
      toast('บันทึกราคากลางแล้ว ทุกร้านและหน้าประเมินราคาใช้ค่าใหม่ทันที');
    }, { title: 'ยืนยันการอัปเดตราคากลางทั้งระบบ', desc: 'ค่าที่บันทึกจะเป็นราคาขั้นต่ำของทุกร้านทันที และถูกบันทึกลงประวัติผู้ดูแล ใส่รหัสผ่านผู้ดูแลเพื่อยืนยัน', purpose: 'pricing-baseline' });
  };

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="pg-adb">
        <main className="adb-gate card">
          <h1>ราคากลางขั้นต่ำของระบบ</h1>
          <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบก่อน'}</p>
          {!user && <Link className="btn btn-primary" to="/login?next=/admin/pricing-baseline">เข้าสู่ระบบ</Link>}
          <Link to="/" className="adb-back">กลับหน้าแรก</Link>
        </main>
      </div>
    );
  }

  return (
    <div className="pg-adb pg-apr">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>ราคากลางขั้นต่ำของระบบ</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/database" className="apr-toplink">คอนโซลฐานข้อมูล</Link>
      </header>

      {err && <main className="adb-gate card"><p className="adb-alert">{err}</p></main>}
      {!form && !err && <main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main>}

      {form && (
        <form className="apr-main" onSubmit={save} noValidate={false}>
          <section className="apr-intro">
            <p>ค่าในหน้านี้คือ <b>ราคาฐานขั้นต่ำ</b> ของทุกร้านทั้ง 3 แพ็กเกจ ร้านตั้งต้นทุนหรือกำไรต่ำกว่านี้ไม่ได้ ถ้าปรับขึ้น ร้านที่ตั้งต่ำกว่าจะถูกยกขึ้นตามอัตโนมัติ</p>
          </section>

          {/* ---------- รุ่นเครื่องพิมพ์: ย้ายไปฐานข้อมูลกลาง /admin/printers ---------- */}
          <section className="card apr-card" aria-labelledby="apr-m">
            <div className="apr-head">
              <div><h2 id="apr-m">รุ่นเครื่องพิมพ์</h2><p>สเปกและต้นทุนกลางของ {data.models.length} รุ่น (ค่าเสื่อม ค่าซ่อมหัวฉีด กำลังไฟ เผื่อเสีย ขนาดฐานพิมพ์) อยู่ในฐานข้อมูลกลางสเปกเครื่องพิมพ์</p></div>
              <Link className="btn btn-secondary btn-sm" to="/admin/printers">จัดการรุ่นเครื่องพิมพ์</Link>
            </div>
          </section>

          {/* ---------- ส่วนที่ 2: ราคากลางและค่าแรงขั้นต่ำ ---------- */}
          <section className="card apr-card" aria-labelledby="apr-b">
            <div className="apr-head"><div><h2 id="apr-b">ราคากลางและค่าแรงขั้นต่ำ</h2><p>ใช้กับทุกร้าน ร้าน Free ใช้ค่าเหล่านี้คิดราคาให้อัตโนมัติ</p></div></div>
            <div className="apr-grid">
              {BASE_FIELDS.slice(0, 1).map(F)}
              <div className="field apr-locked">
                <label htmlFor="apr-floor">เพดานค่าไฟต่ำสุด (Hard Floor)</label>
                <div className="apr-in"><input id="apr-floor" className="input mono" value={data.electricity_floor_thb.toFixed(2)} readOnly aria-describedby="apr-floor-h" /><span className="apr-unit"><Lock /> บาท/หน่วย</span></div>
                <small id="apr-floor-h">ล็อกไว้ ทุกร้านตั้งค่าไฟต่ำกว่านี้ไม่ได้</small>
              </div>
              {BASE_FIELDS.slice(1).map(F)}
            </div>

            <h3 className="apr-sub">ราคาวัสดุขั้นต่ำแยกตามชนิดเส้น <span>บาท/กก.</span></h3>
            <div className="apr-mats">
              {matsOf(form.baseline).map(k => (
                <div className="field" key={k}>
                  <label htmlFor={`apr-mat-${k}`}>{k}</label>
                  <input id={`apr-mat-${k}`} className="input mono" type="number" inputMode="decimal" required min={0} max={10000} step={1}
                    value={form.baseline.material_floor_per_kg[k]} onChange={e => setMat(k, e.target.value)} />
                </div>
              ))}
            </div>
            <p className="apr-note">ร้านตั้งราคาเส้นต่อกรัมต่ำกว่านี้ไม่ได้ และสูตรคิดราคาใช้ค่าที่สูงกว่าระหว่างราคาของร้านกับราคานี้</p>
          </section>

          {sample && (
            <section className="card apr-card apr-sample" aria-labelledby="apr-s">
              <div className="apr-head"><div><h2 id="apr-s">ตัวอย่างราคาพื้น</h2><p>งาน PLA 86 g พิมพ์ 3 ชม. 12 นาที บน {sample.model || 'รุ่นแรกที่เปิดใช้'} • ค่าไฟเริ่มต้น • กำไรขั้นต่ำของระบบ</p></div></div>
              <dl className="apr-bd">
                <div><dt>ค่าเส้น</dt><dd>{sample.material.toFixed(2)}</dd></div>
                <div><dt>ค่าไฟ</dt><dd>{sample.elec.toFixed(2)}</dd></div>
                <div><dt>ค่าเสื่อมเครื่อง</dt><dd>{sample.depr.toFixed(2)}</dd></div>
                <div><dt>ค่าบำรุงรักษา</dt><dd>{sample.maint.toFixed(2)}</dd></div>
                <div><dt>เผื่อพิมพ์เสีย</dt><dd>{sample.risk.toFixed(2)}</dd></div>
                <div><dt>ค่าแรง {sample.laborMins} นาที</dt><dd>{sample.labor.toFixed(2)}</dd></div>
                <div><dt>ค่าแพ็กเกจจิ้ง</dt><dd>{sample.misc.toFixed(2)}</dd></div>
                <div className="is-total"><dt>ราคาพื้น (ต้นทุน {sample.cost.toFixed(2)} + กำไร {form.baseline.min_margin_pct}%)</dt><dd>{fmtTHB(sample.floor)}</dd></div>
              </dl>
            </section>
          )}

          {data.history?.length > 0 && (
            <section className="card apr-card" aria-labelledby="apr-h">
              <div className="apr-head"><div><h2 id="apr-h">ประวัติการแก้ไขล่าสุด</h2><p>บันทึกใน admin_audit_logs ทุกครั้ง</p></div></div>
              <ul className="apr-hist">
                {data.history.map((h, i) => <li key={i}><span className="mono">{thTime(h.created_at)}</span><b>{ACTION_TH[h.action_type] || h.action_type}</b><span>{h.admin_name || 'ผู้ดูแล'}</span></li>)}
              </ul>
            </section>
          )}

          <div className="apr-foot">
            <span className={dirty ? 'apr-dirty' : 'muted'}>{dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'ยังไม่มีการแก้ไข'}</span>
            <button type="button" className="btn btn-secondary" disabled={!dirty} onClick={() => setForm(toForm(data))}>ยกเลิกการแก้ไข</button>
            <button type="submit" className="btn btn-primary" disabled={!dirty}>บันทึกและอัปเดตราคากลางทั้งระบบ</button>
          </div>
        </form>
      )}
      {sudo.modal}
    </div>
  );

  function F([k, label, unit, step, hint]) {
    return (
      <div className="field" key={k}>
        <label htmlFor={`apr-${k}`}>{label}</label>
        <div className="apr-in">
          <input id={`apr-${k}`} className="input mono" type="number" inputMode="decimal" required step={step}
            min={k === 'electricity_default_thb' ? data.electricity_floor_thb : 0} value={form.baseline[k]} onChange={e => setB(k, e.target.value)} aria-describedby={`apr-${k}-h`} />
          <span className="apr-unit">{unit}</span>
        </div>
        <small id={`apr-${k}-h`}>{hint}</small>
      </div>
    );
  }
}
