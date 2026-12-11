/**
 * @file scripts/keep-web.mjs
 * @description ตัวเฝ้าเว็บจริง: เปิด vite preview พอร์ต 5179 แล้วเปิดใหม่เองเมื่อดับหรือค้าง
 * @access Private (งาน "CraftNull Web" ใน Windows Task Scheduler เป็นผู้เรียก)
 * @dependencies node_modules/vite, dist/ (ต้อง build ก่อน), GET /api/health
 *
 * หยุดเว็บ: stop-web.cmd (สร้างไฟล์ logs/web.stop ให้ตัวเฝ้าเห็น) · บันทึก: logs/web.log
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = +process.env.WEB_PORT || 5179;
const CHECK_MS = +process.env.WEB_CHECK_MS || 30000;   // ตรวจสุขภาพทุกกี่มิลลิวินาที
const MAX_FAIL = 4;                                    // ไม่ตอบติดกันกี่ครั้งถึงนับว่าค้าง
const LOGS = join(ROOT, 'logs'), STOP = join(LOGS, 'web.stop'), LOG = join(LOGS, 'web.log');

mkdirSync(LOGS, { recursive: true });
rmSync(STOP, { force: true });
if (existsSync(LOG) && statSync(LOG).size > 5e6) rmSync(LOG);   // [RULE] บันทึกเกิน 5 MB → เริ่มไฟล์ใหม่
const out = createWriteStream(LOG, { flags: 'a' });
const log = m => out.write(`[keep ${new Date().toLocaleString('sv')}] ${m}\n`);
const sleep = ms => new Promise(r => setTimeout(r, ms));

let child = null;
// [PROCESS] เจอไฟล์สั่งหยุด → ปิดเว็บ แล้วตัวเฝ้าจบการทำงาน (ไม่เปิดใหม่)
setInterval(() => {
  if (!existsSync(STOP)) return;
  rmSync(STOP, { force: true });
  log('stopped by stop-web.cmd');
  child?.kill();
  out.end(() => process.exit(0));
}, 1000);

const portBusy = () => new Promise(done => {
  const s = connect(PORT, '127.0.0.1');
  s.once('connect', () => { s.destroy(); done(true); });
  s.once('error', () => done(false));
});
// [RULE] นับว่าค้างเฉพาะ "ไม่ตอบเลย" — ตอบ 503 (ฐานข้อมูลมีปัญหา) ไม่ปิดเว็บ เพราะเปิดใหม่ก็ไม่หาย
const answers = () => fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(15000) }).then(() => true, () => false);

function runOnce() {
  return new Promise(done => {
    const p = child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host'],
      { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    log(`started pid ${p.pid}`);
    p.stdout.pipe(out, { end: false });
    p.stderr.pipe(out, { end: false });
    let fails = 0;
    const t = setInterval(async () => {
      fails = (await answers()) ? 0 : fails + 1;
      if (fails >= MAX_FAIL) { log('not answering, restarting'); p.kill(); }
    }, CHECK_MS);
    const end = why => { clearInterval(t); if (child === p) child = null; log(`ended (${why})`); done(); };
    p.once('error', e => end(e.message));
    p.once('exit', code => end(`code ${code}`));
  });
}

let wait = 3000, told = false;
for (;;) {
  // [RULE] มีเซิร์ฟเวอร์อื่นใช้พอร์ตอยู่ → รอ ห้ามเปิดซ้อน (ฐานข้อมูล PGlite เปิดได้ทีละตัว)
  if (await portBusy()) { if (!told) log(`port ${PORT} in use, waiting`); told = true; await sleep(5000); continue; }
  told = false;
  const t0 = Date.now();
  await runOnce();
  wait = Date.now() - t0 > 60000 ? 3000 : Math.min(wait * 2, 60000);   // ดับซ้ำเร็ว ๆ → เว้นช่วงนานขึ้น ไม่วนเปิดรัว
  await sleep(wait);
}
