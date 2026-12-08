/**
 * @file src/components/admin-db/AdbStatus.jsx
 * @description แถบสถานะบนสุดของคอนโซลฐานข้อมูล: ฐานข้อมูลที่ต่ออยู่ (ที่อยู่แบบปิดบัง) / จำนวนผู้ใช้-ร้าน-คำสั่งซื้อสด /
 *              ไฟล์สำรองล่าสุด + ปุ่ม "สำรองฐานข้อมูลทันที (Backup Now)" + ดาวน์โหลดไฟล์สำรอง
 * @access Private (SUPER_ADMIN + Sudo — สำรอง/ดาวน์โหลดต้องใส่รหัสใหม่ทุกครั้ง)
 * @dependencies src/lib/api.js
 *               API: GET /api/admin/database/status, POST /api/admin/database/backup, GET /api/admin/database/backups/<ไฟล์>
 * [RULE] แถบนี้มีไว้ตรวจว่า "เว็บต่อฐานข้อมูลตัวไหนอยู่" — ผู้ใช้หายส่วนมากเพราะเว็บต่อคนละฐานข้อมูล (PGlite ในเครื่อง ↔ PostgreSQL จริง)
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';

const REFRESH_MS = 10000;
const n = v => Number(v || 0).toLocaleString('en-US');
export const fmtSize = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1024).toFixed(1)} KB`);
export const fmtTime = t => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/* ดาวน์โหลดผ่าน fetch (ต้องแนบคุกกี้ + อ่านข้อความผิดพลาดภาษาไทยได้) แล้วกดลิงก์ชั่วคราวให้เบราว์เซอร์บันทึก
   [RULE] ใช้ path แบบสัมพัทธ์ (/api/...) เสมอ — ใช้ได้ทั้ง localhost, Cloudflare Tunnel และคลาวด์ */
async function fetchFile(p, init) {
  let res;
  try { res = await fetch(p, { credentials: 'same-origin', ...init }); }
  catch { throw new Error('ติดต่อเซิร์ฟเวอร์ไม่ได้ (เซิร์ฟเวอร์ปิด/รีสตาร์ท หรืออินเทอร์เน็ตหลุด) — ลองใหม่อีกครั้ง'); }
  if (!res.ok || !(res.headers.get('content-type') || '').includes('gzip')) {
    const data = await res.json().catch(() => null);
    const err = new Error(data?.message || data?.error || `ดาวน์โหลดไม่สำเร็จ (HTTP ${res.status})`); err.status = res.status; throw err;
  }
  const name = res.headers.get('x-backup-name') || 'craftnull_backup.sql.gz';
  save(name, await res.blob());
  return { name, size: Number(res.headers.get('x-backup-size')) || 0 };
}
function save(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function AdbStatus({ sudo, onErr, toast }) {
  const [s, setS] = useState(null);
  const load = useCallback(() => api('/api/admin/database/status').then(setS).catch(onErr), [onErr]);
  useEffect(() => {
    load();
    if (sudo.open) return;
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load, sudo.open]);

  // [PROCESS] ยืนยันรหัส → เซิร์ฟเวอร์สำรอง + ส่งไฟล์กลับในคำขอเดียว → เบราว์เซอร์บันทึกไฟล์ทันที
  const backupNow = () => sudo.run(async () => {
    const f = await fetchFile('/api/admin/database/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ download: true }) });
    load();
    toast(`สำรองและดาวน์โหลดแล้ว: ${f.name} (${fmtSize(f.size)}) — ไฟล์มีข้อมูลผู้ใช้ทั้งหมด เก็บในที่ปลอดภัย`);
  }, { title: 'สำรองฐานข้อมูลทันที', purpose: 'db_backup', desc: 'สร้างไฟล์สำรองทั้งฐานข้อมูลแล้วดาวน์โหลดลงเครื่องนี้ทันที (เก็บสำเนาไว้บนเซิร์ฟเวอร์ด้วย) — การกดถูกจดลง admin_audit_logs' });
  const getFile = name => sudo.run(async () => {
    await fetchFile(`/api/admin/database/backups/${encodeURIComponent(name)}`);
    toast(`ดาวน์โหลด ${name} แล้ว — ไฟล์มีข้อมูลผู้ใช้ทั้งหมด เก็บในที่ปลอดภัย`);
  }, { title: 'ดาวน์โหลดไฟล์สำรอง', purpose: 'db_backup_download', desc: 'ไฟล์มีข้อมูลส่วนตัวของผู้ใช้ทุกคน — การดาวน์โหลดถูกจดลง admin_audit_logs' });

  if (!s) return <section className="adb-status card"><p className="adb-empty">กำลังตรวจฐานข้อมูล…</p></section>;
  const c = s.connection, b = s.backup;
  return (
    <section className="adb-status card" aria-label="สถานะฐานข้อมูล">
      <div className="adb-st-conn">
        <span className="adb-st-label">ต่ออยู่กับ</span>
        <strong className="mono">{c.host}</strong>
        <span className="adb-st-sub mono">
          {c.kind === 'pglite' ? `PGlite • ${c.location}` : `PostgreSQL ${c.version} • ${c.database}`}
          {c.direct_host && ` • DIRECT_URL ${c.direct_differs ? c.direct_host : '= DATABASE_URL'}`}
        </span>
      </div>
      <dl className="adb-st-counts">
        <div><dt>ผู้ใช้ทั้งหมด</dt><dd className="mono">{n(s.counts.users)}</dd></div>
        <div><dt>ร้าน</dt><dd className="mono">{n(s.counts.shops)}</dd></div>
        <div><dt>คำสั่งซื้อ</dt><dd className="mono">{n(s.counts.orders)}</dd></div>
        <div><dt>สมัคร 7 วัน</dt><dd className="mono">{n(s.counts.users_7d)}</dd></div>
      </dl>
      <div className="adb-st-backup">
        <span className="adb-st-label">สำรองล่าสุด</span>
        {b.latest
          ? <span className="mono">{fmtTime(b.latest.created_at)} • {fmtSize(b.latest.size)}
              <button type="button" className="adb-st-link" onClick={() => getFile(b.latest.name)}>ดาวน์โหลด</button></span>
          : <span className="adb-st-sub">ยังไม่เคยสำรอง</span>}
        <span className="adb-st-sub">{b.count} ไฟล์ใน {b.dir} • เก็บ {b.retention_days} วัน (อย่างน้อย {b.keep_min} ไฟล์){b.s3 ? ' • สำเนา S3' : ''}</span>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={backupNow}>สำรองฐานข้อมูลทันที (Backup Now)</button>
      {c.kind === 'pglite' && (
        <p className="adb-st-warn">
          เว็บนี้ใช้ฐานข้อมูล PGlite ในเครื่อง ไม่ใช่ PostgreSQL ตัวจริง — ถ้าผู้ใช้ที่สมัครไว้ไม่อยู่ในรายชื่อ ให้ตรวจ DATABASE_URL ในไฟล์ .env แล้วเปิดเว็บใหม่
        </p>
      )}
      {c.direct_differs && <p className="adb-st-warn">DATABASE_URL กับ DIRECT_URL ชี้คนละเครื่อง — ตรวจว่าเป็นฐานข้อมูลเดียวกัน (ต่างกันได้แค่ pooler/พอร์ต)</p>}
    </section>
  );
}
