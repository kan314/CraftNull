/**
 * @file src/hooks/useExploreFeed.js
 * @description Hook ของหน้า /explore: โหลดฟีดรวม, นับคอลัมน์ Masonry ตามความกว้างจอ, โหลดเพิ่มอัตโนมัติเมื่อเลื่อนลง
 *              และข้อความหัวเรื่อง/ช่องค้นหาที่เปลี่ยนเอง
 * @access Public
 * @dependencies GET /api/explore (server/explore.js: ผลงาน is_public + สินค้า is_active จัดลำดับสลับกันที่เซิร์ฟเวอร์)
 */
import { useEffect, useRef, useState } from 'react';
import { FIRST, MORE } from '../lib/explore-filter.js';
import { usePersonalRev } from '../lib/personal.js';

/**
 * ฟีดรวมจากฐานข้อมูลจริง · personal = ลำดับ "สำหรับคุณ" (null = ยังไม่ล็อกอิน หรือยังไม่มีความสนใจ/ที่อยู่)
 * [PROCESS] เปลี่ยนบัญชี หรือบันทึกความชอบ → โหลดใหม่ทันที
 * @param {?number} uid รหัสผู้ใช้ที่ล็อกอิน
 * @returns {{items:Array, featured:Array, counts:{total:number, products:number, works:number}, status:'loading'|'ready'|'error'}}
 */
export function useExploreFeed(uid) {
  const rev = usePersonalRev();
  const [feed, setFeed] = useState({ items: [], featured: [], personal: null, counts: { total: 0, products: 0, works: 0 }, status: 'loading' });
  useEffect(() => {
    let live = true;   // [PROCESS] ออกจากหน้าก่อนโหลดเสร็จ → ไม่ setState ใส่คอมโพเนนต์ที่ถูกถอดแล้ว
    fetch('/api/explore', { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then(d => live && setFeed({ items: d.items || [], featured: d.featured || [], personal: d.personal || null, counts: d.counts, status: 'ready' }))
      .catch(() => live && setFeed(f => ({ ...f, status: 'error' })));
    return () => { live = false; };
  }, [uid, rev]);
  return feed;
}

/** จำนวนคอลัมน์ Masonry: 4 บนเดสก์ท็อป, 3 บนแท็บเล็ต, 2 บนมือถือ */
export function useColumns() {
  const pick = () => (innerWidth >= 1100 ? 4 : innerWidth >= 720 ? 3 : 2);
  const [n, setN] = useState(pick);
  useEffect(() => { const on = () => setN(pick()); addEventListener('resize', on); return () => removeEventListener('resize', on); }, []);
  return n;
}

/**
 * Infinite scroll: เมื่อเลื่อนใกล้ "sentinel" ใต้กริด (ห่าง 400px) → แสดงเพิ่มอีก MORE ใบ
 * @param {number} total จำนวนรายการทั้งหมดหลังกรอง
 * @param {Array} resetDeps ค่าตัวกรอง — เปลี่ยนเมื่อไหร่ กลับไปแสดง FIRST ใบแรก
 * @returns {{shown:number, more:boolean, loading:boolean, sentinel:React.RefObject}}
 */
export function useInfiniteShow(total, resetDeps) {
  const [shown, setShown] = useState(FIRST);
  const [loading, setLoading] = useState(false);
  const sentinel = useRef(null);
  useEffect(() => { setShown(FIRST); }, resetDeps); // eslint-disable-line react-hooks/exhaustive-deps
  const more = shown < total;
  useEffect(() => {
    if (!more || !sentinel.current) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || loading) return;
      setLoading(true);
      // [PROCESS] หน่วง 450ms ให้เห็นจุดโหลด — รายการอยู่ในหน่วยความจำแล้ว แต่ไม่ให้การ์ดโผล่กระชาก
      setTimeout(() => { setShown(n => n + MORE); setLoading(false); }, 450);
    }, { rootMargin: '400px 0px' });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [more, loading, shown]);
  return { shown, more, loading, sentinel };
}

/** คำในหัวเรื่องที่สลับทุก ms มิลลิวินาที (off = หยุด เช่น ผู้ใช้ตั้งค่าลดการเคลื่อนไหว) */
export function useCycle(list, ms, off) {
  const [i, setI] = useState(0);
  useEffect(() => { if (off) return; const t = setInterval(() => setI(n => (n + 1) % list.length), ms); return () => clearInterval(t); }, [list, ms, off]);
  return list[i];
}

const TRIES = ['แจกัน', 'PETG ทนแดด', 'อะไหล่เครื่องจักร', 'เชียงใหม่', 'ฟิกเกอร์เรซิ่น'];
/**
 * Placeholder ช่องค้นหาที่พิมพ์ตัวอย่างคำค้นเอง
 * [RULE] หยุดเมื่อผู้ใช้กำลังพิมพ์ / เปิดแผงตัวกรอง / ลดการเคลื่อนไหว — ไม่แย่งสายตา
 */
export function useTyped(off) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (off) return;
    let w = 0, c = 0, back = false, t;
    const tick = () => {
      const word = TRIES[w];
      if (!back) { c++; if (c > word.length) { back = true; t = setTimeout(tick, 1400); return; } }
      else { c--; if (c === 0) { back = false; w = (w + 1) % TRIES.length; } }
      setText(word.slice(0, c));
      t = setTimeout(tick, back ? 35 : 90);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, [off]);
  return off ? '' : text;
}
