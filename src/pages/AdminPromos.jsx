/**
 * @file src/pages/AdminPromos.jsx
 * @description /admin/promos โค้ดส่วนลดของแพลตฟอร์ม (Super Admin)
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies src/components/PromoBits.jsx, src/components/SudoPasswordModal.jsx, src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx
 *               API: /api/admin/promos
 *
 * โค้ดแพลตฟอร์ม (ไม่ผูกร้าน): CraftNull ออกส่วนลดให้ ร้านยังได้ค่าพิมพ์เต็มจำนวน
 *   ใช้กับ: ทุกอย่าง / งานสั่งพิมพ์ / แพ็กเกจร้านค้า (เลือกเฉพาะ Starter หรือ Pro Studio ได้)
 *   ส่วนลด 100% ได้เฉพาะแพ็กเกจร้านค้า เช่น TRIAL1M ทดลองใช้ฟรี 1 เดือน
 * โค้ดของร้าน: แสดงรวมไว้ให้ดู แอดมินเปิด/ปิดได้อย่างเดียว
 * บันทึกทุกครั้งต้องใส่รหัสผู้ดูแล และลงบันทึกการแก้ไข (GET/POST/PATCH /api/admin/promos)
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { PromoForm, PromoTable } from '../components/PromoBits.jsx';
import { useSudo } from '../components/SudoPasswordModal.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import '../components/admin.css';
import './admin-db.css';
import './admin-pricing.css';

export default function AdminPromos() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(null);
  const [only, setOnly] = useState('platform');
  const load = () => api('/api/admin/promos').then(setList).catch(e => setErr(e.message));
  useEffect(() => { if (ready && user?.role === 'SUPER_ADMIN') load(); }, [ready, user?.role]);

  // บันทึก → ขอรหัสผู้ดูแล → ถ้าเซิร์ฟเวอร์ปฏิเสธ (เงื่อนไขผิด) ส่งข้อความกลับไปที่ฟอร์ม
  const write = (fn, title) => new Promise((resolve, reject) => {
    sudo.run(async () => { try { resolve(await fn()); } catch (e) { reject(e); } },
      { title, desc: 'โค้ดแพลตฟอร์มมีผลกับยอดที่ลูกค้าและร้านจ่ายทันที ใส่รหัสผ่านผู้ดูแลเพื่อยืนยัน', purpose: 'promo-codes' })
      .then(out => { if (out === undefined) reject(new Error('ยกเลิกการยืนยันรหัสผู้ดูแลแล้ว')); });
  });
  const upsert = async body => {
    const isNew = !form.id;
    const p = await write(() => api('/api/admin/promos' + (isNew ? '' : `/${form.id}`), { method: isNew ? 'POST' : 'PATCH', body: form.shop_id ? { is_active: body.is_active } : body }),
      isNew ? 'ยืนยันการสร้างโค้ดแพลตฟอร์ม' : `ยืนยันการแก้โค้ด ${form.code}`);
    setForm(null); toast(isNew ? `สร้างโค้ด ${p.code} แล้ว ใช้ได้ทันที` : `บันทึกโค้ด ${p.code} แล้ว`); load();
  };
  const toggle = p => write(() => api(`/api/admin/promos/${p.id}`, { method: 'PATCH', body: { is_active: !p.is_active } }), `${p.is_active ? 'ปิด' : 'เปิด'}โค้ด ${p.code}`)
    .then(() => { toast(p.is_active ? `ปิดโค้ด ${p.code} แล้ว` : `เปิดโค้ด ${p.code} แล้ว`); load(); }, e => toast(e.message));

  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="pg-adb">
        <main className="adb-gate card">
          <h1>โค้ดส่วนลดของแพลตฟอร์ม</h1>
          <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบก่อน'}</p>
          {!user && <Link className="btn btn-primary" to="/login?next=/admin/promos">เข้าสู่ระบบ</Link>}
          <Link to="/" className="adb-back">กลับหน้าแรก</Link>
        </main>
      </div>
    );
  }
  const shown = (list || []).filter(p => (only === 'platform' ? !p.shop_id : only === 'shop' ? !!p.shop_id : true));
  return (
    <div className="pg-adb pg-apr">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>โค้ดส่วนลดของแพลตฟอร์ม</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        <Link to="/admin/database" className="apr-toplink">คอนโซลฐานข้อมูล</Link>
      </header>
      {err && <main className="adb-gate card"><p className="adb-alert">{err}</p></main>}
      {!list && !err && <main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main>}
      {list && (
        <main className="apr-main">
          <section className="apr-intro">
            <p>โค้ดแพลตฟอร์ม CraftNull เป็นผู้ออกส่วนลด ร้านยังได้ค่าพิมพ์เต็มจำนวน ใช้กับงานสั่งพิมพ์ แพ็กเกจร้านค้า หรือทั้งสองอย่าง ส่วนลด 100% ทำได้เฉพาะแพ็กเกจร้านค้า (เช่น ทดลองใช้ฟรี 1 เดือน) โค้ดของร้านแสดงไว้ให้ตรวจ แอดมินปิดได้อย่างเดียว</p>
          </section>
          <section className="card apr-card">
            <div className="promo-head">
              <div role="radiogroup" aria-label="แสดงโค้ด" className="seg-mini">
                {[['platform', 'โค้ดแพลตฟอร์ม'], ['shop', 'โค้ดของร้าน'], ['all', 'ทั้งหมด']].map(([k, l]) => (
                  <label key={k}><input type="radio" name="only" checked={only === k} onChange={() => setOnly(k)} /> {l}</label>))}
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({})}>สร้างโค้ดแพลตฟอร์ม</button>
            </div>
            <PromoTable list={shown} admin onEdit={setForm} onToggle={toggle} />
          </section>
        </main>
      )}
      <PromoForm open={!!form} initial={form?.id ? form : null} admin onClose={() => setForm(null)} onSubmit={upsert} />
      {sudo.modal}
    </div>
  );
}
