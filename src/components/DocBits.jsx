/**
 * @file src/components/DocBits.jsx
 * @description เอกสารทางบัญชีฝั่งลูกค้า (server/taxdocs.js)
 * @access Public
 * @dependencies src/lib/api.js, src/components/Chrome.jsx
 *               API: /api/quotations
 *
 * QuotationButton  ปุ่ม "ออกใบเสนอราคา (PDF)" ในกล่องสรุปราคา /quote
 *                  ร้านแพ็กเกจ Starter / Pro Studio = กดได้ → กรอกชื่อผู้ติดต่อ/บริษัท → ได้ QT-ปีเดือน-XXXX
 *                  ร้าน Free = ปุ่มสีเทา + คำอธิบาย
 * TaxDocOptions    "ต้องการใบเสร็จรับเงิน / ใบกำกับภาษี"
 *                  /quote: เลือกรูปแบบ (+ สลับไปร้านที่ออกใบกำกับภาษีได้) / /checkout: กรอกข้อมูลผู้เสียภาษีด้วย (details)
 */

import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api.js';
import { Modal } from './Chrome.jsx';
import './docbits.css';

export const DocIcon = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11.5 2.5H5.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5V7l-4.5-4.5Z" /><path d="M11.5 2.5V7H16M7 11h6M7 14h4" />
  </svg>
);

/* แยก VAT 7% ออกจากราคารวม (ราคาในระบบรวมภาษีแล้ว) — สูตรเดียวกับเอกสารฝั่งเซิร์ฟเวอร์ server/taxdocs.js
   ใช้เฉพาะร้านที่จด VAT จริง (shop.is_vat_registered: Verified Pro + จดภาษีมูลค่าเพิ่ม + เลขผู้เสียภาษีถูกต้อง) */
export const vatSplit = total => { const vat = Math.round(total * 7 / 107 * 100) / 100; return { vat, net: Math.round((total - vat) * 100) / 100 }; };
const baht = n => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function VatLines({ shop, total }) {
  if (!shop?.is_vat_registered || !total) return null;
  const { vat, net } = vatSplit(total);
  return <>
    <div className="bd-vat"><span>มูลค่าก่อนภาษี</span><span>{baht(net)}</span></div>
    <div><span>ภาษีมูลค่าเพิ่ม 7%</span><span>{baht(vat)}</span></div>
    <div className="bd-sum"><span>รวมทั้งสิ้น (รวม VAT แล้ว)</span><span>{baht(total)}</span></div>
  </>;
}

export const DownloadIcon = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 3v9.5M6 8.5l4 4 4-4M4 15.5h12" />
  </svg>
);

export const quoteAllowed = shop => ['starter', 'pro_studio'].includes(shop?.saas_plan);
const QUOTE_OFF = 'ร้านค้านี้ยังไม่เปิดใช้งานระบบออกใบเสนอราคาอัตโนมัติ';

/* เลขประจำตัวผู้เสียภาษี 13 หลัก (สูตรเดียวกับเซิร์ฟเวอร์) */
export function validTaxId(id) {
  if (!/^\d{13}$/.test(id)) return false;
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(id[i]) * (13 - i);
  return (11 - (s % 11)) % 10 === Number(id[12]);
}

/* ---------- ใบเสนอราคา ---------- */
export function QuotationButton({ shop, spec, total, disabled }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ contact: '', company: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);   // { quote_no, url }
  const allowed = quoteAllowed(shop);
  useEffect(() => { if (open) { setErr(''); setDone(null); } }, [open]);
  const tipId = useId();

  const send = async e => {
    e.preventDefault();
    if (f.contact.trim().length < 2) { setErr('กรอกชื่อผู้ติดต่อ'); return; }
    setBusy(true); setErr('');
    try { setDone(await api('/api/quotations', { body: { shop_code: shop.shop_code, contact_name: f.contact.trim(), company: f.company.trim(), spec, total } })); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="qd-row">
        <span className="qd-tipwrap">
          <button type="button" className="btn btn-secondary btn-sm qd-btn" disabled={!allowed || disabled} aria-describedby={!allowed ? tipId : undefined}
            onClick={() => setOpen(true)}><DocIcon />ออกใบเสนอราคา (PDF)</button>
          {!allowed && <span role="tooltip" id={tipId} className="qd-tip">{QUOTE_OFF}</span>}
        </span>
        <span className="qd-hint">{allowed ? 'ไว้ยื่นเบิกงบก่อนโอนเงิน' : 'ร้านนี้ยังไม่มีใบเสนอราคาอัตโนมัติ'}</span>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} className="modal qd-modal" labelledBy="qdTitle">
        {open && (done ? (
          <div className="qd">
            <h2 id="qdTitle">ใบเสนอราคาพร้อมแล้ว</h2>
            <p>เลขที่ <b className="mono">{done.quote_no}</b> ในนามร้าน <b>{shop.shop_name}</b> ยืนราคา 7 วัน</p>
            <a className="btn btn-primary" href={`${done.url}&print=1`} target="_blank" rel="noopener"><DocIcon />ดาวน์โหลด PDF</a>
            <p className="qd-small">ในหน้าต่างพิมพ์ เลือกปลายทาง "บันทึกเป็น PDF" (Save as PDF) — ลิงก์นี้เปิดดูซ้ำได้ เก็บไว้ได้เลย</p>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>ปิด</button>
          </div>
        ) : (
          <form className="qd" onSubmit={send} noValidate>
            <h2 id="qdTitle">ออกใบเสนอราคา</h2>
            <p className="qd-small">ใบเสนอราคาในนามร้าน {shop.shop_name} พร้อมสเปกงานและราคาสุทธิ {Number(total).toLocaleString('th-TH')} บาท</p>
            <div className="field"><label htmlFor="qdName">ชื่อผู้ติดต่อ</label><input id="qdName" className="input" autoComplete="name" value={f.contact} onChange={e => setF(v => ({ ...v, contact: e.target.value }))} autoFocus /></div>
            <div className="field"><label htmlFor="qdCo">ชื่อบริษัท / หน่วยงาน <span className="muted">(ไม่บังคับ)</span></label><input id="qdCo" className="input" autoComplete="organization" value={f.company} onChange={e => setF(v => ({ ...v, company: e.target.value }))} /></div>
            {err && <p className="qd-err" role="alert">{err}</p>}
            <div className="qd-act">
              <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>ยกเลิก</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? 'กำลังสร้าง…' : 'สร้างใบเสนอราคา'}</button>
            </div>
          </form>
        ))}
        <button type="button" className="modal-close" aria-label="ปิด" onClick={() => setOpen(false)}>×</button>
      </Modal>
    </>
  );
}

/* ---------- ใบเสร็จ / ใบกำกับภาษี ----------
   value = null (ไม่ขอ) | { type: 'RECEIPT'|'TAX_INVOICE', buyer_kind, name, branch, tax_id, address, email }
   errors = { name, tax_id, address, email } (ช่องที่ไม่ผ่าน ใช้ตอน details) */
export const EMPTY_TAX = { type: 'RECEIPT', buyer_kind: 'person', name: '', branch: '', tax_id: '', address: '', email: '' };
export function taxErrors(v) {
  if (!v) return {};
  const id = (v.tax_id || '').replace(/\D/g, '');
  return {
    name: v.name.trim().length < 2,
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim()),
    tax_id: (v.type === 'TAX_INVOICE' || id) ? !validTaxId(id) : false,
    address: v.type === 'TAX_INVOICE' && v.address.trim().length < 10,
  };
}

export function TaxDocOptions({ value, onChange, shop, details = false, onSwitch, switchNote, errors = {} }) {
  const on = !!value;
  const v = value || EMPTY_TAX;
  const vatOk = !!shop?.is_vat_registered;
  const set = patch => onChange({ ...v, ...patch });
  // ร้านไม่จด VAT แต่เลือกใบกำกับภาษีไว้ (เช่น เพิ่งเปลี่ยนร้าน) → กลับเป็นใบเสร็จ
  useEffect(() => { if (on && v.type === 'TAX_INVOICE' && !vatOk && shop && !shop.stub) set({ type: 'RECEIPT' }); }, [vatOk, shop?.shop_code]); // eslint-disable-line react-hooks/exhaustive-deps
  const field = (k, label, input, err) => (
    <div className={`field${errors[k] ? ' has-error' : ''}`}><label htmlFor={`td-${k}`}>{label}</label>{input}<span className="err">{err}</span></div>
  );

  return (
    <div className={`taxdoc${on ? ' is-on' : ''}${details ? ' is-full' : ''}`}>
      <label className="td-toggle">
        <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked ? { ...EMPTY_TAX, ...(value || {}) } : null)} />
        <span><b>ต้องการใบเสร็จรับเงิน / ใบกำกับภาษี</b><small>ออกให้อัตโนมัติหลังระบบตรวจสลิปผ่าน</small></span>
      </label>
      {on && <div className="td-body">
        <fieldset className="td-types">
          <legend className="sr-only">รูปแบบเอกสาร</legend>
          <label className={v.type === 'RECEIPT' ? 'on' : ''}>
            <input type="radio" name="tdType" checked={v.type === 'RECEIPT'} onChange={() => set({ type: 'RECEIPT' })} />
            <span><b>ใบยืนยันการรับชำระเงิน / ใบเสร็จรับเงิน</b><small>ออกในนาม CraftNull ในฐานะตัวแทนรับพักเงินกลาง • ได้ทุกร้าน</small></span>
          </label>
          <label className={`${v.type === 'TAX_INVOICE' ? 'on' : ''}${vatOk ? '' : ' off'}`}>
            <input type="radio" name="tdType" checked={v.type === 'TAX_INVOICE'} disabled={!vatOk} onChange={() => set({ type: 'TAX_INVOICE' })} />
            <span><b>ใบกำกับภาษีเต็มรูปแบบ (VAT 7%)</b><small>ออกในนามร้านผู้ผลิต • เฉพาะร้าน Verified Pro ที่จดภาษีมูลค่าเพิ่ม</small></span>
          </label>
        </fieldset>
        {!vatOk && shop && !shop.stub && (
          <p className="td-warn">ร้านนี้เป็นบุคคลธรรมดา ไม่สามารถออกใบกำกับภาษี 7% ได้
            {onSwitch ? <> <button type="button" className="td-link" onClick={onSwitch}>กดสลับเป็นร้านที่ออกใบกำกับภาษีได้</button></> : switchNote ? <> {switchNote}</> : null}</p>
        )}
        {details && <div className="td-form">
          <div className="td-kind" role="radiogroup" aria-label="ประเภทผู้เสียภาษี">
            {[['person', 'บุคคลธรรมดา'], ['company', 'นิติบุคคล / บริษัท']].map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={v.buyer_kind === k} onClick={() => set({ buyer_kind: k })}>{l}</button>
            ))}
          </div>
          {field('name', v.buyer_kind === 'company' ? 'ชื่อบริษัท' : 'ชื่อ-นามสกุล',
            <input id="td-name" className="input" autoComplete={v.buyer_kind === 'company' ? 'organization' : 'name'} value={v.name} onChange={e => set({ name: e.target.value })} />,
            v.buyer_kind === 'company' ? 'กรอกชื่อบริษัท' : 'กรอกชื่อ-นามสกุล')}
          {v.buyer_kind === 'company' && field('branch', 'สาขา',
            <input id="td-branch" className="input" placeholder="สำนักงานใหญ่ หรือ สาขาที่ 00001" value={v.branch} onChange={e => set({ branch: e.target.value })} />, '')}
          {field('tax_id', `เลขประจำตัวผู้เสียภาษี 13 หลัก${v.type === 'TAX_INVOICE' ? '' : ' (ไม่บังคับ)'}`,
            <input id="td-tax_id" className="input mono" inputMode="numeric" maxLength={17} placeholder="0105555000000" value={v.tax_id} onChange={e => set({ tax_id: e.target.value.replace(/[^\d-\s]/g, '') })} />,
            'เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง')}
          {field('address', `ที่อยู่ตามทะเบียนภาษี${v.type === 'TAX_INVOICE' ? '' : ' (ไม่บังคับ)'}`,
            <textarea id="td-address" className="input" rows={2} value={v.address} onChange={e => set({ address: e.target.value })} />, 'กรอกที่อยู่ให้ครบ')}
          {field('email', 'อีเมลสำหรับรับไฟล์เอกสาร',
            <input id="td-email" className="input" type="email" autoComplete="email" value={v.email} onChange={e => set({ email: e.target.value })} />, 'กรอกอีเมลให้ถูกต้อง')}
        </div>}
        <p className="td-info">ระบบจะบันทึกข้อมูลภาษีไว้กับคำสั่งซื้อนี้ เมื่อคุณโอนเงินและระบบตรวจสอบสลิปเรียบร้อยแล้ว ใบเสร็จรับเงิน / ใบกำกับภาษี (e-Tax / PDF) จะถูกสร้างและส่งเข้าอีเมล รวมถึงดาวน์โหลดได้ในหน้าคำสั่งซื้อของคุณทันที</p>
        {!details && <p className="td-next">กรอกข้อมูลผู้เสียภาษีในขั้นตอนถัดไป (หน้ายืนยันคำสั่งซื้อ)</p>}
      </div>}
    </div>
  );
}
