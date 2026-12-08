/**
 * @file src/hooks/useTransferRequests.js
 * @description คำขออนุญาตให้ร้านอื่นพิมพ์แบบของร้านต้นทาง (Single-Shop Lock) ของลูกค้าคนนี้ สำหรับผลงาน 1 ชิ้น
 * @access Authenticated User (ไม่ล็อกอิน = รายการว่าง)
 * @dependencies GET /api/transfer-requests?showcase_id=, POST /api/transfer-requests/:id/seen (ตาราง print_transfer_requests)
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

/**
 * [PROCESS] โหลดซ้ำทุก 30 วินาที → ร้านต้นทางตอบแล้ว (อนุมัติ/ปฏิเสธ) แจ้งเตือนลูกค้าครั้งเดียว แล้วทำเครื่องหมายว่าเห็นแล้ว
 * [RULE] ถามเฉพาะผลงานที่มีไฟล์ 3 มิติ และร้านยังไม่เปิดให้ร้านอื่นพิมพ์ (allow_external_print = false)
 * @param {{id:number}|null} user
 * @param {object|null} srcItem ผลงานต้นทาง
 * @param {(msg:string) => void} toast
 * @returns {[Array, Function]} [คำขอทั้งหมด, setXfers]
 */
export function useTransferRequests(user, srcItem, toast) {
  const [xfers, setXfers] = useState([]);
  useEffect(() => {
    if (!user || !srcItem?.has_model || srcItem.allow_external_print) { setXfers([]); return; }
    let alive = true;
    const load = () => api(`/api/transfer-requests?showcase_id=${srcItem.showcase_id}`).then(list => {
      if (!alive) return;
      setXfers(list);
      list.filter(r => r.status !== 'PENDING' && !r.seen).forEach(r => {
        toast(r.status === 'APPROVED' ? `ร้าน ${r.source.shop_name} อนุมัติแล้ว สั่งพิมพ์กับ ${r.target.shop_name} ได้เลย` : `ร้าน ${r.source.shop_name} ปฏิเสธคำขอให้ ${r.target.shop_name} พิมพ์แทน`);
        api(`/api/transfer-requests/${r.id}/seen`, { body: {} }).catch(() => {});
      });
    }).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [user?.id, srcItem]); // eslint-disable-line react-hooks/exhaustive-deps
  return [xfers, setXfers];
}
