/**
 * @file src/components/explore/ExploreHero.jsx
 * @description ส่วนหัวหน้า /explore: หัวเรื่องที่คำสลับเอง, สถิติจำนวนสินค้า/ผลงาน/ร้าน และภาพผลงานจริง 3 ชิ้นลอยตามเมาส์
 * @access Public
 * @dependencies src/lib/showcase.js (useShowcase → GET /api/showcase), src/hooks/useExploreFeed.js (useCycle)
 */
import { useEffect } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import ArtSVG from '../ArtSVG.jsx';
import { useShowcase } from '../../lib/showcase.js';
import { useCycle } from '../../hooks/useExploreFeed.js';
import { EASE } from './ExploreCards.jsx';

const WORDS = ['แจกัน', 'เฟือง', 'ฟิกเกอร์', 'โคมไฟ', 'อะไหล่'];

/** ภาพผลงาน 3 ชิ้นข้างหัวเรื่อง ขยับตามตัวชี้เมาส์ (แต่ละชั้นขยับไม่เท่ากัน = มีมิติ) */
function Collage() {
  const { items } = useShowcase();
  const pick = items.slice(0, 3);   // [RULE] ผลงานจริง 3 ชิ้นแรกจากฐานข้อมูลเท่านั้น (ไม่มี = ไม่แสดง ไม่ใช้ภาพตัวอย่าง)
  const reduce = useReducedMotion();
  const mx = useMotionValue(0), my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 16 }), sy = useSpring(my, { stiffness: 60, damping: 16 });
  const layers = [useTransform(sx, v => v * 14), useTransform(sx, v => v * -22), useTransform(sx, v => v * 30)];
  const ylayers = [useTransform(sy, v => v * 10), useTransform(sy, v => v * -14), useTransform(sy, v => v * 20)];
  useEffect(() => {
    if (reduce) return;   // ผู้ใช้ตั้งค่าลดการเคลื่อนไหว → ภาพนิ่ง
    const on = e => { mx.set(e.clientX / innerWidth - 0.5); my.set(e.clientY / innerHeight - 0.5); };
    addEventListener('pointermove', on);
    return () => removeEventListener('pointermove', on);
  }, [reduce, mx, my]);
  return (
    <div className="collage" aria-hidden="true">
      {pick.map((it, i) => (
        <motion.div key={it.showcase_id} className={`cl cl-${i}`} style={{ x: layers[i], y: ylayers[i], background: it.bg }}
          initial={reduce ? false : { opacity: 0, scale: 0.85, rotate: 0 }} animate={{ opacity: 1, scale: 1, rotate: [-8, 6, -3][i] }}
          transition={{ duration: 1, ease: EASE, delay: 0.15 + i * 0.12 }}>
          <ArtSVG item={it} cover />
        </motion.div>
      ))}
    </div>
  );
}

/**
 * @param {object} props
 * @param {object|null} props.stats { products, works, shops } — null = ยังโหลดไม่เสร็จ/ฟีดว่าง (ไม่แสดงบรรทัดสถิติ)
 */
export default function ExploreHero({ stats }) {
  const reduce = useReducedMotion();
  const word = useCycle(WORDS, 2200, reduce);
  return (
    <header className="wrap ex-head">
      <div className="ex-copy">
        <h1>
          <span>ดู</span>
          <span className="slot">
            <AnimatePresence initial={false}>
              <motion.span key={word} initial={{ y: '100%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-100%', opacity: 0 }} transition={{ duration: 0.45, ease: EASE }}>{word}</motion.span>
            </AnimatePresence>
          </span>
          <br />ที่ร้านพิมพ์ทำจริง
        </h1>
        <p>เลือกงานที่ชอบ แล้วสั่งพิมพ์แบบเดียวกันกับร้านที่ทำได้ทันที</p>
        {stats && <p className="ex-stats"><span className="mono">{stats.products}</span> สินค้าพร้อมสั่ง และ <span className="mono">{stats.works}</span> ผลงาน จาก <span className="mono">{stats.shops}</span> ร้าน</p>}
      </div>
      <Collage />
    </header>
  );
}
