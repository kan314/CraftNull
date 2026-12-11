/**
 * @file src/components/Chrome.jsx
 * @description "กรอบ" ของทุกหน้า
 * @access Public
 * @dependencies src/lib/legal-config.js, src/lib/auth.jsx, src/lib/theme.jsx, src/components/Icons.jsx, src/components/SocialIcon.jsx, src/components/CartDrawer.jsx,
 *               src/lib/cart.js, src/data/contact.js
 *
 *   Nav       เมนูบน: โลโก้ เมนูหลัก (LINKS) ปุ่มตะกร้า (CartDrawer.jsx) และปุ่มเข้าสู่ระบบ / เมนูบัญชี (UserMenu)
 *   UserMenu  เมนูเมื่อกดชื่อผู้ใช้: ตั้งค่าโปรไฟล์ / คำสั่งซื้อของฉัน / หลังบ้านร้าน (หรือเปิดร้าน) / ออกจากระบบ
 *   Footer    ส่วนท้ายเว็บ: ช่องทางติดต่อ ลิงก์นโยบาย
 *   Modal     กล่องป๊อปอัปมาตรฐาน (ใช้แท็ก <dialog> ของเบราว์เซอร์ กด Esc ปิดได้)
 *   Logo, ThemeToggle  โลโก้ และปุ่มสลับธีม
 */

import { LEGAL_DOCS, legalHref } from '../lib/legal-config.js';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { initials, useAuth } from '../lib/auth.jsx';
import { useTheme } from '../lib/theme.jsx';
import { BurgerIcon, ThemeIcon } from './Icons.jsx';
import CraftNullLogo from './CraftNullLogo.jsx';
import { SafeImg } from './ShopBits.jsx';
import SocialIcon from './SocialIcon.jsx';
import { CartButton } from './CartDrawer.jsx';
import { badgeCount, openCartSmart, useCart } from '../lib/cart.js';
import { openOnboarding } from '../lib/personal.js';   // เมนู "ความสนใจและที่อยู่จัดส่ง"
import { CHANNELS, HOURS } from '../data/contact.js';
import { ENABLE_DESIGNER_BETA } from '../lib/feature-flags.js';

export function Logo({ className = 'logo', theme }) {
  return <Link className={className} to="/" aria-label="CraftNull หน้าแรก"><CraftNullLogo theme={theme} /></Link>;
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const on = theme === 'cyber';
  return (
    <button className="theme-btn" type="button" onClick={toggle} aria-pressed={on} title={on ? 'กลับเป็นธีมสว่าง' : 'เปลี่ยนเป็นธีม Cyberpunk'}>
      <ThemeIcon /><span>{on ? 'ธีมสว่าง' : 'Cyber'}</span>
    </button>
  );
}

// [RULE] เมนูหลักมีแต่เรื่องของลูกค้า — เครือข่ายพันธมิตร (/alliance) เข้าจากหน้าสำหรับร้านพิมพ์และหลังบ้านร้าน
const LINKS = [['/explore', 'สำรวจผลงาน'], ['/quote', 'ประเมินราคา'], ...(ENABLE_DESIGNER_BETA ? [['/designers', 'ดีไซเนอร์', 'BETA']] : []), ['/sell', 'สำหรับร้านพิมพ์'], ['/orders', 'คำสั่งซื้อ']];

/* signed-in chip in the nav: avatar + first name, opens a small account menu */
function UserMenu({ user }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const cart = useCart(), n = badgeCount(cart);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = e => { if (!box.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') { setOpen(false); box.current.querySelector('button').focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const out = async () => { setOpen(false); await logout(); navigate('/'); };   // รอเซิร์ฟเวอร์ฉีกบัตรผ่านก่อน แล้วค่อยกลับหน้าแรก
  return (
    <div className="user-menu" ref={box}>
      {/* ปุ่มวงกลม Avatar 36px + ลูกศรจิ๋วมุมขวาล่าง (ชื่อเต็มอยู่หัวเมนู) */}
      <button className="user-btn" type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`เมนูบัญชี ${user.name}`} title={user.name} onClick={() => setOpen(o => !o)}>
        <span className="avatar" aria-hidden="true"><SafeImg src={user.avatar} fallback={initials(user.name)} /></span>
        <span className="user-caret" aria-hidden="true"><svg viewBox="0 0 12 12" width="8" height="8"><path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
      </button>
      {open && (
        <div className="user-pop" role="menu">
          <div className="user-head"><strong>{user.name}</strong><span>{user.contact}</span></div>
          <Link role="menuitem" to="/profile">ตั้งค่าโปรไฟล์</Link>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); openOnboarding(); }}>ความสนใจและที่อยู่จัดส่ง</button>
          <Link role="menuitem" to="/orders">คำสั่งซื้อของฉัน</Link>
          <button role="menuitem" type="button" className="user-sub" onClick={() => { setOpen(false); openCartSmart(cart); }}>
            <span>ตะกร้า &amp; รายการที่บันทึกไว้</span>{n > 0 && <span className="user-count mono">{n > 99 ? '99+' : n}</span>}
          </button>
          {/* ผู้ขาย (มีร้านแล้ว) เห็นทางลัดไปหลังบ้านร้าน / ผู้ซื้อเห็นปุ่มชวนเปิดร้าน */}
          <Link role="menuitem" to="/dashboard">{user.shop_code ? 'หลังบ้านร้านของฉัน' : 'เปิดร้านรับพิมพ์'}</Link>
          <Link role="menuitem" to="/quote">อัปโหลดไฟล์ 3D</Link>
          {user.role === 'SUPER_ADMIN' && <Link role="menuitem" to="/admin/database">คอนโซลผู้ดูแลระบบ</Link>}
          <button role="menuitem" type="button" className="user-out" onClick={out}>ออกจากระบบ</button>
        </div>
      )}
    </div>
  );
}

export function Nav() {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [onDark, setOnDark] = useState(false);
  const ref = useRef(null);

  // nav colour follows the section under it (sections marked data-dark)
  useEffect(() => {
    const tone = () => {
      const y = 72; // just under the 64px nav
      setOnDark([...document.querySelectorAll('[data-dark]')].some(s => { const r = s.getBoundingClientRect(); return r.top <= y && r.bottom > y; }));
    };
    tone();
    const t = setTimeout(tone, 50);
    addEventListener('scroll', tone, { passive: true });
    return () => { clearTimeout(t); removeEventListener('scroll', tone); };
  }, [pathname]);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className={`nav${onDark ? ' on-dark' : ''}`} ref={ref}>
      <div className="wrap nav-in">
        <Logo />
        <nav className={`nav-links${open ? ' open' : ''}`} aria-label="เมนูหลัก">
          {LINKS.map(([to, label, tag]) => to.includes('#')
            ? <Link key={to} to={to}>{label}</Link>
            : <NavLink key={to} to={to}>{label}{tag && <i className="beta-pill">{tag}</i>}</NavLink>)}
        </nav>
        <div className="nav-cta">
          <CartButton />
          {user ? <UserMenu user={user} /> : (
            <Link className="btn btn-primary btn-sm" to={pathname === '/login' ? '/login' : '/login?next=' + encodeURIComponent(pathname + search)}>เข้าสู่ระบบ</Link>
          )}
        </div>
        <button className="nav-burger" aria-label="เปิดเมนู" aria-expanded={open} onClick={() => setOpen(o => !o)}><BurgerIcon /></button>
      </div>
    </header>
  );
}

export function Footer() {
  const line = CHANNELS.find(c => c.id === 'line'), mail = CHANNELS.find(c => c.id === 'email');
  const social = CHANNELS.filter(c => c.id !== 'email');
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <Logo />
            <p>เครือข่ายร้านรับพิมพ์ 3D ทั่วไทย ร้านได้รายได้เต็มจำนวน ลูกค้าได้เงินคุ้มครองจนรับของ</p>
            <address>
              <strong>ติดต่อทีมงาน</strong>
              <a href={line.href} target="_blank" rel="noopener noreferrer">LINE {line.handle}</a>
              <a href={mail.href}>{mail.handle}</a>
              <span>{HOURS}</span>
            </address>
          </div>
          <div><h4>ลูกค้า</h4><ul><li><Link to="/quote">ประเมินราคา</Link></li><li><Link to="/explore">คลังผลงาน</Link></li><li><Link to="/orders">ติดตามคำสั่งซื้อ</Link></li></ul></div>
          <div><h4>ร้านรับพิมพ์</h4><ul><li><Link to="/sell">เปิดร้านกับเรา</Link></li><li><Link to="/sell#plans">แพ็กเกจและราคา</Link></li><li><Link to="/dashboard">หลังบ้านร้านค้า</Link></li></ul></div>
          <div><h4>ช่วยเหลือ / กฎหมาย</h4><ul>{LEGAL_DOCS.map(d => <li key={d.slug}><Link to={legalHref(d.slug)}>{d.label}</Link></li>)}</ul></div>
          <div><h4>ติดตามเรา</h4><ul className="footer-social">{social.map(c => (
            <li key={c.id}><a href={c.href} target="_blank" rel="noopener noreferrer" style={{ '--c': c.color }}><SocialIcon id={c.id} mono size={18} />{c.name.replace(' Official', '')}</a></li>
          ))}</ul></div>
        </div>
        <div className="footer-base"><span>© 2569 CraftNull ต้นแบบหน้าจอ ข้อมูลร้านและราคาเป็นตัวอย่าง</span><ThemeToggle /></div>
      </div>
    </footer>
  );
}

/* <dialog> driven by an `open` prop; clicking the backdrop or pressing Esc calls onClose */
export function Modal({ open, onClose, className = 'modal', children, labelledBy }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={className} aria-labelledby={labelledBy} onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      {children}
    </dialog>
  );
}
// ส่วนกรอบหลักของหน้าเว็บ ได้แก่ แถบโลโก้ เมนูหลัก ส่วนท้ายหน้า Modal และตัวสลับธีม
