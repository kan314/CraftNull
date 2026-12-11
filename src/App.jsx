/**
 * @file src/App.jsx
 * @description แผนที่ของเว็บ: ที่อยู่ไหน เปิดหน้าไหน
 * @access Public (แต่ละ Route ตรวจสิทธิ์เองในหน้า)
 * @dependencies src/components/Chrome.jsx, src/components/SponsorPreloader.jsx, src/components/CartDrawer.jsx, src/lib/lazy-page.jsx,
 *               src/lib/cart.js, src/lib/auth.jsx, src/lib/toast.jsx, src/data/catalog.js, src/pages/*.jsx
 *
 *   /            หน้าแรก (Home)           /explore    สำรวจผลงาน
 *   /shop/:code  หน้าร้าน                 /quote      ประเมินราคา 
 *   /shop/:code/p/:id  หน้ารายละเอียดสินค้า + ตัวปรับแต่ง 3D
 *   /checkout    ชำระเงิน                 /orders     คำสั่งซื้อของฉัน (ผู้ซื้อ)
 *   /login       เข้าสู่ระบบ              /sell       หน้าชวนร้านพิมพ์มาเปิดร้าน
 *   /dashboard   หลังบ้านร้าน (ผู้ขาย) — ไม่มีเมนูบน/ส่วนท้ายของเว็บ เพราะมีเมนูข้างของตัวเอง
 * ทุกหน้ายกเว้นหน้าแรกแยกไฟล์ โหลดเมื่อเปิด (src/lib/lazy-page.jsx)
 * หน้าสาธารณะใช้ Layout ร่วมกัน (เมนูบน + เนื้อหา + ส่วนท้าย)
 */
import { Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { Footer, Nav } from './components/Chrome.jsx';
import SponsorPreloader from './components/SponsorPreloader.jsx';
import CartDrawer from './components/CartDrawer.jsx';
import OnboardingGate from './components/onboarding/OnboardingGate.jsx';   // หน้าต้อนรับสมาชิกใหม่
import Home from './pages/Home.jsx';
import { shopBy } from './data/catalog.js';
import { onCartError, reloadCart, setCartUser } from './lib/cart.js';
import { useAuth } from './lib/auth.jsx';
import { useToast } from './lib/toast.jsx';
import { lazyPage, PageWait, prefetchLinks } from './lib/lazy-page.jsx';
import { ENABLE_DESIGNER_BETA } from './lib/feature-flags.js';

// [RULE] มากับไฟล์หลักแค่หน้าแรก หน้าอื่นแยกไฟล์ โหลดตอนเปิดหรือตอนชี้ลิงก์ — เพิ่มหน้าใหม่ให้ใช้ lazyPage
const Explore = lazyPage('explore', /^\/explore$/, () => import('./pages/Explore.jsx'));
const Product = lazyPage('product', /^\/shop\/[^/]+\/(p|products)\//, () => import('./pages/Product.jsx'));
const Shop = lazyPage('shop', /^\/shop\/[^/]+$/, () => import('./pages/Shop.jsx'));
const ShopsDirectory = lazyPage('shops', /^\/shops\//, () => import('./pages/ShopsDirectory.jsx'));
const Quote = lazyPage('quote', /^\/quote$/, () => import('./pages/Quote.jsx'));
const Checkout = lazyPage('checkout', /^\/checkout$/, () => import('./pages/Checkout.jsx'));
const MyOrders = lazyPage('orders', /^\/orders$/, () => import('./pages/MyOrders.jsx'));
const Login = lazyPage('login', /^\/login$/, () => import('./pages/Login.jsx'));
const ForgotPassword = lazyPage('forgot', /^\/forgot-password$/, () => import('./pages/ForgotPassword.jsx'));
const ResetPassword = lazyPage('reset', /^\/reset-password$/, () => import('./pages/ResetPassword.jsx'));
const Profile = lazyPage('profile', /^\/profile$/, () => import('./pages/Profile.jsx'));
const Sell = lazyPage('sell', /^\/sell$/, () => import('./pages/Sell.jsx'));
const Designers = lazyPage('designers', /^\/designers$/, () => import('./pages/Designers.jsx'));   // ดีไซเนอร์ / รับสแกน 3 มิติ (Beta)
const Cnc = lazyPage('cnc', /^\/cnc$/, () => import('./pages/Cnc.jsx'));   // งาน CNC (เร็วๆ นี้)
const Alliance = lazyPage('alliance', /^\/alliance$/, () => import('./pages/Alliance.jsx'));   // เครือข่ายพันธมิตร (เร็วๆ นี้)
const Legal = lazyPage('legal', /^\/legal/, () => import('./pages/Legal.jsx'));   // เอกสารกฎหมาย 5 ฉบับ (src/lib/legal-config.js)
const Dashboard = lazyPage('dashboard', /^\/dashboard/, () => import('./pages/Dashboard.jsx'));
// หน้าผู้ดูแล (Super Admin) — แต่ละหน้าตรวจสิทธิ์เอง
const AdminDatabase = lazyPage('adm-db', /^\/admin\/(db|database)$/, () => import('./pages/AdminDatabase.jsx'));
const AdminPricing = lazyPage('adm-pricing', /^\/admin\/pricing-baseline$/, () => import('./pages/AdminPricing.jsx'));
const AdminPrinters = lazyPage('adm-printers', /^\/admin\/printers$/, () => import('./pages/AdminPrinters.jsx'));
const AdminPromos = lazyPage('adm-promos', /^\/admin\/promos$/, () => import('./pages/AdminPromos.jsx'));
const AdminQcAppeals = lazyPage('adm-qc', /^\/admin\/qc-appeals$/, () => import('./pages/AdminQcAppeals.jsx'));
const AdminDisputes = lazyPage('adm-disputes', /^\/admin\/disputes$/, () => import('./pages/AdminDisputes.jsx'));
const AdminClients = lazyPage('adm-clients', /^\/admin\/clients$/, () => import('./pages/AdminClients.jsx'));
const AdminHero3D = lazyPage('adm-hero', /^\/admin\/hero-3d$/, () => import('./pages/AdminHero3D.jsx'));

/* เปิด /checkout ซ้ำ (เช่น กดสั่งจากตะกร้าขณะอยู่หน้าชำระเงิน) → เริ่มหน้าใหม่ให้อ่านงานล่าสุดจาก sessionStorage */
function CheckoutKeyed() {
  const { key } = useLocation();
  return <Checkout key={key} />;
}
/* กด "แก้ไขสเปก" ในตะกร้าขณะอยู่หน้า /quote อยู่แล้ว → เริ่มหน้าใหม่ (state.reload) ให้โหลดงานจากตะกร้า */
function QuoteKeyed() {
  const { state } = useLocation();
  return <Quote key={state?.reload || 'q'} />;
}

const TITLES = {
  '/': 'CraftNull — สั่งพิมพ์ 3D รู้ราคาทันที ร้านได้เต็ม 0% GP',
  '/explore': 'สำรวจผลงาน — CraftNull',
  '/quote': 'ประเมินราคาและดูโมเดล 3 มิติ — CraftNull',
  '/designers': 'ดีไซเนอร์และรับสแกน 3 มิติ — CraftNull',
  '/cnc': 'งาน CNC (เร็วๆ นี้) — CraftNull',
  '/alliance': 'เครือข่ายพันธมิตร (เร็วๆ นี้) — CraftNull',
  '/checkout': 'ชำระเงิน — CraftNull',
  '/orders': 'คำสั่งซื้อของฉัน — CraftNull',
  '/dashboard': 'หลังบ้านร้านค้า — CraftNull',
  '/admin/database': 'คอนโซลฐานข้อมูล — CraftNull',
  '/admin/pricing-baseline': 'ราคากลางขั้นต่ำของระบบ — CraftNull',
  '/admin/printers': 'ฐานข้อมูลสเปกเครื่องพิมพ์ — CraftNull',
  '/admin/promos': 'โค้ดส่วนลดของแพลตฟอร์ม — CraftNull',
  '/admin/qc-appeals': 'คำร้องโต้แย้งผล AI QC — CraftNull',
  '/admin/disputes': 'เรื่องแจ้งปัญหาจากลูกค้า — CraftNull',
  '/admin/clients': 'ลูกค้าองค์กรในผลงาน — CraftNull',
  '/admin/hero-3d': 'จัดการโมเดล 3D หน้าแรก — CraftNull',
  '/dashboard/billing/checkout': 'ชำระค่าแพ็กเกจ — CraftNull',
  '/login': 'เข้าสู่ระบบ — CraftNull',
  '/forgot-password': 'ลืมรหัสผ่าน — CraftNull',
  '/reset-password': 'ตั้งรหัสผ่านใหม่ — CraftNull',
  '/sell': 'เปิดร้านรับพิมพ์ 3D ฟรี — CraftNull',
};

/* scroll to top on page change, or to #anchor when the link has one; keep the tab title in step */
function RouteEffects() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (TITLES[pathname]) document.title = TITLES[pathname];
    if (hash && !hash.startsWith('#item-')) {
      // หน้าโหลดทีหลัง จุดหมายอาจยังไม่มี → ลองซ้ำไม่เกิน 3 วินาที
      let n = 0;
      const t = setInterval(() => {
        const el = document.getElementById(hash.slice(1));
        el?.scrollIntoView();
        if (el || ++n > 60) clearInterval(t);
      }, 50);
      return () => clearInterval(t);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

/* Public pages share the nav and footer. A white-label shop link (?wl=1 on a paid plan) hides CraftNull's chrome. */
function Layout() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const code = pathname.startsWith('/shop/') ? pathname.split('/')[2] : null;
  const shop = code && shopBy(code);
  const whiteLabel = shop && params.get('wl') === '1' && shop.saas_plan !== 'free';
  return (
    <>
      {!whiteLabel && <Nav />}
      <Suspense fallback={<PageWait />}><Outlet /></Suspense>
      {!whiteLabel && <Footer />}
      {!whiteLabel && <CartDrawer />}
      {!whiteLabel && <OnboardingGate />}
    </>
  );
}

/* ตะกร้าผูกกับผู้ใช้ปัจจุบัน (src/lib/cart.js):
   user เปลี่ยน (ล็อกอิน / ออกจากระบบ / สลับบัญชี) → ล้างแล้วโหลดตะกร้าจากแหล่งของคนนั้น
   กลับมาที่แท็บนี้ → ถามเซิร์ฟเวอร์ว่ายังเป็นบัญชีเดิมไหม (อาจสลับบัญชีในแท็บอื่น) แล้วโหลดตะกร้าใหม่ */
function CartSync() {
  const { user, ready, refresh } = useAuth();
  const toast = useToast();
  useEffect(() => { setCartUser(user, ready); }, [user?.id, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onCartError(toast), [toast]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') refresh().then(() => reloadCart()); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [refresh]);
  return null;
}

export default function App() {
  useEffect(prefetchLinks, []);
  return (
    <>
      <RouteEffects />
      <CartSync />
      <SponsorPreloader />
      <Suspense fallback={<PageWait />}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/shop/:code" element={<Shop />} />
          <Route path="/shops/province/:slug" element={<ShopsDirectory key="province" kind="province" />} />
          <Route path="/shops/material/:slug" element={<ShopsDirectory key="material" kind="material" />} />
          <Route path="/shop/:code/p/:id" element={<Product />} />
          <Route path="/shop/:code/products/:id" element={<Product />} />
          <Route path="/quote" element={<QuoteKeyed />} />
          <Route path="/checkout" element={<CheckoutKeyed />} />
          <Route path="/orders" element={<MyOrders />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/sell" element={<Sell />} />
          <Route path="/for-shops" element={<Navigate to="/sell" replace />} />
          {ENABLE_DESIGNER_BETA && <Route path="/designers" element={<Designers />} />}
          <Route path="/cnc" element={<Cnc />} />
          <Route path="/alliance" element={<Alliance />} />
          <Route path="/legal" element={<Navigate to="/legal/terms" replace />} />
          <Route path="/legal/:doc" element={<Legal />} />
          <Route path="*" element={<Home />} />
        </Route>
        <Route path="/dashboard" element={<Dashboard />} />
        {/* หน้าส่องฐานข้อมูลเดิม รวมเข้าคอนโซลแล้ว (แท็บ "ทุกตาราง" / "เขียน SQL") */}
        <Route path="/admin/db" element={<Navigate to="/admin/database" replace />} />
        <Route path="/admin/database" element={<AdminDatabase />} />
        <Route path="/admin/pricing-baseline" element={<AdminPricing />} />
        <Route path="/admin/printers" element={<AdminPrinters />} />
        <Route path="/admin/promos" element={<AdminPromos />} />
        <Route path="/admin/qc-appeals" element={<AdminQcAppeals />} />
        <Route path="/admin/disputes" element={<AdminDisputes />} />
        <Route path="/admin/clients" element={<AdminClients />} />
        <Route path="/admin/hero-3d" element={<AdminHero3D />} />
        {/* ลิงก์ตามสเปก → แท็บตั้งค่าราคาในหลังบ้านร้าน */}
        <Route path="/dashboard/pricing-settings" element={<Navigate to="/dashboard?tab=pricing" replace />} />
        <Route path="/dashboard/machines" element={<Navigate to="/dashboard?tab=printers" replace />} />
        <Route path="/dashboard/products" element={<Navigate to="/dashboard?tab=products" replace />} />
        <Route path="/dashboard/designer" element={<Navigate to="/dashboard?tab=designer" replace />} />
        <Route path="/dashboard/collab" element={<Navigate to="/dashboard?tab=collab" replace />} />
        <Route path="/dashboard/promotions" element={<Navigate to="/dashboard?tab=promotions" replace />} />
        <Route path="/dashboard/billing/checkout" element={<Dashboard />} />
      </Routes>
      </Suspense>
    </>
  );
}
