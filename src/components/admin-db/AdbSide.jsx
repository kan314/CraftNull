/**
 * @file src/components/admin-db/AdbSide.jsx
 * @description เมนูซ้ายของคอนโซลฐานข้อมูล: แท็บ แก้ไขข้อมูล / ผู้ใช้ / ทุกตาราง / เขียน SQL และรายชื่อตารางพร้อมจำนวนแถว
 * @access Private (SUPER_ADMIN — หลังยืนยัน Sudo PIN แล้ว)
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */

export default function AdbSide({ mode, setMode, allTables, rawName, openRaw, tables, current, pick }) {
  return (
    <nav className="adb-side" aria-label="ตาราง">
      <div className="adb-tabs adm-modes" role="tablist">
        <button role="tab" aria-selected={mode === 'edit'} onClick={() => setMode('edit')}>แก้ไขข้อมูล</button>
        <button role="tab" aria-selected={mode === 'users'} onClick={() => setMode('users')}>ผู้ใช้</button>
        <button role="tab" aria-selected={mode === 'all'} onClick={() => setMode('all')}>ทุกตาราง</button>
        <button role="tab" aria-selected={mode === 'sql'} onClick={() => setMode('sql')}>เขียน SQL</button>
      </div>
      {mode === 'all' && <>
        {!allTables && <p className="adb-empty">กำลังโหลด…</p>}
        <ul>
          {allTables?.map(t => (
            <li key={t.name}>
              <button className={rawName === t.name ? 'is-on' : ''} onClick={() => openRaw(t.name)} aria-current={rawName === t.name}>
                <span className="mono">{t.name}</span><span className="adb-count mono">{t.rows.toLocaleString('en-US')}</span>
              </button>
            </li>
          ))}
        </ul>
      </>}
      {mode === 'users' && <p className="adb-empty" style={{ lineHeight: 1.65 }}>ผู้ใช้ทุกบัญชีในฐานข้อมูลนี้ รวมบัญชีที่ยังไม่มีร้าน อัปเดตเองทุก 5 วินาที</p>}
      {mode === 'sql' && <p className="adb-empty" style={{ lineHeight: 1.65 }}>พิมพ์ SELECT ทางขวา คำสั่งรันแบบอ่านอย่างเดียวเสมอ แก้ข้อมูลไม่ได้</p>}
      {mode === 'edit' && !tables && <p className="adb-empty">กำลังโหลด…</p>}
      {mode === 'edit' && <ul>
        {tables?.map(t => (
          <li key={t.name}>
            <button className={current === t.name ? 'is-on' : ''} onClick={() => pick(t.name)} aria-current={current === t.name}>
              <span><span className="mono">{t.name}</span><small className="adm-tlabel">{t.label}{t.read_only ? ' • อ่านอย่างเดียว' : ''}</small></span>
              <span className="adb-count mono">{t.rows.toLocaleString('en-US')}</span>
            </button>
          </li>
        ))}
      </ul>}
    </nav>
  );
}
