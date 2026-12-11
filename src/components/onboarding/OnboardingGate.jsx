/**
 * @file src/components/onboarding/OnboardingGate.jsx
 * @description ตัดสินใจว่าจะเปิดหน้าต้อนรับเมื่อไร (สมาชิกใหม่ หรือกดปุ่ม "ปรับความชอบ") — โหลดไฟล์หน้าต่างเมื่อต้องใช้เท่านั้น
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/lib/auth.jsx, src/lib/personal.js, src/components/onboarding/OnboardingModal.jsx
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth.jsx';
import { onOnboardingOpen } from '../../lib/personal.js';

const OnboardingModal = lazy(() => import('./OnboardingModal.jsx'));
// [RULE] ไม่ขัดจังหวะหน้าจ่ายเงิน หน้าเข้าสู่ระบบ/ตั้งรหัสผ่าน และเอกสารกฎหมาย
const QUIET = /^\/(checkout|login|forgot-password|reset-password|legal)(\/|$)/;

export default function OnboardingGate() {
  const { user, ready } = useAuth();
  const { pathname } = useLocation();
  const [mode, setMode] = useState(null);       // null | 'new' | 'edit'
  const [later, setLater] = useState(false);    // กด Esc / คลิกนอกหน้าต่าง = ปิดรอบนี้ เปิดเว็บใหม่ค่อยถามอีก
  const isNew = ready && user?.onboarding_completed === false && !['admin', 'SUPER_ADMIN'].includes(user.role);

  // [PROCESS] สมาชิกใหม่: รอให้ฉากโหลดหน้าแรก (.spl) และหน้าต่างอื่นปิดก่อน แล้วค่อยเปิด
  useEffect(() => {
    if (!isNew || later || mode || QUIET.test(pathname)) return;
    const t = setInterval(() => { if (!document.querySelector('.spl, dialog[open]')) setMode('new'); }, 500);
    return () => clearInterval(t);
  }, [isNew, later, mode, pathname]);
  useEffect(() => onOnboardingOpen(() => setMode('edit')), []);
  useEffect(() => { if (!user) { setMode(null); setLater(false); } }, [user]);

  if (!mode || !user) return null;
  return <Suspense fallback={null}><OnboardingModal edit={mode === 'edit'} onClose={() => { setMode(null); setLater(true); }} /></Suspense>;
}
