/**
 * @file src/pages/AdminHero3D.jsx
 * @description /admin/hero-3d จัดการโมเดล 3D หน้าแรก (Hero 3D Showcase): อัปโหลดโมเดลตามเทศกาล ตั้งชื่อไฟล์ ขนาด วัสดุเริ่มต้น หรือรีเซ็ตกลับเคสเซ็นเซอร์
 * @access Private (SUPER_ADMIN — บันทึก/รีเซ็ตต้องยืนยัน Sudo PIN ทุกครั้ง)
 * @dependencies src/components/ModelPreview.jsx, src/components/SudoPasswordModal.jsx, src/lib/geometry.js, src/lib/hero-3d.js,
 *               src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx — API: GET /api/hero-3d, PUT / DELETE /api/admin/hero-3d
 *
 * [PROCESS] เลือกไฟล์ .glb/.stl/.3mf → อ่านในเบราว์เซอร์ → แปลงหน่วยเป็น มม. (เดาหน่วยเมื่อขนาดผิดปกติ) → วางกลาง ฐานแตะพื้น
 *           → วัดกรอบ X × Y × Z (Y ของไฟล์ = ความลึก, Z = ความสูง) → แปลงเป็นเมชแสดงผล CNM1 → พรีวิวหมุนได้ → บันทึก
 * [RULE] ส่งแค่เมชแสดงผล ไม่ส่งไฟล์ต้นฉบับ · ชื่อไฟล์ตั้งต้น = ชื่อไฟล์ที่อัปโหลดจริง แก้ได้ · ขนาดแก้ทับได้
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import ModelPreview from '../components/ModelPreview.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { fmtDims, HERO_DEFAULT, HERO_MATERIALS } from '../lib/hero-3d.js';
import '../components/admin.css';
import './admin-db.css';
import './admin-pricing.css';
import './home.css';
import './admin-hero.css';

const MAX_MESH = 8 * 1024 * 1024;   // ต้องตรงกับ server/site-hero.js
const toB64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/* [PROCESS] อ่านไฟล์ → รูปทรงหน่วย มม. วางกลาง ฐานแตะพื้น + ขนาด + เมช CNM1 */
async function prepare(file, unitOverride) {
  const { parseModelFile, guessUnit, inUnit, UNITS, encodeMesh } = await import('../lib/geometry.js');
  const raw = await parseModelFile(file);
  raw.computeBoundingBox();
  const rs = raw.boundingBox.max.clone().sub(raw.boundingBox.min), rawMax = Math.max(rs.x, rs.y, rs.z);
  const unit = unitOverride || (raw.userData.declared ? raw.userData.unit : guessUnit(rawMax, raw.userData.unit) || raw.userData.unit);
  const g = inUnit(raw, unit);
  g.computeBoundingBox();
  const b = g.boundingBox, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
  g.translate(-cx, -b.min.y, -cz);
  g.computeBoundingBox();
  const s = g.boundingBox.max.clone().sub(g.boundingBox.min);
  const mesh = encodeMesh(g);
  return { geometry: g, unit, units: Object.keys(UNITS).map(k => [k, UNITS[k].label]), dims: { dim_x_mm: s.x, dim_y_mm: s.z, dim_z_mm: s.y }, mesh, tris: g.index ? g.index.count / 3 : g.attributes.position.count / 3 };
}

export default function AdminHero3D() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const isAdmin = ready && user?.role === 'SUPER_ADMIN';
  const [saved, setSaved] = useState(null);           // ค่าที่ใช้อยู่บนหน้าแรก
  const [form, setForm] = useState(null);             // ค่าที่กำลังแก้
  const [file, setFile] = useState(null), [prep, setPrep] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    api('/api/hero-3d').then(c => { setSaved(c); setForm(c); }).catch(e => setErr(e.message));
  }, [isAdmin]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const load = async (f, unit) => {
    setBusy(true); setErr('');
    try {
      const p = await prepare(f, unit);
      if (p.mesh.byteLength > MAX_MESH) throw new Error(`โมเดลละเอียดเกินไป (${p.tris.toLocaleString('th-TH')} สามเหลี่ยม) ลดจำนวนสามเหลี่ยมก่อน แล้วอัปโหลดใหม่`);
      setFile(f); setPrep(p);
      setForm(c => ({ ...c, display_file_name: f.name, ...Object.fromEntries(Object.entries(p.dims).map(([k, v]) => [k, Math.round(v * 10) / 10])) }));
    } catch (e) { setErr(e.message === 'empty' ? 'ไฟล์นี้ไม่มีรูปทรง 3 มิติ' : e.message || 'อ่านไฟล์ไม่ได้ ลองไฟล์อื่น'); }
    finally { setBusy(false); }
  };

  const hasModel = Boolean(prep || saved?.model_url);
  const save = () => sudo.run(() => api('/api/admin/hero-3d', { method: 'PUT', body: {
    display_file_name: form.display_file_name, dim_x_mm: Number(form.dim_x_mm), dim_y_mm: Number(form.dim_y_mm), dim_z_mm: Number(form.dim_z_mm),
    default_material: form.default_material, ...(prep ? { mesh_b64: toB64(prep.mesh) } : {}),
  } }), { title: 'บันทึกโมเดลหน้าแรก', desc: `${form.display_file_name} • ${fmtDims(form)} — ผู้เข้าชมทุกคนเห็นทันที` })
    .then(out => { if (out) { setSaved(out); setForm(out); setPrep(null); setFile(null); toast('บันทึกโมเดลหน้าแรกแล้ว'); } }, e => toast(e.message));
  const reset = () => sudo.run(() => api('/api/admin/hero-3d', { method: 'DELETE', body: {} }),
    { title: 'รีเซ็ตโมเดลหน้าแรก', desc: `กลับเป็น ${HERO_DEFAULT.display_file_name} ที่วาดจากโค้ด และลบโมเดลที่อัปโหลดไว้` })
    .then(out => { if (out) { setSaved(out); setForm(out); setPrep(null); setFile(null); toast('รีเซ็ตกลับโมเดลเริ่มต้นแล้ว'); } }, e => toast(e.message));

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!isAdmin) {
    return (
      <div className="pg-adb"><main className="adb-gate card">
        <h1>โมเดล 3D หน้าแรก</h1>
        <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแล'}</p>
        {!user && <Link className="btn btn-primary" to="/login?next=/admin/hero-3d">เข้าสู่ระบบ</Link>}
      </main></div>
    );
  }
  const preview = prep ? { ...form, model_url: null } : form;
  return (
    <div className="pg-adb pg-apr">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>จัดการโมเดล 3D หน้าแรก</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/database" className="apr-toplink">คอนโซลฐานข้อมูล</Link>
      </header>
      {!form ? <main className="adb-gate card"><p className={err ? 'adb-alert' : 'muted'}>{err || 'กำลังโหลด…'}</p></main> : (
        <main className="apr-main ah-grid">
          <section className="card ah-form">
            <h2>Hero 3D Showcase</h2>
            <p className="muted">ใช้อยู่ตอนนี้: <b>{saved.display_file_name}</b> <span className="mono">{fmtDims(saved)}</span>{saved.model_url ? ' (อัปโหลด)' : ' (โมเดลเริ่มต้น)'}</p>
            <label className="ah-field">ไฟล์โมเดลใหม่ (.glb / .stl / .3mf)
              <input type="file" accept=".glb,.stl,.3mf" disabled={busy} onChange={e => e.target.files[0] && load(e.target.files[0])} />
            </label>
            {busy && <p className="muted">กำลังอ่านไฟล์และวัดขนาด…</p>}
            {err && <p className="adb-alert">{err}</p>}
            {prep && (
              <label className="ah-field">หน่วยในไฟล์ (เปลี่ยนถ้าขนาดดูผิด)
                <select className="input" value={prep.unit} onChange={e => load(file, e.target.value)}>{prep.units.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </label>
            )}
            <label className="ah-field">ชื่อไฟล์ที่แสดงบนการ์ด
              <input className="input" maxLength={120} value={form.display_file_name} onChange={e => set('display_file_name', e.target.value)} />
            </label>
            <div className="ah-dims">
              {[['dim_x_mm', 'กว้าง X'], ['dim_y_mm', 'ลึก Y'], ['dim_z_mm', 'สูง Z']].map(([k, l]) => (
                <label key={k} className="ah-field">{l} (มม.)<input className="input mono" type="number" min="0.1" step="0.1" value={form[k]} onChange={e => set(k, e.target.value)} /></label>
              ))}
            </div>
            <label className="ah-field">วัสดุเริ่มต้น
              <select className="input" value={form.default_material} onChange={e => set('default_material', e.target.value)}>{HERO_MATERIALS.map(m => <option key={m}>{m}</option>)}</select>
            </label>
            <div className="ah-acts">
              <button type="button" className="btn btn-primary" disabled={busy || !hasModel} onClick={save}>{prep ? 'บันทึกโมเดลใหม่' : 'บันทึกการแก้ไข'}</button>
              <button type="button" className="btn btn-secondary" disabled={busy || !saved.model_url} onClick={reset}>รีเซ็ตกลับเป็นโมเดลเริ่มต้น ({HERO_DEFAULT.display_file_name})</button>
            </div>
            {!hasModel && <p className="muted">ยังไม่มีโมเดลที่อัปโหลด — เลือกไฟล์ก่อน แล้วค่อยบันทึก</p>}
          </section>
          <section className="ah-preview pg-home" aria-label="พรีวิวการ์ดหน้าแรก">
            <ModelPreview key={prep ? 'new' : saved.updated_at || 'default'} config={preview} geometry={prep?.geometry || null} />
          </section>
        </main>
      )}
      {sudo.modal}
    </div>
  );
}
