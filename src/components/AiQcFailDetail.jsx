/**
 * @file src/components/AiQcFailDetail.jsx
 * @description รายละเอียดผล AI QC ที่ไม่ผ่าน: คะแนนความตรงตามแบบ 3D / ความสมบูรณ์ผิวงาน + เช็กลิสต์วิธีแก้
 *              + ปุ่มโต้แย้งผล AI (เฉพาะร้าน pro, แอดมินตอบภายใน 3 ชม.) + ป้ายนับถอยหลังคำร้อง
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/api.js
 *               API: POST /api/orders/:code/ai-qc/appeal
 *
 * <AiQcFailDetail code result onAppealed />  ใช้ใน AiQcModal หน้าผลไม่ผ่าน
 * <AppealCountdown deadline now />            ใช้ในแถวคิวงาน (QueueTable) ตอนคำร้องรอแอดมิน
 */
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const hms = s => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');

/* [PROCESS] นับถอยหลังถึงกำหนดตอบของแอดมิน — ใช้เวลาเซิร์ฟเวอร์ (now) ชดเชยนาฬิกาเครื่องร้านที่คลาด */
export function AppealCountdown({ deadline, now }) {
  const skew = useRef(now ? Date.parse(now) - Date.now() : 0);
  const left = () => Math.max(0, Math.round((Date.parse(deadline) - (Date.now() + skew.current)) / 1000));
  const [s, setS] = useState(left);
  useEffect(() => {
    const id = setInterval(() => setS(left()), 1000);
    return () => clearInterval(id);
  }, [deadline]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={`qc-appeal-badge${s === 0 ? ' is-late' : ''}`} role="timer" aria-live="off">
      {s > 0 ? <>รอแอดมินตรวจสอบคำร้อง (ติดต่อกลับภายใน <span className="mono">{hms(s)}</span>)</>
        : 'รอแอดมินตรวจสอบคำร้อง (เลยกำหนด 3 ชม. แล้ว ทีมงานกำลังเร่งตรวจ)'}
    </span>
  );
}

export default function AiQcFailDetail({ code, result, onAppealed }) {
  const fid = useId();
  const d = result.diagnostics;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [appeal, setAppeal] = useState(result.appeal_status === 'PENDING' ? { appeal_deadline_at: result.appeal_deadline_at, now: result.now } : null);

  const send = async e => {
    e.preventDefault();
    setSending(true); setErr('');
    try {
      const out = await api(`/api/orders/${encodeURIComponent(code)}/ai-qc/appeal`, { body: { reason } });
      setAppeal(out); setOpen(false); onAppealed?.(out);
    } catch (ex) { setErr(ex.message); }
    finally { setSending(false); }
  };

  const pct = v => (v == null ? '—' : `${v}%`);
  return (
    <div className="aq-detail">
      {d && (
        <div className="aq-scores">
          <div className={`aq-score${d.structural_match_score != null && d.structural_match_score < (d.required_threshold ?? 78) ? ' is-low' : ''}`}>
            <span>ความตรงตามแบบ 3D</span><b className="mono">{pct(d.structural_match_score)}</b>
            <small>เกณฑ์ผ่าน {pct(d.required_threshold)}</small>
          </div>
          <div className={`aq-score${d.surface_integrity_score != null && d.surface_integrity_score < 60 ? ' is-low' : ''}`}>
            <span>ความสมบูรณ์ผิวงาน</span><b className="mono">{pct(d.surface_integrity_score)}</b>
            <small>{d.detected_issues?.length ? `พบตำหนิ ${d.detected_issues.length} จุด` : 'ไม่พบตำหนิผิวงาน'}</small>
          </div>
          {d.image_quality && (
            <div className={`aq-score${d.image_quality.is_low_light || d.image_quality.is_blurry ? ' is-low' : ''}`}>
              <span>ความสว่างของรูป</span><b className="mono">{pct(d.image_quality.brightness_score)}</b>
              <small>{d.image_quality.is_low_light ? 'แสงน้อย' : d.image_quality.is_blurry ? 'ภาพเบลอ' : 'แสงและความคมชัดพอใช้'}</small>
            </div>
          )}
        </div>
      )}
      {d?.remediation_th?.length > 0 && (
        <div className="aq-fix">
          <b>สิ่งที่ต้องแก้ก่อนตรวจใหม่</b>
          <ul>{d.remediation_th.map(s => <li key={s}><input type="checkbox" aria-label={s} /> <span>{s}</span></li>)}</ul>
        </div>
      )}

      {/* [RULE] โต้แย้งผลได้เฉพาะร้าน pro (เซิร์ฟเวอร์ตรวจซ้ำ — amateur ได้ 403) */}
      {result.shop_tier === 'pro' && (
        appeal
          ? <p className="aq-appeal-sent"><AppealCountdown deadline={appeal.appeal_deadline_at} now={appeal.now} /></p>
          : open
            ? <form className="aq-appeal" onSubmit={send}>
              <label htmlFor={fid}>เหตุผลที่คิดว่า AI ตัดสินผิด (ทีมงานจะติดต่อกลับภายใน 3 ชม.)</label>
              <textarea id={fid} rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)}
                placeholder="เช่น ชิ้นงานครบทุกส่วน แต่ถ่ายมุมเฉียงทำให้สัดส่วนดูต่าง / รอยที่เห็นเป็นเงา ไม่ใช่เส้นพลาสติก" required minLength={10} />
              {err && <p className="aq-err" role="alert">{err}</p>}
              <div className="aq-appeal-acts">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)} disabled={sending}>ยกเลิก</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={sending || reason.trim().length < 10}>{sending ? 'กำลังส่ง…' : 'ส่งคำร้อง'}</button>
              </div>
            </form>
            : <button type="button" className="btn btn-secondary aq-appeal-btn" onClick={() => setOpen(true)}>
              ยื่นเรื่องตรวจสอบ / โต้แย้งผล AI (ติดต่อกลับภายใน 3 ชม.)</button>
      )}
    </div>
  );
}
