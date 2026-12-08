/**
 * @file src/components/SponsorPreloader.jsx
 * @description หน้าโหลดเริ่มต้นแสดงโลโก้ผู้สนับสนุน
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * แสดงครั้งเดียวต่อ session เฉพาะเมื่อหน้าแรกที่เปิดคือ / หรือ /quote
 * (sessionStorage 'craftnull_splash_shown') — เปลี่ยนหน้าไปมาจะไม่แสดงซ้ำ
 * แสดง 1.4 วินาที (ช่วงเดียวกับที่ฉาก 3D กำลังเตรียม) แล้วจางหาย 300ms
 * คลิกที่ไหนก็ได้ หรือกด Esc / Enter / Space เพื่อข้ามทันที
 * อยากดูซ้ำ: เปิด /?splash หรือ /quote?splash (แสดงทุกครั้งที่มี ?splash)
 *
 * โลโก้: วางไฟล์จริงที่ public/images/sponsor-logo.png
 * ถ้ายังไม่มีไฟล์ ระบบใช้โลโก้ตัวอย่าง public/images/sponsor-logo.svg แทน
 */
import { useCallback, useEffect, useState } from 'react';
import './sponsor-preloader.css';

const KEY = 'craftnull_splash_shown';
const SHOW_MS = 1400;
const FADE_MS = 300;
const PATHS = ['/', '/quote'];
const LOGO = '/images/sponsor-logo.png';        // ไฟล์จริง
const LOGO_SAMPLE = '/images/sponsor-logo.svg'; // โลโก้ตัวอย่างเมื่อยังไม่มีไฟล์จริง

function shouldShow() {
  try {
    if (!PATHS.includes(window.location.pathname.replace(/\/+$/, '') || '/')) return false;
    if (new URLSearchParams(window.location.search).has('splash')) return true;   // ?splash = บังคับแสดง (ไว้ดู/ทดสอบหน้าโหลด)
    return !sessionStorage.getItem(KEY);
  } catch { return false; }   // เบราว์เซอร์ปิด storage → ไม่แสดง ดีกว่าแสดงทุกครั้ง
}

export default function SponsorPreloader() {
  const [phase, setPhase] = useState(() => (shouldShow() ? 'show' : 'gone'));   // show → fade → gone
  const [logo, setLogo] = useState(null);   // แสดงโลโก้เมื่อโหลดเสร็จแล้วเท่านั้น (ไม่มีภาพแตกโผล่)

  useEffect(() => {
    if (phase === 'gone') return;
    let live = true;
    const tryLoad = (src, next) => { const i = new Image(); i.onload = () => live && setLogo(src); i.onerror = () => live && next?.(); i.src = src; };
    tryLoad(LOGO, () => tryLoad(LOGO_SAMPLE));
    return () => { live = false; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const finish = useCallback(() => {
    try { sessionStorage.setItem(KEY, '1'); } catch { /* ไม่มี storage ก็ข้ามได้ */ }
    setPhase(p => (p === 'show' ? 'fade' : p));
  }, []);

  useEffect(() => {
    if (phase === 'show') {
      const t = setTimeout(finish, SHOW_MS);
      const key = e => { if (['Escape', 'Enter', ' '].includes(e.key)) finish(); };
      window.addEventListener('keydown', key);
      return () => { clearTimeout(t); window.removeEventListener('keydown', key); };
    }
    if (phase === 'fade') {
      const t = setTimeout(() => setPhase('gone'), FADE_MS);
      return () => clearTimeout(t);
    }
  }, [phase, finish]);

  if (phase === 'gone') return null;
  return (
    <div className={`spl${phase === 'fade' ? ' is-out' : ''}`} onClick={finish} role="status" aria-live="polite"
      aria-label="กำลังเตรียมระบบ คลิกเพื่อข้าม" title="คลิกเพื่อข้าม">
      <span className="spl-cap">ร่วมสนับสนุนเทคโนโลยีโดย</span>
      <span className="spl-slot">{logo && <img className="spl-logo" src={logo} alt="Sponsor" draggable="false" />}</span>
      <span className="spl-bar" aria-hidden="true"><span style={{ animationDuration: `${SHOW_MS}ms` }} /></span>
    </div>
  );
}
