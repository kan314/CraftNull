/**
 * @file src/lib/lazy-page.jsx
 * @description โหลดโค้ดของแต่ละหน้าเมื่อจะเปิดจริง + โหลดล่วงหน้าตอนชี้/แตะลิงก์ ให้กดแล้วเปิดทันที
 * @access Public
 * @dependencies react
 */
import { lazy } from 'react';

const pages = [];   // [{ match, load }] ใช้โหลดล่วงหน้า

/* [RULE] ไฟล์หน้าหาย (เพิ่ง deploy รุ่นใหม่ / เน็ตหลุด) → โหลดเว็บใหม่ 1 ครั้ง ยังไม่ได้อีกค่อยบอกผู้ใช้ ไม่ปล่อยจอขาว */
export function lazyPage(name, match, load) {
  const key = `cn_chunk_retry_${name}`;
  pages.push({ match, load });
  return lazy(() => load().then(
    m => { sessionStorage.removeItem(key); return m; },
    e => {
      console.error(`[page] ${name}`, e);
      if (sessionStorage.getItem(key)) { sessionStorage.removeItem(key); return { default: LoadFailed }; }
      sessionStorage.setItem(key, '1');
      location.reload();
      return new Promise(() => {});
    },
  ));
}

function LoadFailed() {
  return (
    <main className="wrap" style={{ minHeight: '60vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 16 }}>
      <p role="alert">เปิดหน้านี้ไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่</p>
      <button type="button" className="btn btn-primary" onClick={() => location.reload()}>ลองใหม่</button>
    </main>
  );
}

/* ที่ว่างระหว่างรอหน้า: สูงเต็มจอ ส่วนท้ายเว็บจะได้ไม่กระโดด */
export const PageWait = () => <div style={{ minHeight: '100vh' }} aria-busy="true" />;

/* [PROCESS] ชี้เมาส์ / แตะ / โฟกัสลิงก์ในเว็บ → โหลดไฟล์ของหน้านั้นไว้ก่อน (พลาดก็ไม่เป็นไร ตอนกดจริงโหลดใหม่เอง) */
export function prefetchLinks() {
  const go = e => {
    const href = e.target.closest?.('a[href^="/"]')?.getAttribute('href');
    const i = href ? pages.findIndex(p => p.match.test(href.split(/[?#]/)[0])) : -1;
    if (i >= 0) pages.splice(i, 1)[0].load().catch(() => {});
  };
  const types = ['pointerover', 'touchstart', 'focusin'];
  types.forEach(t => document.addEventListener(t, go, { passive: true }));
  return () => types.forEach(t => document.removeEventListener(t, go));
}
