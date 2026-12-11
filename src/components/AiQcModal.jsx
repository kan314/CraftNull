/**
 * @file src/components/AiQcModal.jsx
 * @description หน้าต่าง "AI ตรวจคุณภาพงานก่อนจัดส่ง" (ร้านระดับ amateur)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/components/Chrome.jsx, src/components/ArtSVG.jsx, src/components/AiQcFailDetail.jsx
 *               API: /api/orders
 *
 * <AiQcModal order={row|null} onClose onPassed onRecordFail onAppealed />
 *   1) upload     เลือก/ลากรูปได้ 3 มุม (มุมตรง / เฉียง 45° / ฐานพิมพ์) JPG PNG WebP ไม่เกินรูปละ 5 MB
 *   2) analyzing  ส่ง POST /api/orders/:code/ai-qc (multipart) พร้อมแสดงเส้นสแกน อย่างน้อย 2.5 วินาที
 *   3) result     ผ่าน → "ยืนยันและปลดล็อกใบปะหน้าพัสดุ" (onPassed)
 *                 ไม่ผ่าน → คะแนน + วิธีแก้ + (ร้าน pro) โต้แย้งผล AI (src/components/AiQcFailDetail.jsx)
 *                          → อัปโหลดรูปใหม่ / บันทึกงานพิมพ์เสีย (onRecordFail)
 *   ผลจำลอง (provider = 'demo' เฉพาะเครื่องนักพัฒนา): มีปุ่มสลับผล ผ่าน/ไม่ผ่าน ที่มุมขวาบน
 */

import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Modal } from './Chrome.jsx';
import ArtSVG from './ArtSVG.jsx';
import AiQcFailDetail from './AiQcFailDetail.jsx';
import './ai-qc.css';

const ANGLES = [
  { key: 'front', label: 'มุมตรง', hint: 'หันหน้าชิ้นงานเข้ากล้อง' },
  { key: 'angle45', label: 'มุมเฉียง 45°', hint: 'เห็นด้านข้างและด้านบน' },
  { key: 'base', label: 'มุมฐานพิมพ์', hint: 'พลิกให้เห็นฐานที่ติดฐานพิมพ์' },
];
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX = 5 * 1024 * 1024;
const MIN_ANALYZE_MS = 2500;
const STEPS = [
  'กำลังเทียบสัดส่วนโครงสร้างกับโมเดล 3D ต้นฉบับ...',
  'กำลังตรวจสอบความสมบูรณ์ของผิวงานและรอยบิดงอ (Warping / Spaghetti Check)...',
];
const wait = ms => new Promise(r => setTimeout(r, ms));

const Ic = {
  cam: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z" /><circle cx="12" cy="13.2" r="3.6" /></svg>,
  x: <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m4 4 8 8M12 4l-8 8" /></svg>,
  ok: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16.5 9.5" /></svg>,
  bad: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3.5 21.5 20h-19z" /><path d="M12 10v4.5M12 17.4v.1" /></svg>,
  spin: <svg viewBox="0 0 16 16" width="14" height="14" className="aq-spin" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 2a6 6 0 1 1-6 6" /></svg>,
  tick: <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8.5 3 3 6-7" /></svg>,
};

/* ช่องรูป 1 มุม: คลิกเลือก / ลากวาง / ถ่ายจากกล้องหลังบนมือถือ */
function Slot({ id, angle, photo, onPick, onClear }) {
  const [over, setOver] = useState(false);
  return (
    <div className={`aq-slot${photo ? ' has-photo' : ''}${over ? ' is-over' : ''}`}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onPick(f); }}>
      <label htmlFor={id} className="aq-slot-main">
        <span className="aq-slot-img">{photo ? <img loading="lazy" decoding="async" src={photo.url} alt={`รูป${angle.label}`} /> : Ic.cam}</span>
        <span className="aq-slot-txt"><b>{angle.label}</b><small>{photo ? photo.file.name : angle.hint}</small></span>
      </label>
      <input id={id} className="sr-only" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" capture="environment"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); }} />
      {photo && <button type="button" className="aq-slot-x" aria-label={`ลบรูป${angle.label}`} onClick={onClear}>{Ic.x}</button>}
    </div>
  );
}

export default function AiQcModal({ order, onClose, onPassed, onRecordFail, onAppealed }) {
  const hid = useId();
  const reduce = useReducedMotion();
  const [step, setStep] = useState('upload');   // upload | analyzing | result
  const [photos, setPhotos] = useState({});      // { front: { file, url }, ... }
  const [err, setErr] = useState('');
  const [phase, setPhase] = useState(0);         // ข้อความขั้นที่กำลังวิเคราะห์
  const [result, setResult] = useState(null);
  const live = useRef(true);
  const urls = useRef(new Set());

  // เปิดใหม่ทุกครั้ง = เริ่มจากหน้าอัปโหลด
  useEffect(() => {
    if (!order) return;
    urls.current.forEach(u => URL.revokeObjectURL(u)); urls.current.clear();
    setStep('upload'); setPhotos({}); setErr(''); setResult(null); setPhase(0);
  }, [order?.id]);
  useEffect(() => {
    live.current = true;
    const set = urls.current;
    return () => { live.current = false; set.forEach(u => URL.revokeObjectURL(u)); set.clear(); };
  }, []);

  const pick = (key, file) => {
    if (!TYPES.includes(file.type)) { setErr('รองรับเฉพาะไฟล์ .jpg, .png และ .webp'); return; }
    if (file.size > MAX) { setErr('รูปใหญ่เกิน 5 MB ลองลดขนาดรูปก่อนอัปโหลด'); return; }
    setErr('');
    const url = URL.createObjectURL(file); urls.current.add(url);
    setPhotos(p => { if (p[key]) { URL.revokeObjectURL(p[key].url); urls.current.delete(p[key].url); } return { ...p, [key]: { file, url } }; });
  };
  const clear = key => setPhotos(p => { const n = { ...p }; if (n[key]) { URL.revokeObjectURL(n[key].url); urls.current.delete(n[key].url); } delete n[key]; return n; });
  const count = Object.keys(photos).length;
  const firstPhoto = ANGLES.map(a => photos[a.key]).find(Boolean);

  const analyze = async demo => {
    if (!count) { setErr('อัปโหลดรูปชิ้นงานอย่างน้อย 1 รูป'); return; }
    setErr(''); setStep('analyzing'); setPhase(0);
    const fd = new FormData();
    for (const a of ANGLES) if (photos[a.key]) fd.append(a.key, photos[a.key].file);
    if (demo) fd.set('demo', demo);
    const t2 = setTimeout(() => live.current && setPhase(1), MIN_ANALYZE_MS / 2);
    try {
      const [res] = await Promise.all([
        fetch(`/api/orders/${encodeURIComponent(order.id)}/ai-qc`, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' }, body: fd })
          .then(async r => { const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.error || 'ส่งรูปไม่สำเร็จ ลองใหม่อีกครั้ง'); return d; }),
        wait(MIN_ANALYZE_MS),
      ]);
      if (!live.current) return;
      setResult(res); setStep('result');
    } catch (ex) {
      if (!live.current) return;
      setErr(ex.message); setStep('upload');
    } finally { clearTimeout(t2); }
  };

  const passed = result?.status === 'PASSED';
  const busy = step === 'analyzing';
  const art = order && { title: order.file, shape: order.shape || 'box', color: order.color_hex || '#94A3B8', ratio: 1, bg: '#F1F5F9' };
  const fade = reduce ? {} : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: .22 } };

  return (
    <Modal open={!!order} onClose={() => { if (!busy) onClose(); }} className="modal aq-modal" labelledBy={hid}>
      {order && <div className="aq-in">
        <header className="aq-head">
          <span className="aq-ref" title="โมเดล 3D ต้นฉบับ"><ArtSVG item={art} label={`โมเดลต้นฉบับ ${order.file}`} cover /></span>
          <div className="aq-title">
            <h2 id={hid}>ตรวจคุณภาพงานด้วย AI</h2>
            <p><span className="mono">{order.id}</span> • {order.file} • {order.type} {order.color}</p>
          </div>
          {step === 'result' && result?.provider === 'demo' && (
            <div className="aq-demo" role="group" aria-label="สลับผลจำลอง (เครื่องนักพัฒนา)">
              <span>ผลจำลอง</span>
              <button type="button" className={passed ? 'is-on' : ''} aria-pressed={passed} onClick={() => !passed && analyze('PASSED')}>ผ่าน</button>
              <button type="button" className={!passed ? 'is-on' : ''} aria-pressed={!passed} onClick={() => passed && analyze('FAILED')}>ไม่ผ่าน</button>
            </div>
          )}
          {!busy && <button type="button" className="aq-close" aria-label="ปิด" onClick={onClose}>{Ic.x}</button>}
        </header>

        <AnimatePresence mode="wait" initial={false}>
          {step === 'upload' && (
            <motion.div key="up" className="aq-body" {...fade}>
              <div className="aq-slots">
                {ANGLES.map(a => <Slot key={a.key} id={`${hid}-${a.key}`} angle={a} photo={photos[a.key]} onPick={f => pick(a.key, f)} onClear={() => clear(a.key)} />)}
              </div>
              <p className="aq-hint">ถ่ายภาพในที่สว่าง เห็นรูปทรงชิ้นงานชัดเจนและแกะ Support เรียบร้อยแล้ว</p>
              {err && <p className="aq-err" role="alert">{err}</p>}
              <div className="aq-foot">
                <span className="muted">{count ? `เลือกแล้ว ${count}/3 รูป` : 'อัปโหลดได้สูงสุด 3 รูป (อย่างน้อย 1 รูป)'}</span>
                <button type="button" className="btn btn-primary" disabled={!count} onClick={() => analyze()}>ส่งให้ AI วิเคราะห์คุณภาพ</button>
              </div>
            </motion.div>
          )}

          {step === 'analyzing' && (
            <motion.div key="scan" className="aq-body" {...fade} aria-live="polite">
              <div className="aq-scan">
                {firstPhoto && <img loading="lazy" decoding="async" src={firstPhoto.url} alt="รูปชิ้นงานที่กำลังวิเคราะห์" />}
                <span className="aq-grid" aria-hidden="true" />
                <span className="aq-line" aria-hidden="true" />
              </div>
              <ol className="aq-steps">
                {STEPS.map((s, i) => (
                  <li key={s} className={i < phase ? 'is-done' : i === phase ? 'is-now' : ''}>
                    <span className="aq-step-ic">{i < phase ? Ic.tick : i === phase ? Ic.spin : null}</span>{s}
                  </li>
                ))}
              </ol>
            </motion.div>
          )}

          {step === 'result' && result && (
            <motion.div key={`res-${result.status}`} className="aq-body" {...fade}>
              <div className={`aq-res ${passed ? 'is-pass' : 'is-fail'}`} role="status">
                <span className="aq-res-ic">{passed ? Ic.ok : Ic.bad}</span>
                <div>
                  <b>{passed
                    ? <>ผ่านการตรวจคุณภาพเบื้องต้น (ความสมบูรณ์โครงสร้าง <span className="mono">{result.confidence}%</span>)</>
                    : 'ตรวจพบความผิดปกติของชิ้นงาน (ไม่ผ่านเกณฑ์จัดส่ง)'}</b>
                  {!passed && result.issues?.length > 0
                    ? <ul className="aq-issues">{result.issues.map(s => <li key={s}>{s}</li>)}</ul>
                    : <p>{result.reason || (passed ? 'พร้อมสำหรับการแพ็กจัดส่ง' : 'ตรวจชิ้นงานอีกครั้งก่อนจัดส่ง')}</p>}
                </div>
              </div>
              {!passed && <AiQcFailDetail code={order.id} result={result} onAppealed={onAppealed} />}
              <div className="aq-thumbs">
                {ANGLES.filter(a => photos[a.key]).map(a => <figure key={a.key}><img loading="lazy" decoding="async" src={photos[a.key].url} alt={`รูป${a.label}`} /><figcaption>{a.label}</figcaption></figure>)}
              </div>
              <div className="aq-foot">
                {passed
                  ? <button type="button" className="btn btn-primary" onClick={onPassed}>ยืนยันและปลดล็อกใบปะหน้าพัสดุ</button>
                  : <>
                    <button type="button" className="btn btn-secondary" onClick={() => { setResult(null); setStep('upload'); }}>อัปโหลดรูปใหม่ (กรณีมุมกล้องไม่ชัด)</button>
                    <button type="button" className="btn btn-primary" onClick={onRecordFail}>บันทึกงานพิมพ์เสีย &amp; เริ่มพิมพ์ใหม่</button>
                  </>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>}
    </Modal>
  );
}
