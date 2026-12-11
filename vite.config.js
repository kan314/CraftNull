/* =============================================================================
   vite.config.js — ตั้งค่าเครื่องมือ Vite (ตัวรันเว็บตอนพัฒนา + ตัว build)
   -----------------------------------------------------------------------------
   npm run dev = เปิดทั้ง "หน้าเว็บ" และ "ระบบหลังบ้าน" ในคำสั่งเดียว เพราะปลั๊กอิน craftnullApi ด้านล่าง
   Workflow ของปลั๊กอิน:
     1. Vite เริ่มทำงาน → เปิดฐานข้อมูล (ไม่มีร้านจำลอง: ร้านมาจากบัญชีผู้ใช้จริงเท่านั้น)
     2. ทุกคำขอที่ขึ้นต้นด้วย /api/ → ส่งให้ server/api.js
     3. หน้า SEO (/shops/… /shop/… /sitemap.xml /robots.txt) → server/seo.js ใส่ meta ลง index.html
     4. คำขออื่น → Vite ส่งหน้าเว็บ React ตามปกติ
   ค่าลับใน .env (รหัสฐานข้อมูล กุญแจ Google/LINE) ถูกอ่านเข้า process.env ฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ถูกส่งไปเบราว์เซอร์
   ============================================================================= */
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import precompress from './scripts/precompress.js';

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
    configureServer(server) {
      // [RULE] โหมด dev ผ่าน Cloudflare: 'no-cache' ของ Vite ถูก Cloudflare เปลี่ยนเป็นเก็บ 4 ชม. → ได้ไฟล์เก่าปนใหม่ (export หาย)
      //        ส่ง 'no-store' แทน Cloudflare และเบราว์เซอร์จะไม่เก็บ · ไฟล์ไลบรารีที่มี ?v= ยังเก็บได้ตามเดิม
      server.middlewares.use((req, res, next) => {
        const set = res.setHeader;
        res.setHeader = function (k, v) { return set.call(this, k, String(k).toLowerCase() === 'cache-control' && v === 'no-cache' ? 'no-store' : v); };
        // ไม่ตอบ 304: Cloudflare ที่ยังถือไฟล์เก่าจะได้ไฟล์เต็มพร้อม no-store แล้วเลิกเก็บ
        delete req.headers['if-none-match'];
        // [PROCESS] เปิดหน้าเว็บครั้งแรกหลังแก้: สั่งเบราว์เซอร์ล้างไฟล์ที่เก็บค้าง 4 ชม. (ครั้งเดียวต่อเครื่อง จำด้วยคุกกี้ ไม่แตะล็อกอิน/ตะกร้า)
        if (req.method === 'GET' && (req.headers.accept || '').includes('text/html') && !/(^|;\s*)cn_dev_cache=1/.test(req.headers.cookie || '')) {
          res.setHeader('Clear-Site-Data', '"cache"');
          res.setHeader('Set-Cookie', 'cn_dev_cache=1; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly');
        }
        next();
      });
      mount(server, p => server.ssrLoadModule(p));
    },
    configurePreviewServer(server) { mount(server, null); },
  };
}

/* [RULE] แยกไลบรารีเป็นก้อนของตัวเอง: แก้โค้ดเว็บแล้วผู้ใช้ไม่ต้องโหลดไลบรารีซ้ำ
   three = เฉพาะตัวหลัก (loader / ฟอนต์ 3D ตามไปกับหน้าที่ใช้) · ตัวช่วย preload ของ Vite ต้องอยู่ vendor ไม่งั้นทุกหน้าจะดึง three มาด้วย */
function chunkOf(id) {
  if (id.includes('vite/preload-helper')) return 'vendor';
  if (/[\\/]src[\\/]styles[\\/][\w-]+\.css$/.test(id)) return 'core';
  if (/node_modules[\\/]three[\\/]build[\\/]/.test(id)) return 'three';
  if (/node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/.test(id)) return 'motion';
  if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|@remix-run|scheduler)[\\/]/.test(id)) return 'vendor';
  return undefined;
}

/* [RULE] CSS กลาง (core-*.css) ต้องอยู่หลัง CSS ของหน้าที่โหลดทีหลัง → ย้ายลิงก์ไปต้น <body> (โหมด dev ทำใน src/main.jsx) */
const coreCssLast = {
  name: 'craftnull-core-css-last',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const link = html.match(/[ \t]*<link rel="stylesheet"[^>]*\/core-[^>]*>\r?\n?/)?.[0];
      if (!link) throw new Error('ไม่พบ core-*.css ใน index.html — ลำดับ CSS จะผิด');
      return html.replace(link, '').replace('<body>', `<body>\n${link.trim()}`);
    },
  },
};

const ALLOWED_HOSTS = ['craftnull.com', 'www.craftnull.com', '.craftnull.com'];

export default defineConfig(({ mode }) => {
  // server-side keys (DATABASE_URL, GOOGLE_*, LINE_*, ADMIN_TOKEN …) from .env; they are never sent to the browser
  // อ่าน .env จากโฟลเดอร์โปรเจกต์นี้เสมอ (ไม่ใช่โฟลเดอร์ที่สั่งรัน) เผื่อเปิดจากโฟลเดอร์ข้างบน เช่น `vite craftnull-react`
  const here = fileURLToPath(new URL('.', import.meta.url));
  for (const [k, v] of Object.entries(loadEnv(mode, here, ''))) process.env[k] ??= v;
  return {
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],   // [RULE] ตัวแปรที่ขึ้นต้นแบบนี้ติดไปกับไฟล์หน้าเว็บ ห้ามใส่ค่าลับ (src/lib/feature-flags.js)
  plugins: [react(), craftnullApi(), coreCssLast, precompress()],
  // [RULE] เปิดผ่าน Cloudflare Tunnel (https://craftnull.com → พอร์ต 5179): Vite บล็อกโดเมนที่ไม่รู้จักเป็นค่าเริ่มต้น
  //        จึงอนุญาตเฉพาะโดเมนของเรา (.craftnull.com = ทุกโดเมนย่อย) — localhost / 127.0.0.1 ใช้ได้เสมอ
  server: { host: true, port: 5179, allowedHosts: ALLOWED_HOSTS, watch: { ignored: ['**/server/data/**'] } },
  preview: { host: true, port: 5179, allowedHosts: ALLOWED_HOSTS },
  build: { chunkSizeWarningLimit: 700, rollupOptions: { output: { manualChunks: chunkOf } } },   // three.js ก้อนเดียวราว 690 kB
  };
});
