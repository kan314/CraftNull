/**
 * @file src/pages/Home.jsx
 * @description หน้าแรก /
 * @access Public
 * @dependencies src/components/Motion.jsx, src/components/ModelPreview.jsx, src/components/Tile.jsx, src/components/UploadZone.jsx,
 *               src/components/HowItWorks.jsx, src/lib/showcase.js, src/lib/pricing.js
 *
 * เล่าเรื่องเป็นลำดับ ให้คนที่ไม่เคยรู้จักเว็บเข้าใจภายในไม่กี่วินาที:
 *   1. ส่วนหัว: กล่องลากไฟล์ (UploadZone) + โมเดลตัวอย่างหมุนได้ (ModelPreview) + ราคาประเมิน
 *   2. ใบเสนอราคาตัวอย่าง: แต่ละบรรทัดบอกว่าเงินจ่ายค่าอะไร
 *   3. ใช้งานอย่างไร (HowItWorks): เงินเดินทางอย่างไรจากลูกค้า → พักไว้ → ร้าน
 *   4. ผลงานจริงจากฐานข้อมูล (useShowcase) และเหตุผลที่ควรสั่งผ่าน CraftNull
 *   5. แถบสีเข้มชวนร้านพิมพ์มาเปิดร้าน → /sell
 */

import { useState } from 'react';
// หน้าแรก: อธิบายการใช้งาน อัปโหลดโมเดล ดูตัวอย่างราคา เปรียบเทียบบริการ และชวนสมัครร้านพิมพ์
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Count, Reveal } from '../components/Motion.jsx';
import ModelPreview from '../components/ModelPreview.jsx';
import { Masonry } from '../components/Tile.jsx';
import UploadZone from '../components/UploadZone.jsx';
import BriefLink from '../components/designer/BriefLink.jsx';
import ForYouRow from '../components/explore/ForYouRow.jsx';
import HowItWorks from '../components/HowItWorks.jsx';
import { useShowcase } from '../lib/showcase.js';
import { costBreakdown, fmtTime } from '../lib/pricing.js';
import './home.css';

const LINES = ['อัปโหลดไฟล์', 'รู้ราคาทันที'];
const EASE = [0.16, 1, 0.3, 1];
const rowIn = { hide: { opacity: 0, x: -14 }, show: { opacity: 1, x: 0, transition: { duration: 0.5, ease: EASE } } };

/* soft blue light under the pointer, across the whole hero */
function spot(e) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

/* ใบแจกแจงราคาตัวอย่าง — คิดด้วยสูตรเดียวกับหน้า /quote (costBreakdown) โดยใช้ค่ากลางตัวอย่างของเครื่อง Bambu Lab X1C
   (เป็นตัวอย่างวิธีคิดราคา ไม่ได้อ้างร้านใดร้านหนึ่ง: bracket_v2.stl PETG 86 g พิมพ์ 3 ชม. 15 นาที) */
const SAMPLE_COST = { watts: 150, elec_rate: 4.5, depr_per_hr: 13.64, maint_per_hr: 1.5, fail_pct: 6, labor_rate: 120, prep_mins: 15, support_mins: 10,
  support_trigger: 0.1, misc_per_order: 15, margin_pct: 35, min_margin_pct: 15, mat_floor_kg: { PETG: 550 } };
const DEMO = (() => {
  const c = SAMPLE_COST, ppg = 0.9, grams = 86, hours = 3.25;
  const b = costBreakdown(c, { mat: 'PETG', grams, hours, ppg, qty: 1 });
  return { c, ppg, grams, hours, ...b, machine: b.elec + b.depr + b.maint, total: Math.ceil(b.unit / 5) * 5 };
})();
const f2 = n => n.toFixed(2);
const RECEIPT = [
  { k: `เส้น PETG ${DEMO.grams} g × ฿${f2(DEMO.ppg)}`, v: f2(DEMO.material), f: `${DEMO.grams} g × ฿${f2(DEMO.ppg)} ต่อกรัม`, src: 'ระบบชั่งน้ำหนักเส้นจากไฟล์ของคุณ ใช้ราคาเส้นที่ร้านตั้ง (ไม่ต่ำกว่าราคากลางของระบบ)' },
  { k: `ค่าไฟ ${fmtTime(DEMO.hours)}`, v: f2(DEMO.elec), f: `${DEMO.c.watts} W × ${DEMO.hours} ชม. × ฿${f2(DEMO.c.elec_rate)} ต่อหน่วย`, src: 'กำลังไฟตามรุ่นเครื่อง × เวลาพิมพ์จากไฟล์จริง × ค่าไฟของร้าน' },
  { k: 'ค่าเสื่อมเครื่อง', v: f2(DEMO.depr), f: `${DEMO.hours} ชม. × ฿${f2(DEMO.c.depr_per_hr)} ต่อชั่วโมง`, src: 'ราคาเครื่อง ÷ อายุคืนทุน (ชั่วโมงพิมพ์)' },
  { k: 'ค่าบำรุงรักษาและหัวฉีด', v: f2(DEMO.maint), f: `${DEMO.hours} ชม. × ฿${f2(DEMO.c.maint_per_hr)} ต่อชั่วโมง`, src: 'หัวฉีด แผ่นรองพิมพ์ และสายพานต้องเปลี่ยนตามอายุการใช้งาน' },
  { k: `เผื่อพิมพ์เสีย ${DEMO.c.fail_pct}%`, v: f2(DEMO.risk), f: `฿${f2(DEMO.material + DEMO.machine)} × ${DEMO.c.fail_pct} ÷ ${100 - DEMO.c.fail_pct}`, src: 'กันไว้สำหรับงานที่ต้องพิมพ์ใหม่ ร้านเป็นคนรับความเสี่ยง ไม่เก็บเพิ่มจากคุณภายหลัง' },
  { k: `ค่าแรงเตรียมงาน ${DEMO.laborMins} นาที`, v: f2(DEMO.labor), f: `${DEMO.laborMins} นาที × ฿${DEMO.c.labor_rate} ต่อชั่วโมง`, src: 'สไลซ์ไฟล์ ตั้งเครื่อง แกะชิ้นงานและ Support' },
  { k: 'ค่าแพ็กเกจจิ้ง', v: f2(DEMO.misc), f: `฿${f2(DEMO.c.misc_per_order)} ต่อออเดอร์`, src: 'กล่อง วัสดุกันกระแทก และกาวติดฐานพิมพ์' },
  { k: `กำไรร้าน ${DEMO.c.margin_pct}%`, v: f2(DEMO.margin), f: `฿${f2(DEMO.cost)} × ${DEMO.c.margin_pct}%`, src: 'ร้านตั้งเองในหลังบ้าน แต่ราคาต้องไม่ต่ำกว่าราคาพื้นของระบบ' },
  { k: 'ค่าบริการแพลตฟอร์ม (0% GP)', v: 'ฟรี', f: 'ยอดคำสั่งซื้อ × 0%', src: 'CraftNull ไม่หักเปอร์เซ็นต์จากออเดอร์ เงินของคุณพักไว้กับระบบจนได้ของ', cls: 'free' },
];
const SPLIT = [
  ['ค่าเส้น', DEMO.material, 'c'],
  ['เวลาเครื่องและค่าแรง', DEMO.machine + DEMO.labor + DEMO.misc, 'r'],
  ['เผื่อเสียและกำไร', DEMO.risk + DEMO.margin, 'm'],
].map(([l, v, c]) => [l, v, c, Math.round((v / DEMO.unit) * 100)]);
const TOTAL = DEMO.total;   // ต่อชิ้น × 1 ปัดขึ้นเป็นหลัก 5 บาท เหมือนหน้า /quote

/* ordering through CraftNull vs messaging a shop yourself */
const WHY = [
  ['ราคา', 'ทักแชทถามทีละร้าน รอตอบหลายชั่วโมง', 'อัปโหลดไฟล์ครั้งเดียว เห็นราคาจากร้านทันที พร้อมที่มาของทุกบาท'],
  ['เงินของคุณ', 'โอนเต็มให้ร้านก่อนเริ่มงาน', 'เงินพักไว้กับ CraftNull ร้านได้งวดแรก 20–50% ตอนเริ่มพิมพ์ ที่เหลือเมื่อคุณได้รับสินค้า'],
  ['ความคืบหน้า', 'ต้องทักถามเองว่างานถึงไหน', 'ดูสถานะงานได้ตลอดเวลา เห็นรูปชิ้นงานจริงก่อนส่ง และได้เลขพัสดุอัตโนมัติ'],
  ['เลือกร้าน', 'ไม่รู้ว่าร้านเคยพิมพ์งานแบบไหนมาก่อน', 'ดูผลงานจริง รีวิว และมาตรฐานร้าน ได้ก่อนสั่ง'],
  ['ถ้าต้องยกเลิก', 'ต่อรองขอเงินคืนกับร้านเอง', 'ยกเลิกได้ก่อนร้านเริ่มพิมพ์ แอดมินคืนเงินจากบัญชีพักกลางภายใน 12-24 ชั่วโมง'],
];

export default function Home() {
  const navigate = useNavigate();
  const { items: showcase } = useShowcase();   // PostgreSQL via /api/showcase
  const reduce = useReducedMotion();
  const [openRow, setOpenRow] = useState(0);
  return (
    <main className="pg-home">
      <section className="hero" onPointerMove={spot}>
        <div className="hero-floor" aria-hidden="true" />
        <div className="wrap hero-in">
          <div className="hero-copy">
            <h1>{LINES.map((l, i) => (
              <span className="ln" key={i}>
                <motion.span initial={reduce ? false : { y: '115%' }} animate={{ y: 0 }} transition={{ duration: 1, ease: EASE, delay: 0.1 + i * 0.14 }}>{l}</motion.span>
              </span>
            ))}</h1>
            <motion.div initial={reduce ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 0.45 }}>
              <p className="hero-sub">ลากไฟล์ 3D มาวาง แล้วเทียบราคาจากร้านพิมพ์ทั่วไทยได้เลย เงินของคุณพักไว้กับเราจนกว่าจะได้ของ</p>
              <UploadZone />
              <BriefLink />
              <p className="hero-alt">ยังไม่มีไฟล์? <Link to="/explore">ดูผลงานจริงจากร้านในเครือข่าย</Link></p>
            </motion.div>
          </div>
          <motion.div className="hero-vis" initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: EASE, delay: 0.2 }}>
            <ModelPreview />
          </motion.div>
        </div>
      </section>

      <ForYouRow />

      <HowItWorks />

      <section className="section cost">
        <div className="wrap">
          <Reveal className="section-head" data-mod="COST_ENGINE">
            <h2>ตรวจสอบต้นทุนได้ทุกบรรทัด</h2>
            <p>ราคาที่เป็นธรรมคือราคาที่อธิบายได้ กดที่แต่ละบรรทัดเพื่อดูว่าตัวเลขมาจากไหน</p>
          </Reveal>
          <div className="cost-grid">
            <figure className="sheet" aria-label="ตัวอย่างใบแจกแจงราคา">
              <figcaption><span>bracket_v2.stl</span><span className="mono">PETG  0.20 mm  {DEMO.grams} g</span></figcaption>
              <table>
                <motion.tbody initial={reduce ? false : 'hide'} whileInView="show" viewport={{ once: true, margin: '-80px' }} transition={{ staggerChildren: 0.09 }}>
                  {RECEIPT.map((r, i) => {
                    const on = openRow === i;
                    return [
                      <motion.tr variants={rowIn} key={r.k} className={`line${r.cls ? ' ' + r.cls : ''}${on ? ' is-open' : ''}`} onClick={() => setOpenRow(on ? null : i)}>
                        <th scope="row">
                          <button type="button" aria-expanded={on} aria-controls={`calc-${i}`}>
                            <span className="caret" aria-hidden="true" />{r.k}
                          </button>
                        </th>
                        <td className="mono">{r.v}</td>
                      </motion.tr>,
                      on && (
                        <tr className="calc" key={r.k + '-f'} id={`calc-${i}`}>
                          <td colSpan={2}>
                            <motion.div initial={reduce ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                              <code className="mono">{r.f} = {r.cls === 'free' ? '฿0.00' : '฿' + r.v}</code>
                              <span>{r.src}</span>
                            </motion.div>
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                </motion.tbody>
                <tfoot>
                  <tr className="unit"><th scope="row">ต่อชิ้น ฿{f2(DEMO.unit)} × 1 (ปัดขึ้นเป็นหลัก 5 บาท)</th><td className="mono">{f2(DEMO.total)}</td></tr>
                  <tr><th scope="row">ราคาสุทธิ</th><td className="mono"><Count to={TOTAL} decimals={0} prefix="฿" duration={1.8} /></td></tr>
                </tfoot>
              </table>
              <div className="split">
                <motion.div className="split-bar" initial={reduce ? false : 'hide'} whileInView="show" viewport={{ once: true, margin: '-40px' }}>
                  {SPLIT.map(([l, v, c], i) => (
                    <motion.i key={c} className={c} style={{ width: `${(v / DEMO.unit) * 100}%`, originX: 0 }}
                      variants={{ hide: { scaleX: 0 }, show: { scaleX: 1, transition: { duration: 0.8, ease: EASE, delay: 0.3 + i * 0.25 } } }} />
                  ))}
                </motion.div>
                <ul className="split-key">
                  {SPLIT.map(([l, v, c, pc]) => <li key={c}><i className={c} />{l} <span className="mono">{pc}%</span></li>)}
                </ul>
              </div>
              <p className="sheet-note">ตัวอย่างค่าต้นทุนเครื่อง Bambu Lab X2D คิดด้วยสูตรเดียวกับหน้าประเมินราคา ราคาจริงขึ้นกับเครื่องและเส้นของร้านที่คุณเลือก</p>
            </figure>
            <div className="trust">
              <h3>ทำไมราคานี้เป็นธรรม</h3>
              <ul className="feats">
                <li><strong>คำนวณจากน้ำหนักและเวลาพิมพ์จริง</strong><span>ระบบชั่งน้ำหนักเส้นและจับเวลาพิมพ์จากไฟล์ของคุณ ไม่ใช่ราคาเหมาที่ร้านคาดเดา</span></li>
                <li><strong>เลือกระดับคุณภาพได้ตามงบ (Standard / Pro Studio)</strong><span>Standard สำหรับงานใช้งานทั่วไป Pro Studio สำหรับงานที่ต้องการผิวเนียนและเก็บรายละเอียด ราคาเปลี่ยนเฉพาะบรรทัดเวลาเครื่องและการเตรียมผิว</span></li>
                <li><strong>ไม่มีค่าธรรมเนียมบวกเพิ่มแอบแฝง</strong><span>ค่าบริการแพลตฟอร์มแสดงเป็น ฿0 ในใบเสนอราคา ราคาสุทธิคือค่าพิมพ์ทั้งหมด</span></li>
                <li><strong>เทียบข้ามร้านได้ตรงๆ</strong><span>ทุกร้านใช้รายการเดียวกัน เห็นชัดว่าร้านไหนถูกกว่าเพราะอะไร</span></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section why">
        <div className="wrap">
          <Reveal className="section-head"><h2>ทำไมต้องสั่งพิมพ์ผ่าน CraftNull</h2><p>เทียบกับการทักแชทหาร้านพิมพ์เอง</p></Reveal>
          <table className="why-t">
            <thead><tr><td /><th scope="col">ทักร้านเอง</th><th scope="col" className="us"><span className="rec">แนะนำ</span>สั่งผ่าน CraftNull</th></tr></thead>
            <motion.tbody initial={reduce ? false : 'hide'} whileInView="show" viewport={{ once: true, margin: '-60px' }} transition={{ staggerChildren: 0.1 }}>
              {WHY.map(([k, them, us]) => (
                <motion.tr key={k} variants={{ hide: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } } }}>
                  <th scope="row">{k}</th>
                  <td className="them"><span className="ic" aria-hidden="true">–</span>{them}</td>
                  <td className="us"><span className="ic" aria-hidden="true">✓</span>{us}</td>
                </motion.tr>
              ))}
            </motion.tbody>
          </table>
        </div>
      </section>

      {showcase.length > 0 && (   /* ผลงานจริงจากร้านในฐานข้อมูล — ยังไม่มีใครโพสต์ก็ซ่อนทั้งส่วน */
      <section className="section">
        <div className="wrap">
          <div className="gal-head">
            <Reveal className="section-head" data-mod="SHOWCASE"><h2>ยังไม่มีไฟล์? ดูของจริงที่ร้านเคยพิมพ์</h2><p>กดที่ชิ้นงานเพื่อดูวัสดุ ความละเอียด และไปประเมินราคากับร้านนั้นได้ทันที</p></Reveal>
            <Link className="btn btn-secondary" to="/explore">ดูผลงานทั้งหมด</Link>
          </div>
          <div className="gal-preview"><Masonry items={showcase.slice(0, 12)} onOpen={it => navigate(`/explore#item-${it.showcase_id}`)} /></div>
        </div>
      </section>
      )}

      <section className="seller-cta" data-dark>
        <div className="wrap">
          <div>
            <h2>มีเครื่องพิมพ์ 3D? เปิดร้านกับ CraftNull</h2>
            <p>สมัครฟรี ไม่หักเปอร์เซ็นต์จากยอดขาย</p>
          </div>
          <Link className="btn btn-secondary btn-lg" to="/sell">ดูรายละเอียดสำหรับร้าน</Link>
        </div>
      </section>
    </main>
  );
}
