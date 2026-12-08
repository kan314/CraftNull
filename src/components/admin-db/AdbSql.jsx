/**
 * @file src/components/admin-db/AdbSql.jsx
 * @description แท็บ "เขียน SQL": รันคำสั่ง SELECT แบบอ่านอย่างเดียว พร้อมตัวอย่างคำสั่ง และแสดงผลเป็นตาราง
 * @access Private (SUPER_ADMIN — หลังยืนยัน Sudo PIN แล้ว)
 * @dependencies src/components/admin-db/adb-parts.jsx
 *
 * [RULE] เซิร์ฟเวอร์รันทุกคำสั่งใน transaction แบบ READ ONLY — แก้ข้อมูลผ่านช่องนี้ไม่ได้ และแสดงผลสูงสุด 500 แถว
 */
import { EXAMPLES, Grid } from './adb-parts.jsx';

export default function AdbSql({ sql, setSql, runSql, busy, sqlErr, result }) {
  return (
    <section className="adb-main">
      <form className="adb-sql card" onSubmit={runSql}>
        <label htmlFor="adm-sql">คำสั่ง SQL (อ่านอย่างเดียว — ใช้ SELECT)</label>
        <textarea id="adm-sql" className="input mono" rows={5} value={sql} spellCheck={false}
          onChange={e => setSql(e.target.value)}
          onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runSql(e); }} />
        <div className="adb-sql-foot">
          <div className="adb-examples">
            {EXAMPLES.map(([label, q]) => <button type="button" key={label} className="adb-chip" onClick={() => setSql(q)}>{label}</button>)}
          </div>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังรัน…' : 'รันคำสั่ง'} <kbd>Ctrl+Enter</kbd></button>
        </div>
      </form>
      {sqlErr && <p className="adb-alert">{sqlErr}</p>}
      {result && <>
        <p className="adb-meta mono">{result.count.toLocaleString('en-US')} แถว • {result.ms} ms{result.truncated ? ' • แสดงแค่ 500 แถวแรก' : ''}</p>
        <Grid columns={result.columns} rows={result.rows} />
      </>}
    </section>
  );
}
