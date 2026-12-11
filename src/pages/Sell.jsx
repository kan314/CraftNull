/**
 * @file src/pages/Sell.jsx
 * @description หน้าสำหรับร้านพิมพ์ /sell
 * @access Public (เปิดร้านต้องล็อกอิน)
 * @dependencies src/components/Motion.jsx, src/data/contact.js
 *
 * หน้าขายของให้ "ร้าน": ทำไมควรมาเปิดร้าน เงินถึงร้านเมื่อไร (งวดแรก 20–50% ตอนเริ่มพิมพ์ ตามระดับร้าน + ที่เหลือตอนลูกค้ารับของ)
 * เครื่องมือหลังบ้าน แพ็กเกจราคา และคำถามที่พบบ่อย
 * ปุ่มเปิดร้านพาไป /dashboard (ถ้ายังไม่ล็อกอินจะถูกพาไป /login ก่อน แล้วค่อยกรอกฟอร์มเปิดร้าน)
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
// หน้าสำหรับร้านพิมพ์: อธิบายรายได้ เครื่องมือ แพ็กเกจ คำถาม และช่องทางเปิดร้านรับพิมพ์ 3D
import { motion, useReducedMotion } from 'framer-motion';
import AllianceTeaser from '../components/alliance/AllianceTeaser.jsx';
import { Count, Reveal, Tilt } from '../components/Motion.jsx';
import { CHANNELS } from '../data/contact.js';
import './sell.css';

/* For print shops: why sell here, how money reaches you, the tools, plans and questions. */
const PLANS = [
  { name: 'Free', price: '฿0', per: 'ตลอดไป', cta: 'เริ่มใช้งานฟรี', items: [
    <>หน้าโปรไฟล์ร้านและ<b>แกลเลอรีผลงาน</b></>, <>ระบบเสนอราคาด้วย<b>สูตรมาตรฐาน</b></>, <><b>ราคาขั้นต่ำป้องกันการขาดทุน</b></>, <>ระบบ<b>พักเงินแบ่งจ่าย 2 งวด</b></>] },
  { name: 'Starter', price: '฿299', per: '/ เดือน', cta: 'เลือกแพ็กเกจ Starter', pick: true, badge: 'แนะนำสำหรับร้านที่มีลูกค้าประจำ', items: [
    <>ลิงก์เฉพาะร้าน <span className="mono">ชื่อร้าน.craftnull.com</span> <b>ไม่มีร้านอื่นแสดงร่วม</b></>,
    <><b>กำหนดสูตรต้นทุนและกำไรเอง</b> (รวมค่าเสื่อมเครื่องและงานเสีย)</>, <><b>ตัดสต็อกวัสดุอัตโนมัติ</b></>, <>ใบปะหน้าพัสดุพร้อม<b>อัตราค่าส่งพิเศษ</b></>, <><b>สร้างโค้ดส่วนลดของร้านเอง</b></>] },
  { name: 'Pro Studio', price: '฿590', per: '/ เดือน', cta: 'เลือกแพ็กเกจ Pro Studio', items: [
    <>ทุกฟีเจอร์ในแพ็กเกจ Starter</>, <>เชื่อม<b>โดเมนของร้านเอง (.com)</b></>, <><b>ใบเสนอราคา ใบวางบิล และใบกำกับภาษี</b></>, <><b>รายงานยอดขาย สต็อก และงานเสียด้วย AI</b></>] },
];

/* [หัวข้อ, คำอธิบาย, ยอดเงิน (บาท), ป้าย] */
const PAYOUT = [
  ['ลูกค้าชำระเต็มจำนวน', <><b>ยอดเงินเข้าบัญชีพักกลางของ CraftNull</b> ร้านเห็นสถานะการชำระเงินทันที และยืนยันได้ก่อนเริ่มผลิต</>, 1000, 'พักไว้'],
  ['ร้านเริ่มผลิต', <><b>รับมัดจำงวดแรก 20–50% ทันที</b> ใช้เป็นเงินทุนค่าวัสดุและค่าไฟ ยิ่งยืนยันตัวตนและมีรีวิวดี งวดแรกยิ่งสูง (สูงสุด 50%)</>, 500, 'เข้าร้าน'],
  ['ลูกค้าได้รับสินค้า', <><b>รับส่วนที่เหลือ 50–80%</b> เมื่อลูกค้ายืนยันรับสินค้า หรือโดยอัตโนมัติเมื่อครบ 7 วันหลังขนส่งยืนยันการจัดส่ง</>, 500, 'เข้าร้าน'],
];

/* ไอคอนเส้นแบบ Lucide (วาดเองในไฟล์ ไม่ต้องติดตั้งแพ็กเกจเพิ่ม) */
const ICON = {
  slicer: <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  pin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  spool: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /><path d="M12 3v6M12 15v6M3 12h6M15 12h6" /></>,
};
const TOOLS = [
  ['slicer', 'ระบบเสนอราคาอัตโนมัติ', <>ลูกค้าอัปโหลดไฟล์เอง ระบบประเมินน้ำหนักและเวลาพิมพ์จากโปรไฟล์เครื่องของร้าน <b>รับคำสั่งซื้อได้ตลอด 24 ชั่วโมง</b></>],
  ['link', 'ลิงก์เสนอราคาเฉพาะร้าน', <>ใช้ลิงก์ <span className="mono">ชื่อร้าน.craftnull.com</span> บนเพจหรือในแชทกับลูกค้าประจำ <b>แสดงเฉพาะร้านของคุณ ไม่มีร้านอื่นเสนอราคาแข่ง</b></>],
  ['pin', 'กำหนดการเปิดเผยที่ตั้งได้เอง', <>เลือก<b>ซ่อนที่อยู่ หรือแสดงเฉพาะจังหวัด</b> หรือแสดงที่อยู่เต็มสำหรับลูกค้าที่ต้องการรับสินค้าที่ร้าน</>],
  ['spool', 'ตัดสต็อกวัสดุอัตโนมัติ', <>เมื่อรับคำสั่งซื้อ ระบบหักน้ำหนักเส้นตามสีและวัสดุจริงทันที พร้อมแจ้งเตือนเมื่อใกล้หมด <b>ลดความเสี่ยงรับงานเกินสต็อก</b></>],
];

/* คำตอบเขียนตามที่ระบบทำได้จริงตอนนี้: ตีราคาอัตโนมัติเฉพาะเครื่อง FDM / ไฟล์ลูกค้าจำกัดสิทธิ์ + บันทึกทุกครั้งที่โหลด (ไม่ได้เข้ารหัส) */
const FAQ = [
  ['ต้องมีหน้าร้าน หรือมีเครื่องพิมพ์กี่เครื่อง จึงจะสมัครได้?', 'มีเครื่องพิมพ์เพียง 1 เครื่องก็สมัครเปิดร้านได้ ระบบรองรับทั้งผู้รับงานพิมพ์รายบุคคลและสตูดิโอขนาดใหญ่ ทุกร้านเปิดหน้าร้าน แสดงผลงาน และใช้ระบบเสนอราคาอัตโนมัติได้ฟรี โดยไม่มีค่าแรกเข้า'],
  ['ระบบคำนวณราคาอย่างไร และร้านปรับตั้งค่าเองได้หรือไม่?', 'ร้านกำหนดชนิดวัสดุ สี ขนาดฐานพิมพ์ และอัตราราคาได้เองในหน้าตั้งค่าหลังบ้าน ระบบประเมินน้ำหนักและเวลาพิมพ์จากไฟล์ 3D ของลูกค้าโดยอัตโนมัติ ช่วยลดเวลาประเมินราคาทีละไฟล์และป้องกันการคิดราคาคลาดเคลื่อน'],
  ['หากลูกค้าไม่ติดต่อกลับ หรือไม่ยืนยันรับสินค้า ร้านจะได้รับเงินอย่างไร?', 'ลูกค้าต้องชำระเงินเต็มจำนวนเข้าระบบก่อนร้านเริ่มผลิตทุกครั้ง เมื่อร้านกดเริ่มพิมพ์ ระบบโอนมัดจำงวดแรก 20–50% (ตามระดับการยืนยันตัวตนและประวัติของร้าน) เข้ากระเป๋าร้านทันที และหากลูกค้าไม่ยืนยันรับสินค้า ระบบจะโอนงวดที่สองให้โดยอัตโนมัติเมื่อครบ 7 วันหลังขนส่งยืนยันการจัดส่ง'],
  ['รองรับเครื่องพิมพ์ยี่ห้อใด และต้องติดตั้งโปรแกรมเพิ่มหรือไม่?', 'รองรับเครื่องพิมพ์ระบบ FDM ทุกยี่ห้อ เช่น Bambu Lab, Creality, Elegoo, Anycubic และ Prusa (เครื่องระบบ Resin ยังไม่รองรับการเสนอราคาอัตโนมัติ) ใช้งานผ่านเว็บเบราว์เซอร์ได้ทันทีทั้งบนคอมพิวเตอร์และมือถือ โดยไม่ต้องติดตั้งโปรแกรมเพิ่มเติม'],
  ['ไฟล์ของลูกค้าและข้อมูลร้านปลอดภัยเพียงใด?', 'ข้อมูลหลังบ้าน เช่น สต็อกวัสดุ คำสั่งซื้อ และรายได้ แสดงเฉพาะในบัญชีร้านของคุณ ร้านอื่นไม่สามารถเข้าถึงได้ ส่วนไฟล์ 3D ของลูกค้าดาวน์โหลดได้เฉพาะร้านที่รับคำสั่งซื้อนั้นเพื่อใช้ผลิตตามคำสั่งซื้อเท่านั้น และระบบบันทึกประวัติการดาวน์โหลดทุกครั้ง (ผู้ดาวน์โหลด ไฟล์ และเวลา)'],
];
/* ปุ่มทัก LINE ทีมงาน: ใช้ LINE เดียวกับท้ายเว็บ (src/data/contact.js) — ตั้ง VITE_LINE_OA_ID ใน .env เพื่อเปลี่ยนเฉพาะปุ่มนี้ */
const LINE_ID = (import.meta.env.VITE_LINE_OA_ID || '').trim();
const LINE_URL = LINE_ID ? `https://line.me/R/ti/p/${encodeURIComponent(LINE_ID.startsWith('@') ? LINE_ID : '@' + LINE_ID)}`
  : CHANNELS.find(c => c.id === 'line')?.href || null;

/* ไอคอนเล็กสำหรับส่วนบนสุด */
const HI = {
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  coin: <><circle cx="12" cy="12" r="9" /><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5" /></>,
  shield: <><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
};
const Ic = ({ d, size = 18 }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const HIGHLIGHTS = [
  ['clock', 'เสนอราคาอัตโนมัติ 24 ชม.', 'คำนวณจากโปรไฟล์เครื่องของร้าน'],
  ['coin', 'รับมัดจำ 20–50% เมื่อเริ่มผลิต', 'มีเงินทุนค่าวัสดุตั้งแต่วันแรก'],
  ['shield', 'ไม่หักค่าธรรมเนียมการขาย', 'รับยอดเต็มทุกคำสั่งซื้อ'],
];
const BEFORE = ['เปิด Slicer ประเมินราคาทีละไฟล์ แม้ลูกค้ายังไม่ตัดสินใจสั่ง', 'ติดตามหลักฐานการโอนมัดจำ และสำรองค่าวัสดุก่อนเริ่มงาน', 'ใบเสนอราคาถูกนำไปเปรียบเทียบเพื่อต่อรองราคากับร้านอื่น'];
const AFTER = [
  [<b key="b">ลูกค้าได้ราคาภายใน 10 วินาที</b>, ' คำนวณจากสเปกเครื่องของคุณ'],
  [<b key="b">รับมัดจำ 20–50% ทันที</b>, ' เมื่อเริ่มผลิตงาน'],
  [<b key="b">ลิงก์เสนอราคาเฉพาะร้าน</b>, ' สำหรับลูกค้าประจำ ไม่มีร้านอื่นแสดงร่วม'],
];
/* จังหวะการ์ดก่อน/หลัง: กล่องเดิมขึ้นก่อน → ลูกศร → กล่อง CraftNull แล้วติ๊กถูกทีละข้อ */
const baBox = { hide: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1], when: 'beforeChildren', staggerChildren: 0.12 } } };
const baItem = { hide: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] } } };
const baTick = { hide: { scale: 0 }, show: { scale: 1, transition: { type: 'spring', stiffness: 420, damping: 18 } } };

/* FAQ แบบกาง/หุบนุ่ม ๆ (ความสูงเลื่อนด้วย grid-template-rows) */
function Faq({ q, a, id }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`faq-item${open ? ' is-open' : ''}`}>
      <h3><button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>{q}</button></h3>
      <div className="faq-a" id={id} role="region" aria-hidden={!open}><div><p>{a}</p></div></div>
    </div>
  );
}

const EASE = [0.16, 1, 0.3, 1];
export default function Sell() {
  const reduce = useReducedMotion();
  return (
    <main className="pg-sell">
      <section className="sell-hero">
        <div className="wrap sell-hero-in">
          <div>
            <motion.span className="sell-badge" initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>
              แพลตฟอร์มบริหารร้านรับพิมพ์ 3D • เปิดหน้าร้านฟรี ไม่หัก GP
            </motion.span>
            <motion.h1 initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE }}>
              <span>หยุดเสียเวลาตีราคาทีละไฟล์</span><span className="hl">ให้ระบบเสนอราคาแทนคุณ</span>
            </motion.h1>
            <motion.div initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 0.15 }}>
              <p className="sell-sub">เปลี่ยนการตอบแชทถามราคาเป็นระบบเสนอราคาอัตโนมัติ ลูกค้าอัปโหลดไฟล์ <span className="mono">.STL</span> หรือ <span className="mono">.STEP</span> แล้วได้ราคาตามสเปกเครื่องของร้านคุณทันที พร้อมระบบพักเงินแบ่งจ่าย 2 งวด ที่ให้ร้านได้รับเงินทุนตั้งแต่เริ่มผลิต</p>
              <div className="sell-ctas">
                <Link className="btn btn-primary btn-lg" to="/login?next=/dashboard">เปิดหน้าร้านฟรี</Link>
                <Link className="btn btn-secondary btn-lg" to="/quote">ทดลองระบบเสนอราคา</Link>
              </div>
              <ul className="sell-hi">
                {HIGHLIGHTS.map(([ic, t, d], i) => (
                  <motion.li key={t} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.45 + i * 0.1 }}>
                    <span className="sell-hi-ic"><Ic d={HI[ic]} /></span><span><b>{t}</b><small>{d}</small></span>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          </div>
          <motion.div className="ba" initial={reduce ? false : 'hide'} animate="show"
            variants={{ hide: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: EASE, delay: 0.2, when: 'beforeChildren', staggerChildren: 0.35 } } }}>
            <motion.div className="ba-box ba-before" variants={baBox}>
              <h3>การรับงานแบบเดิม</h3>
              <ul>{BEFORE.map(t => <motion.li key={t} variants={baItem}><span className="ba-ic is-x" aria-hidden="true"><Ic size={14} d={<path d="M6 6l12 12M18 6 6 18" />} /></span><span>{t}</span></motion.li>)}</ul>
            </motion.div>
            <motion.div className="ba-arrow" aria-hidden="true" variants={baBox}>
              <motion.span animate={reduce ? undefined : { y: [0, 3, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }} style={{ display: 'grid' }}>
                <Ic size={18} d={<path d="M12 5v14M6 13l6 6 6-6" />} />
              </motion.span>
            </motion.div>
            <motion.div className="ba-box ba-after" variants={baBox}>
              <h3>เมื่อใช้ CraftNull</h3>
              <ul>{AFTER.map(([b, t], i) => (
                <motion.li key={i} variants={baItem}>
                  <motion.span className="ba-ic is-ok" aria-hidden="true" variants={baTick}><Ic size={14} d={<path d="m5 12 5 5 9-10" />} /></motion.span>
                  <span>{b}{t}</span>
                </motion.li>
              ))}</ul>
            </motion.div>
          </motion.div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <Reveal className="section-head"><h2>รับเงิน 2 งวด ตามขั้นตอนงาน</h2><p>ลูกค้าชำระเต็มจำนวนก่อนเริ่มงานทุกครั้ง ระบบพักเงินไว้อย่างปลอดภัยและทยอยโอนให้ร้านตามขั้นตอน ลดความเสี่ยงจากคำสั่งซื้อที่ไม่ชำระเงินและภาระสำรองค่าวัสดุ</p></Reveal>
          <motion.div initial={reduce ? false : 'hide'} whileInView="show" viewport={{ once: true, amount: 0.3 }}>
          <motion.div className="payout-rail" aria-hidden="true" style={{ originX: 0 }}
            variants={{ hide: { scaleX: 0 }, show: { scaleX: 1, transition: { duration: 1.4, ease: EASE, delay: 0.2 } } }} />
          <ol className="payout">
            {PAYOUT.map(([t, d, amt, tag], i) => (
              <Reveal as="li" key={t} delay={i * 0.12}>
                <span className="n mono">{i + 1}</span>
                <strong>{t}</strong>
                <p>{d}</p>
                <span className="amt"><b className="mono"><Count to={amt} prefix="฿" duration={1.2} /></b>
                  <motion.em className={i ? 'in' : 'hold'} initial={reduce ? false : { opacity: 0, scale: 0.6 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }}
                    transition={{ type: 'spring', stiffness: 380, damping: 16, delay: 0.5 + i * 0.25 }}>{tag}</motion.em></span>
              </Reveal>
            ))}
          </ol>
          </motion.div>
        </div>
      </section>

      <section className="section tools-sec">
        <div className="wrap tools">
          <Reveal className="section-head"><h2>เครื่องมือบริหารร้าน</h2><p>พร้อมใช้งานทันทีหลังเปิดร้าน ลดงานตอบแชทและงานเอกสาร เพื่อให้ร้านมีเวลากับงานผลิตมากขึ้น</p></Reveal>
          <ul>{TOOLS.map(([ic, t, d], i) => (
            <Reveal as="li" key={t} delay={i * 0.08}>
              <span className="tool-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICON[ic]}</svg></span>
              <strong>{t}</strong><span>{d}</span>
            </Reveal>
          ))}</ul>
        </div>
      </section>

      <AllianceTeaser />

      <section className="section makers dark" id="plans" data-dark>
        <div className="wrap">
          <Reveal className="section-head"><h2>เลือกแพ็กเกจ</h2><p>เริ่มต้นใช้งานฟรีโดยไม่มีกำหนดเวลา และอัปเกรดเมื่อร้านต้องการเครื่องมือบริหารที่ครบถ้วนขึ้น</p></Reveal>
          <div className="plans">
            {PLANS.map((p, i) => (
              <Reveal key={p.name} delay={i * 0.1}><Tilt className={`plan${p.pick ? ' is-pick' : ''}`} depth={7}>
                {p.badge && <span className="plan-badge">{p.badge}</span>}
                <h3>{p.name}</h3>
                <div className="price">{p.price} <small>{p.per}</small></div>
                <ul>{p.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
                <Link className={`btn ${p.pick ? 'btn-primary' : 'btn-secondary'}`} to="/login?next=/dashboard">{p.cta}</Link>
              </Tilt></Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap faq-grid">
          <Reveal className="section-head faq-head">
            <h2>คำถามที่พบบ่อย</h2>
            <p>ข้อมูลเกี่ยวกับการรับงาน การรับเงิน และการใช้งานระบบหลังบ้าน</p>
            {LINE_URL && <a className="btn btn-secondary btn-sm faq-line" href={LINE_URL} target="_blank" rel="noopener noreferrer">ทักสอบถามทีมงานทาง LINE</a>}
          </Reveal>
          <div className="faq">
            {FAQ.map(([q, a], i) => <Reveal key={q} delay={i * 0.07}><Faq q={q} a={a} id={`faq-${i}`} /></Reveal>)}
          </div>
        </div>
      </section>

      <section className="sell-end">
        <Reveal className="wrap">
          <h2>เปลี่ยนเวลาว่างของเครื่องพิมพ์ ให้เป็นรายได้ของร้าน</h2>
          <p>สมัครเปิดร้านได้ฟรีภายใน 2 นาที ยืนยันตัวตนเพียงครั้งเดียว แล้วเริ่มรับคำสั่งซื้อจากลูกค้าทั่วประเทศ</p>
          <Link className="btn btn-primary btn-lg sell-end-cta" to="/login?next=/dashboard">เปิดหน้าร้านฟรี (ไม่หัก GP)</Link>
          <small className="sell-end-note">ไม่ต้องใช้บัตรเครดิต • อัปเกรดหรือยกเลิกแพ็กเกจได้ทุกเมื่อ</small>
        </Reveal>
      </section>
    </main>
  );
}
