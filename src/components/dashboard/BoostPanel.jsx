/**
 * @file src/components/dashboard/BoostPanel.jsx
 * @description การ์ด "ดันการมองเห็นร้านค้า (Boost & Reach)" ในแท็บโปรโมชั่น: เครดิตคงเหลือ, สวิตช์เปิด/ปิด Boost,
 *              ซื้อแพ็กเครดิตด้วย QR พร้อมเพย์ และประวัติการได้/ใช้เครดิต — ใช้ได้ทุกแพ็กเกจ (รวม Free)
 * @access Private (Shop Owner — ร้านของตัวเองเท่านั้น)
 * @dependencies GET/PATCH /api/seller/boost, POST /api/seller/boost/topup (server/boost.js), src/lib/api.js, src/lib/toast.jsx
 *
 * [PROCESS] ซื้อแพ็ก → ได้รายการชำระ → onPay เปิดหน้าต่าง QR ของหน้าหลังบ้าน → จ่ายแล้วหน้าหลังบ้านโหลดใหม่ → การ์ดนี้โหลดเครดิตใหม่ (refreshKey)
 */
import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { thDate } from './dash-shared.jsx';

const TYPE_LBL = { SUBSCRIPTION_GRANT: 'ได้จากแพ็กเกจ', TOPUP_PURCHASE: 'ซื้อเพิ่ม', CLICK_SPEND: 'ลูกค้ากดเลือกร้าน' };
const SRC_LBL = { quote: 'หน้าประเมินราคา', explore: 'หน้าสำรวจผลงาน' };
const n = v => Number(v).toLocaleString('th-TH');

export default function BoostPanel({ onPay, refreshKey }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState('');
  const load = () => api('/api/seller/boost').then(setD).catch(e => toast(e.message));
  useEffect(() => { load(); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async () => {
    setBusy('toggle');
    try { const r = await api('/api/seller/boost', { method: 'PATCH', body: { active: !d.active } }); setD(r); toast(r.active ? 'เปิด Boost แล้ว ร้านได้คะแนนแนะนำเพิ่ม +7' : 'ปิด Boost แล้ว'); }
    catch (e) { toast(e.message); } finally { setBusy(''); }
  };
  const buy = async pack => {
    setBusy(pack);
    try { onPay((await api('/api/seller/boost/topup', { body: { pack } })).payment); } catch (e) { toast(e.message); } finally { setBusy(''); }
  };

  if (!d) return <div className="card panel boost"><p className="muted">กำลังโหลดเครดิต Boost…</p></div>;
  const low = d.credits < d.cost_per_click;
  return (
    <section className="card panel boost" aria-labelledby="boostT">
      <div className="boost-head">
        <div>
          <h2 id="boostT">ดันการมองเห็นร้านค้า (Boost &amp; Reach)</h2>
          <p className="muted">เปิด Boost แล้วร้านได้คะแนนแนะนำ +7 ในหน้าประเมินราคา และขึ้นแถบร้านแนะนำหน้าสำรวจผลงาน
            หัก {d.cost_per_click} เครดิตเมื่อลูกค้ากดเลือกร้าน (ลูกค้าคนเดิมหักได้ 1 ครั้งต่อวัน)</p>
        </div>
        <div className="boost-bal"><span className="l">เครดิตคงเหลือ</span><b className="mono">{n(d.credits)}</b>
          <span className="l">ลูกค้ากดเลือก 30 วันล่าสุด <span className="mono">{n(d.clicks_30d)}</span> ครั้ง</span></div>
      </div>

      <label className={`boost-switch${low && !d.active ? ' is-off' : ''}`}>
        <input type="checkbox" role="switch" checked={d.active} disabled={busy === 'toggle' || (low && !d.active)} onChange={toggle} />
        <span>{d.active ? 'Boost เปิดอยู่' : low ? 'เครดิตไม่พอ ซื้อเครดิตก่อนเปิด Boost' : 'Boost ปิดอยู่'}</span>
      </label>

      <div className="boost-packs">
        {d.packs.map(p => (
          <button key={p.key} type="button" className="boost-pack" disabled={!!busy} onClick={() => buy(p.key)}>
            <b className="mono">{n(p.credits)}</b><span>เครดิต</span><em className="mono">{fmtTHB(p.thb)}</em>
          </button>
        ))}
      </div>
      <p className="muted boost-note">จ่ายผ่าน QR พร้อมเพย์ เครดิตเข้าทันทีที่สลิปผ่าน • แพ็กเกจ Starter ได้ {n(d.plan_grant.starter)} เครดิต / Pro Studio ได้ {n(d.plan_grant.pro_studio)} เครดิต ทุกครั้งที่ต่ออายุ</p>

      {d.history.length > 0 && (
        <details className="boost-hist"><summary>ประวัติเครดิต</summary>
          <table className="tbl"><tbody>{d.history.map((h, i) => (
            <tr key={i}><td>{thDate(h.created_at)}</td><td>{TYPE_LBL[h.type]}{h.type === 'CLICK_SPEND' && SRC_LBL[h.source] ? ` (${SRC_LBL[h.source]})` : ''}</td>
              <td className={`mono ${h.credits_delta < 0 ? 'neg' : 'pos'}`}>{h.credits_delta > 0 ? '+' : ''}{n(h.credits_delta)}</td>
              <td className="mono">{h.amount_thb ? fmtTHB(h.amount_thb) : ''}</td></tr>
          ))}</tbody></table>
        </details>
      )}
    </section>
  );
}
