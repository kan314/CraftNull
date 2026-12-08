/* =============================================================================
   vite.config.js — ตั้งค่าเครื่องมือ Vite (ตัวรันเว็บตอนพัฒนา + ตัว build)
   -----------------------------------------------------------------------------
   npm run dev = เปิดทั้ง "หน้าเว็บ" และ "ระบบหลังบ้าน" ในคำสั่งเดียว เพราะปลั๊กอิน craftnullApi ด้านล่าง
   Workflow ของปลั๊กอิน:
     1. Vite เริ่มทำงาน → เปิดฐานข้อมูล (ไม่มีร้านจำลอง: ร้านมาจากบัญชีผู้ใช้จริงเท่านั้น)
     2. ทุกคำขอที่ขึ้นต้นด้วย /api/ → ส่งให้ server/api.js
     3. หน้า SEO (/shops/… /shop/… /sitemap.xml /robots.txt) → server/seo.js ใส่ meta ลง index.html
     4. คำขออื่น → Vite ส่งหน้าเว็บ React ตามปกติ
   ค่าลับใน .env (รหัสฐานข้อมูล กุญแจ Google/Facebook) ถูกอ่านเข้า process.env ฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ถูกส่งไปเบราว์เซอร์
   ============================================================================= */
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

/* Runs the CraftNull API (server/api.js) inside the dev and preview servers, so `npm run dev` is the whole stack.
   On first start an empty database is filled from src/data/catalog.js. */
function craftnullApi() {
  const mount = (server, load) => {
    let ready = null;
    // start(): เตรียมฐานข้อมูล + seed + โหลด api.js ครั้งเดียว (ถ้าพัง ครั้งหน้าลองใหม่)
    const start = () => ready ??= (async () => {
      const { getDb } = await import('./server/db.js');
      const db = await getDb();
      if (load) {
        const { seed } = await import('./server/seed.js');
        const r = await seed(db, load);
        if (r.seeded) server.config.logger.info(`  craftnull db: seeded ${r.shops} shops, ${r.items} showcase items (${db.kind})`);
      }
      return (await import('./server/api.js')).handleApi;
    })().catch(e => { ready = null; server.config.logger.error(`  craftnull db failed to start: ${e.message}`); throw e; });
    start().catch(() => {});
    // ด่านหน้า: คำขอ /api/ ส่งให้ api.js / คำขออื่นปล่อยให้ Vite ส่งหน้าเว็บ
    server.middlewares.use(async (req, res, next) => {
      // หน้า SEO: ใส่ title / meta / JSON-LD ลง index.html (server/seo.js) — ฐานข้อมูลล่ม = ส่งหน้าธรรมดาแทน
      if (!req.url.startsWith('/api/')) {
        try {
          const { handleSeo, isSeoPath } = await (load ? load('/server/seo.js') : import('./server/seo.js'));
          if (req.method !== 'GET' || !isSeoPath(new URL(req.url, 'http://local').pathname)) return next();
          await start();
          const { getDb } = await (load ? load('/server/db.js') : import('./server/db.js'));
          const html = async () => load ? server.transformIndexHtml(req.url, await readFile(new URL('./index.html', import.meta.url), 'utf8'))
            : readFile(new URL('./dist/index.html', import.meta.url), 'utf8');
          if (await handleSeo(await getDb(), req, res, html)) return;
        } catch (e) { server.config.logger.warn(`  craftnull seo: ${e.message}`); }
        return next();
      }
      // ฐานข้อมูลยังเปิดไม่ได้ (เช่น PC หลังบ้านดับ) → ตอบ 503 เป็น JSON ภาษาไทย ไม่ปล่อยให้ Vite ส่งหน้า HTML แทน
      start().then(handle => handle(req, res, next), () => {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Retry-After', '30');
        res.end(JSON.stringify({ error: 'ระบบคำนวณราคาและ AI กำลังอัปเดตชั่วคราว กรุณารอสักครู่', maintenance: true }));
      });
    });
  };
  return {
    name: 'craftnull-api',
    configureServer(server) { mount(server, p => server.ssrLoadModule(p)); },
    configurePreviewServer(server) { mount(server, null); },
  };
}

export default defineConfig(({ mode }) => {
  // server-side keys (DATABASE_URL, GOOGLE_*, FACEBOOK_*, ADMIN_TOKEN …) from .env; they are never sent to the browser
  // อ่าน .env จากโฟลเดอร์โปรเจกต์นี้เสมอ (ไม่ใช่โฟลเดอร์ที่สั่งรัน) เผื่อเปิดจากโฟลเดอร์ข้างบน เช่น `vite craftnull-react`
  const here = fileURLToPath(new URL('.', import.meta.url));
  for (const [k, v] of Object.entries(loadEnv(mode, here, ''))) process.env[k] ??= v;
  return {
  plugins: [react(), craftnullApi()],
  server: { port: 5179, watch: { ignored: ['**/server/data/**'] } },
  build: { chunkSizeWarningLimit: 700 },   // the quote chunk is mostly three.js
  };
});
