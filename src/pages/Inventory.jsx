/**
 * @file src/pages/Inventory.jsx
 * @description สต็อกเส้นพลาสติกในหลังบ้านร้าน (/dashboard?tab=inventory)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/lib/api.js, src/lib/shops.js, src/lib/spool-spec.js
 *               API: /api/seller/materials
 *
 * AddSpoolDialog  หน้าต่าง "เพิ่มม้วนใหม่" กรอกเสร็จในไม่กี่คลิก
 *                 วัสดุแบบปุ่ม • ยี่ห้อด่วน • จิ้มจุดสี • น้ำหนัก + ราคาต่อม้วน (คิดราคาต่อกรัมให้)
 *                 อุณหภูมิพับไว้ (ใส่ค่ามาตรฐานของวัสดุให้แล้ว) • ปุ่ม "บันทึก & เพิ่มม้วนถัดไป"
 * SpoolGrid       การ์ดม้วนเส้น: แถบคงเหลือ ป้ายใกล้หมด ปุ่มเติม 1 ม้วน และปรับยอด / ตัดเส้นเสีย
 *
 * API (server/seller.js)
 *   POST /api/seller/materials               { material_type, color_name, color_hex, grams, price_per_gram_thb, brand?, nozzle_c?, bed_c? }
 *   POST /api/seller/materials/:id/refill    เติม 1 ม้วนสเปกเดิม (น้ำหนักม้วนล่าสุด)
 *   POST /api/seller/materials/:id/deduct    { grams, reason, failed }  ตัดเส้นออก (failed = นับเป็นงานเสีย)
 *   POST /api/seller/materials/:id/adjust    { grams, low_stock_alert_grams }  ตั้งยอดตามที่ชั่งจริง
 * ราคาต่อกรัมต่ำกว่าเกณฑ์ของ Admin ไม่ได้ (เซิร์ฟเวอร์ตรวจซ้ำ)
 */
import { useRef, useState } from 'react';
import { useToast } from '../lib/toast.jsx';
import { api } from '../lib/api.js';
import { reloadShops } from '../lib/shops.js';
import { DEDUCT_REASONS, nf, unitOf } from '../lib/spool-spec.js';
import './inventory.css';

/* ---------- การ์ดสต็อก + ปรับยอด / ตัดเส้นเสีย ---------- */
export function SpoolGrid({ shop, setData }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [adj, setAdj] = useState(null);   // เส้นที่กำลังปรับยอด
  const [a, setA] = useState({ mode: 'deduct', grams: '', reason: 0, total: 0, alert: 200 });
  const dlg = useRef(null);

  const refill = async m => {
    setBusy(m.id);
    try { setData(await api(`/api/seller/materials/${m.id}/refill`, { body: {} })); reloadShops(); toast(`เติม ${m.material_type} ${m.color_name} ${nf(unitOf(m))} g แล้ว`); }
    catch (err) { toast(err.message); } finally { setBusy(null); }
  };
  const openAdj = m => {
    setAdj(m);
    setA({ mode: 'deduct', grams: '', reason: 0, total: Math.max(0, m.stock_remaining_grams), alert: m.low_stock_alert_grams });
    requestAnimationFrame(() => dlg.current?.showModal());
  };
  const saveAdj = async e => {
    e.preventDefault();
    const m = adj;
    try {
      if (a.mode === 'deduct') {
        const g = Math.round(+a.grams), [reason, failed] = DEDUCT_REASONS[a.reason];
        setData(await api(`/api/seller/materials/${m.id}/deduct`, { body: { grams: g, reason, failed } }));
        toast(`ตัด ${m.material_type} ${m.color_name} ออก ${nf(g)} g (${reason})`);
      } else {
        setData(await api(`/api/seller/materials/${m.id}/adjust`, { body: { grams: Math.round(+a.total), low_stock_alert_grams: Math.round(+a.alert) } }));
        toast(`ตั้งยอด ${m.material_type} ${m.color_name} เป็น ${nf(a.total)} g แล้ว`);
      }
      reloadShops(); dlg.current.close();
    } catch (err) { toast(err.message); }
  };
  const left = adj ? Math.max(0, adj.stock_remaining_grams - Math.round(+a.grams || 0)) : 0;

  return (
    <>
      <div className="sp-grid">
        {shop.materials.map(m => {
          const g = Math.max(0, m.stock_remaining_grams), unit = unitOf(m), max = Math.max(unit, Math.ceil(g / unit) * unit);
          const st = g <= 0 ? 'out' : g <= m.low_stock_alert_grams ? 'low' : '';
          const d = m.details || {}, spools = d.spools || [];
          return (
            <article key={m.id} className={`card sp-card${st ? ' is-' + st : ''}`} aria-label={`${m.material_type} ${m.color_name}`}>
              <div className="sp-head">
                <span className={`sp-dot${m.color_name === 'ใส' ? ' is-clear' : ''}`} style={{ background: m.color_hex }} aria-hidden="true" />
                <div className="sp-name">
                  <strong>{m.material_type} • {m.color_name}</strong>
                  {d.brand && <span>{d.brand}</span>}
                </div>
                {st === 'out' && <span className="badge badge-err">หมด</span>}
                {st === 'low' && <span className="badge badge-warn">ใกล้หมด</span>}
              </div>
              <div className="sp-left"><span className="mono">เหลือ <b>{nf(g)}g</b> / {nf(max)}g</span></div>
              <div className="sp-bar" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={g} aria-label="ปริมาณเส้นคงเหลือ">
                <i style={{ width: `${Math.min(100, (g / max) * 100)}%` }} />
              </div>
              <div className="sp-meta">
                <span className="mono">฿{m.price_per_gram_thb.toFixed(2)}/g</span>
                <span>เตือนที่ <span className="mono">{nf(m.low_stock_alert_grams)} g</span></span>
                {d.nozzle_c && <span className="mono">หัว {d.nozzle_c}°C</span>}
                {d.bed_c != null && d.bed_c !== '' && <span className="mono">ฐาน {d.bed_c}°C</span>}
                {spools.length > 0 && <span>เติมแล้ว {spools.length} ม้วน</span>}
              </div>
              <div className="sp-quick">
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy === m.id} onClick={() => refill(m)}>+ เติม 1 ม้วน ({nf(unit)}g)</button>
                <button type="button" className="btn btn-sm sp-adj" onClick={() => openAdj(m)}>ปรับยอด / ตัดเส้นเสีย</button>
              </div>
            </article>
          );
        })}
      </div>

      <dialog className="fl sp-dlg" ref={dlg} aria-labelledby="sp-adj-h" onClose={() => setAdj(null)}>
        {adj && (
          <form className="sp-form" onSubmit={saveAdj}>
            <h2 id="sp-adj-h">{adj.material_type} • {adj.color_name}</h2>
            <p className="muted sp-now">ตอนนี้เหลือ <span className="mono">{nf(Math.max(0, adj.stock_remaining_grams))} g</span></p>
            <div className="sp-seg sp-seg-2" role="tablist" aria-label="วิธีปรับยอด">
              <button type="button" role="tab" aria-selected={a.mode === 'deduct'} className={a.mode === 'deduct' ? 'on' : ''} onClick={() => setA(x => ({ ...x, mode: 'deduct' }))}>ตัดเส้นออก</button>
              <button type="button" role="tab" aria-selected={a.mode === 'set'} className={a.mode === 'set' ? 'on' : ''} onClick={() => setA(x => ({ ...x, mode: 'set' }))}>ตั้งยอดตามที่ชั่งจริง</button>
            </div>
            {a.mode === 'deduct' ? <>
              <fieldset className="sp-set">
                <legend>สาเหตุ</legend>
                <div className="sp-chips">
                  {DEDUCT_REASONS.map(([r], i) => <button key={r} type="button" aria-pressed={a.reason === i} className={a.reason === i ? 'on' : ''} onClick={() => setA(x => ({ ...x, reason: i }))}>{r}</button>)}
                </div>
              </fieldset>
              <div className="field">
                <label htmlFor="sp-dg">น้ำหนักที่ตัดออก (กรัม)</label>
                <div className="sp-chips sp-mini">{[10, 25, 50, 100].map(g => <button key={g} type="button" aria-pressed={+a.grams === g} className={+a.grams === g ? 'on' : ''} onClick={() => setA(x => ({ ...x, grams: g }))}>{g}g</button>)}</div>
                <input className="input mono" id="sp-dg" type="number" min="1" max="100000" step="1" required autoFocus value={a.grams} onChange={e => setA(x => ({ ...x, grams: e.target.value }))} aria-describedby="sp-dg-h" />
                <small id="sp-dg-h" className="sp-blue">คงเหลือหลังตัด {nf(left)} g{DEDUCT_REASONS[a.reason][1] ? ' • นับเป็นงานพิมพ์เสียในสถิติร้าน' : ''}</small>
              </div>
            </> : (
              <div className="two-col">
                <div className="field"><label htmlFor="sp-tg">คงเหลือจริง (กรัม)</label><input className="input mono" id="sp-tg" type="number" min="0" step="1" required value={a.total} onChange={e => setA(x => ({ ...x, total: e.target.value }))} /></div>
                <div className="field"><label htmlFor="sp-al">เตือนเมื่อเหลือต่ำกว่า (กรัม)</label><input className="input mono" id="sp-al" type="number" min="0" step="1" required value={a.alert} onChange={e => setA(x => ({ ...x, alert: e.target.value }))} /></div>
              </div>
            )}
            <div className="sp-actions">
              <button type="button" className="btn btn-secondary" onClick={() => dlg.current.close()}>ยกเลิก</button>
              <button className="btn btn-primary">{a.mode === 'deduct' ? 'ตัดออกจากสต็อก' : 'บันทึกยอด'}</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
