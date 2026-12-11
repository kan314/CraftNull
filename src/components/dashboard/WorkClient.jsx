/**
 * @file src/components/dashboard/WorkClient.jsx
 * @description แถบลูกค้า / บริษัทผู้สั่งผลิตใต้ผลงานแต่ละชิ้นในแดชบอร์ดร้าน: ดูสถานะตรวจ เพิ่ม แก้ เอาออก
 * @access Private (Shop Owner)
 * @dependencies src/lib/api.js, src/lib/toast.jsx, src/components/ClientPicker.jsx — API: PUT/DELETE /api/seller/works/:id/client
 *
 * [RULE] บันทึกทุกครั้ง = ส่งให้ผู้ดูแลตรวจใหม่ ระหว่างรอไม่โชว์หน้าเว็บ (server/clients.js)
 */
import { useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import ClientPicker, { NO_CLIENT, toForm } from '../ClientPicker.jsx';
import { ClientLogo } from '../ClientCard.jsx';

export { NO_CLIENT };
export const clientBody = v => ({ ...v, company_name: v.company_name.trim() });
export const CLIENT_STATUS = { PENDING: ['', 'รอผู้ดูแลตรวจ (ยังไม่โชว์)'], VERIFIED: ['badge-ok', 'ตรวจแล้ว โชว์อยู่'], REJECTED: ['', 'ไม่ผ่านการตรวจ'] };

export default function WorkClient({ work, onSaved }) {
  const toast = useToast();
  const c = work.client_draft;
  const [form, setForm] = useState(null), [busy, setBusy] = useState(false);
  const url = `/api/seller/works/${work.showcase_id}/client`;
  const run = async (opts, msg) => {
    setBusy(true);
    try { onSaved(await api(url, opts)); setForm(null); toast(msg); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const [cls, label] = CLIENT_STATUS[c?.status] || [];
  return (
    <div className="wc">
      <div className="wc-row">
        {c ? <><ClientLogo client={c} size={28} /><span>ผลิตให้: <b>{c.name}</b></span><span className={`badge ${cls}`}>{label}</span></>
          : <span className="muted">ยังไม่ระบุลูกค้า / บริษัทผู้สั่งผลิต</span>}
        {!form && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm(toForm(c))}>{c ? 'แก้ข้อมูลลูกค้า' : '+ ระบุลูกค้า'}</button>}
        {c && !form && <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run({ method: 'DELETE', body: {} }, 'เอาข้อมูลลูกค้าออกแล้ว')}>เอาออก</button>}
      </div>
      {form && <>
        <ClientPicker value={form} onChange={setForm} searchUrl="/api/seller/works/clients" />
        <div className="wc-row" style={{ justifyContent: 'flex-start' }}>
          <button type="button" style={{ marginLeft: 0 }} className="btn btn-sm btn-primary" disabled={busy || !form.permission || form.company_name.trim().length < 2}
            onClick={() => run({ method: 'PUT', body: clientBody(form) }, 'ส่งให้ผู้ดูแลตรวจแล้ว')}>ส่งให้ผู้ดูแลตรวจ</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm(null)}>ยกเลิก</button>
        </div>
      </>}
    </div>
  );
}
