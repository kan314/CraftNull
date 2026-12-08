/**
 * @file server/file-server.js
 * @description บริการไฟล์ภายใน (รันบน PC ลำปาง): เก็บ/อ่าน/ลบไฟล์ .stl .3mf รูป QC ฯลฯ เป็นไฟล์ธรรมดาบน HDD 2TB
 * @access Internal (เฉพาะเว็บบน Pi 5 ผ่าน Tailscale + X-Internal-API-Key — ห้ามเปิดออกอินเทอร์เน็ต)
 * @dependencies server/storage.js (ไดรเวอร์ดิสก์ + ตรวจ key)
 *
 *   PUT    /v1/blobs/<key>   เขียนไฟล์ (body = ตัวไฟล์ดิบ)
 *   GET    /v1/blobs/<key>   อ่านไฟล์
 *   DELETE /v1/blobs/<key>   ลบไฟล์ (ไม่มีอยู่แล้วก็ตอบ 204)
 *   GET    /health           ตอบ {ok:true} ถ้าเขียนโฟลเดอร์ได้ (ไม่ต้องใช้กุญแจ ไว้ให้ watchdog / docker เช็ก)
 *
 * ตัวแปร: LOCAL_UPLOAD_DIR (ที่เก็บ เช่น /data/files) / FILE_STORAGE_KEY (กุญแจเดียวกับบน Pi) / PORT (9100)
 *         FILE_MAX_MB (ขนาดไฟล์สูงสุดต่อครั้ง ค่าเริ่มต้น 200)
 * ไฟล์อยู่ที่ <LOCAL_UPLOAD_DIR>/<key> เช่น orders/2026/12/<uuid>.stl → บริการ AI mount โฟลเดอร์เดียวกันแบบอ่านอย่างเดียวได้
 * ย้ายไป Cloudflare R2 ทีหลัง: คัดลอกโฟลเดอร์ขึ้นบักเก็ตตาม key เดิม แล้วตั้ง STORAGE_DRIVER=s3 บน Pi (ไม่ต้องแก้โค้ด)
 * [RULE] ไม่มีกุญแจ / กุญแจผิด = 401 ทุกเส้นทางไฟล์ (เทียบแบบเวลาคงที่) — key ต้องตรงรูปแบบ (กัน ../)
 */
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { access, constants, mkdir } from 'node:fs/promises';
import { checkKey, localStore } from './storage.js';

const sameKey = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const reply = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > max) { reject(Object.assign(new Error('ไฟล์ใหญ่เกินกำหนด'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** ตัวจัดการคำขอ (แยกออกมาให้ทดสอบได้โดยไม่ต้องเปิดพอร์ต) */
export function fileHandler({ apiKey = process.env.FILE_STORAGE_KEY, maxBytes = (Number(process.env.FILE_MAX_MB) || 200) * 1048576 } = {}) {
  if (!apiKey || apiKey.length < 16) throw new Error('ตั้ง FILE_STORAGE_KEY (อย่างน้อย 16 ตัวอักษร) ก่อนเปิดบริการไฟล์');
  if (!process.env.LOCAL_UPLOAD_DIR) throw new Error('ตั้ง LOCAL_UPLOAD_DIR ก่อนเปิดบริการไฟล์');
  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      if (req.method === 'GET' && url.pathname === '/health') {
        await mkdir(process.env.LOCAL_UPLOAD_DIR, { recursive: true });
        await access(process.env.LOCAL_UPLOAD_DIR, constants.W_OK);
        return reply(res, 200, { ok: true });
      }
      if (!url.pathname.startsWith('/v1/blobs/')) return reply(res, 404, { error: 'not found' });
      // [RULE] ตรวจกุญแจก่อนแตะดิสก์ทุกครั้ง
      if (!sameKey(req.headers['x-internal-api-key'] || '', apiKey)) return reply(res, 401, { error: 'unauthorized' });
      let key;
      try { key = checkKey(decodeURIComponent(url.pathname.slice('/v1/blobs/'.length))); } catch { return reply(res, 400, { error: 'bad key' }); }
      if (req.method === 'PUT') {
        await localStore.put(key, await readBody(req, maxBytes));
        return reply(res, 201, { ok: true, key });
      }
      if (req.method === 'GET') {
        const buf = await localStore.get(key).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
        if (!buf) return reply(res, 404, { error: 'not found' });
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length });
        return res.end(buf);
      }
      if (req.method === 'DELETE') { await localStore.del(key); res.writeHead(204); return res.end(); }
      return reply(res, 405, { error: 'method not allowed' });
    } catch (e) {
      if (!e.status) console.error('[file-server]', e);
      if (!res.headersSent) reply(res, e.status || 500, { error: e.status ? e.message : 'storage error' });
    }
  };
}

// รันเป็นโปรแกรม: node server/file-server.js
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('file-server.js')) {
  const port = Number(process.env.PORT) || 9100;
  createServer(fileHandler()).listen(port, '0.0.0.0', () => console.log(`[file-server] listening on :${port} → ${process.env.LOCAL_UPLOAD_DIR}`));
}
