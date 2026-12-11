/**
 * @file src/components/dashboard/HandlingPanel.jsx
 * @description การ์ด "เวลาเตรียมงานและการจัดส่งต่อ 1 ออเดอร์" ในแท็บตั้งค่าร้าน (เปิดให้ทุกแพ็กเกจ)
 *              เวลาเตรียมงาน (ชม.) + เวลาตัดรอบส่งพัสดุ + วันทำการ พร้อมตัวอย่างวันพร้อมส่งที่ลูกค้าจะเห็น
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/ship-date.js, src/lib/queues.js, src/lib/api.js, src/lib/shops.js, src/lib/toast.jsx
 *               API: PATCH /api/seller/shop { order_handling_hours, daily_cutoff_hour, working_days }
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { api } from '../../lib/api.js';
import { reloadShops } from '../../lib/shops.js';
import { thDay } from '../../lib/queues.js';
import { CUTOFF_OPTIONS, DAY_CODES, DAY_TH, HANDLING_PRESETS, handlingOf, shipPlan } from '../../lib/ship-date.js';

const PREVIEW_PRINT_H = 2;   // งานพิมพ์ตัวอย่าง 2 ชม. ในกล่องตัวอย่าง
const WEEK = [...DAY_CODES.slice(1), 'SUN'];   // เรียง จ.–อา.

export function HandlingPanel({ shop: SHOP, onSaved }) {
  const toast = useToast();
  const init = () => { const h = handlingOf(SHOP); return { hours: String(h.order_handling_hours), cutoff: h.daily_cutoff_hour, days: h.working_days }; };
  const [f, setF] = useState(init);
  const [busy, setBusy] = useState(false);
  const base = init();
  const dirty = JSON.stringify(f) !== JSON.stringify(base);
  const hours = Number(f.hours);
  const valid = Number.isInteger(hours) && hours >= 1 && hours <= 168;
  const toggleDay = d => setF(x => ({ ...x, days: x.days.includes(d) ? x.days.filter(y => y !== d) : DAY_CODES.filter(y => y === d || x.days.includes(y)) }));
  // [PROCESS] ตัวอย่างใช้สูตรเดียวกับหน้า /quote (src/lib/ship-date.js) — ไม่รวมเวลารอคิว
  const preview = valid && f.days.length
    ? shipPlan({ printH: PREVIEW_PRINT_H, shop: { order_handling_hours: hours, daily_cutoff_hour: f.cutoff, working_days: f.days } }).ship : null;

  const save = async e => {
    e.preventDefault();
    if (!valid) return toast('เวลาเตรียมงานต้องเป็นจำนวนเต็ม 1–168 ชั่วโมง');
    if (!f.days.length) return toast('เลือกวันทำการอย่างน้อย 1 วัน');
    setBusy(true);
    try {
      onSaved(await api('/api/seller/shop', { method: 'PATCH', body: { order_handling_hours: hours, daily_cutoff_hour: f.cutoff, working_days: f.days } }));
      toast('บันทึกเวลาเตรียมงานแล้ว ลูกค้าเห็นวันพร้อมส่งใหม่ในหน้าประเมินราคาทันที'); reloadShops();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };

  return (
    <form className="card panel" onSubmit={save}><h2 style={{ fontSize: 18 }}>เวลาเตรียมงานและการจัดส่งต่อ 1 ออเดอร์</h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>เวลาสไลซ์ไฟล์ เก็บฐานพิมพ์ แกะซัพพอร์ต ถ่ายรูป QC และแพ็กของ — ระบบบวกเวลานี้เข้าไปในวันพร้อมส่งที่ลูกค้าเห็น</p>

      <div className="hd-field"><span className="hd-label">ระยะเวลาเตรียมงานและแพ็กของ (ต่อ 1 ออเดอร์)</span>
        <div className="hd-pills" role="group" aria-label="เวลาเตรียมงานสำเร็จรูป">
          {HANDLING_PRESETS.map(([h, label]) => (
            <button key={h} type="button" className="pill" aria-pressed={hours === h} onClick={() => setF({ ...f, hours: String(h) })}>{label}</button>
          ))}
          <label className="hd-custom">กำหนดเอง
            <input className="input mono" type="number" min="1" max="168" step="1" value={f.hours} aria-invalid={!valid} onChange={e => setF({ ...f, hours: e.target.value })} /> ชม.</label>
        </div>
      </div>

      <div className="hd-row">
        <label className="hd-field"><span className="hd-label">เวลาตัดรอบส่งพัสดุประจำวัน</span>
          <select className="input" value={f.cutoff} onChange={e => setF({ ...f, cutoff: Number(e.target.value) })}>
            {[...new Set([...CUTOFF_OPTIONS, f.cutoff])].sort((a, b) => a - b).map(c => <option key={c} value={c}>{String(c).padStart(2, '0')}:00 น.</option>)}
          </select></label>
        <div className="hd-field"><span className="hd-label">วันทำการ (ส่งพัสดุได้)</span>
          <div className="hd-pills" role="group" aria-label="วันทำการ">
            {WEEK.map(d => <button key={d} type="button" className="pill hd-day" aria-pressed={f.days.includes(d)} onClick={() => toggleDay(d)}>{DAY_TH[d]}</button>)}
          </div></div>
      </div>

      <div className="pubprev hd-preview" aria-live="polite">
        {preview
          ? <span>ตัวอย่าง: หากลูกค้าสั่งตอนนี้ (งานพิมพ์ {PREVIEW_PRINT_H} ชม. + เตรียมงาน <b className="mono">{hours}</b> ชม.) ระบบจะแจ้งลูกค้าว่าพร้อมส่งภายใน <b>{thDay(preview)}</b></span>
          : <span className="muted">{f.days.length ? 'ใส่เวลาเตรียมงาน 1–168 ชั่วโมง' : 'เลือกวันทำการอย่างน้อย 1 วัน'}</span>}
      </div>
      <div style={{ marginTop: 12 }}><button className="btn btn-primary btn-sm" disabled={!dirty || busy || !valid || !f.days.length}>{busy ? 'กำลังบันทึก…' : 'บันทึกเวลาเตรียมงาน'}</button></div>
    </form>
  );
}
