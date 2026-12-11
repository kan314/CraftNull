/**
 * @file server/media-backup.js
 * @description สำรอง / กู้คืน / เก็บกวาดไฟล์ในคลังไฟล์ (STORAGE_ROOT_DIR ของ server/media.js)
 * @access Internal (เรียกจาก server/backup.js ตอนสำรองฐานข้อมูล และ server/backup-cli.js)
 * @dependencies server/media.js, node:fs
 *
 * [PROCESS] สำรอง: คัดลอกไฟล์ใหม่ไปไว้ที่ BACKUP_DIR/media/<key เดิม> (แบบสะสม ไม่ zip ทั้งก้อนทุกครั้ง)
 *           ชื่อไฟล์เป็น UUID ไม่เคยถูกเขียนทับ → ไฟล์ที่มีอยู่แล้วในที่สำรองข้ามได้เลย สำรองรอบหลัง ๆ จึงเร็ว
 * [PROCESS] กู้คืน: คัดลอกไฟล์จาก BACKUP_DIR/media กลับเข้าคลัง เฉพาะไฟล์ที่ยังไม่มี (ไม่ทับไฟล์ปัจจุบัน)
 * [PROCESS] เก็บกวาด: ลบไฟล์ใน public/avatars, public/portfolio ที่ไม่มีแถวไหนในฐานข้อมูลอ้างถึงแล้ว
 *           (เช่น ลบร้าน / ลบผู้ใช้ด้วย SQL → แถวหายตาม CASCADE แต่ไฟล์บนดิสก์ยังอยู่)
 * [RULE] กวาดเฉพาะไฟล์ที่เก่ากว่า 1 ชั่วโมง — ไฟล์ที่เพิ่งเขียนอาจกำลังรอ COMMIT อยู่ (เขียนไฟล์ก่อนบันทึก DB)
 * [RULE] กวาดหลังสำรองเสมอ → ไฟล์ที่ถูกกวาดยังมีสำเนาใน BACKUP_DIR/media
 */
import { copyFile, mkdir, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_FOLDERS, mediaKeyOf, mediaRoot } from './media.js';

const KEY_RE = /^(public|private)\/(avatars|portfolio|models|briefs|leads)\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/;
const GRACE_MS = 60 * 60 * 1000;

/* ไล่ทุกไฟล์ใต้ dir → key แบบ a/b/c.ext (ข้ามไฟล์ .part ที่ยังเขียนไม่เสร็จ และชื่อที่ไม่ตรงรูปแบบ) */
async function listKeys(dir) {
  const out = [];
  const walk = async (d, rel) => {
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(d, e.name), r);
      else if (e.isFile() && KEY_RE.test(r) && MEDIA_FOLDERS.includes(r.split('/').slice(0, 2).join('/'))) out.push(r);
    }
  };
  await walk(dir, '');
  return out;
}

/* คัดลอกไฟล์ที่ยังไม่มี (หรือขนาดไม่ตรง) จาก from → to */
async function copyMissing(from, to) {
  let copied = 0;
  const keys = await listKeys(from);
  for (const k of keys) {
    const src = path.join(from, ...k.split('/')), dst = path.join(to, ...k.split('/'));
    const [a, b] = await Promise.all([stat(src), stat(dst).catch(() => null)]);
    if (b && b.size === a.size) continue;
    await mkdir(path.dirname(dst), { recursive: true });
    await copyFile(src, dst + '.part');
    await rename(dst + '.part', dst);
    copied++;
  }
  return { copied, total: keys.length };
}

/** [PROCESS] สำรองคลังไฟล์ → <backupDir>/media */
export function backupMedia(backupDir) {
  return copyMissing(mediaRoot(), path.join(backupDir, 'media'));
}

/** [PROCESS] กู้คืนคลังไฟล์จาก <backupDir>/media (ไม่ทับไฟล์ที่มีอยู่) */
export function restoreMedia(backupDir) {
  return copyMissing(path.join(backupDir, 'media'), mediaRoot());
}

/**
 * [PROCESS] ลบไฟล์สาธารณะที่ไม่มีแถวไหนอ้างถึง (shops.avatar_url, showcase_items.image_path)
 * @returns {Promise<string[]>} key ที่ลบ
 */
export async function pruneOrphanMedia(db, now = Date.now()) {
  const { rows } = await db.query(
    `SELECT avatar_url AS url FROM shops WHERE avatar_url LIKE '/api/media/%'
     UNION SELECT image_path FROM showcase_items WHERE image_path LIKE '/api/media/%'`);
  const used = new Set(rows.map(r => mediaKeyOf(r.url)).filter(Boolean));
  const root = mediaRoot(), gone = [];
  for (const k of await listKeys(root)) {
    // [RULE] private/models ยังไม่มีตารางอ้างถึง → ไม่แตะ
    if (!k.startsWith('public/') || used.has(k)) continue;
    const full = path.join(root, ...k.split('/'));
    const st = await stat(full).catch(() => null);
    if (!st || now - st.mtimeMs < GRACE_MS) continue;
    await unlink(full).catch(() => {});
    gone.push(k);
  }
  return gone;
}
