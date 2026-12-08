/**
 * @file server/seed-cli.js
 * @description คำสั่ง npm run db:seed
 * @access Internal (เครื่องมือนักพัฒนา / CLI)
 * @dependencies server/db.js, server/seed.js
 *
 * ใช้เติมข้อมูลตั้งต้นจาก Terminal (ปกติไม่ต้องใช้ เพราะ npm run dev เติมให้อัตโนมัติ)
 *   npm run db:seed              เติมเฉพาะตอนฐานข้อมูลยังว่าง
 *   npm run db:seed -- --force   ล้างร้าน ผลงาน รูป (และคำสั่งซื้อที่ผูกกับร้าน) แล้วเติมใหม่
 * ข้อควรระวัง: ห้ามรันขณะ npm run dev เปิดอยู่ถ้าใช้ PGlite (ไฟล์ฐานข้อมูลเปิดได้ทีละโปรแกรม)
 */

/* npm run db:seed           fill an empty database from src/data/catalog.js
   npm run db:seed -- --force wipe shops, showcase and pictures, then fill again */
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import { seed } from './seed.js';

const force = process.argv.includes('--force');
// a bare Vite (no API plugin) only to import the catalogue and the JSX drawing
const vite = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false }, esbuild: { jsx: 'automatic' },
  // own cache and no dependency pre-bundling: never touch node_modules/.vite that a running `npm run dev` relies on
  cacheDir: 'node_modules/.vite-seed', optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const db = await getDb();
  const r = await seed(db, p => vite.ssrLoadModule(p), { force });
  console.log(r.seeded ? `cleared shops, works and orders in ${db.kind} (backup first: ${r.backup})` : 'nothing to seed: shops are created by their owners (use --force to clear shops/orders)');
  await db.close();
} finally {
  await vite.close();
}
