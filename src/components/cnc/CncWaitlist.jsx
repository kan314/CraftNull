/**
 * @file src/components/cnc/CncWaitlist.jsx
 * @description ฟอร์มลงชื่อ / ขอใบเสนอราคางาน CNC พร้อมแนบแบบ .DXF หรือ .STEP
 * @access Public
 * @dependencies src/components/LeadForm.jsx, src/lib/partners.js · API: POST /api/cnc/waitlist
 */
import { useState } from 'react';
import LeadForm from '../LeadForm.jsx';
import { CNC_FILE_EXTS, CNC_FILE_MAX_MB, CNC_MATERIALS, NOTES_MAX } from '../../lib/partners.js';

const toBase64 = file => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1] || '');
  r.onerror = () => fail(new Error('อ่านไฟล์ไม่สำเร็จ เลือกไฟล์ใหม่'));
  r.readAsDataURL(file);
});

export default function CncWaitlist() {
  const [f, setF] = useState({ contact: '', material: '', notes: '' });
  const [file, setFile] = useState(null), [bad, setBad] = useState(''), [drag, setDrag] = useState(false);
  const put = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  // [RULE] ตรวจนามสกุลและขนาดก่อนส่ง (เซิร์ฟเวอร์ตรวจเนื้อไฟล์ซ้ำอีกชั้น)
  const pick = x => {
    if (!x) return;
    const why = !CNC_FILE_EXTS.includes(x.name.toLowerCase().split('.').pop()) ? 'แนบได้เฉพาะไฟล์ .DXF หรือ .STEP' : x.size > CNC_FILE_MAX_MB * 1024 * 1024 ? `ไฟล์ใหญ่เกิน ${CNC_FILE_MAX_MB} MB` : '';
    setBad(why); if (!why) setFile(x);
  };
  const over = on => e => { e.preventDefault(); e.stopPropagation(); setDrag(on); };
  const collect = async () => ({ ...f, file: file ? { name: file.name, data: await toBase64(file) } : null });

  return (
    <LeadForm title="ลงชื่อรอใช้ หรือขอใบเสนอราคา" path="/api/cnc/waitlist" collect={collect} submit="ส่งข้อมูลให้ทีมงาน" done="ทีมงานจะติดต่อกลับทางช่องทางที่ให้ไว้">
      <div className="sn-two">
        <div className="field"><label htmlFor="cn-contact">LINE ID หรืออีเมล</label>
          <input id="cn-contact" className="input" required maxLength={120} value={f.contact} onChange={put('contact')} /></div>
        <div className="field"><label htmlFor="cn-mat">วัสดุที่สนใจ</label>
          <select id="cn-mat" className="input" required value={f.material} onChange={put('material')}>
            <option value="">เลือกวัสดุ</option>{Object.entries(CNC_MATERIALS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="cn-notes">รายละเอียดงาน (ไม่บังคับ)</label>
        <textarea id="cn-notes" className="input" rows={3} maxLength={NOTES_MAX} value={f.notes} onChange={put('notes')} placeholder="เช่น แผ่นยึดมอเตอร์ 20 ชิ้น ขนาด 120 × 80 mm" /></div>
      {file
        ? <p className="sn-file"><span>{file.name}</span><button type="button" className="link-btn" onClick={() => setFile(null)}>เอาไฟล์ออก</button></p>
        : <label className={`sn-drop${drag ? ' is-drag' : ''}`} onDragEnter={over(true)} onDragOver={over(true)} onDragLeave={over(false)} onDrop={e => { over(false)(e); pick(e.dataTransfer.files[0]); }}>
          <strong>แนบไฟล์แบบ (ไม่บังคับ)</strong><span>.DXF .STEP ไม่เกิน {CNC_FILE_MAX_MB} MB</span>
          <input type="file" accept=".dxf,.step,.stp" aria-label="แนบไฟล์แบบ DXF หรือ STEP" onChange={e => { pick(e.target.files[0]); e.target.value = ''; }} /></label>}
      {bad && <p className="sn-err" role="alert">{bad}</p>}
    </LeadForm>
  );
}
