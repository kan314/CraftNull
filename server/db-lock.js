/**
 * @file server/db-lock.js
 * @description กุญแจกันเปิดฐานข้อมูลในเครื่อง (PGlite) ซ้อนกัน 2 โปรแกรม
 * @access Internal (server/db.js)
 * @dependencies ไม่มี
 *
 * [RULE] PGlite เขียนไฟล์ตรง ๆ ไม่มีตัวกลางคุม เปิดซ้อนกัน = บันทึกทับกัน ฐานข้อมูลพัง (เกิดจริง 11 ธ.ค. 2569)
 * [PROCESS] จองชื่อ named pipe ตามที่อยู่โฟลเดอร์ข้อมูล → Windows คืนชื่อให้เองเมื่อโปรแกรมปิดหรือค้างตาย ไม่มีไฟล์ล็อกค้าง
 *           ระบบอื่น (Pi / Docker) ใช้ PostgreSQL จริง ไม่ต้องล็อก
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import path from 'node:path';

/**
 * @param {string} dir โฟลเดอร์ฐานข้อมูล
 * @returns {Promise<() => void>} ฟังก์ชันคืนกุญแจ
 * @throws เมื่อมีโปรแกรมอื่นเปิดฐานข้อมูลนี้อยู่
 */
export function lockDataDir(dir) {
  if (process.platform !== 'win32') return Promise.resolve(() => {});
  const name = createHash('sha256').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 24);
  return new Promise((resolve, reject) => {
    const s = createServer(c => c.destroy());
    s.once('error', e => reject(e.code === 'EADDRINUSE'
      ? new Error(`มีโปรแกรมอื่นเปิดฐานข้อมูลนี้อยู่แล้ว (${dir}) ปิดตัวนั้นก่อน หรือใช้ PGLITE_DIR แยก`) : e));
    s.listen(`\\\\.\\pipe\\craftnull-db-${name}`, () => { s.unref(); resolve(() => s.close()); });
  });
}
