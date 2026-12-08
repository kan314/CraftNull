/**
 * @file server/storage.js
 * @description ที่เก็บไฟล์ของระบบ (Storage Adapter): ไฟล์ 3 มิติ .stl/.3mf/.obj/.step, เมชแสดงผล, รูป QC และรูปทุกชนิด
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้ ไม่มี Route ให้เรียกตรง)
 * @dependencies ไม่มี (ใช้แค่ node:crypto, node:fs)
 *
 * เลือกที่เก็บด้วย STORAGE_DRIVER ใน .env — เปลี่ยนที่เก็บได้โดยไม่ต้องแก้โค้ด:
 *   (ไม่ตั้ง) / "db"  เก็บในฐานข้อมูล (คอลัมน์ bytea) แบบเดิม — เครื่องนักพัฒนา / PGlite
 *   "local"           ดิสก์ของเครื่อง เช่น HDD 2TB บน Raspberry Pi 5  → LOCAL_UPLOAD_DIR
 *   "s3"              S3-compatible (Cloudflare R2 / AWS S3 / MinIO)    → S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY, S3_REGION
 *   "remote"          บริการไฟล์ภายในบนเครื่องอื่น (server/file-server.js บน PC ลำปาง ผ่าน Tailscale)
 *                     → FILE_STORAGE_URL (เช่น http://100.x.y.z:9100), FILE_STORAGE_KEY
 *                     ไฟล์ปลายทางเป็นไฟล์ธรรมดาบน HDD ตาม key เดียวกัน → บริการ AI บนเครื่องนั้นเปิดอ่านจากดิสก์ได้ตรง ๆ
 *
 * [PROCESS] เขียนไฟล์: putBlob() → ได้ { bytes, key }
 *           driver = db → bytes = ตัวไฟล์, key = null (ลงคอลัมน์ bytea เหมือนเดิม)
 *           driver อื่น → เขียนไฟล์ออกไปก่อน แล้วได้ key (เช่น qc/2026/12/<uuid>.jpg) เก็บในคอลัมน์ *_key, bytes = null
 * [PROCESS] อ่านไฟล์: readBlob(bytes, key) — แถวเก่าที่มี bytes ในฐานข้อมูลอ่านได้เสมอ ย้าย driver แล้วไฟล์เดิมไม่หาย
 * [RULE] key สร้างจากเซิร์ฟเวอร์เท่านั้น (prefix คงที่ + UUID) ไม่ใช้ชื่อไฟล์ของผู้ใช้ → เดาไฟล์คนอื่นไม่ได้ และกันชื่อไฟล์มีข้อมูลส่วนตัว
 * [RULE] ไม่มีลิงก์สาธารณะไปที่ดิสก์/บักเก็ต: ทุกไฟล์ออกทาง API ที่ตรวจสิทธิ์แล้วเท่านั้น (บักเก็ตตั้งเป็น private)
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const PREFIXES = new Set(['images', 'qc', 'orders', 'cart', 'works', 'meshes']);

/* ไดรเวอร์ที่ใช้อยู่ ('db' | 'local' | 's3' | 'remote') — อ่านจาก env ทุกครั้ง จึงสลับได้ด้วยการรีสตาร์ทอย่างเดียว */
export function storageDriver() {
  const d = String(process.env.STORAGE_DRIVER || 'db').trim().toLowerCase();
  if (!['db', 'local', 's3', 'remote'].includes(d)) throw new Error(`STORAGE_DRIVER ไม่รู้จัก: ${d} (ใช้ได้: local, s3, remote หรือเว้นว่าง)`);
  return d;
}

/* ตรวจ key ก่อนแตะดิสก์/บักเก็ตทุกครั้ง — [RULE] กันเส้นทางแปลก ๆ เช่น ../../etc/passwd */
const KEY_RE = /^[a-z]+\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/;
export function checkKey(key) {
  if (typeof key !== 'string' || !KEY_RE.test(key) || !PREFIXES.has(key.split('/')[0])) throw new Error('storage key ไม่ถูกต้อง');
  return key;
}
export function newKey(prefix, ext) {
  if (!PREFIXES.has(prefix)) throw new Error(`storage prefix ไม่รู้จัก: ${prefix}`);
  const d = new Date();
  return `${prefix}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${String(ext || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin'}`;
}

/* ---------- ดิสก์ในเครื่อง (Pi 5) ---------- */
function localRoot() {
  const dir = process.env.LOCAL_UPLOAD_DIR;
  if (!dir) throw new Error('STORAGE_DRIVER=local ต้องตั้ง LOCAL_UPLOAD_DIR');
  return path.resolve(dir);
}
const localPath = key => path.join(localRoot(), ...checkKey(key).split('/'));
const local = {
  async put(key, buf) {
    const file = localPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    // [PROCESS] เขียนลงไฟล์ชั่วคราวก่อนแล้วค่อยเปลี่ยนชื่อ — ไฟฟ้าดับกลางทางจะไม่เหลือไฟล์ครึ่ง ๆ ที่ชื่อจริง
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, buf);
    await rename(tmp, file);
  },
  get: key => readFile(localPath(key)),
  del: key => unlink(localPath(key)).catch(e => { if (e.code !== 'ENOENT') throw e; }),
};

/* ---------- S3-compatible (Cloudflare R2 / AWS S3) — ลงลายเซ็น AWS Signature V4 เอง ไม่ต้องลง SDK ---------- */
const sha256hex = b => createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => createHmac('sha256', k).update(s).digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/**
 * สร้าง header Authorization แบบ SigV4 (แยกออกมาเพื่อทดสอบกับตัวอย่างในเอกสาร AWS ได้)
 * @param {{method:string, host:string, path:string, query?:string, headers:object, payloadHash:string, region:string, accessKey:string, secretKey:string, amzDate:string}} o
 */
export function signV4(o) {
  const date = o.amzDate.slice(0, 8), scope = `${date}/${o.region}/s3/aws4_request`;
  const hs = Object.entries({ ...o.headers, host: o.host }).map(([k, v]) => [k.toLowerCase(), String(v).trim()]).sort(([a], [b]) => (a < b ? -1 : 1));
  const signed = hs.map(([k]) => k).join(';');
  const canonical = [o.method, o.path, o.query || '', hs.map(([k, v]) => `${k}:${v}\n`).join(''), signed, o.payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', o.amzDate, scope, sha256hex(canonical)].join('\n');
  const kSign = ['aws4_request'].reduce((k, s) => hmac(k, s), hmac(hmac(hmac('AWS4' + o.secretKey, date), o.region), 's3'));
  const sig = createHmac('sha256', kSign).update(toSign).digest('hex');
  return `AWS4-HMAC-SHA256 Credential=${o.accessKey}/${scope}, SignedHeaders=${signed}, Signature=${sig}`;
}

function s3conf() {
  const { S3_ENDPOINT: endpoint, S3_BUCKET: bucket, S3_ACCESS_KEY: accessKey, S3_SECRET_KEY: secretKey } = process.env;
  if (!endpoint || !bucket || !accessKey || !secretKey) throw new Error('STORAGE_DRIVER=s3 ต้องตั้ง S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY');
  // R2 ใช้ region "auto" / AWS ใส่ region จริง เช่น ap-southeast-1
  return { url: new URL(endpoint), bucket, accessKey, secretKey, region: process.env.S3_REGION || 'auto' };
}
async function s3(method, key, body) {
  const c = s3conf();
  // path-style: https://<endpoint>/<bucket>/<key> — ใช้ได้ทั้ง R2, AWS และ MinIO
  const p = `${c.url.pathname.replace(/\/$/, '')}/${enc(c.bucket)}/${checkKey(key).split('/').map(enc).join('/')}`;
  const payloadHash = sha256hex(body || '');
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const headers = { 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  if (body) headers['content-type'] = 'application/octet-stream';
  headers.authorization = signV4({ method, host: c.url.host, path: p, headers, payloadHash, region: c.region, accessKey: c.accessKey, secretKey: c.secretKey, amzDate });
  const r = await fetch(`${c.url.protocol}//${c.url.host}${p}`, { method, headers, body, signal: AbortSignal.timeout(60_000) });
  if (method === 'DELETE' && (r.ok || r.status === 404)) return null;
  if (!r.ok) throw new Error(`S3 ${method} ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
  return method === 'GET' ? Buffer.from(await r.arrayBuffer()) : null;
}
const s3drv = { put: (key, buf) => s3('PUT', key, buf), get: key => s3('GET', key), del: key => s3('DELETE', key) };

/* ---------- บริการไฟล์ภายใน (PC ลำปาง) — server/file-server.js ---------- */
export class StorageDownError extends Error {
  constructor(message) { super(message); this.serviceDown = true; }   // api.js ตอบ 503 "อัปเดตชั่วคราว" แทน 500
}
async function remote(method, key, body) {
  const base = process.env.FILE_STORAGE_URL, apiKey = process.env.FILE_STORAGE_KEY;
  if (!base || !apiKey) throw new Error('STORAGE_DRIVER=remote ต้องตั้ง FILE_STORAGE_URL และ FILE_STORAGE_KEY');
  let r;
  try {
    r = await fetch(`${base.replace(/\/+$/, '')}/v1/blobs/${checkKey(key)}`, {
      method, body, headers: { 'X-Internal-API-Key': apiKey, ...(body ? { 'Content-Type': 'application/octet-stream' } : {}) },
      signal: AbortSignal.timeout(method === 'PUT' ? 120_000 : 30_000),
    });
  } catch (e) { throw new StorageDownError(`ติดต่อบริการไฟล์ไม่ได้ (${e.name})`); }
  if (method === 'DELETE' && (r.ok || r.status === 404)) return null;
  if (r.status === 404) throw new Error('ไม่พบไฟล์');
  if (!r.ok) throw (r.status >= 500 ? new StorageDownError(`บริการไฟล์ตอบ HTTP ${r.status}`) : new Error(`บริการไฟล์ตอบ HTTP ${r.status}`));
  return method === 'GET' ? Buffer.from(await r.arrayBuffer()) : null;
}
const remoteDrv = { put: (key, buf) => remote('PUT', key, buf), get: key => remote('GET', key), del: key => remote('DELETE', key) };

/** ไดรเวอร์ดิสก์ในเครื่อง (ให้ server/file-server.js ใช้ร่วม — เขียนไฟล์แบบเดียวกันทุกที่) */
export const localStore = local;
const drivers = { local, s3: s3drv, remote: remoteDrv };
/* ไดรเวอร์ของ key ที่มีอยู่: อ่านจาก driver ปัจจุบัน (ย้ายที่เก็บ = ย้ายไฟล์ตาม key เดิมไปด้วย) */
const drv = () => { const d = storageDriver(); if (d === 'db') throw new Error('แถวนี้เก็บไฟล์ไว้นอกฐานข้อมูล แต่ STORAGE_DRIVER ไม่ได้ตั้ง (local / s3 / remote)'); return drivers[d]; };

/**
 * เก็บไฟล์ 1 ชิ้น
 * @param {'images'|'qc'|'orders'|'cart'|'works'|'meshes'} prefix หมวดของไฟล์
 * @param {Buffer} buf ตัวไฟล์
 * @param {string} [extOrMime] นามสกุล (stl) หรือชนิดรูป (image/png)
 * @returns {Promise<{bytes: Buffer|null, key: string|null}>} ใส่ลงคอลัมน์ bytea / *_key ตามลำดับ
 */
export async function putBlob(prefix, buf, extOrMime) {
  if (storageDriver() === 'db') return { bytes: buf, key: null };
  const key = newKey(prefix, EXT[extOrMime] || extOrMime);
  await drv().put(key, buf);
  return { bytes: null, key };
}

/** อ่านไฟล์: มี bytes ในฐานข้อมูล → ใช้เลย / ไม่มี → โหลดจากที่เก็บตาม key */
export async function readBlob(bytes, key) {
  if (bytes) return Buffer.from(bytes);
  if (!key) throw new Error('ไม่พบไฟล์');
  return drv().get(key);
}

/** ลบไฟล์นอกฐานข้อมูล (ไม่มี key = ไม่ต้องทำอะไร) — เรียกหลัง COMMIT เท่านั้น เผื่อ transaction ย้อนกลับ */
export async function deleteBlob(key) {
  if (!key) return;
  try { await drv().del(key); } catch (e) { console.error('[storage] ลบไม่สำเร็จ', key, e.message); }
}
