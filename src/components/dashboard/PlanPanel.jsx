/**
 * @file src/components/dashboard/PlanPanel.jsx
 * @description แท็บ "แพ็กเกจ" ของหลังบ้านร้าน: แพ็กเกจปัจจุบัน วันหมดอายุ รายการให้ซื้อ/ต่ออายุ ประวัติการจ่าย และหน้าต่างจ่ายเงินด้วย QR พร้อมเพย์
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/lib/api.js, src/components/PaymentQR.jsx, src/components/dashboard/dash-shared.jsx, src/data/catalog.js
 *               API: /api/seller/payments
 */
import { useEffect, useRef } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { api } from '../../lib/api.js';
import PaymentQR from '../PaymentQR.jsx';
import { thDate, thTime } from './dash-shared.jsx';
import { fmtTHB } from '../../data/catalog.js';

/* หน้าต่างจ่ายเงินด้วย QR พร้อมเพย์ (ซื้อแพ็กเกจ / เติมกระเป๋าค่าส่ง) */
export function PayDialog({ pay, onClose, onPaid }) {
  const ref = useRef(null);
  const toast = useToast();
  useEffect(() => { if (pay && !ref.current.open) ref.current.showModal(); }, [pay]);
  const done = async msg => { toast(msg); ref.current.close(); await onPaid(); };
  const simulate = async () => {
    try { await api(`/api/seller/payments/${pay.code}/simulate`, { body: {} }); done(`${pay.label} ชำระแล้ว (โหมดทดลอง)`); }
    catch (err) { toast(err.message); }
  };
  return (
    <dialog className="fl pay" ref={ref} onClose={onClose} aria-labelledby="payT">
      {pay && <div style={{ display: 'grid', gap: 14 }}>
        <div className="pay-h"><h2 id="payT" style={{ fontSize: 20 }}>{pay.label}</h2><button type="button" className="x" aria-label="ปิด" onClick={() => ref.current.close()}>×</button></div>
        <p className="muted" style={{ fontSize: 13.5 }}>รายการ <span className="mono">{pay.code}</span> สแกนจ่ายแล้วอัปโหลดสลิป ระบบเปิดสิทธิ์ให้ทันทีที่สลิปผ่าน</p>
        <PaymentQR code={pay.code} base={`/api/seller/payments/${pay.code}`} badge="ชำระค่าบริการร้าน"
          okText="ชำระแล้ว ระบบอัปเดตร้านของคุณแล้ว" onPaid={() => done(`${pay.label} ชำระแล้ว`)} onSimulate={simulate} />
      </div>}
    </dialog>
  );
}

/* แพ็กเกจ: ปัจจุบัน + รายการให้ซื้อ/ต่ออายุ */
export function PlanPanel({ plan, payments, buy, resume, cancel }) {
  const pending = payments.filter(p => p.status === 'pending');
  const paid = payments.filter(p => p.status === 'paid');
  const rank = { free: 0, starter: 1, pro_studio: 2 };
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="card panel plan-now">
        <div>
          <div className="l">แพ็กเกจที่ใช้อยู่</div>
          <div className="v">{plan.label}</div>
          <div className="s">
            {plan.plan === 'free' ? (plan.expired ? 'แพ็กเกจที่ซื้อไว้หมดอายุแล้ว ร้านกลับมาใช้ Free อัตโนมัติ' : 'ใช้ฟรี ไม่มีวันหมดอายุ')
              : plan.expires_at ? `ใช้ได้ถึง ${thDate(plan.expires_at)}` : 'ไม่มีวันหมดอายุ (ร้านตัวอย่าง)'}
          </div>
        </div>
        {pending.map(p => <div key={p.code} className="notice-acts">
          <button type="button" className="btn btn-secondary" onClick={() => cancel(p)}>ยกเลิก</button>
          <button type="button" className="btn btn-secondary" onClick={() => resume(p)}>จ่ายรายการค้าง: {p.label} {fmtTHB(p.amount)}</button>
        </div>)}
      </div>
      <div className="plans">
        {plan.catalog.map(c => {
          const cur = c.key === plan.plan;
          const lower = rank[c.key] < rank[plan.plan];
          return (
            <section key={c.key} className={`card plan-card${cur ? ' is-cur' : ''}`}>
              <h3>{c.label}{cur && <span className="badge badge-ok">ใช้อยู่</span>}</h3>
              <div className="price"><span className="mono">{fmtTHB(c.price)}</span>{c.price ? ' / 30 วัน' : ''}</div>
              <ul>{c.features.length ? c.features.map(f => <li key={f}>{f}</li>) : <li>รับงาน คิวงาน สต็อกเส้น (ตัดสต็อกเอง) และเครื่องพิมพ์หลายเครื่อง</li>}</ul>
              {c.price > 0 && (lower
                ? <p className="muted" style={{ fontSize: 13 }}>ซื้อได้หลัง {plan.label} หมดอายุ</p>
                : (cur && !plan.expires_at) ? null
                : <button type="button" className={`btn ${cur ? 'btn-secondary' : 'btn-primary'}`} onClick={() => buy(c.key)}>{cur ? `ต่ออายุ 30 วัน ${fmtTHB(c.price)}` : `อัปเกรด ${fmtTHB(c.price)}`}</button>)}
            </section>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 13 }}>ต่ออายุก่อนหมด วันใช้งานจะต่อจากวันหมดอายุเดิม ไม่เสียวันที่เหลือ เมื่อหมดอายุร้านจะกลับเป็น Free อัตโนมัติ ข้อมูลร้านไม่หาย</p>
      {!!paid.length && <section className="card tbl-wrap"><table className="q ledger">
        <thead><tr><th>วันที่ชำระ</th><th>รายการ</th><th>เลขที่</th><th>ยอด</th></tr></thead>
        <tbody>{paid.map(p => <tr key={p.code}><td>{thTime(p.paid_at)}</td><td>{p.label}</td><td className="mono">{p.code}</td><td className="mono">{fmtTHB(p.amount)}</td></tr>)}</tbody>
      </table></section>}
    </div>
  );
}
