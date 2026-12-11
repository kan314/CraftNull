/**
 * @file src/main.jsx
 * @description จุดสตาร์ตของหน้าเว็บ
 * @access Public
 * @dependencies src/App.jsx, src/lib/auth.jsx, src/lib/theme.jsx, src/lib/toast.jsx
 *
 * เบราว์เซอร์โหลด index.html → index.html โหลดไฟล์นี้ → ไฟล์นี้ "ติดตั้ง" React ลงในกล่อง <div id="root">
 * ก่อนแสดงหน้า เราครอบด้วยระบบกลางหลายชั้น (เหมือนห่อของขวัญหลายชั้น) เพื่อให้ทุกหน้าใช้ได้:
 *   BrowserRouter  = ระบบเปลี่ยนหน้าตาม URL โดยไม่โหลดใหม่ทั้งหน้า
 *   ThemeProvider  = จำว่าใช้ธีมสว่างหรือธีม Cyber
 *   AuthProvider   = รู้ว่าใครล็อกอินอยู่ (src/lib/auth.jsx)
 *   ToastProvider  = กล่องข้อความแจ้งเตือนเล็ก ๆ มุมจอ
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// จุดเริ่มต้นของเว็บ: นำ React มาเปิดหน้า แล้วครอบหน้าเว็บด้วยระบบแสดงผล ระบบเมนู และระบบบัญชีผู้ใช้
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './lib/auth.jsx';
import { ThemeProvider } from './lib/theme.jsx';
import { ToastProvider } from './lib/toast.jsx';
import './styles/global.css';
import './styles/components.css';
import './styles/light-islands.css';

// [RULE] CSS กลางต้องอยู่หลัง CSS ของหน้าเสมอ (กฎน้ำหนักเท่ากัน ตัวหลังชนะ) แต่หน้าแยกไฟล์แล้วโหลดทีหลัง
//        → ย้าย CSS กลางไปต้น <body> · ตอน build ทำใน vite.config.js (coreCssLast)
if (import.meta.env.DEV) document.body.prepend(...document.querySelectorAll('style[data-vite-dev-id*="/src/styles/"]'));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
