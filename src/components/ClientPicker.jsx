/**
 * @file src/components/ClientPicker.jsx
 * @description ช่องเลือกลูกค้า / บริษัทผู้สั่งผลิต: ค้นหาจากระบบ (เติมชื่อ+โลโก้ให้) หรือพิมพ์ชื่อบริษัทเอง + โลโก้ เว็บไซต์ ประวัติย่อ
 * @access Private (ร้าน / SUPER_ADMIN)
 * @dependencies src/lib/api.js, src/components/ClientCard.jsx (ClientLogo)
 *               API: searchUrl = /api/seller/works/clients หรือ /api/admin/clients/search
 *
 * <ClientPicker value onChange searchUrl />   value = { company_name, shop_code, user_id, logo_url, industry_tag, website_url, bio, permission }
 * [RULE] ต้องติ๊กยืนยันว่าได้รับอนุญาตจากลูกค้าก่อน (เซิร์ฟเวอร์ตรวจซ้ำ)
 */
import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api.js';
import { ClientLogo } from './ClientCard.jsx';

export const NO_CLIENT = { company_name: '', shop_code: null, user_id: null, logo_url: '', industry_tag: '', website_url: '', bio: '', permission: false };
/** ข้อมูลจากเซิร์ฟเวอร์ (client_draft) → ค่าในฟอร์ม · ต้องติ๊กยืนยันใหม่ทุกครั้งที่แก้ */
export const toForm = d => (d ? { company_name: d.name || '', shop_code: d.shop_code, user_id: d.shop_code ? null : d.user_id, logo_url: d.logo_url || '',
  industry_tag: d.industry || '', website_url: d.website || '', bio: d.bio || '', permission: false } : NO_CLIENT);

export default function ClientPicker({ value: v, onChange, searchUrl }) {
  const id = useId();
  const [hits, setHits] = useState([]);
  const linked = !!(v.shop_code || v.user_id), q = v.company_name.trim();
  const set = patch => onChange({ ...v, ...patch });

  // [PROCESS] พิมพ์ชื่อ ≥ 2 ตัว → หน่วง 300 ms → ค้นหาในระบบ (ผลเก่าที่มาช้าถูกทิ้ง)
  useEffect(() => {
    setHits([]);
    if (linked || q.length < 2) return undefined;
    let live = true;
    const t = setTimeout(() => api(`${searchUrl}?q=${encodeURIComponent(q)}`).then(r => live && setHits(r)).catch(() => {}), 300);
    return () => { live = false; clearTimeout(t); };
  }, [q, linked, searchUrl]);

  return (
    <div className="cp">
      {linked ? (
        <div className="cp-picked">
          <ClientLogo client={{ logo_url: v.logo_url }} size={32} /><b>{v.company_name}</b>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ shop_code: null, user_id: null, company_name: '', logo_url: '' })}>เปลี่ยน</button>
        </div>
      ) : (
        <div className="field cp-search"><label htmlFor={`${id}n`}>ชื่อลูกค้า / บริษัท</label>
          <input id={`${id}n`} className="input" maxLength={120} autoComplete="off" placeholder="พิมพ์ค้นหาในระบบ หรือใส่ชื่อบริษัทเอง" value={v.company_name} onChange={e => set({ company_name: e.target.value })} />
          {hits.length > 0 && (
            <ul className="cp-list" aria-label="ลูกค้าในระบบที่ชื่อตรงกัน">
              {hits.map(h => (
                <li key={h.shop_code || h.user_id}><button type="button" onClick={() => set({ company_name: h.name, shop_code: h.shop_code, user_id: h.user_id || null, logo_url: h.logo_url || '' })}>
                  <ClientLogo client={h} size={28} />{h.name}<small>{h.shop_code ? <span className="mono">{h.shop_code}</span> : 'ผู้ใช้'}</small></button></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="cp-grid">
        {!linked && <div className="field"><label htmlFor={`${id}l`}>ลิงก์โลโก้ (https)</label><input id={`${id}l`} className="input" maxLength={400} placeholder="https://" value={v.logo_url} onChange={e => set({ logo_url: e.target.value })} /></div>}
        <div className="field"><label htmlFor={`${id}w`}>เว็บไซต์ (https)</label><input id={`${id}w`} className="input" maxLength={400} placeholder="https://" value={v.website_url} onChange={e => set({ website_url: e.target.value })} /></div>
        <div className="field"><label htmlFor={`${id}i`}>ประเภทธุรกิจ</label><input id={`${id}i`} className="input" maxLength={40} list={`${id}il`} placeholder="เช่น Robotics" value={v.industry_tag} onChange={e => set({ industry_tag: e.target.value })} />
          <datalist id={`${id}il`}>{['องค์กร / บริษัท', 'Smart Home', 'Robotics', 'ยานยนต์', 'การแพทย์', 'การศึกษา'].map(x => <option key={x} value={x} />)}</datalist></div>
      </div>
      <div className="field"><label htmlFor={`${id}b`}>แนะนำลูกค้าสั้น ๆ</label><input id={`${id}b`} className="input" maxLength={300} value={v.bio} onChange={e => set({ bio: e.target.value })} /></div>
      <label className="works-chk"><input type="checkbox" checked={v.permission} onChange={e => set({ permission: e.target.checked })} /><span>ได้รับอนุญาตจากลูกค้าให้แสดงชื่อและโลโก้แล้ว</span></label>
    </div>
  );
}
