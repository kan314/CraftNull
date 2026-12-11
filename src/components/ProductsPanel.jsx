/**
 * @file src/components/ProductsPanel.jsx
 * @description หลังบ้านร้าน แท็บ "สินค้าขาย" (/dashboard?tab=products, /dashboard/products)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/data/catalog.js, src/lib/api.js, src/lib/customizer.js, src/lib/materials.js, src/lib/toast.jsx,
 *               src/components/CustomizerThumb.jsx, src/components/ProductBits.jsx
 *               API: /api/seller/products, /api/seller/works
 *
 * ปุ่ม "+ นำผลงานมาตั้งขายเป็นสินค้า" → เลือกรูปจากผลงานที่มีอยู่ (ไม่ต้องอัปโหลดใหม่) → ตั้งราคา ตัวเลือก สต็อก
 * และเปิด/ปิดโหมด "ให้ลูกค้าใส่ข้อความ/รูปภาพเองได้ (Customizer)"
 * API: /api/seller/products (server/products.js) + /api/seller/works (รูปผลงาน)
 */

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MATERIAL_LIST, techOf } from '../data/catalog.js';
import { api } from '../lib/api.js';
import { TEMPLATE_OPTS } from '../lib/customizer.js';
import { useMaterials } from '../lib/materials.js';
import { useToast } from '../lib/toast.jsx';
import CustomizerThumb from './CustomizerThumb.jsx';
import { priceText } from './ProductBits.jsx';
import './products-panel.css';

const CZ_DEFAULT = { enabled: false, template: 'keychain', allow_text: true, allow_image: false, max_chars: 16, default_text: 'CraftNull', width_mm: 60, height_mm: 22, thickness_mm: 3, dual_color: true, fee_thb: 0 };
const EMPTY = { portfolio_item_id: null, gallery_item_ids: [], title: '', description: '', base_price_thb: '', stock_mode: 'MADE_TO_ORDER', stock_qty: 0,
  material: 'PLA', color_from_stock: false, grams_per_unit: 20, size_text: '', care_text: '', lead_days: 3, is_active: true,
  vars: [{ name: 'ขนาด', text: '' }, { name: '', text: '' }], cz: CZ_DEFAULT };

/* "S 40 mm, L 60 mm +50" ⇄ [{ label, add }] */
const parseOpts = t => t.split(',').map(s => s.trim()).filter(Boolean).map(s => { const m = s.match(/^(.*?)(?:\s*\+\s*฿?\s*(\d+))?$/); return { label: m[1].trim(), add: Number(m[2]) || 0 }; }).filter(o => o.label);
const optsText = os => os.map(o => (o.add ? `${o.label} +${o.add}` : o.label)).join(', ');
const toForm = p => ({
  ...EMPTY, ...p, base_price_thb: p.price,
  vars: [...p.variants.map(g => ({ name: g.name, text: optsText(g.options) })), { name: '', text: '' }].slice(0, Math.max(2, p.variants.length)),
  cz: p.customizer ? { ...CZ_DEFAULT, ...p.customizer, enabled: true } : CZ_DEFAULT, gallery_item_ids: p.gallery_item_ids || [],
});

function ProductForm({ works, initial, onDone, onCancel }) {
  const toast = useToast();
  const [f, setF] = useState(initial || EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = patch => setF(x => ({ ...x, ...patch }));
  const setCz = patch => setF(x => ({ ...x, cz: { ...x.cz, ...patch } }));
  const pickWork = w => set({ portfolio_item_id: w?.showcase_id ?? null, ...(w && !f.title ? { title: w.title } : {}), ...(w && !initial ? { material: w.material_used } : {}),
    gallery_item_ids: f.gallery_item_ids.filter(i => i !== w?.showcase_id) });
  const fdm = MATERIAL_LIST.filter(m => techOf(m) !== 'SLS');
  const save = async e => {
    e.preventDefault(); setErr(''); setBusy(true);
    const body = {
      portfolio_item_id: f.portfolio_item_id, gallery_item_ids: f.gallery_item_ids, title: f.title, description: f.description, base_price_thb: Number(f.base_price_thb),
      stock_mode: f.stock_mode, stock_qty: Number(f.stock_qty) || 0, material: f.material, color_from_stock: f.color_from_stock, grams_per_unit: Number(f.grams_per_unit) || 20,
      size_text: f.size_text, care_text: f.care_text, lead_days: Number(f.lead_days), is_active: f.is_active,
      variants: f.vars.map(v => ({ name: v.name.trim(), options: parseOpts(v.text) })).filter(v => v.name && v.options.length),
      customizer_config: f.cz.enabled ? { ...f.cz, max_chars: Number(f.cz.max_chars), width_mm: Number(f.cz.width_mm), height_mm: Number(f.cz.height_mm), thickness_mm: Number(f.cz.thickness_mm), fee_thb: Number(f.cz.fee_thb) || 0 } : null,
    };
    try {
      const p = initial?.id ? await api(`/api/seller/products/${initial.id}`, { method: 'PATCH', body }) : await api('/api/seller/products', { body });
      toast(initial?.id ? 'บันทึกสินค้าแล้ว' : p.is_active ? 'ตั้งขายแล้ว ลูกค้าเห็นในหน้าร้านทันที' : 'บันทึกสินค้าแล้ว (ยังซ่อนอยู่)');
      onDone(p);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const main = works.find(w => w.showcase_id === f.portfolio_item_id);

  return (
    <form className="card panel pp-form" onSubmit={save}>
      <h2 style={{ fontSize: 18 }}>{initial?.id ? `แก้ไขสินค้า: ${initial.title}` : 'นำผลงานมาตั้งขายเป็นสินค้า'}</h2>
      <fieldset className="pp-sec">
        <legend>1. เลือกรูปสินค้าจากผลงานของร้าน</legend>
        {works.length ? (
          <div className="pp-works" role="radiogroup" aria-label="ผลงานที่ใช้เป็นรูปสินค้า">
            {works.map(w => (
              <button key={w.showcase_id} type="button" role="radio" aria-checked={f.portfolio_item_id === w.showcase_id} className={f.portfolio_item_id === w.showcase_id ? 'is-on' : ''} onClick={() => pickWork(w)} title={w.title}>
                {w.image_url ? <img loading="lazy" decoding="async" src={w.image_url} alt="" /> : <span className="pp-sw" style={{ background: w.color }} />}<span>{w.title}</span>
              </button>
            ))}
            <button type="button" role="radio" aria-checked={f.portfolio_item_id === null} className={`pp-none${f.portfolio_item_id === null ? ' is-on' : ''}`} onClick={() => { pickWork(null); setCz({ enabled: true }); }}>
              <CustomizerThumb cfg={f.cz} /><span>ไม่ใช้รูปผลงาน (ใช้ภาพ 3D จากตัวปรับแต่ง)</span>
            </button>
          </div>
        ) : <p className="muted" style={{ fontSize: 14 }}>ร้านยังไม่มีผลงาน <Link to="/dashboard?tab=works">โพสต์ผลงานก่อน</Link> หรือขายสินค้าที่ลูกค้าปรับแต่งเองได้โดยไม่ต้องใช้รูป</p>}
        {main && works.length > 1 && (
          <div className="pp-gal">
            <span className="muted" style={{ fontSize: 13.5 }}>รูปมุมอื่นในแกลเลอรี (ไม่บังคับ):</span>
            {works.filter(w => w.showcase_id !== main.showcase_id && w.image_url).map(w => (
              <label key={w.showcase_id} className="pp-chip"><input type="checkbox" checked={f.gallery_item_ids.includes(w.showcase_id)}
                onChange={e => set({ gallery_item_ids: e.target.checked ? [...f.gallery_item_ids, w.showcase_id] : f.gallery_item_ids.filter(i => i !== w.showcase_id) })} /><img loading="lazy" decoding="async" src={w.image_url} alt="" />{w.title}</label>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="pp-sec">
        <legend>2. ข้อมูลและราคาขาย</legend>
        <div className="field"><label htmlFor="pp-t">ชื่อสินค้า</label><input id="pp-t" className="input" maxLength={90} required value={f.title} onChange={e => set({ title: e.target.value })} placeholder="เช่น พวงกุญแจป้ายชื่อ 3D พิมพ์นูนสองสี" /></div>
        <div className="pp-grid">
          <div className="field"><label htmlFor="pp-p">ราคาขาย (บาท)</label><input id="pp-p" className="input mono" type="number" min="10" step="1" required value={f.base_price_thb} onChange={e => set({ base_price_thb: e.target.value })} /></div>
          <div className="field"><label htmlFor="pp-m">วัสดุ</label><select id="pp-m" className="input" value={f.material} onChange={e => set({ material: e.target.value })}>{fdm.map(m => <option key={m}>{m}</option>)}</select></div>
          <div className="field"><label htmlFor="pp-g">น้ำหนักต่อชิ้น (g)</label><input id="pp-g" className="input mono" type="number" min="1" max="5000" value={f.grams_per_unit} onChange={e => set({ grams_per_unit: e.target.value })} /></div>
          <div className="field"><label htmlFor="pp-l">เตรียมส่งภายใน (วัน)</label><input id="pp-l" className="input mono" type="number" min="0" max="60" value={f.lead_days} onChange={e => set({ lead_days: e.target.value })} /></div>
        </div>
        <div className="pp-row">
          {[['MADE_TO_ORDER', 'ผลิตตามสั่ง', 'พิมพ์เมื่อมีคนสั่ง ตัดสต็อกเส้นตอนเริ่มพิมพ์'], ['IN_STOCK', 'มีของพร้อมส่ง', 'นับจำนวนชิ้นที่มีอยู่ ขายหมดแล้วปิดปุ่มสั่งซื้อเอง']].map(([k, t, d]) => (
            <label key={k} className={`pp-radio${f.stock_mode === k ? ' is-on' : ''}`}><input type="radio" name="pp-sm" checked={f.stock_mode === k} onChange={() => set({ stock_mode: k })} /><span><b>{t}</b><small>{d}</small></span></label>
          ))}
          {f.stock_mode === 'IN_STOCK' && <div className="field" style={{ maxWidth: 140 }}><label htmlFor="pp-q">จำนวนพร้อมส่ง</label><input id="pp-q" className="input mono" type="number" min="0" value={f.stock_qty} onChange={e => set({ stock_qty: e.target.value })} /></div>}
        </div>
        <div className="pp-grid2">
          <div className="field"><label htmlFor="pp-s">ขนาดจริง</label><input id="pp-s" className="input" maxLength={80} value={f.size_text} onChange={e => set({ size_text: e.target.value })} placeholder="เช่น 60 × 22 × 4 mm" /></div>
          <div className="field"><label htmlFor="pp-c">วิธีดูแลรักษา</label><input id="pp-c" className="input" maxLength={300} value={f.care_text} onChange={e => set({ care_text: e.target.value })} placeholder="เช่น หลีกเลี่ยงความร้อนเกิน 50°C เช็ดด้วยผ้าชื้น" /></div>
        </div>
        <div className="field"><label htmlFor="pp-d">รายละเอียดสินค้า</label><textarea id="pp-d" className="input" rows={3} maxLength={2000} value={f.description} onChange={e => set({ description: e.target.value })} /></div>
      </fieldset>

      <fieldset className="pp-sec">
        <legend>3. ตัวเลือกสินค้า (ไม่บังคับ)</legend>
        <p className="muted pp-help">พิมพ์ตัวเลือกคั่นด้วยจุลภาค ตัวเลือกที่แพงกว่าใส่ +ราคาเพิ่ม เช่น <span className="mono">S 40 mm, M 60 mm +40, L 80 mm +90</span>{f.cz.enabled ? ' • สินค้าปรับแต่งได้: ตัวเลือกที่มีตัวเลข mm จะกำหนดความกว้างของชิ้นงาน 3D และไฟล์ STL ให้อัตโนมัติ' : ''}</p>
        {f.vars.map((v, k) => (
          <div key={k} className="pp-var">
            <input className="input" aria-label={`ชื่อกลุ่มตัวเลือกที่ ${k + 1}`} placeholder="ชื่อกลุ่ม เช่น ขนาด" maxLength={30} value={v.name} onChange={e => set({ vars: f.vars.map((x, i) => (i === k ? { ...x, name: e.target.value } : x)) })} />
            <input className="input" aria-label={`ตัวเลือกของกลุ่มที่ ${k + 1}`} placeholder="ตัวเลือก คั่นด้วย ," value={v.text} onChange={e => set({ vars: f.vars.map((x, i) => (i === k ? { ...x, text: e.target.value } : x)) })} />
          </div>
        ))}
        {f.vars.length < 3 && <button type="button" className="btn btn-sm btn-ghost" style={{ justifySelf: 'start' }} onClick={() => set({ vars: [...f.vars, { name: '', text: '' }] })}>+ เพิ่มกลุ่มตัวเลือก</button>}
        {!f.cz.enabled && <label className="pp-chk"><input type="checkbox" checked={f.color_from_stock} onChange={e => set({ color_from_stock: e.target.checked })} /> ให้ลูกค้าเลือกสีจากเส้น {f.material} ที่ร้านมีในสต็อกจริง</label>}
      </fieldset>

      <fieldset className={`pp-sec pp-cz${f.cz.enabled ? ' is-on' : ''}`}>
        <legend>4. ตัวปรับแต่ง 3D</legend>
        <label className="pp-switch"><input type="checkbox" role="switch" checked={f.cz.enabled} onChange={e => setCz({ enabled: e.target.checked })} />
          <span><b>ให้ลูกค้าใส่ข้อความ/รูปภาพเองได้ (Customizer)</b><small>ลูกค้าพิมพ์ชื่อ เห็นโมเดล 3D เปลี่ยนสด เลือกสีพื้น/สีตัวอักษรจากสต็อกของคุณ ระบบแนบไฟล์ STL ให้ร้านทุกออเดอร์</small></span></label>
        {f.cz.enabled && <>
          <div className="pp-grid">
            <div className="field"><label htmlFor="cz-tp">แบบชิ้นงาน</label><select id="cz-tp" className="input" value={f.cz.template} onChange={e => setCz({ template: e.target.value })}>{TEMPLATE_OPTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div className="field"><label htmlFor="cz-w">กว้าง (mm)</label><input id="cz-w" className="input mono" type="number" min="20" max="200" value={f.cz.width_mm} onChange={e => setCz({ width_mm: e.target.value })} /></div>
            <div className="field"><label htmlFor="cz-h">สูง (mm)</label><input id="cz-h" className="input mono" type="number" min="10" max="120" value={f.cz.height_mm} onChange={e => setCz({ height_mm: e.target.value })} /></div>
            <div className="field"><label htmlFor="cz-th">ความหนาฐาน (mm)</label><input id="cz-th" className="input mono" type="number" min="1.2" max="10" step="0.2" value={f.cz.thickness_mm} onChange={e => setCz({ thickness_mm: e.target.value })} /></div>
          </div>
          <div className="pp-grid">
            <div className="field"><label htmlFor="cz-dt">ข้อความตัวอย่าง</label><input id="cz-dt" className="input" maxLength={40} value={f.cz.default_text} onChange={e => setCz({ default_text: e.target.value })} /></div>
            <div className="field"><label htmlFor="cz-mc">ตัวอักษรสูงสุด</label><input id="cz-mc" className="input mono" type="number" min="4" max="40" value={f.cz.max_chars} onChange={e => setCz({ max_chars: e.target.value })} /></div>
            <div className="field"><label htmlFor="cz-fee">ค่าปรับแต่งเพิ่ม (บาท)</label><input id="cz-fee" className="input mono" type="number" min="0" value={f.cz.fee_thb} onChange={e => setCz({ fee_thb: e.target.value })} /></div>
          </div>
          <div className="pp-row">
            <label className="pp-chk"><input type="checkbox" checked={f.cz.allow_text} onChange={e => setCz({ allow_text: e.target.checked })} /> ใส่ข้อความได้</label>
            <label className="pp-chk"><input type="checkbox" checked={f.cz.allow_image} onChange={e => setCz({ allow_image: e.target.checked })} /> อัปโหลดรูป/โลโก้ (.png .svg) ได้</label>
            <label className="pp-chk"><input type="checkbox" checked={f.cz.dual_color} onChange={e => setCz({ dual_color: e.target.checked })} /> สีพื้นกับสีตัวอักษรแยกกัน (เครื่องต้องพิมพ์ 2 สีได้)</label>
          </div>
        </>}
      </fieldset>

      <label className="pp-chk"><input type="checkbox" checked={f.is_active} onChange={e => set({ is_active: e.target.checked })} /> เปิดขายในหน้าร้านทันที</label>
      {err && <p role="alert" className="pp-err">{err}</p>}
      <div className="pp-row">
        <button className="btn btn-primary" disabled={busy || f.title.trim().length < 3 || !f.base_price_thb}>{busy ? 'กำลังบันทึก…' : initial?.id ? 'บันทึกการแก้ไข' : 'ตั้งขายสินค้านี้'}</button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>ยกเลิก</button>
      </div>
    </form>
  );
}

export default function ProductsPanel({ shopCode }) {
  useMaterials();
  const toast = useToast();
  const [list, setList] = useState(null);
  const [works, setWorks] = useState([]);
  const [edit, setEdit] = useState(null);     // null = ปิดฟอร์ม / {} = ใหม่ / product = แก้ไข
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    api('/api/seller/products').then(setList).catch(e => setErr(e.message));
    api('/api/seller/works').then(setWorks).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  const replace = p => setList(l => { const has = l.some(x => x.id === p.id); return has ? l.map(x => (x.id === p.id ? p : x)) : [p, ...l]; });
  const toggle = async p => {
    try { replace(await api(`/api/seller/products/${p.id}`, { method: 'PATCH', body: { is_active: !p.is_active } })); toast(p.is_active ? 'ปิดการขายแล้ว' : 'เปิดขายแล้ว'); }
    catch (x) { toast(x.message); }
  };
  const remove = async p => {
    if (!confirm(`ลบสินค้า "${p.title}"? คำสั่งซื้อเก่ายังเก็บชื่อและราคาไว้ แต่ลูกค้าจะไม่เห็นสินค้านี้อีก`)) return;
    try { await api(`/api/seller/products/${p.id}`, { method: 'DELETE', body: {} }); setList(l => l.filter(x => x.id !== p.id)); toast('ลบสินค้าแล้ว'); }
    catch (x) { toast(x.message); }
  };

  return (
    <div className="pp">
      <div className="pp-top">
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>สินค้าแสดงเป็นแท็บแรกในหน้าร้าน ลูกค้าใส่ตะกร้าและจ่ายผ่านระบบพักเงินกลาง เหมือนงานสั่งพิมพ์ <Link to={`/shop/${shopCode}?tab=products`}>ดูหน้าร้าน</Link></p>
        {!edit && <button type="button" className="btn btn-primary" onClick={() => setEdit({})}>+ นำผลงานมาตั้งขายเป็นสินค้า</button>}
      </div>
      {edit && <ProductForm key={edit.id || 'new'} works={works} initial={edit.id ? toForm(edit) : null} onCancel={() => setEdit(null)} onDone={p => { replace(p); setEdit(null); }} />}
      <section className="card panel">
        <h2 style={{ fontSize: 18 }}>สินค้าของร้าน {list && <span className="mono muted">{list.length}</span>}</h2>
        {err ? <p className="pp-err">{err}</p> : !list ? <p className="muted">กำลังโหลด…</p> : !list.length ? <p className="muted">ยังไม่มีสินค้า กดปุ่ม "+ นำผลงานมาตั้งขายเป็นสินค้า" ด้านบน</p> : (
          <ul className="pp-list">
            {list.map(p => (
              <li key={p.id}>
                <div className="pp-img">{p.images[0] ? <img loading="lazy" decoding="async" src={p.images[0]} alt="" /> : <CustomizerThumb cfg={p.customizer} />}</div>
                <div className="pp-meta">
                  <strong>{p.title}</strong>
                  <span className="mono">{priceText(p)}</span>
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`badge ${p.is_active ? 'badge-ok' : ''}`}>{p.is_active ? 'เปิดขาย' : 'ซ่อนอยู่'}</span>
                    <span className="badge">{p.stock_mode === 'IN_STOCK' ? `พร้อมส่ง ${p.stock_qty} ชิ้น` : 'ผลิตตามสั่ง'}</span>
                    {p.customizer && <span className="badge badge-plan">ปรับแต่งได้</span>}
                    {p.sold > 0 && <span className="badge">ขายแล้ว {p.sold}</span>}
                  </span>
                </div>
                <div className="pp-act">
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setEdit(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>แก้ไข</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => toggle(p)}>{p.is_active ? 'ปิดการขาย' : 'เปิดขาย'}</button>
                  <Link className="btn btn-sm btn-ghost" to={`/shop/${p.shop_code}/p/${p.id}`}>ดูหน้าสินค้า</Link>
                  <button type="button" className="btn btn-sm btn-ghost works-del" onClick={() => remove(p)}>ลบ</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
