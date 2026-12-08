/**
 * @file src/components/quote/AdminTestBar.jsx
 * @description กล่องทดสอบของ Super Admin ในหน้า /quote: สั่งพิมพ์ทดลองฟรี ข้าม QR/สลิป → ออเดอร์ is_test_order ยอด ฿0
 *              ส่งเข้าคิวร้านทดสอบ ADMIN-SANDBOX หรือร้านจริงที่เลือก แล้วอัปโหลดไฟล์ 3D ให้ร้านปลายทาง
 * @access Admin Only (แสดงเฉพาะ role SUPER_ADMIN และต้องใส่รหัสผู้ดูแลทุกครั้ง — useSudo)
 * @dependencies GET /api/admin/test-targets, POST /api/admin/test-orders (server/admin.js, ตาราง orders, admin_audit_logs),
 *               POST /api/orders/:code/files (ตาราง order_files)
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSudo } from '../SudoPasswordModal.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';

// [RULE] ออเดอร์ทดลองไม่นับในยอดขาย/บัญชีรับเงินของร้าน และทุกครั้งต้องยืนยันรหัสผู้ดูแล (ลงบันทึก TEST_ORDER)
const ADM_UI_KEY = 'craftnull_admin_sandbox_ui_state';   // จำสถานะย่อ/ปิดกล่องทดสอบไว้ข้ามหน้าและรีเฟรช
const readAdmUi = () => { try { const v = JSON.parse(localStorage.getItem(ADM_UI_KEY)); return { isCollapsed: !!v?.isCollapsed, isDismissed: !!v?.isDismissed }; } catch { return { isCollapsed: false, isDismissed: false }; } };
// ไอคอนเส้นแบบ Lucide (ChevronUp / ChevronDown / X / ShieldCheck) วาดเป็น SVG ในไฟล์ ไม่ต้องลงแพ็กเกจเพิ่ม
const AdmIcon = ({ d, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const IC_UP = <path d="m18 15-6-6-6 6" />;
const IC_DOWN = <path d="m6 9 6 6 6-6" />;
const IC_X = <><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>;
const IC_SHIELD = <><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></>;

export default function AdminTestBar({ job, files, currentShop }) {
  const toast = useToast();
  const sudo = useSudo();
  const [ui, setUi] = useState(readAdmUi);
  const setUiState = patch => setUi(u => {
    const next = { ...u, ...patch };
    try { localStorage.setItem(ADM_UI_KEY, JSON.stringify(next)); } catch { /* โหมดส่วนตัว: จำไม่ได้ก็ใช้งานต่อได้ */ }
    return next;
  });
  const [dest, setDest] = useState('sandbox');
  const [targets, setTargets] = useState([]);
  const [shopCode, setShopCode] = useState('');
  const [done, setDone] = useState(null);
  useEffect(() => {
    api('/api/admin/test-targets').then(rows => {
      const real = rows.filter(r => !r.is_sandbox);
      setTargets(real);
      setShopCode(c => c || (real.find(r => r.shop_code === currentShop) || real[0])?.shop_code || '');
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canGo = !!job && files.length > 0 && (dest === 'sandbox' || !!shopCode);
  const place = () => sudo.run(async () => {
    const out = await api('/api/admin/test-orders', { body: { ...job, target: dest, shop_code: dest === 'shop' ? shopCode : undefined } });
    const failed = [];
    for (const f of files) {
      const ext = f.name.split('.').pop().toLowerCase();
      const r = await fetch(`/api/orders/${out.order_code}/files?name=${encodeURIComponent(f.name)}&format=${ext}`,
        { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f }).catch(() => null);
      if (!r?.ok) failed.push(f.name);
    }
    setDone({ ...out, failed });
    toast(failed.length ? `สร้าง ${out.order_code} แล้ว แต่ส่งไฟล์ไม่สำเร็จ ${failed.length} ไฟล์` : `ส่งออเดอร์ทดลอง ${out.order_code} เข้าคิว ${out.shop_name} แล้ว`);
    return out;
  }, { title: 'ยืนยันสั่งพิมพ์ทดลอง', purpose: 'test_order',
    desc: 'ออเดอร์ทดลองข้ามการชำระเงินและเข้าคิวร้านทันที ใส่รหัสผ่านผู้ดูแลเพื่อยืนยัน' });
  // ปิดกล่องแล้ว: เหลือปุ่มลอยมุมขวาล่าง กดเพื่อเปิดกล่องกลับมา (หน้าต่างยืนยันรหัสยังแสดงได้ตามปกติ)
  if (ui.isDismissed) return (
    <>
      <button type="button" className="adm-pill" onClick={() => setUiState({ isDismissed: false })} aria-label="เปิดกล่องทดสอบระบบ (Super Admin)">
        <AdmIcon d={IC_SHIELD} size={14} />โหมดทดสอบ Admin
      </button>
      {sudo.modal}
    </>
  );
  const collapsed = ui.isCollapsed;
  return (
    <div className={`adm-bar${collapsed ? ' is-collapsed' : ''}`} aria-label="เครื่องมือทดสอบของผู้ดูแลระบบ">
      <div className="adm-bar-h">
        <b>ทดสอบระบบ (Super Admin)</b>
        <div className="adm-bar-tools">
          <span className="badge-test">ไม่ต้องโอนเงิน</span>
          {collapsed && <button type="button" className="btn btn-secondary btn-sm adm-quick" disabled={!canGo || sudo.open} onClick={place}
            title={canGo ? `สั่งพิมพ์ทดลองฟรี ไป${dest === 'sandbox' ? 'ร้านทดสอบ ADMIN-SANDBOX' : ` ${shopCode}`}` : 'ใส่ไฟล์ 3D ก่อน จึงสั่งพิมพ์ทดลองได้'}>สั่งพิมพ์ทดลอง</button>}
          <button type="button" className="adm-ic" onClick={() => setUiState({ isCollapsed: !collapsed })}
            aria-expanded={!collapsed} aria-label={collapsed ? 'ขยายกล่องทดสอบ' : 'ย่อกล่องทดสอบ'} title={collapsed ? 'ขยาย' : 'ย่อ'}>
            <AdmIcon d={collapsed ? IC_UP : IC_DOWN} />
          </button>
          <button type="button" className="adm-ic" onClick={() => setUiState({ isDismissed: true })} aria-label="ปิดกล่องทดสอบชั่วคราว" title="ปิดชั่วคราว">
            <AdmIcon d={IC_X} />
          </button>
        </div>
      </div>
      {!collapsed && <>
      <div className="adm-opts" role="radiogroup" aria-label="ปลายทางออเดอร์ทดลอง">
        <label className="adm-opt"><input type="radio" name="adm-dest" checked={dest === 'sandbox'} onChange={() => setDest('sandbox')} />
          <span>ส่งเข้าคิวร้านทดสอบของ Admin (ADMIN-SANDBOX)</span></label>
        <label className="adm-opt"><input type="radio" name="adm-dest" checked={dest === 'shop'} onChange={() => setDest('shop')} disabled={!targets.length} />
          <span>เลือกส่งทดสอบไปยังร้านค้าในระบบ</span></label>
      </div>
      {dest === 'shop' && (
        <select className="input" aria-label="ร้านปลายทาง" value={shopCode} onChange={e => setShopCode(e.target.value)}>
          {targets.map(t => <option key={t.shop_code} value={t.shop_code}>{t.shop_name} ({t.shop_code}){t.accepting ? '' : ' • ปิดรับงาน'}</option>)}
        </select>
      )}
      <button type="button" className="btn btn-secondary" disabled={!canGo || sudo.open} onClick={place}>สั่งพิมพ์ทดลองฟรี (Bypass Payment)</button>
      <p className="adm-note">{files.length ? 'ยอด ฿0 ข้าม QR/ตรวจสลิป สถานะชำระแล้วทันที และไม่นับในยอดขาย/บัญชีรับเงินของร้าน' : 'ใส่ไฟล์ 3D ก่อน จึงสั่งพิมพ์ทดลองได้'}</p>
      {done && (
        <div className="adm-done" role="status">
          <span>ออเดอร์ <span className="mono">{done.order_code}</span> อยู่ในคิว {done.shop_name}{done.substituted ? ` (ใช้ ${done.material} ${done.color} ของร้านนั้นแทน)` : ''}</span>
          {done.failed.length > 0 && <span className="muted">ส่งไฟล์ไม่สำเร็จ: {done.failed.join(', ')}</span>}
          {done.shop_code === 'ADMIN-SANDBOX' ? <Link to="/dashboard">เปิดคิวร้านทดสอบ</Link> : <Link to="/admin/database">ดูในคอนโซลฐานข้อมูล</Link>}
        </div>
      )}
      </>}
      {collapsed && done && <p className="adm-note" role="status">ออเดอร์ <span className="mono">{done.order_code}</span> อยู่ในคิว {done.shop_name}</p>}
      {sudo.modal}
    </div>
  );
}
