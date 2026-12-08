/**
 * @file server/blobs.js
 * @description ตัวช่วยบันทึก/ลบรูปในตาราง images ผ่านที่เก็บไฟล์ (server/storage.js) — ใช้ร่วมกันทุกจุดที่อัปโหลดรูป
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้)
 * @dependencies server/storage.js
 *               ตาราง: images
 *
 * [PROCESS] บันทึก: putBlob() เขียนไฟล์ก่อน → INSERT แถว images (bytes หรือ storage_key อย่างใดอย่างหนึ่ง)
 * [PROCESS] ลบ: ลบแถวใน transaction แล้วเก็บ key ไว้ → ลบไฟล์จริงด้วย deleteBlobs() "หลัง COMMIT" เท่านั้น
 *           (ถ้า transaction ย้อนกลับ ไฟล์ต้องยังอยู่ แถวเดิมจะได้ไม่ชี้ไปที่ไฟล์ที่หายแล้ว)
 */
import { deleteBlob, putBlob } from './storage.js';

/**
 * @param {{query: Function}} q db หรือ tx
 * @param {{mime:string, buf:Buffer, width?:number|null, height?:number|null, alt?:string, prefix?:'images'|'qc'}} o
 * @returns {Promise<number>} images.id
 */
export async function insertImage(q, { mime, buf, width = null, height = null, alt = '', prefix = 'images' }) {
  const { bytes, key } = await putBlob(prefix, buf, mime);
  const { rows: [img] } = await q.query(
    'INSERT INTO images (mime_type, bytes, storage_key, byte_size, width, height, alt) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [mime, bytes, key, buf.length, width, height, alt]);
  return img.id;
}

/** ลบแถวรูป แล้วคืน key ของไฟล์นอกฐานข้อมูล (ให้ส่งต่อ deleteBlobs หลัง COMMIT) */
export async function dropImages(q, ids) {
  const list = ids.filter(Boolean);
  if (!list.length) return [];
  const { rows } = await q.query('DELETE FROM images WHERE id = ANY($1::int[]) RETURNING storage_key', [list]);
  return rows.map(r => r.storage_key).filter(Boolean);
}

/** ลบไฟล์นอกฐานข้อมูลหลายชิ้น (ไม่มี key = ไม่ทำอะไร) */
export const deleteBlobs = keys => Promise.all((keys || []).filter(Boolean).map(deleteBlob));
