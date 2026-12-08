/**
 * @file src/lib/theme.jsx
 * @description สลับธีม สว่าง / Cyber
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * index.html ตั้งธีมไว้ก่อนหน้าเว็บแสดง (กันจอกะพริบ) แล้วไฟล์นี้ดูแลต่อ:
 *   toggle() สลับธีม → ใส่ data-theme ที่แท็ก <html> → CSS เปลี่ยนสีทั้งเว็บ → จำไว้ใน localStorage
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

/* light / cyber theme. index.html sets data-theme before first paint; this keeps it in sync after that. */
const ThemeCtx = createContext({ theme: 'light', toggle: () => {} });

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'cyber' ? 'cyber' : 'light'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('cn_theme', theme);
  }, [theme]);
  const toggle = useCallback(() => setTheme(t => (t === 'cyber' ? 'light' : 'cyber')), []);
  return <ThemeCtx.Provider value={{ theme, toggle }}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
// ระบบธีมกลางของทั้งเว็บ ใช้ Context จำว่าเป็นโหมดสว่างหรือมืดและบันทึกลง localStorage
