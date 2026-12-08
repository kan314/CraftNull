/**
 * @file src/components/dashboard/ShopSettingsPanels.jsx
 * @description แท็บ "ตั้งค่าร้านและเอกสาร": ที่ตั้งร้าน + เปิด/ปิดรับงาน, วิธีจัดส่ง (ขนส่ง/นัดรับ) และข้อมูลออกเอกสาร/โดเมนของร้าน (Pro Studio)
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/toast.jsx, src/lib/shipping.js, src/lib/api.js, src/lib/shops.js, src/data/catalog.js,
 *               src/components/dashboard/dash-shared.jsx, src/components/ShopBits.jsx, src/components/Icons.jsx
 *               API: /api/seller/shop, /api/seller/settings
 */
import { useState } from 'react';
import { useToast } from '../../lib/toast.jsx';
import { PLAN_LABEL_TH, PLAN_SHIP_DISCOUNT } from '../../lib/shipping.js';
import { api } from '../../lib/api.js';
import { reloadShops } from '../../lib/shops.js';
import { locationText } from '../../data/catalog.js';
import { LOC_OPTS, Locked, PROVINCES } from './dash-shared.jsx';
import { ShopLogo } from '../ShopBits.jsx';
import { PinIcon } from '../Icons.jsx';

/* การจัดส่ง: ส่งผ่านขนส่ง (ค่าส่งตามโซน+น้ำหนัก ลดตามแพ็กเกจ) / นัดรับ (ค่าบริการ + จุดนัดรับที่ร้านกำหนด)
   PATCH /api/seller/shop { allow_courier_delivery, allow_dropoff_pickup, dropoff_fee_thb, dropoff_instructions } */
export function DeliveryPanel({ shop: SHOP, onSaved }) {
  const toast = useToast();
  const init = () => ({ courier: SHOP.allow_courier_delivery !== false, dropoff: !!SHOP.allow_dropoff_pickup,
    fee: String(SHOP.dropoff_fee_thb ?? 0), where: SHOP.dropoff_instructions || '' });
  const [f, setF] = useState(init);
  const [busy, setBusy] = useState(false);
  const base = init();
  const dirty = JSON.stringify(f) !== JSON.stringify(base);
  const rate = PLAN_SHIP_DISCOUNT[SHOP.saas_plan] || 0;
  const save = async e => {
    e.preventDefault();
    if (!f.courier && !f.dropoff) return toast('ต้องเปิดวิธีจัดส่งอย่างน้อย 1 วิธี');
    setBusy(true);
    try {
      onSaved(await api('/api/seller/shop', { method: 'PATCH', body: { allow_courier_delivery: f.courier, allow_dropoff_pickup: f.dropoff,
        dropoff_fee_thb: Number(f.fee) || 0, dropoff_instructions: f.where } }));
      toast('บันทึกการจัดส่งแล้ว ลูกค้าเห็นตัวเลือกใหม่ในหน้าประเมินราคาทันที'); reloadShops();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="card panel" onSubmit={save}><h2 style={{ fontSize: 18 }}>การจัดส่งสินค้า</h2>
      <div className="radio-list">
        <label><input type="checkbox" checked={f.courier} onChange={e => setF({ ...f, courier: e.target.checked })} /> <span>ส่งผ่านบริษัทขนส่ง
          <small>ระบบคิดค่าส่งตามโซน (ในจังหวัด / ภาคเดียวกัน / ข้ามภาค) และน้ำหนักพัสดุ{rate ? ` — ร้านแพ็กเกจ ${PLAN_LABEL_TH[SHOP.saas_plan]} ได้ส่วนลดค่าส่ง ${Math.round(rate * 100)}%` : ' — อัปเกรดแพ็กเกจเพื่อรับส่วนลดค่าส่ง 15–30%'}</small></span></label>
        <label><input type="checkbox" checked={f.dropoff} onChange={e => setF({ ...f, dropoff: e.target.checked })} /> <span>ให้ลูกค้านัดรับสินค้า (Drop-off)
          <small>ลูกค้ามารับเองตามจุดนัดรับ ค่าบริการตามที่ร้านตั้ง (0 = ฟรี)</small></span></label>
      </div>
      {f.dropoff && (
        <div className="addr-form">
          <label>ค่าบริการนัดรับ (บาท)<input className="input mono" type="number" min="0" max="5000" step="1" value={f.fee} onChange={e => setF({ ...f, fee: e.target.value })} /></label>
          <span />
          <label className="wide">จุดนัดรับ / วันเวลาที่นัดได้<textarea className="input" rows={2} maxLength={300} value={f.where} placeholder="เช่น หน้าร้าน ซ.อารีย์ 2 (ใกล้ BTS อารีย์) จันทร์–เสาร์ 10:00–19:00 แจ้งล่วงหน้า 1 ชม." onChange={e => setF({ ...f, where: e.target.value })} /></label>
        </div>
      )}
      <div style={{ marginTop: 12 }}><button className="btn btn-primary btn-sm" disabled={!dirty || busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกการจัดส่ง'}</button></div>
    </form>
  );
}

/* ที่ตั้งร้าน + เปิด/ปิดรับงาน */
export function LocationPanel({ shop: SHOP, onSaved }) {
  const toast = useToast();
  const t = locationText(SHOP);
  const [addr, setAddr] = useState({ province: SHOP.province || '', district: SHOP.district || '', full_address: SHOP.full_address || '' });
  const dirty = addr.province !== (SHOP.province || '') || addr.district !== (SHOP.district || '') || addr.full_address !== (SHOP.full_address || '');
  const save = async (patch, msg) => {
    try { onSaved(await api('/api/seller/shop', { method: 'PATCH', body: patch })); toast(msg); reloadShops(); }
    catch (err) { toast(err.message); }
  };
  return (
    <section className="card panel"><h2 style={{ fontSize: 18 }}>การเปิดเผยที่ตั้งร้าน</h2>
      <div className="radio-list">
        {LOC_OPTS.map(([v, label, sub]) => (
          <label key={v}><input type="radio" name="loc" value={v} checked={SHOP.location_visibility === v} onChange={() => save({ location_visibility: v }, 'บันทึกการเปิดเผยที่ตั้งแล้ว มีผลกับหน้าร้านทันที')} /> <span>{label}<small>{sub}</small></span></label>
        ))}
      </div>
      <div className="addr-form">
        <label>จังหวัด<select className="input" value={addr.province} onChange={e => setAddr(a => ({ ...a, province: e.target.value }))}>
          {[...new Set([addr.province, ...PROVINCES])].filter(Boolean).map(p => <option key={p}>{p}</option>)}</select></label>
        <label>เขต/อำเภอ<input className="input" value={addr.district} maxLength={60} placeholder="เช่น เขตพญาไท หรือ อ.เมืองเชียงใหม่" onChange={e => setAddr(a => ({ ...a, district: e.target.value }))} /></label>
        <label className="wide">ที่อยู่เต็ม (แสดงเฉพาะเมื่อเลือก "แสดงที่อยู่เต็ม")<input className="input" value={addr.full_address} maxLength={200} placeholder="เลขที่ ซอย ถนน แขวง/ตำบล" onChange={e => setAddr(a => ({ ...a, full_address: e.target.value }))} /></label>
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty} onClick={() => save(addr, 'บันทึกที่อยู่ร้านแล้ว หน้าร้านและแผนที่อัปเดตทันที')}>บันทึกที่อยู่</button>
      </div>
      <div className="pubprev"><span className="muted">ลูกค้าจะเห็น:</span> <ShopLogo shop={SHOP} size={22} /> <strong>{SHOP.shop_name}</strong> {t ? <><PinIcon /> {t}</> : <span className="muted">(ไม่มีข้อมูลที่ตั้ง)</span>}</div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, fontSize: 14 }}>
        <input type="checkbox" checked={SHOP.accepting} onChange={e => save({ accepting: e.target.checked }, e.target.checked ? 'เปิดรับงานแล้ว ลูกค้าเห็นราคาร้านคุณในหน้าประเมินราคา' : 'ปิดรับงานชั่วคราวแล้ว')} />
        เปิดรับงานใหม่ (ปิดไว้ = ลูกค้าสั่งร้านนี้ไม่ได้ชั่วคราว)
      </label>
    </section>
  );
}
/* ข้อมูลออกเอกสาร + โดเมนของร้าน (Pro Studio) */
export function DocsPanel({ shop, can, setData, go }) {
  const toast = useToast();
  const [f, setF] = useState({ legal_name: '', tax_id: '', address: '', vat_registered: false, custom_domain: '', ...shop.settings });
  const [busy, setBusy] = useState(false);
  const save = async (body, msg) => {
    setBusy(true);
    try { setData(await api('/api/seller/settings', { method: 'PATCH', body })); toast(msg); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return <>
    {can.documents ? (
      <form className="card panel" onSubmit={e => { e.preventDefault(); save({ legal_name: f.legal_name, tax_id: f.tax_id, address: f.address, vat_registered: f.vat_registered }, 'บันทึกข้อมูลออกเอกสารแล้ว'); }} style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ fontSize: 18 }}>ข้อมูลบนใบเสนอราคา / ใบกำกับภาษี</h2>
        <div className="field"><label htmlFor="lg">ชื่อผู้ประกอบการ / บริษัท</label><input className="input" id="lg" maxLength={120} value={f.legal_name} onChange={e => setF({ ...f, legal_name: e.target.value })} /></div>
        <div className="field"><label htmlFor="tx">เลขประจำตัวผู้เสียภาษี (13 หลัก)</label><input className="input mono" id="tx" inputMode="numeric" maxLength={17} value={f.tax_id} onChange={e => setF({ ...f, tax_id: e.target.value })} /></div>
        <div className="field"><label htmlFor="ad">ที่อยู่ออกเอกสาร</label><textarea className="input" id="ad" rows={3} maxLength={300} value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={!!f.vat_registered} onChange={e => setF({ ...f, vat_registered: e.target.checked })} /> จดทะเบียนภาษีมูลค่าเพิ่ม (แสดง VAT 7% ในเอกสาร)</label>
        <button className="btn btn-primary" disabled={busy} style={{ justifySelf: 'start' }}>บันทึกข้อมูลเอกสาร</button>
      </form>
    ) : <Locked feature="documents" go={go}>ออกใบเสนอราคา ใบวางบิล และใบกำกับภาษีจากออเดอร์ได้ในคลิกเดียว</Locked>}
    {can.custom_domain ? (
      <form className="card panel" onSubmit={e => { e.preventDefault(); save({ custom_domain: f.custom_domain }, 'บันทึกโดเมนแล้ว'); }} style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ fontSize: 18 }}>โดเมนของร้าน</h2>
        <div className="field"><label htmlFor="dm">โดเมน</label><input className="input mono" id="dm" placeholder="print.myshop.com" value={f.custom_domain} onChange={e => setF({ ...f, custom_domain: e.target.value })} /></div>
        <p className="muted" style={{ fontSize: 13 }}>ตั้งค่า DNS ของโดเมนเป็น CNAME ชี้ไปที่ shops.craftnull.com</p>
        <button className="btn btn-secondary" disabled={busy} style={{ justifySelf: 'start' }}>บันทึกโดเมน</button>
      </form>
    ) : <Locked feature="custom_domain" go={go}>ผูกโดเมนของร้านเอง ลูกค้าเห็นแบรนด์คุณแทน CraftNull</Locked>}
  </>;
}
