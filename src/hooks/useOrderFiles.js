/**
 * @file src/hooks/useOrderFiles.js
 * @description ไฟล์ 3 มิติต้นฉบับจากหน้า /quote (เก็บใน IndexedDB) → อัปโหลดแนบคำสั่งซื้อให้ร้านหลังสร้างคำสั่งซื้อ
 * @access Private (User — ต้องล็อกอิน, เจ้าของคำสั่งซื้อ)
 * @dependencies src/lib/files.js
 *               API: /api/orders
 *
 * [RULE] ร้านดาวน์โหลดไฟล์ต้นฉบับได้หลังลูกค้าชำระเงินแล้วเท่านั้น (เซิร์ฟเวอร์ตรวจ) — ไม่มีลิงก์สาธารณะ
 * [PROCESS] อัปโหลดครบทุกไฟล์แล้วจึงลบสำเนาในเครื่อง ถ้ามีไฟล์ล้มเหลวเก็บไว้ให้กด "ลองอีกครั้ง"
 */
import { useEffect, useState } from 'react';
import { FileStore } from '../lib/files.js';

/** @returns {{files:File[], up:object|null, upBusy:boolean, uploadFiles:(code:string, list?:File[]) => Promise<object>}} */
export function useOrderFiles() {
  const [files, setFiles] = useState([]);
  useEffect(() => { FileStore.getOrder().then(setFiles).catch(() => {}); }, []);
  const [up, setUp] = useState(null);   // { done, total, failed: [ชื่อไฟล์] }
  const [upBusy, setUpBusy] = useState(false);
  const uploadFiles = async (code, list = files) => {
    setUpBusy(true);
    const failed = [];
    for (const f of list) {
      const ext = f.name.split('.').pop().toLowerCase();
      try {
        const r = await fetch(`/api/orders/${code}/files?name=${encodeURIComponent(f.name)}&format=${ext}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || 'อัปโหลดไม่สำเร็จ');
      } catch (err) { failed.push(`${f.name}: ${err.message}`); }
    }
    const r = { done: list.length - failed.length, total: list.length, failed };
    if (list === files) setUp(r);
    setUpBusy(false);
    if (!failed.length && list === files) FileStore.clearOrder().catch(() => {});
    return r;
  };
  return { files, up, upBusy, uploadFiles };
}
