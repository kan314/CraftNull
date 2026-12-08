/**
 * @file src/components/PromoBits.jsx
 * @description โค้ดส่วนลด (ส่วนที่ใช้ร่วมกันของร้านและแอดมิน)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies src/data/catalog.js, src/lib/api.js, src/lib/toast.jsx
 *               API: /api/seller/promos, /api/seller/plan/quote, /api/seller/plan
 *
 *   PromoForm        ฟอร์มสร้าง/แก้โค้ด (admin = เลือกขอบเขตและแพ็กเกจได้ / ร้าน = งานสั่งพิมพ์ของร้านตัวเองเท่านั้น)
 *   PromoTable       ตารางโค้ด + เปิด/ปิด + แก้ + ลบ (ลบได้เฉพาะโค้ดที่ยังไม่มีคนใช้)
 *   PromotionsPanel  /dashboard/promotions  ร้าน Starter / Pro Studio สร้างโค้ดของร้านเอง (GET/POST/PATCH/DELETE /api/seller/promos)
 *   PlanCheckout     /dashboard/billing/checkout?plan=  สรุปยอดซื้อแพ็กเกจ + ช่อง "มีโค้ดส่วนลด / รหัสพาร์ทเนอร์?"
 *                    ยอดและ QR คิดใหม่ทุกครั้งที่ใช้/เอาโค้ดออก (POST /api/seller/plan/quote → POST /api/seller/plan)
 * ส่วนลดของร้าน: ร้านออกเอง (หักจากค่าพิมพ์ของร้าน) / โค้ดแพลตฟอร์ม: CraftNull ออกให้ ร้านได้ค่าพิมพ์เต็ม
 */
import { useEffect, useRef, useState } from 'react';
import { fmtTHB, fmtTHB2 } from '../data/catalog.js';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import './promo.css';

const BLANK = { code: '', discount_type: 'PERCENT', discount_value: '10', max_discount_thb: '', min_spend_thb: '', usage_limit: '', per_user_limit: '1',
  expires_at: '', note: '', scope: 'PRINT_ORDER', plan_key: '', is_active: true };
const SCOPE_TH = { ALL: 'ทุกอย่าง', PRINT_ORDER: 'งานสั่งพิมพ์', SUBSCRIPTION: 'แพ็กเกจร้านค้า' };
const PLAN_TH = { starter: 'Starter', pro_studio: 'Pro Studio' };
const thDate = d => (d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '');
const localDay = d => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const toForm = p => ({ ...BLANK, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v == null ? '' : typeof v === 'number' ? String(v) : v])),
  expires_at: localDay(p.expires_at), plan_key: p.plan_key || '' });
// วันหมดอายุ = สิ้นวันที่เลือก (เวลาไทย)
const toBody = (f, admin) => ({
  code: f.code, discount_type: f.discount_type, discount_value: Number(f.discount_value),
  max_discount_thb: f.discount_type === 'PERCENT' ? f.max_discount_thb : '', min_spend_thb: f.min_spend_thb, usage_limit: f.usage_limit,
  per_user_limit: f.per_user_limit, expires_at: f.expires_at ? new Date(`${f.expires_at}T23:59:59+07:00`).toISOString() : '', note: f.note, is_active: f.is_active,
  ...(admin ? { scope: f.scope, plan_key: f.scope === 'PRINT_ORDER' ? '' : f.plan_key } : {}),
});

export function PromoForm({ open, initial, admin, onClose, onSubmit }) {
  const ref = useRef(null);
  const [f, setF] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open) { setF(initial ? toForm(initial) : { ...BLANK, scope: admin ? 'ALL' : 'PRINT_ORDER' }); setErr(''); if (!d.open) d.showModal(); }
    else if (d.open) d.close();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = patch => { setF(x => ({ ...x, ...patch })); setErr(''); };
  const edit = !!initial?.id, shopCode = edit && !!initial.shop_id && admin;   // แอดมินแก้โค้ดของร้าน: เปิด/ปิดได้อย่างเดียว
  const pct = f.discount_type === 'PERCENT', maxPct = admin ? 100 : 90;
  const submit = async e => {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    setBusy(true);
    try { await onSubmit(toBody(f, admin)); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  return (
    <dialog className="fl promo-dlg" ref={ref} onClose={onClose} aria-labelledby="promoT">
      <form onSubmit={submit} className="pf">
        <div className="pf-h"><h2 id="promoT">{edit ? `แก้โค้ด ${initial.code}` : admin ? 'สร้างโค้ดแพลตฟอร์ม' : 'สร้างโค้ดส่วนลดของร้าน'}</h2>
          <button type="button" className="x" aria-label="ปิด" onClick={() => ref.current.close()}>×</button></div>
        {shopCode && <p className="pf-note">โค้ดนี้เป็นของร้าน {initial.shop_name || initial.shop_id} แอดมินเปิดหรือปิดใช้งานได้อย่างเดียว</p>}
        <fieldset disabled={shopCode} className="pf-grid">
          <label className="pf-wide">โค้ด<input className="input mono" required pattern="[A-Za-z0-9_\-]{3,24}" maxLength={24} disabled={edit} value={f.code}
            onChange={e => set({ code: e.target.value.toUpperCase().replace(/\s/g, '') })} placeholder="เช่น NEWYEAR10" title="ตัวอักษรอังกฤษ ตัวเลข - หรือ _ ยาว 3–24 ตัว" /></label>
          {admin && <label>ใช้กับ<select className="input" value={f.scope} onChange={e => set({ scope: e.target.value })}>
            {Object.entries(SCOPE_TH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
          {admin && f.scope !== 'PRINT_ORDER' && <label>เฉพาะแพ็กเกจ<select className="input" value={f.plan_key} onChange={e => set({ plan_key: e.target.value })}>
            <option value="">ทุกแพ็กเกจ</option><option value="starter">Starter</option><option value="pro_studio">Pro Studio</option></select></label>}
          <label>ชนิดส่วนลด<select className="input" value={f.discount_type} onChange={e => set({ discount_type: e.target.value })}>
            <option value="PERCENT">เปอร์เซ็นต์ (%)</option><option value="FIXED_THB">จำนวนบาท (฿)</option></select></label>
          <label>{pct ? 'ลดกี่ %' : 'ลดกี่บาท'}<input className="input mono" type="number" required min="0.01" step="0.01" max={pct ? maxPct : 100000}
            value={f.discount_value} onChange={e => set({ discount_value: e.target.value })} /></label>
          {pct && <label>ลดสูงสุด (บาท)<input className="input mono" type="number" min="1" step="0.01" placeholder="ไม่จำกัด" value={f.max_discount_thb} onChange={e => set({ max_discount_thb: e.target.value })} /></label>}
          <label>ยอดขั้นต่ำ (บาท)<input className="input mono" type="number" min="0" step="0.01" placeholder="ไม่มี" value={f.min_spend_thb} onChange={e => set({ min_spend_thb: e.target.value })} /></label>
          <label>สิทธิ์ทั้งหมด (ครั้ง)<input className="input mono" type="number" min={Math.max(1, initial?.used_count || 0)} step="1" placeholder="ไม่จำกัด" value={f.usage_limit} onChange={e => set({ usage_limit: e.target.value })} /></label>
          <label>ใช้ได้ต่อคน (ครั้ง)<input className="input mono" type="number" min="1" step="1" required value={f.per_user_limit} onChange={e => set({ per_user_limit: e.target.value })} /></label>
          <label>หมดอายุ (สิ้นวัน)<input className="input mono" type="date" min={edit ? undefined : localDay(new Date())} value={f.expires_at} onChange={e => set({ expires_at: e.target.value })} /></label>
          <label className="pf-wide">หมายเหตุ (ลูกค้าเห็น)<input className="input" maxLength={140} value={f.note} onChange={e => set({ note: e.target.value })} placeholder="เช่น ส่วนลดลูกค้าใหม่ เดือนมกราคม" /></label>
        </fieldset>
        <label className="pf-check"><input type="checkbox" checked={f.is_active} onChange={e => set({ is_active: e.target.checked })} /> เปิดใช้งาน</label>
        {!admin && <p className="pf-note">ร้านเป็นผู้ออกส่วนลดนี้เอง ยอดที่ร้านได้รับคิดจากราคาหลังหักโค้ด ส่วนลดสูงสุด 90%</p>}
        {err && <p className="pf-err" role="alert">{err}</p>}
        <div className="pf-acts">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current.close()}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : edit ? 'บันทึก' : 'สร้างโค้ด'}</button>
        </div>
      </form>
    </dialog>
  );
}

export function PromoTable({ list, admin, onEdit, onToggle, onDelete }) {
  if (!list.length) return <p className="muted promo-empty">ยังไม่มีโค้ดส่วนลด</p>;
  return (
    <div className="tbl-wrap"><table className="q promo-tbl">
      <thead><tr><th>โค้ด</th><th>ส่วนลด</th>{admin && <th>ใช้กับ</th>}<th>เงื่อนไข</th><th>ใช้แล้ว</th><th>สถานะ</th><th /></tr></thead>
      <tbody>{list.map(p => {
        const state = !p.is_active ? ['off', 'ปิดอยู่'] : p.expired ? ['off', 'หมดอายุ'] : p.usage_limit && p.used_count >= p.usage_limit ? ['off', 'สิทธิ์หมด'] : ['on', 'ใช้งานได้'];
        return (
          <tr key={p.id}>
            <td><b className="mono">{p.code}</b>{p.note && <small className="promo-sub">{p.note}</small>}</td>
            <td>{p.label}</td>
            {admin && <td>{p.shop_id ? `ร้าน ${p.shop_name || p.shop_id}` : SCOPE_TH[p.scope]}{p.plan_key ? ` (${PLAN_TH[p.plan_key]})` : ''}</td>}
            <td className="promo-cond">{[p.min_spend_thb > 0 && `ขั้นต่ำ ${fmtTHB(p.min_spend_thb)}`, `${p.per_user_limit} ครั้ง/คน`, p.expires_at && `ถึง ${thDate(p.expires_at)}`].filter(Boolean).join(' • ')}</td>
            <td className="mono">{p.used_count}{p.usage_limit ? `/${p.usage_limit}` : ''}</td>
            <td><span className={`promo-st is-${state[0]}`}>{state[1]}</span></td>
            <td className="promo-acts">
              <button type="button" onClick={() => onToggle(p)}>{p.is_active ? 'ปิด' : 'เปิด'}</button>
              <button type="button" onClick={() => onEdit(p)}>{admin && p.shop_id ? 'ดู' : 'แก้'}</button>
              {onDelete && !p.used_count && <button type="button" onClick={() => onDelete(p)}>ลบ</button>}
            </td>
          </tr>
        );
      })}</tbody>
    </table></div>
  );
}

/* ---------- /dashboard/promotions ---------- */
export function PromotionsPanel({ go }) {
  const toast = useToast();
  const [d, setD] = useState(null);   // { plan, can, promos }
  const [err, setErr] = useState('');
  const [form, setForm] = useState(null);   // null = ปิด / {} = ใหม่ / promo = แก้
  const load = () => api('/api/seller/promos').then(setD).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const upsert = async body => {
    const isNew = !form.id;
    const p = await api('/api/seller/promos' + (isNew ? '' : `/${form.id}`), { method: isNew ? 'POST' : 'PATCH', body });
    setForm(null); toast(isNew ? `สร้างโค้ด ${p.code} แล้ว ลูกค้าใช้ที่หน้าประเมินราคาได้ทันที` : `บันทึกโค้ด ${p.code} แล้ว`); load();
  };
  const toggle = async p => {
    try { await api(`/api/seller/promos/${p.id}`, { method: 'PATCH', body: { is_active: !p.is_active } }); toast(p.is_active ? `ปิดโค้ด ${p.code} แล้ว` : `เปิดโค้ด ${p.code} แล้ว`); load(); }
    catch (e) { toast(e.message); }
  };
  const del = async p => {
    if (!window.confirm(`ลบโค้ด ${p.code}? ลบแล้วกู้คืนไม่ได้`)) return;
    try { await api(`/api/seller/promos/${p.id}`, { method: 'DELETE', body: {} }); toast(`ลบโค้ด ${p.code} แล้ว`); load(); }
    catch (e) { toast(e.message); }
  };
  if (err) return <p className="muted">{err}</p>;
  if (!d) return <p className="muted">กำลังโหลด…</p>;
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {!d.can && (
        <div className="card locked-card">
          <span className="lk" aria-hidden="true"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="4" y="9" width="12" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg></span>
          <div><strong>ใช้ได้ในแพ็กเกจ Starter ขึ้นไป</strong><p>สร้างโค้ดส่วนลดของร้านเอง เช่น ลด 10% สำหรับลูกค้าใหม่ หรือลด ฿50 เมื่อสั่งครบ ฿500 ลูกค้าใส่โค้ดที่หน้าประเมินราคาแล้วเห็นราคาลดทันที</p></div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => go('plan')}>ดูแพ็กเกจ</button>
        </div>
      )}
      <section className="card panel">
        <div className="promo-head">
          <div><h2>โค้ดส่วนลดของร้าน</h2><p className="muted">ลูกค้าใส่โค้ดที่หน้าประเมินราคา ใช้ได้เฉพาะงานที่สั่งกับร้านนี้ ใช้ร่วมกับส่วนลดสั่งหลายชิ้นได้ ร้านเป็นผู้ออกส่วนลดเอง</p></div>
          {d.can && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({})}>สร้างโค้ด</button>}
        </div>
        <PromoTable list={d.promos} onEdit={p => (d.can ? setForm(p) : go('plan'))} onToggle={p => (d.can ? toggle(p) : go('plan'))} onDelete={d.can ? del : null} />
      </section>
      <PromoForm open={!!form} initial={form?.id ? form : null} onClose={() => setForm(null)} onSubmit={upsert} />
    </div>
  );
}

/* ---------- /dashboard/billing/checkout?plan= ---------- */
export function PlanCheckout({ planKey, onBack, onPay, onActivated }) {
  const toast = useToast();
  const [q, setQ] = useState(null);
  const [err, setErr] = useState('');
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [busy, setBusy] = useState(false);
  const quote = async promo_code => {
    const r = await api('/api/seller/plan/quote', { body: { plan: planKey, promo_code: promo_code || undefined } });
    setQ(r); return r;
  };
  useEffect(() => { quote().catch(e => setErr(e.message)); }, [planKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const apply = async e => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!c) return;
    setBusy(true); setCodeErr('');
    try { const r = await quote(c); setCode(''); toast(`ใช้โค้ด ${r.promo.code} แล้ว ยอดชำระ ${fmtTHB2(r.amount)}`); }
    catch (x) { setCodeErr(x.message); }
    finally { setBusy(false); }
  };
  const drop = () => quote().catch(e => toast(e.message));
  // สร้างรายการชำระตามยอดล่าสุด (เปลี่ยนโค้ด = รายการใหม่ QR ใหม่ รายการค้างเก่ายกเลิกให้อัตโนมัติ)
  const pay = async () => {
    setBusy(true);
    try {
      const r = await api('/api/seller/plan', { body: { plan: planKey, promo_code: q.promo?.code || undefined } });
      if (r.activated) { toast(`เปิดใช้ ${q.label} แล้ว (โค้ด ${q.promo.code})`); await onActivated(); }
      else onPay(r.payment);
    } catch (x) { toast(x.message); }
    finally { setBusy(false); }
  };
  if (err) return <div className="card panel narrow"><p className="pf-err">{err}</p><button type="button" className="btn btn-secondary" onClick={onBack}>กลับไปหน้าแพ็กเกจ</button></div>;
  if (!q) return <p className="muted">กำลังคิดยอด…</p>;
  return (
    <div className="narrow">
      <section className="card panel plan-co">
        <button type="button" className="plan-co-back" onClick={onBack}>‹ กลับไปหน้าแพ็กเกจ</button>
        <h2>อัปเกรดเป็น {q.label}</h2>
        <dl className="plan-co-lines">
          <div><dt>แพ็กเกจ {q.label} 30 วัน</dt><dd className="mono">{fmtTHB2(q.price)}</dd></div>
          {q.promo && <div className="is-disc"><dt>ส่วนลดโค้ด ({q.promo.code}) {q.promo.label}
            <button type="button" className="plan-co-x" aria-label={`ไม่ใช้โค้ด ${q.promo.code}`} title="ไม่ใช้โค้ดนี้" onClick={drop}>×</button></dt>
            <dd className="mono">-{fmtTHB2(q.discount)}</dd></div>}
          <div className="is-total"><dt>ยอดชำระ</dt><dd className="mono">{fmtTHB2(q.amount)}</dd></div>
        </dl>
        {q.promo?.note && <p className="plan-co-note">{q.promo.note}</p>}
        {!q.promo && (
          <form className="plan-co-code" onSubmit={apply}>
            <label htmlFor="planCode">มีโค้ดส่วนลด / รหัสพาร์ทเนอร์?</label>
            <div>
              <input id="planCode" className="input mono" value={code} maxLength={24} autoComplete="off" spellCheck={false} aria-invalid={!!codeErr}
                placeholder="ใส่โค้ดส่วนลดหรือรหัสพาร์ทเนอร์" onChange={e => { setCode(e.target.value.toUpperCase()); setCodeErr(''); }} />
              <button type="submit" className="promo-go" disabled={!code.trim() || busy}>{busy ? 'กำลังตรวจ…' : 'ใช้โค้ด'}</button>
            </div>
            {codeErr && <p className="pf-err" role="alert">{codeErr}</p>}
          </form>
        )}
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={pay}>
          {q.amount <= 0 ? `เปิดใช้ ${q.label} ฟรี` : `ชำระ ${fmtTHB2(q.amount)} ด้วย QR พร้อมเพย์`}</button>
        <p className="muted plan-co-foot">ต่ออายุก่อนหมด วันใช้งานต่อจากวันหมดอายุเดิม เมื่อหมดอายุร้านกลับเป็น Free อัตโนมัติ ข้อมูลร้านไม่หาย</p>
      </section>
    </div>
  );
}
