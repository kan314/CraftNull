/**
 * @file src/components/HowItWorks.jsx
 * @description ส่วน "ใช้งานอย่างไร" ในหน้าแรก
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * ส่วนนี้สูงประมาณ 5 หน้าจอ แต่กรอบด้านในถูก "ตรึง" ไว้ ขณะเลื่อนจอ ขั้นตอนจะเปลี่ยนทีละขั้น:
 *   อัปโหลดไฟล์ → ชำระเงิน (เงินพักไว้) → ร้านเริ่มพิมพ์ (ร้านได้งวดแรก 20–50% ตามระดับ KYC — src/lib/escrow.js) → จัดส่ง → ลูกค้ารับของ (ร้านได้ครบ)
 * การ์ดด้านขวาโชว์ตัวเลขเงิน "พักไว้" กับ "ร้านได้แล้ว" เปลี่ยนตามขั้น ตรงกับระบบจริงใน server/orders.js
 */

import { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValueEvent, useReducedMotion, useScroll } from 'framer-motion';
import './how.css';

/* "How it works": sticky scrollytelling. The section is ~5 screens tall; its inner frame stays pinned
   while scroll progress (0–1) picks the step. Step i owns progress [i/5, (i+1)/5]; the card shows that step. */

const STEPS = [
  { t: 'ส่งไฟล์ให้ร้าน', d: 'ไฟล์ผ่านระบบเข้ารหัสของ CraftNull ไปถึงร้าน ร้านยืนยันสเปกและราคา' },
  { t: 'ชำระเงินพักไว้กับ CraftNull', d: 'ระบบล็อกยอดเงิน 100% ปลอดภัย ไม่โอนตรงเข้าร้าน' },
  { t: 'ร้านเริ่มพิมพ์ & รับทุนค่าวัสดุ 20%–50%', d: 'เมื่อร้านกดรับคิวและเริ่มเดินเครื่อง ระบบปล่อยเงินงวดแรกให้ตามระดับการยืนยันตัวตน (KYC) ของร้าน' },
  { t: 'อัปโหลดรูปตรวจงาน & จัดส่ง', d: 'ร้านถ่ายรูปชิ้นงานจริงให้ตรวจสอบก่อนแพ็กส่งพัสดุ' },
  { t: 'รับของเรียบร้อย ร้านรับส่วนที่เหลือ', d: 'เมื่อพัสดุถึงมือคุณ ระบบโอนส่วนที่เหลืออีก 50%–80% ปิดจบงาน' },
];

/* the transaction card on the right: the same order, step by step (ตัวอย่างร้าน Verified Pro ประวัติดี = งวดแรก 50%) */
const TOTAL = 1240;
const HELD = [0, 1240, 620, 620, 0], PAID = [0, 0, 620, 620, 1240];
const STATUS = [['รอชำระเงิน', 'wait'], ['พักเงินแล้ว', 'lock'], ['กำลังพิมพ์', 'run'], ['กำลังจัดส่ง', 'run'], ['ปิดงานแล้ว', 'ok']];
const LEDGER = [
  ['10:02', 'ร้านยืนยันสเปกและราคา', '฿1,240'],
  ['10:05', 'ชำระเงินเข้าบัญชีพักกลาง', '+฿1,240'],
  ['10:40', 'ปล่อยงวดแรก 50% ให้ร้าน Verified Pro', '−฿620'],
  ['พรุ่งนี้ 16:20', 'อัปโหลดรูปตรวจงาน 3 รูป และส่งพัสดุ', 'TH0512'],
  ['อีก 2 วัน', 'ยืนยันรับของ ปล่อยส่วนที่เหลือ 50% ให้ร้าน', '−฿620'],
];
const baht = n => '฿' + Math.round(n).toLocaleString('en-US');

function Money({ to }) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(to);
  const from = useRef(to);
  useEffect(() => {
    if (reduce) { from.current = to; setV(to); return; }
    const c = animate(from.current, to, { duration: 0.7, ease: [0.16, 1, 0.3, 1], onUpdate: n => { from.current = n; setV(n); } });
    return () => c.stop();
  }, [to, reduce]);
  return <>{baht(v)}</>;
}

function TxCard({ step }) {
  const [label, tone] = STATUS[step];
  return (
    <div className="tx">
      <div className="tx-layer tx-l2" aria-hidden="true" />
      <div className="tx-layer tx-l1" aria-hidden="true" />
      <div className="tx-card">
        <div className="tx-head">
          <div><span className="mono tx-id">ORD-202612-0042</span><span className="tx-file">bracket_v2.stl · PETG × 4</span></div>
          <span className={`tx-status is-${tone}`}><i aria-hidden="true" />{label}</span>
        </div>
        <div className="tx-bal">
          <div className="tx-held">
            <span>พักไว้กับ CraftNull</span>
            <b className="mono"><Money to={HELD[step]} /></b>
            {HELD[step] > 0 && <em><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" /></svg>ล็อกไว้ ร้านยังถอนไม่ได้</em>}
          </div>
          <div className="tx-paid">
            <span>โอนให้ร้านแล้ว</span>
            <b className="mono"><Money to={PAID[step]} /></b>
          </div>
        </div>
        <div className="tx-bar" role="img" aria-label={`โอนให้ร้านแล้ว ${PAID[step]} จาก ${TOTAL} บาท`}>
          <i className="paid" style={{ width: `${PAID[step] / TOTAL * 100}%` }} />
          <i className="held" style={{ width: `${HELD[step] / TOTAL * 100}%` }} />
        </div>
        <ol className="tx-log">
          {LEDGER.map(([time, text, amt], i) => (
            <li key={i} className={i < step ? 'done' : i === step ? 'now' : ''}>
              <span className="mono tx-time">{time}</span>
              <span className="tx-text">{text}</span>
              <span className="mono tx-amt">{amt}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className={`tx-qc${step >= 3 ? ' on' : ''}`} aria-hidden={step < 3}>
        <div className="tx-qc-pics">{['#2563EB', '#1D4ED8', '#3B82F6'].map((c, i) => <span key={i} style={{ '--c': c }} />)}</div>
        <div><strong>รูปชิ้นงานจริงจากร้าน</strong><span>ตรวจขนาดผ่าน · แพ็กแล้ว</span></div>
      </div>
    </div>
  );
}

export default function HowItWorks() {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', v => setStep(Math.min(4, Math.max(0, Math.floor(v * 5)))));

  // jump to the settled end of step i
  const jump = i => {
    const el = ref.current, top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (el.offsetHeight - window.innerHeight) * ((i + 0.92) / 5), behavior: 'smooth' });
  };

  return (
    <section className="hiw" id="escrow" ref={ref}>
      <div className="hiw-sticky">
        <div className="hiw-left">
          <h2 data-mod="HOW_IT_WORKS">เงินของคุณไม่ถึงมือร้าน จนกว่างานจะเดินหน้า</h2>
          <div className="hiw-steps">
            <div className="hiw-track"><motion.i style={{ '--p': scrollYProgress }} /></div>
            <ol>
              {STEPS.map((s, i) => (
                <li key={i} className={i === step ? 'on' : i < step ? 'done' : ''}>
                  <button type="button" onClick={() => jump(i)} aria-current={i === step ? 'step' : undefined}>
                    <span className="num">{i + 1}</span>
                    <span className="txt"><strong>{s.t}</strong><span className="d">{s.d}</span></span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="hiw-stage"><TxCard step={step} /></div>
      </div>
    </section>
  );
}
// แสดงขั้นตอนการใช้งานหลักให้ลูกค้าเข้าใจตั้งแต่อัปโหลดไฟล์จนได้รับงานพิมพ์
