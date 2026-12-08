/**
 * @file src/components/admin-db/AdbAllTables.jsx
 * @description แท็บ "ทุกตาราง": ดูข้อมูลดิบของทุกตารางแบบอ่านอย่างเดียว หน้าละ 100 แถว และส่งต่อไปเขียน SQL
 * @access Private (SUPER_ADMIN — หลังยืนยัน Sudo PIN แล้ว)
 * @dependencies src/components/admin-db/adb-parts.jsx, src/components/admin-db/CatalogEditModal.jsx
 *
 * [RULE] แคตตาล็อกกลาง (materials_catalog, printer_catalog) แก้ / เพิ่มแถวได้ — ป้าย "แก้ไขได้ (Sudo)" + ปุ่มแก้ไขทุกแถว
 * [RULE] รหัสผ่าน / PIN / รหัสบัตรผ่าน ถูกเซิร์ฟเวอร์ปิดเป็น •••••• ก่อนส่งมา — หน้านี้ไม่เคยได้ค่าจริง
 */
import { Grid } from './adb-parts.jsx';
import { CATALOG_TABLES } from './CatalogEditModal.jsx';

export default function AdbAllTables({ rawName, raw, busy, openRaw, setSql, setMode, onCatalogEdit }) {
  const editable = CATALOG_TABLES.includes(rawName);
  return (
    <section className="adb-main">
      {!rawName && (
        <div className="adb-hint card">
          <h2>เลือกตารางทางซ้ายเพื่อดูข้อมูล</h2>
          <p>แท็บนี้แสดงทุกตารางในฐานข้อมูลแบบอ่านอย่างเดียว ตัวเลขด้านขวาคือจำนวนแถว ข้อมูลเรียงจากใหม่ไปเก่า หน้าละ 100 แถว</p>
          <p>ช่องรหัสผ่าน / PIN / รหัสบัตรผ่าน แสดงเป็น •••••• และไฟล์รูปแสดงแค่ขนาด ต้องการแก้ข้อมูลใช้แท็บ "แก้ไขข้อมูล"</p>
        </div>
      )}
      {rawName && raw && (() => {
        const end = raw.error ? 0 : Math.min(raw.offset + raw.rows.length, raw.total);
        return <>
          <div className="adb-bar">
            <h2 className="mono">{rawName}</h2>
            {!raw.error && <span className="adb-meta mono">{raw.total ? `${raw.offset + 1}–${end} จาก ${raw.total.toLocaleString('en-US')} แถว` : '0 แถว'}</span>}
            {editable ? <span className="adb-ro adb-sudo-ok">แก้ไขได้ (Sudo)</span> : <span className="adb-ro">อ่านอย่างเดียว</span>}
            <div className="adb-pager">
              <button className="btn btn-sm" disabled={busy || !raw.offset} onClick={() => openRaw(rawName, Math.max(0, raw.offset - raw.page))}>ก่อนหน้า</button>
              <button className="btn btn-sm" disabled={busy || raw.error || end >= raw.total} onClick={() => openRaw(rawName, raw.offset + raw.page)}>ถัดไป</button>
              <button className="btn btn-sm" disabled={busy} onClick={() => { setSql(`SELECT * FROM ${rawName} LIMIT 50`); setMode('sql'); }}>ใช้กับ SQL</button>
              {editable && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => onCatalogEdit({ table: rawName, row: null })}>
                {rawName === 'materials_catalog' ? '+ เพิ่มวัสดุใหม่ (Add Material)' : '+ เพิ่มรุ่นเครื่องพิมพ์ (Add Printer)'}</button>}
            </div>
          </div>
          {raw.error ? <p className="adb-alert">{raw.error}</p> : <Grid columns={raw.columns} rows={raw.rows} onEdit={editable ? row => onCatalogEdit({ table: rawName, row }) : undefined} />}
        </>;
      })()}
    </section>
  );
}
