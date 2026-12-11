/**
 * @file src/components/orders/OrderCollab.jsx
 * @description ปุ่ม "อนุญาตให้แสดงงานของท่าน แลกกับโค้ดส่วนลด" + หน้าต่างเลือกชื่อที่จะแสดง + โค้ดส่วนลดพร้อมคัดลอก
 * @access Private (User — ลูกค้าเจ้าของคำสั่งซื้อ)
 * @dependencies src/lib/api.js, src/lib/auth.jsx, src/lib/toast.jsx, src/components/Chrome.jsx (Modal)
 *               API: POST /api/orders/:code/collab-consent (server/collab.js)
 *
 * <OrderCollab o onDone />  ใช้ใน OrderCard — o.collab = { can } ก่อนยินยอม / { name, code } หลังยินยอม
 * [RULE] "ให้ร้านอื่นรับพิมพ์แบบนี้" ลูกค้าติ๊กเองเท่านั้น (เริ่มต้นไม่ติ๊ก) — ร้านเปลี่ยนสิทธิ์นี้ไม่ได้
 * [RULE] ร้านเห็นแค่รูปงานจริง/วัสดุ/สี — ไฟล์ 3 มิติของลูกค้าไม่ถูกเปิดเผย (Zero Raw File Access)
 */
import { useId, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { Modal } from '../Chrome.jsx';

const REWARD = 30;   // ตรงกับ COLLAB_REWARD_THB ใน server/collab.js

const GiftIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M5 12v9h14v-9M12 8S10.5 3 8 4.2 9.5 8 12 8zM12 8s1.5-5 4-3.8S14.5 8 12 8z" />
  </svg>
);

function CodeChip({ code }) {
  const toast = useToast();
  const copy = () => navigator.clipboard?.writeText(code).then(() => toast(`คัดลอกโค้ด ${code} แล้ว`), () => toast('คัดลอกไม่สำเร็จ เลือกข้อความแล้วคัดลอกเอง'));
  return (
    <span className="o-collab-code">
      <span className="mono" aria-label={`โค้ดส่วนลด ${code}`}>{code}</span>
      <button type="button" className="btn btn-sm btn-secondary" onClick={copy}>คัดลอก</button>
    </span>
  );
}

export default function OrderCollab({ o, onDone }) {
  const { user } = useAuth();
  const toast = useToast();
  const hid = useId();
  const [open, setOpen] = useState(false), [credit, setCredit] = useState('name'), [busy, setBusy] = useState(false), [got, setGot] = useState(null);
  const [external, setExternal] = useState(false);
  if (o.collab?.code && !open) return (
    <p className="o-collab is-done"><GiftIcon />อนุญาตให้ร้านโชว์งานแล้ว (เครดิต: {o.collab.name}) · โค้ดส่วนลดร้านนี้ <CodeChip code={o.collab.code} /></p>
  );
  if (!o.collab?.can && !open) return null;
  const close = () => { setOpen(false); if (got) onDone?.(); };
  const send = async e => {
    e.preventDefault();
    setBusy(true);
    try { setGot(await api(`/api/orders/${encodeURIComponent(o.order_id)}/collab-consent`, { body: { credit, allow_external_shop_print: external } })); }
    catch (err) { toast(err.message); }
    finally { setBusy(false); }
  };
  const names = { name: user?.name || 'ชื่อโปรไฟล์', id: `User #${user?.id ?? ''}` };
  return (
    <>
      <button type="button" className="o-collab-btn" onClick={() => { setGot(null); setExternal(false); setOpen(true); }}>
        <GiftIcon />อนุญาตให้แสดงงานของท่าน แลกกับโค้ดส่วนลด
      </button>
      <Modal open={open} onClose={close} className="modal o-modal" labelledBy={hid}>
        {got ? (
          <div className="o-modal-in o-collab-form" role="status">
            <h2 id={hid}>ขอบคุณที่อนุญาต</h2>
            <p>โค้ดส่วนลด ฿{REWARD} ใช้กับคำสั่งซื้อครั้งหน้าที่ร้านนี้ได้ 1 ครั้ง ภายใน 90 วัน</p>
            <CodeChip code={got.code} />
            <p>ร้านจะแสดงงานพร้อมเครดิต “Collab กับ {got.name}” · {got.allow_external_shop_print ? 'ร้านอื่นในเครือข่ายรับพิมพ์แบบนี้ได้' : 'พิมพ์ได้เฉพาะร้านนี้'}</p>
            <button type="button" className="btn btn-primary" onClick={close}>เสร็จสิ้น</button>
          </div>
        ) : (
          <form className="o-modal-in o-collab-form" onSubmit={send}>
            <h2 id={hid}>ให้ร้านโชว์งานชิ้นนี้เป็นผลงาน</h2>
            <p>รับโค้ดส่วนลด ฿{REWARD} ของร้านนี้ทันที เลือกชื่อที่จะแสดงคู่กับผลงาน</p>
            <fieldset className="o-collab-pick">
              <legend>แสดงชื่อเป็น</legend>
              {['name', 'id'].map(k => (
                <label key={k} className={credit === k ? 'on' : ''}>
                  <input type="radio" name={`${hid}-c`} value={k} checked={credit === k} onChange={() => setCredit(k)} />
                  <span>{k === 'name' ? 'ชื่อโปรไฟล์' : 'รหัสผู้ใช้'}</span>
                  <b>Collab กับ {names[k]}</b>
                </label>
              ))}
            </fieldset>
            <label className="o-collab-ext">
              <input type="checkbox" checked={external} onChange={e => setExternal(e.target.checked)} />
              <span>อนุญาตให้ร้านอื่นในเครือข่ายรับพิมพ์แบบชิ้นนี้ได้ด้วย<small>ไม่ติ๊ก = พิมพ์ได้เฉพาะร้านนี้ · ร้านเปลี่ยนสิทธิ์นี้แทนท่านไม่ได้</small></span>
            </label>
            <p className="o-collab-note">เมื่อร้านกดรับ งานจะแสดงในหน้าร้านแบบไม่มีวันหมดอายุ (ร้านไม่กดรับใน 7 วัน คำขอจะปิดเอง โค้ดส่วนลดยังใช้ได้) ร้านใช้ได้แค่รูปถ่ายชิ้นงานจริง วัสดุ และสี ไฟล์ 3 มิติของท่านยังเป็นความลับ ไม่มีใครดาวน์โหลดได้ (Zero Raw File Access) · อนุญาตแล้วยกเลิกเองไม่ได้ ติดต่อทีมงานหากต้องการให้ลบ</p>
            <div className="o-collab-act">
              <button type="button" className="btn btn-secondary" onClick={close}>ไว้ทีหลัง</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'อนุญาตและรับโค้ด'}</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
