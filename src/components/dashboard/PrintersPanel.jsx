/**
 * @file src/components/dashboard/PrintersPanel.jsx
 * @description แท็บ "เครื่องพิมพ์": เพิ่ม/ลบเครื่อง ใส่เส้น ดูและย้ายงานระหว่างคิวของแต่ละเครื่อง
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/lib/api.js, src/components/dashboard/PrinterBits.jsx
 *               API: /api/seller/printers
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { api } from '../../lib/api.js';
import { ModelPicker, NozzleEditor, SpecCard } from './PrinterBits.jsx';

/* เครื่องพิมพ์ + คิวงานของแต่ละเครื่อง (JSON ใน shops.printers — แต่ละเครื่องอ้างรุ่นด้วย catalog_id) */
export function PrintersPanel({ shop, orders, setData }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const blank = { name: '', catalog_id: null, model: '', x: 256, y: 256, z: 256 };
  const [add, setAdd] = useState(blank);
  const byId = Object.fromEntries(orders.map(o => [o.id, o]));
  const call = async (path, opts, msg) => {
    setBusy(true);
    try { setData(await api('/api/seller/printers' + path, opts)); if (msg) toast(msg); return true; }
    catch (err) { toast(err.message); return false; } finally { setBusy(false); }
  };
  const printers = shop.printers || [];
  // ฐานข้อมูลกลางสเปกเครื่องพิมพ์ (printer_catalog) — Admin ดูแลที่ /admin/printers
  const models = shop.pricing?.models || [];
  const plan = shop.saas_plan;
  const catalog = id => models.find(m => m.id === Number(id)) || null;
  const specOf = p => (p.catalog_id != null ? catalog(p.catalog_id) : models.find(m => m.name.toLowerCase() === String(p.model || '').trim().toLowerCase()) || null);
  const sizeOf = m => ({ x: Math.floor(m.build_x), y: Math.floor(m.build_y), z: Math.floor(m.build_z) });
  const [edit, setEdit] = useState(null);   // { id, name, catalog_id, custom, x, y, z } เครื่องที่กำลังแก้
  const [delId, setDelId] = useState(null);   // เครื่องที่กำลังถามยืนยันลบ
  const startEdit = p => { const m = specOf(p); setEdit({ id: p.id, name: p.name, catalog_id: m ? m.id : null, custom: m || p.model === 'ไม่ระบุรุ่น' ? '' : p.model, x: p.x, y: p.y, z: p.z }); };
  const saveEdit = async e => {
    e.preventDefault();
    const body = { name: edit.name, catalog_id: edit.catalog_id, x: +edit.x, y: +edit.y, z: +edit.z, ...(edit.catalog_id ? {} : { model: edit.custom.trim() || 'ไม่ระบุรุ่น' }) };
    if (await call(`/${edit.id}`, { method: 'PATCH', body }, 'บันทึกเครื่องพิมพ์แล้ว')) setEdit(null);
  };
  const xyz = (v, set, pre) => (
    <div className="prn-xyz">
      {['x', 'y', 'z'].map(k => <div className="field" key={k}><label htmlFor={`${pre}${k}`}>{k.toUpperCase()} (mm)</label>
        <input className="input mono" id={`${pre}${k}`} type="number" min="50" max="2000" step="1" required value={v[k]} onChange={e => set({ [k]: e.target.value })} /></div>)}
    </div>
  );
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="printers">
        {printers.map(p => {
          const loadedId = shop.materials.find(m => p.loaded && m.material_type === p.loaded.material && m.color_name === p.loaded.color)?.id || '';
          const spec = specOf(p);
          const same = spec && sizeOf(spec).x === p.x && sizeOf(spec).y === p.y && sizeOf(spec).z === p.z;
          return (
            <section key={p.id} className="card prn">
              <div className="prn-h">
                <h3 className="prn-title">{p.name}</h3>
                <span className="badge">{(p.queue || []).length} งาน</span>
              </div>
              {edit?.id === p.id ? (
                <form className="prn-edit" onSubmit={saveEdit}>
                  <div className="field"><label htmlFor={'en-' + p.id}>ชื่อเรียก</label>
                    <input className="input" id={'en-' + p.id} required maxLength={40} value={edit.name} onChange={e => setEdit(x => ({ ...x, name: e.target.value }))} /></div>
                  <div className="field"><label htmlFor={'em-' + p.id}>รุ่น</label>
                    <ModelPicker id={'em-' + p.id} models={models} value={edit.catalog_id}
                      onPick={m => setEdit(x => ({ ...x, catalog_id: m ? m.id : null, ...(m ? sizeOf(m) : {}) }))} /></div>
                  {!edit.catalog_id && <div className="field"><label htmlFor={'ec-' + p.id}>ชื่อรุ่น</label>
                    <input className="input" id={'ec-' + p.id} maxLength={60} placeholder="เช่น Ender-3 ดัดแปลง" value={edit.custom} onChange={e => setEdit(x => ({ ...x, custom: e.target.value }))} /></div>}
                  {xyz(edit, v => setEdit(x => ({ ...x, ...v })), `e-${p.id}-`)}
                  <SpecCard m={catalog(edit.catalog_id)} size={{ x: +edit.x, y: +edit.y, z: +edit.z }} plan={plan} />
                  {catalog(edit.catalog_id) && <button type="button" className="link-btn prn-reset" onClick={() => setEdit(x => ({ ...x, ...sizeOf(catalog(x.catalog_id)) }))}>คืนขนาดตามสเปกรุ่น</button>}
                  <div className="prn-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEdit(null)}>ยกเลิก</button>
                    <button className="btn btn-primary btn-sm" disabled={busy}>บันทึก</button>
                  </div>
                </form>
              ) : <>
                <div className="prn-model">{spec ? spec.name : p.model}{spec && <span className="prn-brand">{spec.technology === 'SLA' ? 'เรซิน' : spec.is_enclosed ? 'ตู้ปิด' : 'ตู้เปิด'}</span>}</div>
                {spec ? <SpecCard m={spec} size={{ x: p.x, y: p.y, z: p.z }} plan={plan} />
                  : <p className="prn-nospec">ฐานพิมพ์ <span className="mono">{p.x}×{p.y}×{p.z} mm</span> • รุ่นนี้ไม่มีในฐานข้อมูลกลาง ระบบคิดต้นทุนด้วยรุ่นในแท็บต้นทุน และถือว่าพิมพ์เส้น FDM ได้ทุกชนิด กดแก้ไขแล้วเลือกรุ่นเพื่อให้ข้อมูลตรงเครื่องจริง</p>}
                <div className="prn-tools">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => startEdit(p)}>แก้ไข</button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !spec || same}
                    title={!spec ? 'รุ่นนี้ยังไม่มีสเปกกลางในระบบ กดแก้ไขแล้วเลือกรุ่นจากรายการ' : same ? 'ขนาดตรงสเปกรุ่นอยู่แล้ว' : 'ดึงสเปกล่าสุดของรุ่นจากฐานข้อมูลกลางมาเขียนทับ'}
                    onClick={() => call(`/${p.id}/reset`, { body: {} }, `คืนสเปกตาม ${spec.name} แล้ว`)}>Reset ตามสเปกรุ่น</button>
                </div>
                {spec?.technology !== 'SLA' && <NozzleEditor p={p} rows={(shop.nozzles || []).filter(n => n.machine_id === p.id)} busy={busy} call={call} />}
              </>}
              <div className="field"><label htmlFor={'ld-' + p.id}>เส้นที่ใส่อยู่</label>
                <select className="input" id={'ld-' + p.id} value={loadedId} disabled={busy}
                  onChange={e => call(`/${p.id}`, { method: 'PATCH', body: { loaded: e.target.value ? { material_id: +e.target.value } : null } }, 'อัปเดตเส้นในเครื่องแล้ว')}>
                  <option value="">— ไม่ได้ใส่เส้น —</option>
                  {shop.materials.map(m => <option key={m.id} value={m.id}>{m.material_type} {m.color_name} ({m.stock_remaining_grams.toLocaleString()} g)</option>)}
                </select>
              </div>
              <ol className="prn-q">
                {(p.queue || []).map(code => {
                  const o = byId[code];
                  return (
                    <li key={code}>
                      <span className="mono">{code}</span>
                      <span className="muted">{o ? `${o.file} • ${o.type} ${o.color} ${o.g} g` : ''}</span>
                      {printers.length > 1 && (
                        <select className="input mv" aria-label={`ย้าย ${code} ไปเครื่องอื่น`} value="" disabled={busy}
                          onChange={e => e.target.value && call(`/${e.target.value}/queue`, { body: { order_code: code } }, `ย้าย ${code} แล้ว`)}>
                          <option value="">ย้ายไป…</option>
                          {printers.filter(x => x.id !== p.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      )}
                    </li>
                  );
                })}
                {!(p.queue || []).length && <li className="muted">ว่าง พร้อมรับงาน</li>}
              </ol>
              {/* ยืนยันในการ์ดเอง (ไม่ใช้ confirm() ของเบราว์เซอร์ ซึ่งบางเบราว์เซอร์/หน้าต่างฝังปิดไว้แล้วตอบ "ยกเลิก" ให้อัตโนมัติ) */}
              {printers.length > 1 && (delId === p.id ? (
                <div className="prn-del" role="group" aria-label={`ยืนยันลบ ${p.name}`}>
                  <span>{(p.queue || []).length ? `ย้ายงาน ${(p.queue || []).length} งานในคิวไปเครื่องอื่นก่อน จึงจะลบได้` : `ลบ ${p.name} ออกจากร้าน?`}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDelId(null)}>ยกเลิก</button>
                  <button type="button" className="btn btn-sm prn-del-yes" disabled={busy || (p.queue || []).length > 0}
                    onClick={() => call(`/${p.id}`, { method: 'DELETE', body: {} }, `ลบ ${p.name} แล้ว`).then(() => setDelId(null))}>ลบเครื่อง</button>
                </div>
              ) : <button type="button" className="link-btn danger" disabled={busy} onClick={() => setDelId(p.id)}>ลบเครื่องนี้</button>)}
            </section>
          );
        })}
      </div>
      <form className="card panel add-prn" onSubmit={e => {
        e.preventDefault();
        const body = { name: add.name, x: +add.x, y: +add.y, z: +add.z, ...(add.catalog_id ? { catalog_id: add.catalog_id } : { model: add.model }) };
        call('', { body }, 'เพิ่มเครื่องพิมพ์แล้ว').then(ok => ok && setAdd(blank));
      }}>
        <h2 style={{ fontSize: 18 }}>เพิ่มเครื่องพิมพ์</h2>
        <div className="add-grid">
          <div className="field"><label htmlFor="pn">ชื่อเรียก</label><input className="input" id="pn" maxLength={40} placeholder={`เครื่อง ${printers.length + 1}`} value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="pm">รุ่น</label>
            <ModelPicker id="pm" models={models} value={add.catalog_id} onPick={m => setAdd(a => ({ ...a, catalog_id: m ? m.id : null, ...(m ? sizeOf(m) : {}) }))} /></div>
        </div>
        {!add.catalog_id && <div className="field"><label htmlFor="pmc">ชื่อรุ่น</label><input className="input" id="pmc" maxLength={60} placeholder="เช่น Ender-3 ดัดแปลง" value={add.model} onChange={e => setAdd({ ...add, model: e.target.value })} /></div>}
        {xyz(add, v => setAdd(a => ({ ...a, ...v })), 'p')}
        <SpecCard m={catalog(add.catalog_id)} size={{ x: +add.x, y: +add.y, z: +add.z }} plan={plan} />
        <button className="btn btn-secondary" disabled={busy} style={{ justifySelf: 'start' }}>เพิ่มเครื่อง</button>
      </form>
    </div>
  );
}
