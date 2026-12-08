/**
 * @file src/components/quote/AiMaterialAssistant.jsx
 * @description ลิ้นชัก "ผู้ช่วยเลือกวัสดุ" ในหน้า /quote: ลูกค้าเล่าว่าจะใช้งานอะไร → แนะนำวัสดุ + ปุ่ม "ใช้ วัสดุนี้"
 * @access Public
 * @dependencies ไม่มี (กฎในไฟล์นี้ ทำงานในเบราว์เซอร์ ไม่ส่งข้อความออกไปที่ใด)
 */
import { useEffect, useRef, useState } from 'react';

/**
 * [RULE] กฎแบบคำสำคัญ: คำแรกที่ตรงชนะ (เรียงจากเงื่อนไขที่เข้มที่สุด เช่น แดด/UV ก่อน)
 * แต่ละแถว: [รูปแบบคำ, รหัสวัสดุที่แนะนำ, คำอธิบาย]
 */
const RULES = [
  [/แดด|กลางแจ้ง|นอกบ้าน|uv|รถ/i, 'ASA', 'งานกลางแจ้งหรือในรถที่โดนแดดนาน แนะนำ ASA ทน UV และความร้อนได้ดีที่สุด ถ้าร้านไม่มี ASA ใช้ PETG แทนได้ ส่วน PLA จะเริ่มอ่อนตัวที่ราว 55°C'],
  [/น้ำ|ทะเล|ชื้น|ห้องน้ำ/i, 'PETG', 'งานที่โดนน้ำหรือความชื้น แนะนำ PETG ไม่ดูดความชื้นและเหนียวกว่า PLA ถ้าโดนน้ำทะเลด้วยให้เลือกผนัง 4 ชั้นขึ้นไป'],
  [/ร้อน|เครื่องยนต์|ความร้อน/i, 'ABS', 'งานที่อยู่ใกล้ความร้อน แนะนำ ABS ทนได้ราว 95°C และขัดแต่งผิวได้'],
  [/ยืด|ยาง|นิ่ม|กันกระแทก|ซีล/i, 'TPU', 'งานที่ต้องยืดหยุ่นหรือกันกระแทก แนะนำ TPU พิมพ์ช้ากว่าปกติ ราคาจึงสูงขึ้นเล็กน้อย'],
  [/โชว์|ตั้งโต๊ะ|ฟิกเกอร์|ของขวัญ|สวย/i, 'PLA', 'งานตั้งโชว์ในร่ม PLA คุ้มที่สุด สีให้เลือกเยอะ ผิวสวย ถ้าอยากเห็นรายละเอียดเล็กๆ ให้เลือกความละเอียด 0.12 mm'],
];
const CHIPS = ['ใช้กลางแจ้ง ตากแดด', 'อะไหล่ในห้องน้ำ', 'ฟิกเกอร์ตั้งโต๊ะ', 'ปลอกยางกันกระแทก'];

/**
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {(code:string) => void} props.onUse เปลี่ยนวัสดุตามคำแนะนำ
 */
export default function AiMaterialAssistant({ open, onClose, onUse }) {
  const [log, setLog] = useState([{ a: 'สวัสดีครับ เล่าให้ฟังได้เลยว่าชิ้นงานนี้จะเอาไปใช้ที่ไหน โดนแดด โดนน้ำ หรือต้องรับแรงไหม' }]);
  const [text, setText] = useState('');
  const logRef = useRef(null), inRef = useRef(null);
  useEffect(() => { if (open) inRef.current?.focus(); }, [open]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [log]);
  const ask = q => {
    setLog(l => [...l, { q }]);
    const hit = RULES.find(([re]) => re.test(q));
    // ไม่ตรงกฎข้อไหน → ถามรายละเอียดเพิ่ม + ตารางเทียบเร็ว
    setTimeout(() => setLog(l => [...l, hit ? { a: hit[2], use: hit[1] } : { a: 'ขอรายละเอียดเพิ่มอีกนิดครับ ชิ้นงานอยู่ในร่มหรือกลางแจ้ง และต้องรับแรงหรือแค่ตั้งโชว์', tip: true }]), 500);
  };
  return (
    <aside className={`ai${open ? ' open' : ''}`} aria-label="ผู้ช่วย AI">
      <header>ผู้ช่วยเลือกวัสดุ<button onClick={onClose} aria-label="ปิด">×</button></header>
      <div className="log" ref={logRef}>
        {log.map((m, i) => m.q ? <div key={i} className="q">{m.q}</div> : (
          <div key={i} className="a">{m.a}
            {m.use && <><br /><button className="btn btn-secondary btn-sm" onClick={() => onUse(m.use)}>ใช้ {m.use}</button></>}
            {m.tip && <><br /><span className="muted" style={{ fontSize: 13 }}>เทียบเร็ว: PLA ราคาถูก ในร่ม / PETG ทนน้ำ เหนียว / ASA ทนแดด</span></>}
          </div>
        ))}
      </div>
      <div className="chips">{CHIPS.map(c => <button key={c} className="pill" onClick={() => ask(c)}>{c}</button>)}</div>
      <form onSubmit={e => { e.preventDefault(); const v = text.trim(); if (v) { ask(v); setText(''); } }}>
        <input ref={inRef} className="input" placeholder="เช่น ใช้ในรถ ตากแดดทั้งวัน" aria-label="ข้อความถึงผู้ช่วย" value={text} onChange={e => setText(e.target.value)} />
        <button className="btn btn-primary">ส่ง</button>
      </form>
    </aside>
  );
}
