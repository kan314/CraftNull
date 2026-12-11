/**
 * @file src/pages/AdminPrinters.jsx
 * @description /admin/printers ฐานข้อมูลกลางสเปกเครื่องพิมพ์ 3D (Super Admin)
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies src/components/SudoPasswordModal.jsx, src/components/admin/PrinterModelDialog.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: /api/admin/printers
 *
 * แหล่งข้อมูลเดียวของทั้งเว็บ (printer_catalog = ตาราง printer_models):
 *   - หน้าเครื่องพิมพ์ของร้าน (/dashboard?tab=printers) เลือกรุ่นจากที่นี่ แล้วดึงสเปก + ต้นทุนมาใส่การ์ดเครื่อง
 *   - หน้าประเมินราคา (/quote) ใช้ขนาดฐานพิมพ์ วัสดุที่รองรับ (ตู้ปิด/เปิด) และต้นทุนต่อชั่วโมงของรุ่นนี้คิดราคา
 *   - หน้าร้าน (/shop/:code) แสดงสเปกเครื่องของร้าน
 * เพิ่ม/แก้รุ่น → ใส่รหัสผู้ดูแลทุกครั้ง → POST/PATCH /api/admin/printers → ทุกร้านใช้ค่าใหม่ทันที
 * ไม่มีปุ่มลบ: ปิดใช้งานแทน (ร้านที่มีเครื่องรุ่นนั้นอยู่แล้วยังคิดราคาได้ แต่ร้านอื่นเลือกเพิ่มไม่ได้)
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import { BLANK, PrinterModelDialog, toBody, toForm } from '../components/admin/PrinterModelDialog.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import '../components/admin.css';
import './admin-db.css';
import './admin-pricing.css';
import './admin-printers.css';

const fmt = n => Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const dimTxt = m => `${fmt(m.build_x)}×${fmt(m.build_y)}×${fmt(m.build_z)}`;

export default function AdminPrinters() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [models, setModels] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [tech, setTech] = useState('');
  const [form, setForm] = useState(null);   // { id?, ...fields } รุ่นที่กำลังแก้/เพิ่ม

  useEffect(() => {
    if (ready && user?.role === 'SUPER_ADMIN') api('/api/admin/printers').then(d => setModels(d.models)).catch(e => setErr(e.message));
  }, [ready, user?.role]);

  const brands = useMemo(() => [...new Set((models || []).map(m => m.brand))], [models]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (models || []).filter(m => (!brand || m.brand === brand) && (!tech || m.technology === tech)
      && (!k || `${m.name} ${m.hotend_type}`.toLowerCase().includes(k)));
  }, [models, q, brand, tech]);
  const groups = useMemo(() => brands.map(b => [b, shown.filter(m => m.brand === b)]).filter(([, l]) => l.length), [brands, shown]);


  const save = e => {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    if (!form.supported_materials.length) { toast('เลือกวัสดุที่รองรับอย่างน้อย 1 ชนิด'); return; }
    const isNew = !form.id;
    sudo.run(async () => {
      const d = await api('/api/admin/printers' + (isNew ? '' : `/${form.id}`), { method: isNew ? 'POST' : 'PATCH', body: toBody(form) });
      setModels(d.models); setForm(null);
      toast(isNew ? `เพิ่ม ${form.name} แล้ว ร้านเลือกรุ่นนี้ได้ทันที` : `บันทึก ${form.name} แล้ว ทุกร้านและหน้าประเมินราคาใช้ค่าใหม่ทันที`);
    }, { title: isNew ? 'ยืนยันการเพิ่มรุ่นเครื่องพิมพ์' : 'ยืนยันการแก้สเปกเครื่องพิมพ์', desc: 'สเปกและต้นทุนของรุ่นนี้จะมีผลกับทุกร้านที่ใช้รุ่นนี้และหน้าประเมินราคาทันที ใส่รหัสผ่านผู้ดูแลเพื่อยืนยัน', purpose: 'printer-catalog' });
  };

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="pg-adb">
        <main className="adb-gate card">
          <h1>ฐานข้อมูลสเปกเครื่องพิมพ์</h1>
          <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบก่อน'}</p>
          {!user && <Link className="btn btn-primary" to="/login?next=/admin/printers">เข้าสู่ระบบ</Link>}
          <Link to="/" className="adb-back">กลับหน้าแรก</Link>
        </main>
      </div>
    );
  }

  return (
    <div className="pg-adb pg-apr pg-apc">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>ฐานข้อมูลสเปกเครื่องพิมพ์</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/pricing-baseline" className="apr-toplink">ราคากลางขั้นต่ำ</Link>
      </header>

      {err && <main className="adb-gate card"><p className="adb-alert">{err}</p></main>}
      {!models && !err && <main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main>}

      {models && (
        <main className="apr-main">
          <section className="apr-intro">
            <p>สเปกในหน้านี้เป็นข้อมูลชุดเดียวที่ทั้งเว็บใช้ ทั้งการ์ดเครื่องของร้าน การเช็กขนาดฐานพิมพ์และวัสดุในหน้าประเมินราคา และต้นทุนต่อชั่วโมงที่ใช้คิดราคา แก้แล้วมีผลทันที</p>
          </section>

          <section className="card apr-card">
            <div className="apc-tools">
              <input className="input" type="search" placeholder="ค้นหารุ่น หรือชนิดหัวพิมพ์" aria-label="ค้นหารุ่นเครื่องพิมพ์" value={q} onChange={e => setQ(e.target.value)} />
              <select className="input" aria-label="กรองตามยี่ห้อ" value={brand} onChange={e => setBrand(e.target.value)}>
                <option value="">ทุกยี่ห้อ</option>
                {brands.map(b => <option key={b}>{b}</option>)}
              </select>
              <select className="input" aria-label="กรองตามเทคโนโลยี" value={tech} onChange={e => setTech(e.target.value)}>
                <option value="">ทุกเทคโนโลยี</option><option value="FDM">FDM (เส้นพลาสติก)</option><option value="SLA">SLA (เรซิน)</option><option value="SLS">SLS (ผงไนลอน)</option>
              </select>
              <span className="apc-count mono">{shown.length}/{models.length} รุ่น</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ ...BLANK, brand: brand || '', technology: tech || 'FDM' })}>+ เพิ่มรุ่นเครื่องพิมพ์ใหม่ (Add Printer)</button>
            </div>

            <div className="apr-table-wrap">
              <table className="apr-table apc-table">
                <thead><tr>
                  <th>รุ่น</th><th className="num">ฐานพิมพ์<small>mm</small></th><th>หัวพิมพ์ / อุณหภูมิ</th><th>วัสดุที่รองรับ</th>
                  <th className="num">ราคาเครื่อง<small>฿ ÷ ชม.</small></th><th className="num">ค่าเสื่อม<small>฿/ชม.</small></th>
                  <th className="num">ค่าซ่อม<small>฿/ชม.</small></th><th className="num">ไฟ<small>W</small></th><th className="num">เสี่ยง<small>%</small></th>
                  <th className="num">ร้าน</th><th />
                </tr></thead>
                {groups.map(([b, list]) => (
                  <tbody key={b}>
                    <tr className="apc-brand"><th colSpan={11}>{b}<span>{list.length} รุ่น</span></th></tr>
                    {list.map(m => (
                      <tr key={m.id} className={m.active ? undefined : 'is-off'}>
                        <td><b>{m.name}</b>{m.technology !== 'FDM' && <span className="apc-tag">{m.technology === 'SLA' ? 'เรซิน' : 'ผง SLS'}</span>}{!m.active && <span className="apc-tag is-off">ปิดใช้</span>}{m.seed_key && <small className="mono">{m.seed_key}</small>}</td>
                        <td className="num mono">{dimTxt(m)}</td>
                        <td className="apc-hot">{m.hotend_type || '–'}
                          <small>{m.technology === 'FDM' ? `หัว ${m.max_nozzle_temp_c ?? '–'}°C • ฐาน ${m.max_bed_temp_c ?? '–'}°C${m.chamber_temp_c ? ` • ตู้ ${m.chamber_temp_c}°C` : ''} • ${m.is_enclosed ? 'ตู้ปิด' : 'ตู้เปิด'}` : m.technology === 'SLA' ? `จอ LCD ฉายแสง UV${m.chamber_temp_c ? ` • อุ่นเรซิน ${m.chamber_temp_c}°C` : ''}` : 'เลเซอร์เผาผงไนลอน'}</small></td>
                        <td><div className="apc-mats">{m.supported_materials.map(x => <span key={x}>{x}</span>)}</div></td>
                        <td className="num mono">{fmt(m.baseline_price_thb)}<small>÷ {fmt(m.lifespan_hours)}</small></td>
                        <td className="num mono apr-calc">{m.depr_per_hr.toFixed(2)}</td>
                        <td className="num mono">{m.maintenance_per_hr.toFixed(2)}</td>
                        <td className="num mono">{fmt(m.power_watts)}</td>
                        <td className="num mono">{fmt(m.failure_rate_pct)}</td>
                        <td className="num mono">{m.shops_using || '–'}</td>
                        <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm(toForm(m))}>แก้ไข</button></td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
              {!groups.length && <p className="muted apc-empty">ไม่พบรุ่นที่ตรงกับคำค้น</p>}
            </div>
            <p className="apr-note">ค่าเสื่อม = ราคาเครื่อง ÷ อายุคืนทุน (คำนวณให้อัตโนมัติ) • ร้าน Free ใช้ค่ากลางของรุ่นคิดราคา ร้าน Starter/Pro ตั้งเองได้แต่ต่ำกว่าค่านี้ไม่ได้</p>
          </section>
        </main>
      )}

      <PrinterModelDialog form={form} setForm={setForm} brands={brands} onSubmit={save} />
      {sudo.modal}
    </div>
  );
}
