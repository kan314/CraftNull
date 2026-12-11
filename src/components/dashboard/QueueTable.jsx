/**
 * @file src/components/dashboard/QueueTable.jsx
 * @description ตารางคิวงานของร้าน: สถานะ ปุ่มเริ่มพิมพ์/ส่งของ/บันทึกงานเสีย/AI QC, ดาวน์โหลดไฟล์ต้นฉบับ (เฉพาะงานที่จ่ายแล้ว) และเมนูออกเอกสาร PDF
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/components/AiQcFailDetail.jsx (ป้ายนับถอยหลังคำร้อง), src/components/DocBits.jsx, src/components/dashboard/dash-shared.jsx, src/data/catalog.js
 *               API: /api/seller/documents, /api/orders
 */
import { useEffect, useRef, useState } from 'react';
import { DocIcon, DownloadIcon } from '../DocBits.jsx';
import { DOC_TYPES, ST } from './dash-shared.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { AppealCountdown } from '../AiQcFailDetail.jsx';

/* ปุ่ม "ออกเอกสาร PDF ▾": รวมใบเสนอราคา / ใบวางบิล / ใบกำกับภาษี ไว้ในเมนูเดียว (ใบกำกับภาษีเฉพาะร้านที่จด VAT) */
function DocMenu({ code, vat }) {
  const [pos, setPos] = useState(null);   // ตำแหน่งเมนู (fixed) — ตารางเลื่อนแนวนอนได้ เมนูแบบ absolute จะโดนตัดขอบ
  const ref = useRef(null);
  const open = !!pos;
  const toggle = e => {
    if (open) { setPos(null); return; }
    const r = e.currentTarget.getBoundingClientRect(), H = 132;
    setPos({ left: Math.min(r.left, innerWidth - 200), top: r.bottom + H + 8 > innerHeight ? r.top - H - 4 : r.bottom + 4 });
  };
  useEffect(() => {
    if (!open) return;
    const off = e => { if (!ref.current?.contains(e.target)) setPos(null); };
    const esc = e => { if (e.key === 'Escape') { setPos(null); ref.current?.querySelector('button')?.focus(); } };
    const away = () => setPos(null);
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc);
    addEventListener('scroll', away, true); addEventListener('resize', away);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); removeEventListener('scroll', away, true); removeEventListener('resize', away); };
  }, [open]);
  return (
    <div className="docmenu" ref={ref}>
      <button type="button" className="btn btn-secondary btn-sm" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <DocIcon />ออกเอกสาร PDF <span aria-hidden="true">▾</span></button>
      {open && <div className="docmenu-list" role="menu" style={pos}>
        {DOC_TYPES.map(([t, l]) => t === 'tax' && !vat
          ? <span key={t} role="menuitem" aria-disabled="true" className="off" title="เฉพาะร้านที่จดทะเบียนภาษีมูลค่าเพิ่ม ตั้งค่าได้ที่ ตั้งค่าร้านและเอกสาร">{l}<small>เฉพาะร้านที่จด VAT</small></span>
          : <a key={t} role="menuitem" href={`/api/seller/documents/${code}?type=${t}`} target="_blank" rel="noopener" onClick={() => setPos(null)}>{l}</a>)}
      </div>}
    </div>
  );
}

const PAID = ['escrow_held', 'printing_paid_50', 'shipped', 'completed_paid_100'];
/* ปุ่มดาวน์โหลดไฟล์ 3 มิติต้นฉบับ (เฉพาะร้านที่รับงาน + ลูกค้าชำระเงินแล้ว / เซิร์ฟเวอร์ตรวจซ้ำและบันทึก log) */
function ModelDownload({ o }) {
  if (!PAID.includes(o.status) || o.access === 'cloud_gcode' || !o.files.length) return null;
  const exts = [...new Set(o.files.map(f => f.format.toUpperCase()))];
  const label = o.files.length === 1 ? `ดาวน์โหลดไฟล์ (.${exts[0]})` : `ดาวน์โหลดไฟล์ (.ZIP • ${o.files.length} ไฟล์ ${exts.map(e => '.' + e).join('/')})`;
  const tip = o.files.map(f => f.name).join(', ');
  return <a className="btn btn-secondary btn-sm dl-model" href={`/api/orders/${o.id}/download-model`} download title={tip}><DownloadIcon />{label}</a>;
}

export function QueueTable({ rows, act, busy, can, vat }) {
  return (
    <div className="card tbl-wrap"><table className="q">
      <thead><tr><th>ออเดอร์</th><th>ชิ้นงาน</th><th>วัสดุ</th><th>ยอด</th><th>สถานะ</th><th>การทำงาน</th></tr></thead>
      <tbody>
        {rows.map(o => {
          const [cls, st] = ST[o.status];
          // ออเดอร์ทดลองไม่ได้ผ่านสลิปจริง / ไม่ออกเอกสารการเงิน (ยอด ฿0)
          const label = o.test && o.status === 'escrow_held' ? 'ข้ามชำระเงิน (ทดลอง) รอเริ่มพิมพ์' : st;
          const b = (a, kind, text) => <button className={`btn btn-${kind} btn-sm`} disabled={busy === o.id} onClick={() => act(a, o)}>{text}</button>;
          // ผ่าน = ผล AI ล่าสุด PASSED หรือแอดมินอนุมัติคำร้องโต้แย้งผล (ร้าน pro)
          const qcLocked = o.qc_required && o.qc?.status !== 'PASSED' && o.qc?.appeal_status !== 'APPROVED';
          const appealPending = o.qc?.appeal_status === 'PENDING';
          const docs = o.status !== 'cancelled' && !o.test && can.documents ? <DocMenu code={o.id} vat={vat} /> : null;
          return (
            <tr key={o.id} className={o.test ? 'is-test' : undefined}>
              <td className="mono">{o.id}</td>
              <td>{o.test && <div style={{ marginBottom: 4 }}><span className="badge-test">ออเดอร์ทดลองระบบ (ไม่ต้องโอนเงิน/ไม่ต้องจัดส่งจริง)</span></div>}{o.file}<div className="muted" style={{ fontSize: 12.5 }}>×{o.qty} รวม {o.g} g • ลูกค้า {o.buyer}{o.printer ? ` • ${o.printer.name}` : ''}{o.access === 'cloud_gcode' ? ' • ไฟล์ G-code จาก Cloud Slicing (ไม่มีไฟล์ต้นฉบับ)' : o.access === 'source_shop' ? ' • ผลงานของร้านคุณเอง' : ''}{o.delivery ? (o.delivery.method === 'dropoff' ? ' • ลูกค้านัดรับเอง' : ` • ส่งขนส่ง ค่าส่ง ${fmtTHB(o.delivery.fee)}`) : ''}</div></td>
              <td><span className="badge badge-mat">{o.type}</span> {o.color}</td>
              <td className="mono">{fmtTHB(o.total)}</td>
              <td><span className={`badge ${cls}`}>{label}</span></td>
              <td><div className="acts">
                {/* แถวบน: งานผลิต (ดาวน์โหลดไฟล์ / รับงาน / ส่งของ / งานเสีย) */}
                <div className="acts-row">
                  <ModelDownload o={o} />
                  {o.status === 'escrow_held' && b('start', 'primary', 'ยืนยันรับงาน & เริ่มพิมพ์')}
                  {o.status === 'printing_paid_50' && (qcLocked
                    // [RULE] ทุกร้าน (pro + amateur): ต้องผ่าน AI ตรวจคุณภาพก่อน ปุ่มส่งของจึงจะกดได้ (เซิร์ฟเวอร์ก็ตรวจซ้ำ)
                    ? <>{!appealPending && b('qc', 'primary', 'อัปโหลดรูปตรวจงาน (AI QC)')}
                      <button type="button" className="btn btn-secondary btn-sm" disabled aria-describedby={`qcn-${o.id}`}>ส่งของ</button>
                      {b('fail', 'danger', 'บันทึกงานพิมพ์เสีย')}</>
                    : <>{b('ship', 'primary', 'ส่งของ')}{b('fail', 'danger', 'บันทึกงานพิมพ์เสีย')}</>)}
                  {(o.status === 'shipped' || o.status === 'completed_paid_100') && <span className="mono" style={{ fontSize: 12.5 }}>{o.carrier} {o.trk}</span>}
                </div>
                {o.status === 'printing_paid_50' && o.qc_required && (
                  qcLocked
                    ? appealPending
                      ? <p id={`qcn-${o.id}`} className="qc-note"><AppealCountdown deadline={o.qc.appeal_deadline_at} now={o.qc.now} /></p>
                      : <p id={`qcn-${o.id}`} className={`qc-note${o.qc?.status === 'FAILED' ? ' is-fail' : ''}`}>
                        {o.qc?.appeal_status === 'REJECTED' ? 'แอดมินตรวจคำร้องแล้ว ยังไม่ผ่านเกณฑ์ พิมพ์ใหม่แล้วอัปโหลดรูปตรวจอีกครั้ง'
                          : o.qc?.status === 'FAILED' ? 'AI ตรวจล่าสุดไม่ผ่าน พิมพ์ใหม่แล้วอัปโหลดรูปตรวจอีกครั้ง' : 'ต้องผ่านการตรวจคุณภาพด้วย AI ก่อนจัดส่ง'}</p>
                    : <p className="qc-note is-pass"><span className="badge-qc-pass">AI QC ผ่านแล้ว</span>{o.qc?.appeal_status === 'APPROVED'
                      ? ' (แอดมินอนุมัติคำร้อง)' : <> ความสมบูรณ์โครงสร้าง <span className="mono">{o.qc.confidence}%</span></>}</p>)}
                {/* แถวล่าง: เอกสาร */}
                {docs && <div className="acts-row">{docs}</div>}
              </div></td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
