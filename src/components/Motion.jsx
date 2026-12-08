/**
 * @file src/components/Motion.jsx
 * @description ชุดแอนิเมชันที่ใช้ซ้ำ
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 *   <Reveal>  เลื่อนขึ้นช้า ๆ ตอนเลื่อนจอมาเห็นครั้งแรก
 *   <Count>   ตัวเลขนับขึ้นจาก 0
 *   <Tilt>    การ์ดเอียงตามเมาส์
 * ทุกตัวหยุดเคลื่อนไหวเองถ้าผู้ใช้ตั้งค่าเครื่องว่า "ลดการเคลื่อนไหว" (เพื่อคนที่เวียนหัวง่าย)
 */

import { useEffect, useRef } from 'react';
import { animate, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';

const EASE = [0.16, 1, 0.3, 1];

/* Slides its children up once when they scroll into view. */
export function Reveal({ as = 'div', delay = 0, y = 28, children, ...rest }) {
  const reduce = useReducedMotion();
  const M = motion[as];
  return (
    <M initial={reduce ? false : { opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.8, ease: EASE, delay }} {...rest}>
      {children}
    </M>
  );
}

/* Number that counts up from 0 the first time it is seen. */
export function Count({ to, decimals = 0, prefix = '', duration = 1.4 }) {
  const ref = useRef(null);
  const seen = useInView(ref, { once: true, margin: '-60px' });
  const reduce = useReducedMotion();
  const fmt = v => prefix + v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  useEffect(() => {
    if (!seen || reduce) return;
    const c = animate(0, to, { duration, ease: EASE, onUpdate: v => { if (ref.current) ref.current.textContent = fmt(v); } });
    return () => c.stop();
  }, [seen]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref}>{fmt(to)}</span>;
}

/* Card that leans toward the pointer. `depth` is the max tilt in degrees. */
export function Tilt({ depth = 6, className, children, ...rest }) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0), my = useMotionValue(0);
  const spring = { stiffness: 160, damping: 18 };
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-depth, depth]), spring);
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [depth, -depth]), spring);
  const move = e => {
    if (e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5); my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const leave = () => { mx.set(0); my.set(0); };
  return (
    <motion.div className={className} style={reduce ? undefined : { rotateX, rotateY, transformPerspective: 1000 }}
      onPointerMove={reduce ? undefined : move} onPointerLeave={leave} {...rest}>
      {children}
    </motion.div>
  );
}
// ชุดคอมโพเนนต์แอนิเมชันที่ใช้ซ้ำ: แสดงเนื้อหาแบบค่อย ๆ ปรากฏ นับตัวเลข และเอียงกล่องตามเมาส์
