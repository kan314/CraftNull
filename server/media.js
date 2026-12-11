/**
 * @file server/media.js
 * @description คลังไฟล์บนดิสก์ (STORAGE_ROOT_DIR) แยกโฟลเดอร์ public / private + เส้นทาง GET /api/media/...
 * @access Public เฉพาะโฟลเดอร์ public/* — โฟลเดอร์ private/* ไม่มีทางออกผ่าน route นี้ (ตอบ 404 เสมอ)
 * @dependencies node:fs, node:path, node:crypto
 *
 * โครงโฟลเดอร์ (STORAGE_ROOT_DIR ว่าง = ./storage):
 *   public/avatars    รูปโปรไฟล์ร้าน      → URL /api/media/public/avatars/2026/12/<uuid>.webp
 *   public/portfolio  รูปผลงานร้าน
 *   private/models    ไฟล์ 3D ของลูกค้า   → ได้แค่ key ไว้เก็บใน DB ส่งไฟล์ผ่าน route ที่ตรวจสิทธิ์แล้วเท่านั้น
 * [RULE] ฐานข้อมูลเก็บแค่ URL/key แบบ relative ไม่เก็บตัวไฟล์
 * [RULE] ชื่อไฟล์สร้างจากเซิร์ฟเวอร์ (UUID) ไม่ใช้ชื่อไฟล์ของผู้ใช้
 */
import { createReadStream } from 'node:fs';
import { mkdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export const MEDIA_FOLDERS = ['public/avatars', 'public/portfolio', 'private/models', 'private/briefs', 'private/leads'];

/* ชนิดไฟล์ที่ยอมให้เก็บ/ส่ง — [RULE] ไม่รับ svg/html ในโฟลเดอร์ public กันสคริปต์แฝง */
const PUBLIC_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MODEL_EXTS = new Set(['stl', '3mf', 'step', 'stp', 'obj', 'zip']);
const LEAD_EXTS = new Set(['dxf', 'step', 'stp']);   // private/leads: แบบงานที่ผู้สนใจ CNC แนบมา (server/cnc.js)
const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/* โฟลเดอร์ราก — อ่าน env ทุกครั้ง เปลี่ยนแล้วรีสตาร์ทอย่างเดียว */
export function mediaRoot() {
  return path.resolve(process.env.STORAGE_ROOT_DIR || './storage');
}

/* ส่วนของ path หลัง /api/media/ ที่ยอมรับ: public/<folder>/YYYY/MM/<uuid>.<ext> */
const PATH_RE = /^(public|private)\/(avatars|portfolio|models|briefs|leads)\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/;

/* แปลง key → path บนดิสก์ พร้อมเช็กซ้ำว่ายังอยู่ใต้ root — [RULE] กัน ../ หลุดออกนอกคลัง */
function diskPath(key) {
  if (typeof key !== 'string' || !PATH_RE.test(key) || !MEDIA_FOLDERS.includes(key.split('/').slice(0, 2).join('/'))) return null;
  const root = mediaRoot();
  const full = path.resolve(root, ...key.split('/'));
  return full.startsWith(root + path.sep) ? full : null;
}

/**
 * [PROCESS] เขียนไฟล์ลงคลัง → คืน { key, url }
 *   public  → url = /api/media/<key> (เก็บ url นี้ใน DB ได้เลย)
 *   private → url = null (เก็บ key ใน DB แล้วส่งไฟล์ผ่าน route ที่ตรวจสิทธิ์)
 */
export async function putMedia(folder, buf, extOrMime) {
  if (!MEDIA_FOLDERS.includes(folder)) throw new Error(`โฟลเดอร์ไม่รู้จัก: ${folder}`);
  const ext = String(MIME_EXT[extOrMime] || extOrMime || '').toLowerCase().replace(/^\./, '');
  const isPublic = folder.startsWith('public/');
  // [RULE] public และ private/briefs (รูปอ้างอิงบรีฟลูกค้า) รับแค่รูป / private/models รับแค่ไฟล์โมเดล
  if (isPublic || folder === 'private/briefs' ? !PUBLIC_TYPES[ext] : !(folder === 'private/leads' ? LEAD_EXTS : MODEL_EXTS).has(ext)) throw new Error(`ชนิดไฟล์ .${ext} ใช้กับ ${folder} ไม่ได้`);
  const d = new Date();
  const key = `${folder}/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${randomUUID()}.${ext}`;
  const full = diskPath(key);
  await mkdir(path.dirname(full), { recursive: true });
  // เขียนไฟล์ชั่วคราวแล้วค่อย rename → ไม่มีใครอ่านเจอไฟล์ครึ่ง ๆ
  await writeFile(full + '.part', buf);
  await rename(full + '.part', full);
  return { key, url: isPublic ? `/api/media/${key}` : null };
}

/* path บนดิสก์ของไฟล์ private — ให้ route ที่ตรวจสิทธิ์แล้วเรียกใช้ (เช่น ดาวน์โหลดไฟล์ 3D ของออเดอร์) */
export function privateMediaPath(key) {
  return String(key || '').startsWith('private/') ? diskPath(key) : null;
}

/* URL ใน DB → key (null ถ้าไม่ใช่ไฟล์ในคลังนี้ เช่น /api/images/12 หรือรูป Google) */
export function mediaKeyOf(url) {
  const s = String(url || '').split('?')[0];
  if (!s.startsWith('/api/media/')) return null;
  const key = s.slice('/api/media/'.length);
  return diskPath(key) ? key : null;
}

/* [PROCESS] ลบไฟล์ในคลัง — เรียกหลัง COMMIT เท่านั้น / key ว่างหรือผิดรูปแบบข้ามไป / ไฟล์หายไปแล้วไม่ถือว่าผิด */
export async function deleteMedia(keys) {
  for (const k of keys || []) {
    const f = k ? diskPath(k) : null;
    if (f) await unlink(f).catch(() => {});
  }
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: 'ไม่พบไฟล์' }));
}

/**
 * GET|HEAD /api/media/public/<folder>/YYYY/MM/<uuid>.<ext>
 * [RULE] private/* และ path ผิดรูปแบบ → 404 (ไม่บอกว่ามีไฟล์อยู่หรือเปล่า)
 * [PROCESS] stream ไฟล์ตรงจากดิสก์ + Cache-Control 1 วัน
 */
export async function handleMedia(req, res, parts) {
  if (parts[0] !== 'media') return false;
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return true;
  }
  const key = parts.slice(1).join('/');
  const full = key.startsWith('public/') ? diskPath(key) : null;
  const type = PUBLIC_TYPES[key.split('.').pop()];
  if (!full || !type) return notFound(res), true;
  let info;
  try { info = await stat(full); } catch { info = null; }
  if (!info?.isFile()) return notFound(res), true;
  const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  const headers = {
    'Content-Type': type,
    'Cache-Control': 'public, max-age=86400',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': info.size });
  if (req.method === 'HEAD') { res.end(); return true; }
  createReadStream(full).on('error', () => res.destroy()).pipe(res);
  return true;
}
