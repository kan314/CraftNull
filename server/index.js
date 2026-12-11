/**
 * @file server/index.js
 * @description เซิร์ฟเวอร์ตอนเปิดเว็บจริง (npm start)
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies server/api.js, server/seo.js, server/db.js
 *
 * ตอนพัฒนาเราใช้ npm run dev (Vite) แต่ตอนเปิดให้คนทั่วไปใช้ ใช้ไฟล์นี้แทน
 * Workflow ของทุกคำขอที่เข้ามา:
 *   1. ถ้าขึ้นต้นด้วย /api/ → ส่งให้ server/api.js จัดการ (ข้อมูล บัญชี คำสั่งซื้อ)
 *   2. หน้า SEO (/shops/… /shop/… /sitemap.xml /robots.txt) → server/seo.js ใส่ title/meta/JSON-LD ลง index.html
 *   3. ถ้าไม่ใช่ → ส่งไฟล์หน้าเว็บที่ build แล้วจากโฟลเดอร์ dist/
 *      ถ้าไม่เจอไฟล์ (เช่น /orders) → ส่ง index.html ให้ React เลือกหน้าเอง
 * วิธีใช้: npm run build แล้ว npm start (ตั้ง PORT, DATABASE_URL, APP_URL ได้ในไฟล์ .env)
 */

/* Production server: the built site (dist/) plus the API on one port.
   npm run build && npm start      (PORT, DATABASE_URL and ADMIN_TOKEN are read from the environment)
   Seed the database first with `npm run db:seed`. */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* no .env: use the real environment */ }
const { handleApi } = await import('./api.js');
const { handleSeo, isSeoPath } = await import('./seo.js');
const { getDb } = await import('./db.js');

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

/* ส่งไฟล์หน้าเว็บจาก dist/ (ไฟล์ใน /assets/ มีรหัสในชื่อไฟล์ จึงให้เบราว์เซอร์จำไว้ได้ 1 ปี) */
async function serveStatic(req, res) {
  const rel = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  let file = path.join(dist, rel);
  if (!file.startsWith(dist)) { res.statusCode = 403; return res.end(); }   // กันคนขอไฟล์นอกโฟลเดอร์ เช่น /../.env
  const asset = rel.startsWith('/assets/');
  try { if (!(await stat(file)).isFile()) throw 0; } catch {
    // [RULE] ไฟล์ของรุ่นเก่าที่ถูก build ทับ → 404 (หน้าเว็บจะโหลดใหม่เอง) ห้ามส่ง index.html แทน เพราะจะถูกจำไว้ 1 ปี
    if (asset) { res.writeHead(404, { 'Cache-Control': 'no-store' }); return res.end(); }
    file = path.join(dist, 'index.html');   // client-side routes
  }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  // ไฟล์ใน /assets/ ชื่อเปลี่ยนตามเนื้อหา จำได้ 1 ปี / หน้าเว็บต้องถามใหม่ทุกครั้ง ไม่งั้นได้รุ่นเก่า / รูป 1 วัน
  res.setHeader('Cache-Control', asset ? 'public, max-age=31536000, immutable' : file.endsWith('.html') ? 'no-cache' : 'public, max-age=86400');
  // [PROCESS] มีไฟล์ที่บีบไว้แล้ว (scripts/precompress.js) และเบราว์เซอร์รับได้ → ส่งไฟล์เล็กกว่า
  res.setHeader('Vary', 'Accept-Encoding');
  const accept = String(req.headers['accept-encoding'] || '');
  for (const [enc, ext] of [['br', '.br'], ['gzip', '.gz']]) {
    if (!new RegExp(`\\b${enc}\\b`).test(accept)) continue;
    const small = await readFile(file + ext).catch(() => null);
    if (small) { res.setHeader('Content-Encoding', enc); return res.end(small); }
  }
  res.end(await readFile(file));
}

/* หน้า SEO (/shops/province/… /shops/material/… /shop/… /sitemap.xml /robots.txt) — server/seo.js
   [RULE] ฐานข้อมูลล่ม → ส่ง index.html ธรรมดาแทน (หน้าเว็บยังเปิดได้ ไม่ตอบ 500) */
async function serveSeo(req, res) {
  if (req.method !== 'GET' || !isSeoPath(new URL(req.url, 'http://local').pathname)) return false;
  try { return await handleSeo(await getDb(), req, res, () => readFile(path.join(dist, 'index.html'), 'utf8')); }
  catch (e) { console.warn('[seo] fallback to plain page:', e.code || e.message); return false; }
}

const port = Number(process.env.PORT) || 8080;
createServer((req, res) => handleApi(req, res, async () => {
  if (await serveSeo(req, res)) return;
  serveStatic(req, res).catch(() => { res.statusCode = 500; res.end(); });
}))
  .listen(port, () => console.log(`CraftNull on http://localhost:${port}`));
