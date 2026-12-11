/**
 * @file src/pages/AdminDatabase.jsx
 * @description /admin/database คอนโซลฐานข้อมูลของ Super Admin
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies src/lib/auth.jsx, src/lib/toast.jsx, src/components/SudoPasswordModal.jsx, src/components/admin-db/adb-parts.jsx,
 *               src/components/admin-db/AdbSide.jsx, src/components/admin-db/AdbStatus.jsx, src/components/admin-db/AdbUsers.jsx, src/components/admin-db/CatalogEditModal.jsx, src/lib/api.js
 *               API: /api/admin/database/status, /api/admin/database/users, /api/admin/database/backup, /api/admin/database/tables, /api/admin/database/table, /api/admin/database/all-tables, /api/admin/database/raw,
 *               /api/admin/database/query, /api/admin/sudo, /api/admin/lock
 *
 * เข้าได้เฉพาะ role SUPER_ADMIN และต้องใส่รหัสผ่านผู้ดูแลทุกครั้งที่เปิดหน้านี้ (SudoPasswordModal)
 * ตาราง: users, shops, addresses, shop_portfolio (ผลงาน), shop_products (สินค้าขาย), orders, shop_reviews, admin_audit_logs (อ่านอย่างเดียว)
 * ค้นหา / กรองตามคอลัมน์ / อัปเดตอัตโนมัติทุก 5 วินาที / แก้ไขทีละแถว (ใส่รหัสใหม่ทุกครั้งที่บันทึก)
 * ทุกการบันทึกเซิร์ฟเวอร์เขียน admin_audit_logs (ค่าเดิม → ค่าใหม่ / ใคร / IP / เวลา) — server/admin.js
 * ปุ่ม "ล็อกสิทธิ์ทันที" ลบสิทธิ์ Sudo ทุกใบของบัญชีนี้ทันที
 * แถบสถานะบนสุด (AdbStatus): ฐานข้อมูลที่ต่ออยู่ + จำนวนผู้ใช้สด + สำรองฐานข้อมูลทันที (Backup Now)
 * แท็บด้านซ้าย 4 แบบ (รวมหน้า /admin/db เดิมเข้ามาแล้ว):
 *   ผู้ใช้       ผู้ใช้ทุกบัญชี + ร้านที่ผูก (ไม่มีตัวกรองซ่อน)         GET /api/admin/database/users
 *   แก้ไขข้อมูล  7 ตารางหลัก ค้นหา/กรอง/แก้ไข
 *   ทุกตาราง    ทุกตารางในฐานข้อมูล อ่านอย่างเดียว ทีละ 100 แถว       GET /api/admin/database/all-tables, raw/:name
 *               ยกเว้นแคตตาล็อกกลาง materials_catalog / printer_catalog แก้ + เพิ่มแถวได้   POST/PATCH /api/admin/database/catalog/:table[/:key]
 *   เขียน SQL   SELECT / WITH / EXPLAIN ... รันแบบ READ ONLY        POST /api/admin/database/query
 */
import { Link } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import CraftNullLogo from '../components/CraftNullLogo.jsx';
import { SudoPasswordModal, useSudo } from '../components/SudoPasswordModal.jsx';
import { Countdown, EditModal, EXAMPLES } from '../components/admin-db/adb-parts.jsx';
import { DeleteModal, PasswordModal } from '../components/admin-db/AdbRowActions.jsx';
import AdbSide from '../components/admin-db/AdbSide.jsx';import AdbAllTables from '../components/admin-db/AdbAllTables.jsx';import AdbSql from '../components/admin-db/AdbSql.jsx';import AdbEditTable from '../components/admin-db/AdbEditTable.jsx';
import AdbStatus from '../components/admin-db/AdbStatus.jsx';import AdbUsers from '../components/admin-db/AdbUsers.jsx';
import CatalogEditModal from '../components/admin-db/CatalogEditModal.jsx';
import { api } from '../lib/api.js';
import '../components/admin.css';
import './admin-db.css';

const LIVE_MS = 5000;

export default function AdminDatabase() {
  const { user, ready } = useAuth();
  const toast = useToast();
  const sudo = useSudo();
  const [unlocked, setUnlocked] = useState(false);
  const [gate, setGate] = useState(true);              // หน้าต่างใส่รหัสตอนเข้าหน้า (เปิดเองทุกครั้ง)
  const [expires, setExpires] = useState(null);
  const [tables, setTables] = useState(null);
  const [current, setCurrent] = useState('orders');
  const [view, setView] = useState(null);
  const [q, setQ] = useState('');
  const [col, setCol] = useState('');
  const [val, setVal] = useState('');
  const [offset, setOffset] = useState(0);
  const [live, setLive] = useState(true);
  const [editing, setEditing] = useState(null);
  const [pwRow, setPwRow] = useState(null), [delRow, setDelRow] = useState(null);   // ตั้งรหัสผ่านใหม่ / ลบแถว
  const [err, setErr] = useState('');
  const seq = useRef(0);
  // แท็บ "ทุกตาราง" / "เขียน SQL" (อ่านอย่างเดียว)
  const [mode, setMode] = useState('edit');          // 'edit' | 'users' | 'all' | 'sql'
  const [allTables, setAllTables] = useState(null);
  const [dbKind, setDbKind] = useState('');
  const [rawName, setRawName] = useState(null);
  const [raw, setRaw] = useState(null);
  const [sql, setSql] = useState(EXAMPLES[0][1]);
  const [result, setResult] = useState(null);
  const [sqlErr, setSqlErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [catEdit, setCatEdit] = useState(null);       // { table, row } แถวแคตตาล็อกที่กำลังแก้ (row = null คือเพิ่มใหม่)

  const lockLocal = useCallback(() => { setUnlocked(false); setTables(null); setView(null); setExpires(null); setAllTables(null); setRaw(null); setResult(null); }, []);
  const handle = useCallback(ex => {
    if (ex.status === 428) { lockLocal(); setGate(true); return; }
    setErr(ex.message);
  }, [lockLocal]);

  const loadTables = useCallback(() => api('/api/admin/database/tables').then(setTables).catch(handle), [handle]);
  const loadView = useCallback(() => {
    const n = ++seq.current;
    const p = new URLSearchParams({ offset: String(offset) });
    if (q.trim()) p.set('q', q.trim());
    if (col && val !== '') { p.set('col', col); p.set('val', val); }
    return api(`/api/admin/database/table/${current}?${p}`).then(d => { if (n === seq.current) { setView(d); setErr(''); } }).catch(handle);
  }, [current, q, col, val, offset, handle]);
  const loadAll = useCallback(() => api('/api/admin/database/all-tables').then(d => { setAllTables(d.tables); setDbKind(d.database); }).catch(handle), [handle]);
  const openRaw = async (name, off = 0) => {
    setRawName(name); setBusy(true);
    try { setRaw(await api(`/api/admin/database/raw/${encodeURIComponent(name)}?offset=${off}`)); }
    catch (ex) { if (ex.status === 428) handle(ex); else setRaw({ error: ex.message }); }
    finally { setBusy(false); }
  };
  const runSql = async e => {
    e?.preventDefault();
    setBusy(true); setSqlErr('');
    try { setResult(await api('/api/admin/database/query', { body: { sql } })); }
    catch (ex) { if (ex.status === 428) handle(ex); else { setResult(null); setSqlErr(ex.message); } }
    finally { setBusy(false); }
  };
  const loadSudo = useCallback(() => api('/api/admin/sudo').then(s => setExpires(s.active ? s.expires_at : null)).catch(() => {}), []);

  const onUnlocked = async () => { setGate(false); setUnlocked(true); setErr(''); await Promise.all([loadTables(), loadAll(), loadSudo()]); };

  // ข้อมูลตาราง: โหลดเมื่อเปลี่ยนตาราง/คำค้น (หน่วง 300 ms) + อัปเดตอัตโนมัติ
  useEffect(() => {
    if (!unlocked) return;
    const t = setTimeout(loadView, 300);
    return () => clearTimeout(t);
  }, [unlocked, loadView]);
  useEffect(() => {
    if (!unlocked || !live || editing || pwRow || delRow || sudo.open || mode !== 'edit') return;
    const t = setInterval(() => { loadView(); loadTables(); }, LIVE_MS);
    return () => clearInterval(t);
  }, [unlocked, live, editing, pwRow, delRow, sudo.open, mode, loadView, loadTables]);
  // สิทธิ์หมดอายุ 15 นาที → ล็อกหน้าเอง
  useEffect(() => {
    if (!expires) return;
    const t = setTimeout(() => { lockLocal(); setGate(true); }, Math.max(0, new Date(expires) - Date.now()));
    return () => clearTimeout(t);
  }, [expires, lockLocal]);

  const lockNow = async () => {
    try { await api('/api/admin/lock', { body: {} }); } catch { /* ล็อกฝั่งหน้าเว็บต่อแม้เซิร์ฟเวอร์ตอบช้า */ }
    lockLocal(); setGate(false);
    toast('ล็อกสิทธิ์แล้ว ต้องใส่รหัสผ่านผู้ดูแลอีกครั้งเพื่อเข้าใช้งาน');
  };
  const save = changes => {
    const row = editing;
    return sudo.run(async () => {
      await api(`/api/admin/database/table/${view.table}/${encodeURIComponent(row[view.pk])}`, { method: 'PATCH', body: { changes } });
      setEditing(null);
      toast(`บันทึก ${view.table} แถว ${row[view.pk]} แล้ว และจดลง admin_audit_logs`);
      loadView(); loadTables(); loadSudo();
    }, { title: 'ยืนยันการบันทึกข้อมูล', purpose: 'db_write', desc: `แก้ไขตาราง ${view.table} ${Object.keys(changes).length} ช่อง — ทุกการบันทึกถูกจดใน admin_audit_logs` });
  };
  // [PROCESS] ตั้งรหัสผ่านใหม่ / ลบแถว: ใส่รหัสผู้ดูแล (Sudo) ทุกครั้ง → เซิร์ฟเวอร์จด admin_audit_logs (server/admin-row-actions.js)
  const resetPw = body => {
    const row = pwRow;
    return sudo.run(async () => {
      const out = await api(`/api/admin/database/users/${encodeURIComponent(row.id)}/reset-password`, { body });
      setPwRow(null);
      toast(`ตั้งรหัสผ่านใหม่ให้ผู้ใช้ ${row.id} แล้ว${out.sessions_revoked ? ` (ออกจากระบบ ${out.sessions_revoked} เครื่อง)` : ''}`);
      loadSudo();
    }, { title: 'ยืนยันการตั้งรหัสผ่านใหม่', purpose: 'db_write', desc: `ผู้ใช้ ${row.id} ${row.name || ''} — จดลง admin_audit_logs โดยไม่เก็บรหัสผ่าน` });
  };
  const removeRow = () => {
    const row = delRow, id = row[view.pk];
    return sudo.run(async () => {
      await api(`/api/admin/database/table/${view.table}/${encodeURIComponent(id)}`, { method: 'DELETE', body: {} });
      setDelRow(null);
      toast(`ลบ ${view.table} แถว ${id} แล้ว และจดลง admin_audit_logs`);
      loadView(); loadTables(); loadSudo();
    }, { title: 'ยืนยันการลบข้อมูล', purpose: 'db_write', desc: `ลบตาราง ${view.table} แถว ${view.pk} = ${id} — ย้อนกลับไม่ได้` });
  };
  // [PROCESS] บันทึกแคตตาล็อกกลาง: ใส่รหัสผู้ดูแล (Sudo) → POST/PATCH → โหลดหน้าตารางเดิมใหม่
  const saveCatalog = body => {
    const { table, row } = catEdit, key = row && (table === 'materials_catalog' ? row.code : row.id);
    return sudo.run(async () => {
      await api(`/api/admin/database/catalog/${table}${row ? `/${encodeURIComponent(key)}` : ''}`, { method: row ? 'PATCH' : 'POST', body });
      setCatEdit(null);
      toast(`${row ? `บันทึก ${table} แถว ${key}` : `เพิ่มแถวใหม่ใน ${table}`} แล้ว และจดลง admin_audit_logs`);
      openRaw(table, row ? raw?.offset || 0 : 0); loadAll(); loadSudo();
    }, { title: 'ยืนยันการบันทึกแคตตาล็อก', purpose: 'db_write', desc: `${row ? 'แก้ไข' : 'เพิ่มแถวใน'} ${table} — มีผลกับหน้าประเมินราคาและทุกร้านทันที` });
  };
  const pick = name => { setCurrent(name); setOffset(0); setCol(''); setVal(''); setQ(''); setView(null); };

  // ---------- ด่านหน้า ----------
  if (!ready) return <div className="pg-adb"><main className="adb-gate card"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="pg-adb">
        <main className="adb-gate card">
          <h1>คอนโซลฐานข้อมูล</h1>
          <p className="adb-alert">{user ? 'หน้านี้สำหรับผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น' : 'กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบก่อน'}</p>
          {!user && <Link className="btn btn-primary" to="/login?next=/admin/database">เข้าสู่ระบบ</Link>}
          <Link to="/" className="adb-back">กลับหน้าแรก</Link>
        </main>
      </div>
    );
  }

  const pageEnd = view ? Math.min(view.offset + view.rows.length, view.total) : 0;
  const filterCols = view?.columns.filter(c => !['password_hash', 'admin_master_pin_hash'].includes(c.name)) || [];

  return (
    <div className="pg-adb">
      <header className="adb-top">
        <Link to="/" className="adb-brand"><CraftNullLogo size={22} /></Link>
        <h1>คอนโซลฐานข้อมูล</h1>
        <span className="adb-kind">Super Admin • {user.name}</span>
        {dbKind && <span className="adb-kind mono">{dbKind === 'pglite' ? 'PGlite (ในเครื่อง)' : 'PostgreSQL'}</span>}
        {unlocked
          ? <span className="adm-sudo">สิทธิ์เหลือ <Countdown until={expires} /></span>
          : <span className="adm-sudo is-off">ล็อกอยู่</span>}
        <Link to="/admin/promos" className="btn btn-sm btn-secondary">โค้ดส่วนลด</Link>
        <Link to="/admin/qc-appeals" className="btn btn-sm btn-secondary">คำร้อง AI QC</Link>
        <Link to="/admin/disputes" className="btn btn-sm btn-secondary">เรื่องแจ้งปัญหา</Link>
        <Link to="/admin/clients" className="btn btn-sm btn-secondary">ลูกค้าองค์กร</Link>
        <Link to="/admin/hero-3d" className="btn btn-sm btn-secondary">โมเดล 3D หน้าแรก</Link>
        <button type="button" className="btn btn-sm btn-secondary adm-lock" onClick={lockNow} disabled={!unlocked}>ล็อกสิทธิ์ทันที (Lock Session)</button>
      </header>

      {!unlocked ? (
        <main className="adb-gate card">
          <h2>ต้องยืนยันรหัสผ่านผู้ดูแล</h2>
          <p className="muted" style={{ lineHeight: 1.65 }}>คอนโซลนี้แก้ข้อมูลจริงของระบบได้ จึงต้องใส่รหัสผ่านผู้ดูแลทุกครั้งที่เปิดหน้า และทุกครั้งที่บันทึก สิทธิ์มีอายุ 15 นาที</p>
          <button type="button" className="btn btn-primary" onClick={() => setGate(true)}>ใส่รหัสผ่านผู้ดูแล</button>
          <Link to="/" className="adb-back">กลับหน้าแรก</Link>
        </main>
      ) : (
        <>
        <AdbStatus sudo={sudo} onErr={handle} toast={toast} />
        <div className="adb-body">
          <AdbSide mode={mode} setMode={setMode} allTables={allTables} rawName={rawName} openRaw={openRaw} tables={tables} current={current} pick={pick} />

          {mode === 'all' && <AdbAllTables rawName={rawName} raw={raw} busy={busy} openRaw={openRaw} setSql={setSql} setMode={setMode} onCatalogEdit={setCatEdit} />}

          {mode === 'sql' && <AdbSql sql={sql} setSql={setSql} runSql={runSql} busy={busy} sqlErr={sqlErr} result={result} />}

          {mode === 'edit' && <AdbEditTable current={current} q={q} setQ={setQ} col={col} setCol={setCol} val={val} setVal={setVal} setOffset={setOffset}
            live={live} setLive={setLive} err={err} view={view} pageEnd={pageEnd} filterCols={filterCols} setEditing={setEditing}
            meId={user?.id} onPassword={setPwRow} onDelete={setDelRow} />}

          {mode === 'users' && <AdbUsers onErr={handle} paused={sudo.open} />}
        </div>
        </>
      )}

      <SudoPasswordModal open={gate && !unlocked} purpose="db_enter" title="เข้าคอนโซลฐานข้อมูล"
        desc="ใส่รหัสผ่านผู้ดูแล (Admin PIN) เพื่อเปิดคอนโซลฐานข้อมูล สิทธิ์มีอายุ 15 นาที"
        onClose={() => setGate(false)} onVerified={onUnlocked} />
      {view && <EditModal view={view} row={editing} onClose={() => setEditing(null)} onSave={save} />}
      <PasswordModal row={pwRow} onClose={() => setPwRow(null)} onSave={resetPw} />
      {view && <DeleteModal view={view} row={delRow} onClose={() => setDelRow(null)} onConfirm={removeRow} />}
      <CatalogEditModal target={catEdit} onClose={() => setCatEdit(null)} onSave={saveCatalog} />
      {sudo.modal}
    </div>
  );
}
