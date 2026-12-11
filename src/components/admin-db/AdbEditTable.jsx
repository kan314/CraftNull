/**
 * @file src/components/admin-db/AdbEditTable.jsx
 * @description แท็บ "แก้ไขข้อมูล": ค้นหา / กรองตามคอลัมน์ / อัปเดตอัตโนมัติ และตารางแถวพร้อมปุ่มแก้ไข
 * @access Private (SUPER_ADMIN — หลังยืนยัน Sudo PIN แล้ว)
 * @dependencies src/components/admin-db/adb-parts.jsx, src/components/admin-db/AdbRowActions.jsx
 *
 * [RULE] ตารางอ่านอย่างเดียว (admin_audit_logs) ไม่มีปุ่มแก้ไข / ออเดอร์ทดลองของผู้ดูแลแสดงป้าย "ทดลอง"
 * [RULE] ปุ่ม "รหัสผ่าน" เฉพาะผู้ใช้ที่ล็อกอินด้วยรหัสผ่าน (provider = local) · ปุ่ม "ลบ" ปิดไว้ในแถวบัญชีระบบหลัก
 */
import { isNum, show } from './adb-parts.jsx';
import { RowButtons } from './AdbRowActions.jsx';

export default function AdbEditTable({ current, q, setQ, col, setCol, val, setVal, setOffset, live, setLive, err, view, pageEnd, filterCols, setEditing, meId, onPassword, onDelete }) {
  return (
    <section className="adb-main">
      <form className="adm-tools" role="search" onSubmit={e => e.preventDefault()}>
        <input className="input" type="search" placeholder={`ค้นหาใน ${current} (ทุกคอลัมน์)`} aria-label="ค้นหา" value={q} onChange={e => { setQ(e.target.value); setOffset(0); }} />
        <select className="input" aria-label="กรองตามคอลัมน์" value={col} onChange={e => { setCol(e.target.value); setOffset(0); }}>
          <option value="">กรองคอลัมน์…</option>
          {filterCols.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
        <input className="input mono" placeholder="ค่าที่ตรงกัน" aria-label="ค่าที่ใช้กรอง" value={val} disabled={!col} onChange={e => { setVal(e.target.value); setOffset(0); }} />
        <label className="adm-live"><input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} /> อัปเดตอัตโนมัติ</label>
      </form>
    
      {err && <p className="adb-alert">{err}</p>}
      {view && (
        <>
          <div className="adb-bar">
            <h2 className="mono">{view.table}</h2>
            <span className="adb-meta mono">{view.total ? `${view.offset + 1}–${pageEnd} จาก ${view.total.toLocaleString('en-US')} แถว` : '0 แถว'}</span>
            {view.read_only && <span className="adb-ro">อ่านอย่างเดียว</span>}
            <div className="adb-pager">
              <button className="btn btn-sm" disabled={!view.offset} onClick={() => setOffset(Math.max(0, view.offset - view.limit))}>ก่อนหน้า</button>
              <button className="btn btn-sm" disabled={pageEnd >= view.total} onClick={() => setOffset(view.offset + view.limit)}>ถัดไป</button>
            </div>
          </div>
          <div className="adb-grid-wrap">
            <table className="adb-grid">
              <thead><tr>{!view.read_only && <th aria-label="จัดการแถว" />}{view.columns.map(c => <th key={c.name} title={c.type}>{c.name}</th>)}</tr></thead>
              <tbody>
                {view.rows.map(r => (
                  <tr key={show(r[view.pk])} className={r.is_test_order === true ? 'is-test' : undefined}>
                    {!view.read_only && <td><RowButtons view={view} row={r} meId={meId} onEdit={setEditing} onPassword={onPassword} onDelete={onDelete} /></td>}
                    {view.columns.map(c => (
                      <td key={c.name} className={r[c.name] === null ? 'is-null' : isNum(c.type) ? 'is-num' : ''} title={show(r[c.name])}>
                        {c.name === 'is_test_order' && r[c.name] === true ? <span className="badge-test">ทดลอง</span> : show(r[c.name])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!view.rows.length && <p className="adb-empty">ไม่พบข้อมูลที่ตรงกับการค้นหา</p>}
        </>
      )}
    </section>
  );
}
