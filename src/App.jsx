/**
 * @file src/App.jsx
 * @description แผนที่ของเว็บ: ที่อยู่ไหน เปิดหน้าไหน
 * @access Public (แต่ละ Route ตรวจสิทธิ์เองในหน้า)
 * @dependencies src/components/Chrome.jsx, src/components/SponsorPreloader.jsx, src/data/catalog.js, src/pages/Home.jsx, src/pages/Explore.jsx,
 *               src/pages/Shop.jsx, src/pages/Product.jsx, src/components/CartDrawer.jsx, src/lib/cart.js, src/lib/auth.jsx, src/lib/toast.jsx,
 *               src/pages/Checkout.jsx, src/pages/MyOrders.jsx, src/pages/Dashboard.jsx, src/pages/AdminDatabase.jsx, src/pages/AdminPromos.jsx,
 *               src/pages/AdminPrinters.jsx, src/pages/AdminPricing.jsx, src/pages/Login.jsx, src/pages/ForgotPassword.jsx,
 *               src/pages/ResetPassword.jsx, src/pages/Profile.jsx, src/pages/Sell.jsx
 *
 *   /            หน้าแรก (Home)           /explore    สำรวจผลงาน
 *   /shop/:code  หน้าร้าน                 /quote      ประเมินราคา (โหลดทีหลัง เพราะมี three.js ขนาดใหญ่)
 *   /shop/:code/p/:id  หน้ารายละเอียดสินค้า + ตัวปรับแต่ง 3D
 *   /checkout    ชำระเงิน                 /orders     คำสั่งซื้อของฉัน (ผู้ซื้อ)
 *   /login       เข้าสู่ระบบ              /sell       หน้าชวนร้านพิมพ์มาเปิดร้าน
 *   /dashboard   หลังบ้านร้าน (ผู้ขาย) — ไม่มีเมนูบน/ส่วนท้ายของเว็บ เพราะมีเมนูข้างของตัวเอง
 * หน้าสาธารณะใช้ Layout ร่วมกัน (เมนูบน + เนื้อหา + ส่วนท้าย)
 */
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
// ศูนย์กลางการเปลี่ยนหน้า: แต่ละที่อยู่เว็บเชื่อมไปหน้าที่ถูกเตรียมไว้ด้านล่าง
import { Footer, Nav } from './components/Chrome.jsx';
import SponsorPreloader from './components/SponsorPreloader.jsx';
import { shopBy } from './data/catalog.js';
import Home from './pages/Home.jsx';
import Explore from './pages/Explore.jsx';
import Shop from './pages/Shop.jsx';
import Product from './pages/Product.jsx';
import ShopsDirectory from './pages/ShopsDirectory.jsx';
import CartDrawer from './components/CartDrawer.jsx';
import { onCartError, reloadCart, setCartUser } from './lib/cart.js';
import { useAuth } from './lib/auth.jsx';
import { useToast } from './lib/toast.jsx';
// three.js loads only on this page. If its chunk fails (new deploy, stale dev cache), reload once instead of a blank page.
const Quote = lazy(() => import('./pages/Quote.jsx').then(
  m => { sessionStorage.removeItem('cn_chunk_retry'); return m; },
  e => {
    if (sessionStorage.getItem('cn_chunk_retry')) throw e;
    sessionStorage.setItem('cn_chunk_retry', '1');
    location.reload();
    return new Promise(() => {});
  },
));
import Checkout from './pages/Checkout.jsx';
/* กด "แก้ไขสเปก" ในตะกร้าขณะอยู่หน้า /quote อยู่แล้ว → เริ่มหน้าใหม่ (state.reload) ให้โหลดงานจากตะกร้า */
/* เปิด /checkout ซ้ำ (เช่น กดสั่งจากตะกร้าขณะอยู่หน้าชำระเงิน) → เริ่มหน้าใหม่ให้อ่านงานล่าสุดจาก sessionStorage */
function CheckoutKeyed() {
  const { key } = useLocation();
  return <Checkout key={key} />;
}
function QuoteKeyed() {
  const { state } = useLocation();
  return <Quote key={state?.reload || 'q'} />;
}
import MyOrders from './pages/MyOrders.jsx';
import Dashboard from './pages/Dashboard.jsx';
import AdminDatabase from './pages/AdminDatabase.jsx';
import AdminPromos from './pages/AdminPromos.jsx';   // /admin/promos โค้ดส่วนลดของแพลตฟอร์ม (Super Admin)
import AdminPrinters from './pages/AdminPrinters.jsx';   // /admin/printers ฐานข้อมูลกลางสเปกเครื่องพิมพ์ (Super Admin)
import AdminPricing from './pages/AdminPricing.jsx';   // /admin/pricing-baseline ราคากลางขั้นต่ำ + รุ่นเครื่องพิมพ์ (Super Admin)   // /admin/database คอนโซลแก้ข้อมูลของ Super Admin (ต้องใส่รหัสทุกครั้ง)
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Profile from './pages/Profile.jsx';
import Sell from './pages/Sell.jsx';

const TITLES = {
  '/': 'CraftNull — สั่งพิมพ์ 3D รู้ราคาทันที ร้านได้เต็ม 0% GP',
  '/explore': 'สำรวจผลงาน — CraftNull',
  '/quote': 'ประเมินราคาและดูโมเดล 3 มิติ — CraftNull',
  '/checkout': 'ชำระเงิน — CraftNull',
  '/orders': 'คำสั่งซื้อของฉัน — CraftNull',
  '/dashboard': 'หลังบ้านร้านค้า — CraftNull',
  '/admin/database': 'คอนโซลฐานข้อมูล — CraftNull',
  '/admin/pricing-baseline': 'ราคากลางขั้นต่ำของระบบ — CraftNull',
  '/admin/printers': 'ฐานข้อมูลสเปกเครื่องพิมพ์ — CraftNull',
  '/admin/promos': 'โค้ดส่วนลดของแพลตฟอร์ม — CraftNull',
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
      const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 30);
      return () => clearTimeout(t);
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
      <Outlet />
      {!whiteLabel && <Footer />}
      {!whiteLabel && <CartDrawer />}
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
  return (
    <>
      <RouteEffects />
      <CartSync />
      <SponsorPreloader />
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/shop/:code" element={<Shop />} />
          <Route path="/shops/province/:slug" element={<ShopsDirectory key="province" kind="province" />} />
          <Route path="/shops/material/:slug" element={<ShopsDirectory key="material" kind="material" />} />
          <Route path="/shop/:code/p/:id" element={<Product />} />
          <Route path="/shop/:code/products/:id" element={<Product />} />
          <Route path="/quote" element={<Suspense fallback={<div className="pg-quote" style={{ minHeight: "100vh" }} />}><QuoteKeyed /></Suspense>} />
          <Route path="/checkout" element={<CheckoutKeyed />} />
          <Route path="/orders" element={<MyOrders />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/sell" element={<Sell />} />
          <Route path="*" element={<Home />} />
        </Route>
        <Route path="/dashboard" element={<Dashboard />} />
        {/* หน้าส่องฐานข้อมูลเดิม รวมเข้าคอนโซลแล้ว (แท็บ "ทุกตาราง" / "เขียน SQL") */}
        <Route path="/admin/db" element={<Navigate to="/admin/database" replace />} />
        <Route path="/admin/database" element={<AdminDatabase />} />
        <Route path="/admin/pricing-baseline" element={<AdminPricing />} />
        <Route path="/admin/printers" element={<AdminPrinters />} />
        <Route path="/admin/promos" element={<AdminPromos />} />
        {/* ลิงก์ตามสเปก → แท็บตั้งค่าราคาในหลังบ้านร้าน */}
        <Route path="/dashboard/pricing-settings" element={<Navigate to="/dashboard?tab=pricing" replace />} />
        <Route path="/dashboard/machines" element={<Navigate to="/dashboard?tab=printers" replace />} />
        <Route path="/dashboard/products" element={<Navigate to="/dashboard?tab=products" replace />} />
        <Route path="/dashboard/promotions" element={<Navigate to="/dashboard?tab=promotions" replace />} />
        <Route path="/dashboard/billing/checkout" element={<Dashboard />} />
      </Routes>
    </>
  );
}
