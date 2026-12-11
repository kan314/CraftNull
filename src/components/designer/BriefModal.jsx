/**
 * @file src/components/designer/BriefModal.jsx
 * @description หน้าต่างบรีฟงานออกแบบ / สแกน 3 มิติ (Beta): พิมพ์บอกสิ่งที่อยากได้ → ระบบเลือกประเภทงานให้ → ดีไซเนอร์ที่เหมาะ 3 อันดับในหน้าเดิม
 * @access Public (ไม่ต้องล็อกอิน)
 * @dependencies src/components/Chrome.jsx (Modal), CategoryPicker.jsx, PhotoPick.jsx, BriefResult.jsx, src/lib/designers.js, src/lib/thai.js, src/lib/api.js
 *               API: POST /api/designers/match (serviceCategory "AUTO" = ให้ระบบเลือก · มี request_id = จัดอันดับใหม่จากบรีฟเดิม)
 */
import { useEffect, useRef, useState } from 'react';
import { Modal } from '../Chrome.jsx';
import { api } from '../../lib/api.js';
import { PROMPT_MAX } from '../../lib/designers.js';
import { PROVINCES_TH } from '../../lib/thai.js';
import CategoryPicker from './CategoryPicker.jsx';
import PhotoPick from './PhotoPick.jsx';
import BriefResult from './BriefResult.jsx';
import './designer.css';

const NAMES = PROVINCES_TH.map(p => p.name).sort((a, b) => a.localeCompare(b, 'th'));
const ROLL_MS = 340;   // ต้องนานกว่า transition ของ .bf-reveal เล็กน้อย

export default function BriefModal({ open, onClose }) {
  const [isManualMode, setManualMode] = useState(false);
  const [cat, setCat] = useState(null);            // ประเภทที่ลูกค้าเลือกเอง (null = ให้ระบบเลือก)
  const [photos, setPhotos] = useState([]);
  const [f, setF] = useState({ prompt: '', dimensions: '', province: '', budget: '' });
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [result, setResult] = useState(null), [pick, setPick] = useState(null);   // pick = ประเภทที่ระบบแนะนำ
  const categorySectionRef = useRef(null), turn = useRef(0);
  const put = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const reveal = isManualMode || Boolean(result);

  // [PROCESS] กางการ์ดประเภทงานเสร็จ → เลื่อนให้เห็นการ์ดที่ถูกเลือก (เฉพาะตอนเพิ่งกาง ไม่เลื่อนซ้ำตอนเปลี่ยนการ์ด)
  useEffect(() => {
    if (!reveal) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => categorySectionRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' }), ROLL_MS);
    return () => clearTimeout(t);
  }, [reveal]);

  const toggleManual = () => { if (isManualMode) setCat(null); setManualMode(!isManualMode); };

  // [PROCESS] ส่งบรีฟ → เซิร์ฟเวอร์บันทึก + เลือกประเภท + สรุป + จับคู่ → กางการ์ดที่เลือกให้ และแสดงผลใต้การ์ด
  const submit = async e => {
    e.preventDefault();
    if (f.prompt.trim().length < 5) return setErr('เล่ารายละเอียดงานสั้น ๆ อย่างน้อย 5 ตัวอักษร');
    setBusy(true); setErr('');
    try {
      const r = await api('/api/designers/match', { body: { serviceCategory: cat || 'AUTO', ...f, images: photos.map(p => p.url.split(',')[1]) } });
      setPick(cat ? null : { category: r.category, source: r.ai.source });
      setResult(r);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  // [PROCESS] เปลี่ยนประเภท / จังหวัดหลังเห็นผล → จัดอันดับใหม่จากบรีฟเดิม ไม่ต้องพิมพ์ใหม่
  // [RULE] กดรัว ๆ ใช้คำตอบของครั้งล่าสุดเท่านั้น · ไม่สำเร็จ = กลับไปประเภทเดิมที่ตรงกับรายชื่อ
  const rerank = async (category, province) => {
    const n = ++turn.current, before = { result, province: f.province, cat };
    setResult(r => ({ ...r, category })); setF(x => ({ ...x, province })); setBusy(true); setErr('');
    try {
      const r = await api('/api/designers/match', { body: { request_id: result.request_id, serviceCategory: category, province } });
      if (n === turn.current) setResult(r);
    } catch (x) {
      if (n === turn.current) { setResult(before.result); setF(v => ({ ...v, province: before.province })); setCat(before.cat); setErr(x.message); }
    } finally { if (n === turn.current) setBusy(false); }
  };
  const choose = k => { setCat(k); if (result) { setManualMode(true); rerank(k, f.province); } };
  const edit = () => { turn.current++; setBusy(false); setErr(''); setResult(null); setPick(null); };

  return (
    <Modal open={open} onClose={onClose} className="modal brief-modal" labelledBy="bf-title">
      <button type="button" className="bf-close" aria-label="ปิด" onClick={onClose}>×</button>
      <form className="bf" onSubmit={submit}>
        <h2 id="bf-title">บรีฟงานให้ดีไซเนอร์ <i className="beta-pill">BETA</i></h2>

        <div className="bf-top">{result
          ? <div className="bf-said"><p>{f.prompt}</p><button type="button" className="bf-link" onClick={edit}>แก้บรีฟ</button></div>
          : <button type="button" className="bf-link bf-manual" aria-expanded={isManualMode} aria-controls="bf-cats" onClick={toggleManual}>
            {isManualMode ? 'ให้ AI เลือกประเภทงานให้ ▴' : 'เลือกประเภทงานเอง (Manual) ▾'}</button>}
          <CategoryPicker ref={categorySectionRef} open={reveal} value={result ? result.category : cat} pick={pick} onPick={choose} /></div>

        {result ? <BriefResult result={result} busy={busy} names={NAMES} province={f.province} onProvince={p => rerank(result.category, p)} onClose={onClose} /> : (<>
          <div className="field"><label htmlFor="bf-prompt">อยากได้อะไร ใช้ทำอะไร? พิมพ์บอก AI ได้เลย...</label>
            <textarea id="bf-prompt" className="input" rows={5} maxLength={PROMPT_MAX} value={f.prompt} onChange={put('prompt')}
              placeholder="เช่น ฝาครอบปุ่มเครื่องซักผ้าแตก อยากได้ชิ้นใหม่ขนาดเท่าเดิม หรือ มีชิ้นงานจริงอยากสแกน 3 มิติ" /></div>
          <PhotoPick photos={photos} setPhotos={setPhotos} />

          <div className="bf-more">
            <button type="button" className="bf-link" aria-expanded={more} aria-controls="bf-extra" onClick={() => setMore(!more)}>
              {more ? '−' : '+'} เพิ่มขนาดชิ้นงาน, จังหวัด และงบประมาณ (ไม่บังคับ)</button>
            {more && <div id="bf-extra" className="bf-extra">
              <div className="field"><label htmlFor="bf-dim">ขนาด (mm)</label>
                <input id="bf-dim" className="input mono" maxLength={80} value={f.dimensions} onChange={put('dimensions')} placeholder="80 × 50 × 20" /></div>
              <div className="field"><label htmlFor="bf-prov">จังหวัด</label>
                <select id="bf-prov" className="input" value={f.province} onChange={put('province')}><option value="">ไม่ระบุ</option>{NAMES.map(p => <option key={p}>{p}</option>)}</select></div>
              <div className="field"><label htmlFor="bf-bud">งบประมาณ (บาท)</label>
                <input id="bf-bud" className="input mono" type="number" min="0" max="10000000" step="1" inputMode="numeric" value={f.budget} onChange={put('budget')} /></div>
            </div>}
          </div>
        </>)}

        {err && <p className="bf-err" role="alert">{err}</p>}
        {!result && <>
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'กำลังอ่านบรีฟและหาดีไซเนอร์…' : cat ? 'หาดีไซเนอร์ที่เหมาะกับงานนี้' : 'ให้ AI วิเคราะห์และหาดีไซเนอร์'}</button>
          <p className="bf-foot">CraftNull เก็บบรีฟนี้ไว้ และอาจส่งข้อความกับรูปให้ AI ช่วยสรุป อย่าใส่ข้อมูลส่วนตัว</p>
        </>}
      </form>
    </Modal>
  );
}
