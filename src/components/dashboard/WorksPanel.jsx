/**
 * @file src/components/dashboard/WorksPanel.jsx
 * @description แท็บ "ผลงานหน้าร้าน": โพสต์/แก้/ลบผลงานที่ร้านเคยพิมพ์ พร้อมไฟล์ 3 มิติ (อ่านขนาดในเบราว์เซอร์ก่อนอัปโหลด)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/api.js, src/lib/geometry.js, src/lib/files.js, src/lib/toast.jsx, src/lib/showcase.js, src/components/FilePick.jsx,
 *               src/components/ModelMini.jsx, src/components/ArtSVG.jsx
 *               API: /api/seller/works
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
const geometry = () => import('../../lib/geometry.js').catch(() => { throw new Error('โหลดตัวอ่านไฟล์ 3 มิติไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่'); });   // มี three.js → โหลดเมื่อร้านเลือกไฟล์ 3 มิติเท่านั้น
import { checkModelFile } from '../../lib/files.js';
import { useToast } from '../../lib/toast.jsx';
import { reloadShowcase } from '../../lib/showcase.js';
import FilePick from '../FilePick.jsx';
import ModelMini from '../ModelMini.jsx';
import ArtSVG from '../ArtSVG.jsx';
import CollabQueue from './CollabQueue.jsx';
import WorkClient, { clientBody, NO_CLIENT } from './WorkClient.jsx';   // ระบุลูกค้า / บริษัทผู้สั่งผลิต
import ClientPicker from '../ClientPicker.jsx';
import { CollabPill } from '../CollabBits.jsx';
import CategorySelect from '../CategorySelect.jsx';   // หมวดหมู่ + "เพิ่มหมวดหมู่ใหม่"   // งานลูกค้าที่อนุญาตให้โชว์ (server/collab.js)

/* ผลงานหน้าร้าน: ร้านโพสต์ชิ้นงานจริงของตัวเอง → ขึ้นหน้าสำรวจผลงาน (ทุกแพ็กเกจ)
   บันทึกลง showcase_items (user_id = เจ้าของร้าน) ผ่าน /api/seller/works — ไม่มีข้อมูลตัวอย่าง
   ไฟล์ 3 มิติ (ไม่บังคับ): อ่านในเบราว์เซอร์ → หมุนตรวจในกล่องพรีวิว → ส่ง 2 อย่าง
     1. ไฟล์ต้นฉบับ → POST /works/:id/model (เก็บแบบ Private ไม่มีลิงก์สาธารณะ)
     2. เมชแสดงผล (CNM1) + ขนาด/ปริมาตร → POST /works/:id/mesh (ลูกค้าหมุนดู/คิดราคาจากตัวนี้)
   ไม่ใส่รูปถ่าย = จับภาพจากกล่องพรีวิวเป็นรูปปกให้อัตโนมัติ */
const WORK_MATS = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'Resin'];
const WORK_EMPTY = { title: '', category: 'Smart Home', material_used: 'PLA', layer_height_mm: '0.20', color_hex: '#334155', is_public: true, allow_external_print: false };
async function uploadPhoto(id, file) {
  if (file.size > 5 * 1024 * 1024) throw new Error('รูปต้องไม่เกิน 5 MB');
  let dims = '';
  try { const bmp = await createImageBitmap(file); dims = `?width=${bmp.width}&height=${bmp.height}`; bmp.close(); } catch { /* ขนาดไม่จำเป็น */ }
  const r = await fetch(`/api/seller/works/${id}/image${dims}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || 'อัปโหลดรูปไม่สำเร็จ');
  return d;
}
async function rawPost(path, body) {
  const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || 'อัปโหลดไม่สำเร็จ');
  return d;
}
/* ส่งไฟล์ต้นฉบับ + เมชแสดงผล (model = { file, geom, info } จาก readModel) */
async function uploadModel(id, model) {
  const { encodeMesh } = await geometry();
  const ext = model.file.name.split('.').pop().toLowerCase();
  await rawPost(`/api/seller/works/${id}/model?format=${ext}`, model.file);
  const { dims, volume, area } = model.info;
  const q = new URLSearchParams({ x: dims.x.toFixed(2), y: dims.y.toFixed(2), z: dims.z.toFixed(2), volume: volume.toFixed(1), area: area.toFixed(1) });
  return rawPost(`/api/seller/works/${id}/mesh?${q}`, encodeMesh(model.geom));
}
/* อ่านไฟล์ 3 มิติในเบราว์เซอร์ → { file, geom, info } หรือโยน Error ภาษาไทย */
async function readModel(file) {
  const bad = checkModelFile(file);
  if (bad) throw new Error(bad);
  const { analyze, parseModelFile } = await geometry();
  let geom;
  try { geom = await parseModelFile(file); } catch { throw new Error('อ่านไฟล์โมเดลไม่ได้ ไฟล์อาจเสียหรือโครงสร้างไม่สมบูรณ์'); }
  return { file, geom, info: analyze(geom) };
}
const fmtDims = d => `${d.x.toFixed(1)} × ${d.y.toFixed(1)} × ${d.z.toFixed(1)} mm`;

export function WorksPanel() {
  const toast = useToast();
  const [works, setWorks] = useState(null);
  const [f, setF] = useState(WORK_EMPTY);
  const [client, setClient] = useState(NO_CLIENT);
  const [photo, setPhoto] = useState(null);
  const [model, setModel] = useState(null);         // { file, geom, info }
  const [modelBusy, setModelBusy] = useState(false);
  const [cover, setCover] = useState(null);         // { blob, url } ภาพปกที่จับจากกล่องพรีวิว
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null), modelRef = useRef(null), mini = useRef(null);
  const load = useCallback(() => api('/api/seller/works').then(setWorks).catch(e => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { if (cover) URL.revokeObjectURL(cover.url); }, [cover]);
  const changed = () => reloadShowcase();   // หน้าสำรวจผลงาน / หน้าแรก / หน้าร้าน เห็นของใหม่ทันที

  const pickModel = async file => {
    setErr(''); setCover(null);
    if (!file) { setModel(null); return; }
    setModelBusy(true);
    try { setModel(await readModel(file)); }
    catch (x) { setModel(null); setErr(x.message); if (modelRef.current) modelRef.current.value = ''; }
    finally { setModelBusy(false); }
  };
  const grabCover = async () => {
    try { const blob = await mini.current.capture(); setCover({ blob, url: URL.createObjectURL(blob) }); toast('ใช้ภาพมุมนี้เป็นรูปปกแล้ว'); }
    catch (x) { toast(x.message); }
  };

  const add = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      let w = await api('/api/seller/works', { body: { ...f, layer_height_mm: Number(f.layer_height_mm), allow_external_print: !!model && f.allow_external_print } });
      const warn = [];
      if (model) {
        try { w = await uploadModel(w.showcase_id, model); } catch (x) { warn.push(`ไฟล์ 3 มิติ: ${x.message}`); }
      }
      // รูปปก: รูปถ่ายจริงก่อน / ไม่มี → ภาพที่จับไว้ / ไม่มี → จับมุมปัจจุบันของกล่องพรีวิวให้อัตโนมัติ
      let pic = photo || cover?.blob || null;
      if (!pic && model && mini.current) pic = await mini.current.capture().catch(() => null);
      if (pic) {
        try { w = await uploadPhoto(w.showcase_id, pic); } catch (x) { warn.push(x.message); }
      }
      if (client.company_name.trim()) {
        try { w = { ...w, ...(await api(`/api/seller/works/${w.showcase_id}/client`, { method: 'PUT', body: clientBody(client) })) }; } catch (x) { warn.push(`ข้อมูลลูกค้า: ${x.message}`); }
      }
      setWorks(list => [w, ...(list || [])]);
      setF(WORK_EMPTY); setClient(NO_CLIENT); setPhoto(null); setModel(null); setCover(null);
      if (fileRef.current) fileRef.current.value = '';
      if (modelRef.current) modelRef.current.value = '';
      toast(warn.length ? `บันทึกผลงานแล้ว แต่${warn.join(' / ')}` : w.is_public ? 'โพสต์ผลงานแล้ว ขึ้นหน้าสำรวจผลงานทันที' : 'บันทึกผลงานแล้ว (ยังซ่อนอยู่)');
      changed();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const replace = n => { setWorks(l => l.map(x => (x.showcase_id === n.showcase_id ? n : x))); changed(); };
  const patch = async (w, body, msg) => {
    try { replace(await api(`/api/seller/works/${w.showcase_id}`, { method: 'PATCH', body })); toast(msg); }
    catch (x) { toast(x.message); }
  };
  const remove = async w => {
    if (!confirm(`ลบผลงาน "${w.title}" ถาวร? (ลบรูปและไฟล์ 3 มิติด้วย กู้คืนไม่ได้)`)) return;
    try { await api(`/api/seller/works/${w.showcase_id}`, { method: 'DELETE', body: {} }); setWorks(l => l.filter(x => x.showcase_id !== w.showcase_id)); toast('ลบผลงานแล้ว'); changed(); }
    catch (x) { toast(x.message); }
  };
  const swapPhoto = async (w, file) => {
    if (!file) return;
    try { replace(await uploadPhoto(w.showcase_id, file)); toast('เปลี่ยนรูปแล้ว'); }
    catch (x) { toast(x.message); }
  };
  const swapModel = async (w, file) => {
    if (!file) return;
    try { const m = await readModel(file); replace(await uploadModel(w.showcase_id, m)); toast(`แนบไฟล์ 3 มิติ ${file.name} แล้ว`); }
    catch (x) { toast(x.message); }
  };
  const dropModel = async w => {
    if (!confirm(`เอาไฟล์ 3 มิติออกจาก "${w.title}"? ลูกค้าจะหมุนดูโมเดลไม่ได้แล้ว`)) return;
    try { replace(await api(`/api/seller/works/${w.showcase_id}/model`, { method: 'DELETE', body: {} })); toast('เอาไฟล์ 3 มิติออกแล้ว'); }
    catch (x) { toast(x.message); }
  };

  return (
    <div className="works">
      <form className="card panel works-form" onSubmit={add}>
        <h2 style={{ fontSize: 18 }}>{works?.length ? 'เพิ่มผลงาน' : 'โพสต์ผลงานแรกของร้าน'}</h2>
        <p className="muted" style={{ fontSize: 14 }}>ชิ้นงานที่ร้านพิมพ์จริง ลูกค้าเห็นในหน้าสำรวจผลงานพร้อมชื่อร้านและระดับร้านของคุณ</p>
        <div className="field"><label htmlFor="wk-t">ชื่อผลงาน</label><input id="wk-t" className="input" maxLength={120} required value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="เช่น กล่องเซ็นเซอร์กันน้ำ IP65" /></div>
        <div className="works-grid">
          <div className="field"><label htmlFor="wk-c">หมวด</label><CategorySelect id="wk-c" value={f.category} onChange={category => setF(x => ({ ...x, category }))} /></div>
          <div className="field"><label htmlFor="wk-m">วัสดุ</label><select id="wk-m" className="input" value={f.material_used} onChange={e => setF({ ...f, material_used: e.target.value })}>{WORK_MATS.map(c => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label htmlFor="wk-l">ความละเอียดชั้น (มม.)</label><input id="wk-l" className="input mono" type="number" step="0.01" min="0.01" max="1" value={f.layer_height_mm} onChange={e => setF({ ...f, layer_height_mm: e.target.value })} /></div>
          <div className="field"><label htmlFor="wk-h">สีชิ้นงาน</label><input id="wk-h" className="input" type="color" value={f.color_hex} onChange={e => setF({ ...f, color_hex: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="wk-3d">ไฟล์โมเดล 3 มิติ (ไม่บังคับ — .STL / .3MF / .OBJ / .STEP ไม่เกิน 50 MB)</label>
          <FilePick id="wk-3d" inputRef={modelRef} kind="model" accept=".stl,.3mf,.obj,.step,.stp" file={model?.file || null} busy={modelBusy}
            onPick={pickModel} title="เลือกไฟล์โมเดล 3 มิติ" types=".STL .3MF .OBJ .STEP" />
          <small className="muted">ลูกค้าหมุนดูได้ แต่ดาวน์โหลดไฟล์ต้นฉบับไม่ได้ ไฟล์เก็บแบบส่วนตัว มีแค่ร้านคุณที่โหลดคืนได้</small>
        </div>
        {modelBusy && <p className="muted" style={{ fontSize: 14 }} aria-live="polite">กำลังอ่านไฟล์โมเดล… (ไฟล์ .STEP อาจใช้เวลาสักครู่)</p>}
        {model && (
          <div className="works-3d">
            <ModelMini ref={mini} geometry={model.geom} color={f.color_hex} height={220} capturable label={`พรีวิว ${model.file.name}`} />
            <div className="works-3d-meta">
              <span><b>{model.file.name}</b> <span className="mono muted">{fmtDims(model.info.dims)}</span></span>
              <span className="works-3d-act">
                <button type="button" className="btn btn-sm btn-secondary" onClick={grabCover}>ใช้มุมนี้เป็นรูปปก</button>
                {cover && <img loading="lazy" decoding="async" src={cover.url} alt="รูปปกที่จับไว้" className="works-cover" />}
              </span>
            </div>
            <label className="works-chk"><input type="checkbox" checked={f.allow_external_print} onChange={e => setF({ ...f, allow_external_print: e.target.checked })} />
              <span>อนุญาตให้ร้านอื่นในเครือข่ายพิมพ์ไฟล์นี้ได้เลย <small className="muted">(ปิดไว้ = ลูกค้าต้องขออนุญาตร้านคุณก่อน ร้านอื่นได้แค่ G-code ไม่ได้ไฟล์ต้นฉบับ)</small></span></label>
          </div>
        )}
        <div className="field"><label htmlFor="wk-p">รูปถ่ายชิ้นงาน (JPEG / PNG / WebP ไม่เกิน 5 MB)</label>
          <FilePick id="wk-p" inputRef={fileRef} kind="photo" accept="image/jpeg,image/png,image/webp" file={photo}
            onPick={setPhoto} title="เลือกรูปถ่ายชิ้นงาน" types="JPEG PNG WebP" />
          <small className="muted">{model ? 'ไม่ใส่รูป ระบบใช้ภาพจากโมเดล 3 มิติเป็นรูปปกให้อัตโนมัติ' : 'ไม่ใส่รูป ระบบวาดภาพแทนจากหมวดและสีให้ก่อน เปลี่ยนรูปทีหลังได้'}</small></div>
        <details className="wc-details"><summary>ระบุลูกค้า / บริษัทผู้สั่งผลิต (ถ้าได้รับอนุญาต)</summary>
          <ClientPicker value={client} onChange={setClient} searchUrl="/api/seller/works/clients" /></details>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={f.is_public} onChange={e => setF({ ...f, is_public: e.target.checked })} /> เผยแพร่ในหน้าสำรวจผลงานทันที</label>
        {err && <p role="alert" style={{ color: '#B91C1C', fontSize: 14 }}>{err}</p>}
        <div><button className="btn btn-primary" disabled={busy || modelBusy || f.title.trim().length < 3}>{busy ? 'กำลังบันทึก…' : 'โพสต์ผลงาน'}</button></div>
      </form>

      <section className="card panel">
        <CollabQueue onPublished={() => { load(); changed(); }} />
        <h2 style={{ fontSize: 18 }}>ผลงานของร้าน {works && <span className="mono muted">{works.length}</span>}</h2>
        {!works ? <p className="muted">กำลังโหลด…</p> : !works.length ? <p className="muted">ยังไม่มีผลงาน โพสต์ชิ้นแรกจากฟอร์มด้านซ้าย</p> : (
          <ul className="works-list">
            {works.map(w => (
              <li key={w.showcase_id}>
                <div className="works-art"><ArtSVG item={w} />{w.has_model && <span className="badge-3d">3D</span>}</div>
                <div className="works-meta">
                  <strong>{w.title}</strong>
                  <span className="muted">{w.category} · {w.material_used} · <span className="mono">{w.layer_height_mm}</span> มม.</span>
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {/* [RULE] ผลงานที่เผยแพร่แล้วไม่มีวันหมดอายุ — นับถอยหลังมีเฉพาะคำขอที่รอกดรับ (CollabQueue) */}
                    <span className={`badge ${w.is_public ? 'badge-ok' : ''}`}>{!w.is_public ? 'ซ่อนอยู่' : w.collab ? 'เผยแพร่อยู่ (แสดงถาวร)' : 'ผลงานร้าน (แสดงถาวร)'}</span>
                    <CollabPill item={w} className="collab-pill" />
                    {w.collab ? <span className={`badge collab-perm${w.allow_external_print ? ' is-open' : ''}`} title="ลูกค้าเป็นผู้กำหนดสิทธิ์นี้ตอนอนุญาตให้โชว์งาน">
                      {w.allow_external_print ? 'ลูกค้าอนุญาตให้ร้านอื่นพิมพ์ได้' : 'พิมพ์ได้เฉพาะร้านนี้ (ตามสิทธิ์ลูกค้า)'}</span>
                      : w.has_model && <span className="badge">{w.allow_external_print ? 'ร้านอื่นพิมพ์ได้' : 'ร้านคุณพิมพ์เท่านั้น'}</span>}
                  </span>
                </div>
                <div className="works-act">
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => patch(w, { is_public: !w.is_public }, w.is_public ? 'ซ่อนผลงานแล้ว' : 'เผยแพร่ผลงานแล้ว')}>{w.is_public ? 'ซ่อน' : 'เผยแพร่'}</button>
                  <label className="btn btn-sm btn-ghost">เปลี่ยนรูป<input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={e => swapPhoto(w, e.target.files[0])} /></label>
                  <label className="btn btn-sm btn-ghost">{w.has_model ? 'เปลี่ยนไฟล์ 3D' : 'แนบไฟล์ 3D'}<input type="file" hidden accept=".stl,.3mf,.obj,.step,.stp" onChange={e => { swapModel(w, e.target.files[0]); e.target.value = ''; }} /></label>
                  {w.has_model && <>
                    {!w.collab && <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch(w, { allow_external_print: !w.allow_external_print }, w.allow_external_print ? 'ปิดแล้ว: ร้านอื่นต้องขออนุญาตก่อน' : 'เปิดแล้ว: ร้านอื่นพิมพ์ได้โดยไม่ต้องขออนุญาต')}>{w.allow_external_print ? 'ห้ามร้านอื่นพิมพ์' : 'ให้ร้านอื่นพิมพ์ได้'}</button>}
                    <a className="btn btn-sm btn-ghost" href={`/api/seller/works/${w.showcase_id}/model`}>โหลดไฟล์ของฉัน</a>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => dropModel(w)}>เอาไฟล์ 3D ออก</button>
                  </>}
                  <button type="button" className="btn btn-sm btn-ghost works-del" onClick={() => remove(w)}>ลบ</button>
                </div>
                {!w.collab && <WorkClient work={w} onSaved={x => replace({ ...w, ...x })} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
