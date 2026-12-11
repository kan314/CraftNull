/**
 * @file src/components/onboarding/OnboardingModal.jsx
 * @description หน้าต้อนรับสมาชิกใหม่ 2 ขั้น: ความสนใจ → ที่อยู่จัดส่งหลัก (ใช้ซ้ำเป็นหน้าต่าง "ปรับความชอบ")
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies GET/POST /api/user/onboarding, src/components/AddressFields.jsx, src/components/onboarding/InterestGrid.jsx
 */
import { useEffect, useRef, useState } from 'react';
import { Modal } from '../Chrome.jsx';
import AddressFields, { addressComplete, addressOf } from '../AddressFields.jsx';
import InterestGrid from './InterestGrid.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { personalChanged } from '../../lib/personal.js';
import './onboarding.css';

/**
 * @param {boolean} props.edit true = เปิดจากปุ่ม "ปรับความชอบ" (ปิดได้เฉย ๆ ไม่มีปุ่มข้าม)
 * @param {() => void} props.onClose
 */
export default function OnboardingModal({ edit, onClose }) {
  const { user, login } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [cats, setCats] = useState([]);
  const [addr, setAddr] = useState(() => addressOf(null));
  const [who, setWho] = useState({ name: user?.name || '', phone: '' });
  const [hasAddr, setHasAddr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const title = useRef(null);

  // [PROCESS] เติมค่าที่บัญชีมีอยู่แล้ว (ชื่อ เบอร์ ที่อยู่ ความชอบเดิม)
  useEffect(() => {
    let live = true;
    api('/api/user/onboarding').then(d => {
      if (!live) return;
      setWho({ name: d.name, phone: d.phone });
      setCats(c => (c.length ? c : d.preferred_categories));
      if (d.address) { setAddr(addressOf(d.address)); setHasAddr(true); }
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => { title.current?.focus(); }, [step]);

  const send = async (body, done) => {
    setBusy(true); setErr('');
    try {
      const d = await api('/api/user/onboarding', { body });
      login(d.user); personalChanged();
      if (done) toast(done);
      onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  // [RULE] ข้าม = ไม่ถามอีก แต่ความสนใจที่เลือกไว้แล้วยังบันทึกให้
  const skip = () => send({ skip: true, ...(cats.length ? { preferred_categories: cats } : {}) });
  const next = () => (edit && hasAddr ? send({ preferred_categories: cats }, 'บันทึกความชอบแล้ว') : (setErr(''), setStep(2)));
  const submit = e => {
    e.preventDefault();
    const phone = who.phone.replace(/[\s-]/g, '');
    if (who.name.trim().length < 2) return setErr('กรอกชื่อ-นามสกุลผู้รับ');
    if (!/^0\d{8,9}$/.test(phone)) return setErr('กรอกเบอร์โทร 9–10 หลัก ขึ้นต้นด้วย 0');
    if (!addressComplete(addr)) return setErr('กรอกที่อยู่ให้ครบ: บ้านเลขที่ จังหวัด อำเภอ ตำบล และรหัสไปรษณีย์ 5 หลัก');
    send({ preferred_categories: cats, address: { ...addr, recipient_name: who.name, phone } }, 'บันทึกแล้ว จัดหน้าสำรวจผลงานให้คุณเรียบร้อย');
  };
  const bind = k => ({ value: who[k], onChange: e => setWho(w => ({ ...w, [k]: e.target.value })) });

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} className="modal ob" labelledBy="obTitle">
      <form className="ob-in" onSubmit={submit} noValidate>
        <header className="ob-head">
          <span className="ob-step">ขั้นที่ <b className="mono">{step}</b> จาก <b className="mono">2</b></span>
          {edit && step === 1 ? <button type="button" className="ob-skip" onClick={onClose} disabled={busy}>ปิด</button>
            : <button type="button" className="ob-skip" onClick={skip} disabled={busy}>{edit ? 'ข้ามที่อยู่' : 'ข้ามไปก่อน'}</button>}
        </header>
        <div className="ob-body">
          <h2 id="obTitle" ref={title} tabIndex={-1}>{step === 1 ? 'เลือกสิ่งที่คุณสนใจ' : 'ที่อยู่สำหรับจัดส่ง'}</h2>
          <p className="ob-sub">{step === 1 ? 'เลือกได้หลายข้อ เราจะจัดผลงานและสินค้าแนวนี้ขึ้นก่อนในหน้าสำรวจผลงาน' : 'ใช้หาร้านใกล้บ้าน คิดค่าส่ง และเติมให้อัตโนมัติตอนสั่งซื้อ'}</p>
          {step === 1 ? <InterestGrid value={cats} onChange={setCats} /> : (
            <div className="ob-form">
              <div className="field"><label htmlFor="ob-name">ชื่อ-นามสกุลผู้รับ</label><input id="ob-name" className="input" autoComplete="name" maxLength={80} {...bind('name')} /></div>
              <div className="field"><label htmlFor="ob-phone">เบอร์โทรศัพท์</label><input id="ob-phone" className="input mono" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="0812345678" {...bind('phone')} /></div>
              <AddressFields id="ob" value={addr} onChange={setAddr} />
            </div>
          )}
        </div>
        <footer className="ob-foot">
          <p className="ob-err" role="alert">{err}</p>
          {step === 2 && <button type="button" className="btn btn-secondary" onClick={() => { setErr(''); setStep(1); }} disabled={busy}>← ย้อนกลับ</button>}
          {step === 1
            ? <button key="next" type="button" className="btn btn-primary" disabled={!cats.length || busy} onClick={next}>{edit && hasAddr ? 'บันทึกความชอบ' : 'ถัดไป →'}</button>
            : <button key="save" type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกและเริ่มสำรวจ'}</button>}
        </footer>
      </form>
    </Modal>
  );
}
