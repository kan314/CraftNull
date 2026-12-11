/**
 * @file src/components/dashboard/DashSidebar.jsx
 * @description เมนูข้างของหลังบ้านร้าน: โลโก้ร้าน + แพ็กเกจ, เมนูแท็บ (ตัวเลขงานรอ), ย่อเมนู, สลับธีม, กระเป๋าค่าส่ง และลิงก์หน้าร้าน
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/components/Chrome.jsx, src/components/ShopBits.jsx, src/data/catalog.js, src/components/dashboard/dash-shared.jsx, src/lib/feature-flags.js
 */
import { Link } from 'react-router-dom';
import { Logo, ThemeToggle } from '../Chrome.jsx';
import { ShopLogo } from '../ShopBits.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { NAV, thDate } from './dash-shared.jsx';
import { ENABLE_ALLIANCE_HUB } from '../../lib/feature-flags.js';

export default function DashSidebar({ shop: SHOP, plan: PLAN, can, tab, go, mini, toggleMini, waiting, xPending }) {
  return (
    <aside className="side">
      <Logo theme="light" />
      <div className="me" title={mini ? `${SHOP.shop_name} (${PLAN.label})` : undefined}><ShopLogo shop={SHOP} size={40} />
        <div className="me-t"><strong>{SHOP.shop_name}</strong>
          <button type="button" className={`badge plan-b plan-${PLAN.plan}`} onClick={() => go('plan')}>{PLAN.label}</button>
          {PLAN.expires_at && <small className="exp">ถึง {thDate(PLAN.expires_at)}</small>}
        </div>
      </div>
      <nav aria-label="เมนูหลังบ้าน">
        {NAV.map(([key, label, icon]) => (
          <Link key={key} to={key === 'overview' ? '/dashboard' : '/dashboard?tab=' + key} aria-current={tab === key ? 'page' : undefined} data-tip={label}
            onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(key); }}>
            {icon}<span className="t">{label}</span>{key === 'queue' && waiting > 0 && <span className="n" aria-label={`${waiting} งานรอพิมพ์`}>{waiting}</span>}{key === 'works' && xPending > 0 && <span className="n" aria-label={`${xPending} คำขออนุญาตรอตอบ`}>{xPending}</span>}
          </Link>
        ))}
        {/* [FEATURE_FLAG] ยังไม่เปิด → ลิงก์จาง ๆ ไปหน้าแนะนำ · เปิดแล้ว NAV มีแท็บ collab ของจริงแทน */}
        {!ENABLE_ALLIANCE_HUB && (
          <Link className="soon" to="/alliance" data-tip="เครือข่ายส่งงานข้ามร้าน (เร็วๆ นี้)">
            <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="10" r="2.2" /><circle cx="15" cy="10" r="2.2" /><path d="M7.5 10h5" /></svg>
            <span className="t">เครือข่ายส่งงานข้ามร้าน <i>เร็วๆ นี้</i></span>
          </Link>
        )}
      </nav>
      <div className="bottom">
        <button type="button" className="mini-btn" onClick={toggleMini} aria-expanded={!mini} aria-label={mini ? 'ขยายเมนู' : 'ย่อเมนูเหลือไอคอน'} data-tip="ขยายเมนู">
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2" /><path d="M7.5 3.5v13" /><path d={mini ? 'm11 8 2 2-2 2' : 'm13 8-2 2 2 2'} /></svg>
          <span className="t">ย่อเมนู</span>
        </button>
        <span id="themeSlot"><ThemeToggle /></span>
        {can.ship_labels && <span className="full-only">กระเป๋าค่าส่ง <b className="mono" style={{ color: '#fff' }}>{fmtTHB(SHOP.wallet)}</b></span>}
        <Link className="full-only" to={`/shop/${SHOP.shop_code}`}>ดูหน้าร้านสาธารณะ</Link>
        {can.shop_link && <Link className="full-only" to={`/shop/${SHOP.shop_code}?wl=1`}>ลิงก์ร้านส่วนตัว (ไม่มีร้านคู่แข่ง)</Link>}
      </div>
    </aside>
  );
}
