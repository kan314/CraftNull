/**
 * @file src/pages/Alliance.jsx
 * @description หน้า /alliance เครือข่ายพันธมิตร (เร็วๆ นี้): เชื่อมแพลตฟอร์มฟรีแลนซ์ ร้านจ้างร้าน และฟอร์มผู้สนใจ
 * @access Public
 * @dependencies src/components/alliance/HandoffFlow.jsx, src/components/LeadForm.jsx, src/lib/partners.js, src/lib/api.js
 *               API: GET /api/alliance/partners, POST /api/alliance/interest
 *
 * [RULE] พันธมิตรมาจากฐานข้อมูลเท่านั้น ยังไม่มี = บอกตรง ๆ · พูดถึง Fastwork ได้แค่ว่าเป็นแผน ห้ามเขียนว่าร่วมมือกันแล้ว
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { NOTES_MAX, PARTNER_TYPES } from '../lib/partners.js';
import HandoffFlow from '../components/alliance/HandoffFlow.jsx';
import LeadForm from '../components/LeadForm.jsx';
import { SafeImg } from '../components/ShopBits.jsx';
import '../components/soon.css';

const STATUS = { COMING_SOON: 'เร็วๆ นี้', BETA: 'BETA', ACTIVE: 'ใช้งานได้แล้ว' };

function Partners() {
  const [list, setList] = useState(null), [err, setErr] = useState('');
  useEffect(() => { let on = true; api('/api/alliance/partners').then(d => on && setList(d.partners), e => on && setErr(e.message)); return () => { on = false; }; }, []);
  if (err) return <p className="sn-err" role="alert">{err}</p>;
  if (!list) return <p className="muted">กำลังโหลด…</p>;
  if (!list.length) return <div className="card sn-empty"><strong>ยังไม่มีพันธมิตรที่ประกาศ</strong><p>ร้านหรือแพลตฟอร์มของคุณเป็นรายแรกได้ กรอกฟอร์มด้านล่าง</p></div>;
  return (
    <ul className="sn-classes">{list.map(p => (
      <li key={p.id} className="card">
        {p.logo_url && <SafeImg className="sn-logo" src={p.logo_url} alt="" fallback={null} />}
        <strong>{p.website_url ? <a href={p.website_url} target="_blank" rel="noopener noreferrer">{p.name}</a> : p.name} <i className="beta-pill">{STATUS[p.integration_status]}</i></strong>
        <span>{PARTNER_TYPES[p.partner_type]}</span><p>{p.description_th}</p></li>))}</ul>
  );
}

function InterestForm() {
  const [f, setF] = useState({ org_name: '', partner_type: '', contact: '', notes: '' });
  const put = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  return (
    <LeadForm title="สนใจร่วมเครือข่าย" path="/api/alliance/interest" collect={() => f} submit="ส่งข้อมูลให้ทีมงาน" done="ทีมงานจะติดต่อกลับเมื่อเริ่มเปิดรับพันธมิตร">
      <div className="sn-two">
        <div className="field"><label htmlFor="al-name">ชื่อร้านหรือองค์กร</label><input id="al-name" className="input" required minLength={2} maxLength={120} value={f.org_name} onChange={put('org_name')} /></div>
        <div className="field"><label htmlFor="al-type">ประเภท</label>
          <select id="al-type" className="input" required value={f.partner_type} onChange={put('partner_type')}><option value="">เลือกประเภท</option>{Object.entries(PARTNER_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="al-contact">LINE ID หรืออีเมล</label><input id="al-contact" className="input" required maxLength={120} value={f.contact} onChange={put('contact')} /></div>
      <div className="field"><label htmlFor="al-notes">อยากร่วมงานแบบไหน (ไม่บังคับ)</label><textarea id="al-notes" className="input" rows={3} maxLength={NOTES_MAX} value={f.notes} onChange={put('notes')} /></div>
    </LeadForm>
  );
}

export default function Alliance() {
  return (
    <main className="wrap sn-page"><div className="sn">
      <div><h1 className="sn-h1">เครือข่ายพันธมิตร <i className="beta-pill">เร็วๆ นี้</i></h1>
        <p className="sn-lede">เรากำลังสร้างระบบให้นักออกแบบ ร้านพิมพ์ 3D ร้าน CNC และสตูดิโอสแกน ทำงานชิ้นเดียวกันต่อกันได้</p></div>
      <section><h2 className="sn-h2">รับไฟล์จากแพลตฟอร์มฟรีแลนซ์</h2>
        <p className="sn-lede">เป้าหมายคือให้ไฟล์ที่จ้างออกแบบจากที่อื่น เช่น Fastwork ส่งเข้ามาตรวจ คิดราคา และสั่งพิมพ์บน CraftNull ได้ทันที ตอนนี้ใส่ลิงก์ Fastwork ในโปรไฟล์ดีไซเนอร์ได้แล้ว</p></section>
      <section><h2 className="sn-h2">ร้านจ้างร้าน</h2><HandoffFlow /></section>
      <section><h2 className="sn-h2">พันธมิตรตอนนี้</h2><Partners /></section>
      <InterestForm />
    </div></main>
  );
}
