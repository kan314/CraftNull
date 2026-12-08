/**
 * @file src/lib/auth.jsx
 * @description ระบบบัญชีผู้ใช้ฝั่งหน้าเว็บ ("ตอนนี้ใครใช้งานอยู่")
 * @access Public
 * @dependencies src/lib/api.js
 *               API: /api/auth/me, /api/auth/logout
 *
 * ตัวจริงอยู่ที่เซิร์ฟเวอร์: บัตรผ่าน (คุกกี้ cn_session) + ตาราง users ใน PostgreSQL
 * ไฟล์นี้แค่ "ถามเซิร์ฟเวอร์" แล้วเก็บคำตอบไว้ให้ทุกหน้าใช้ร่วมกัน
 *
 * Workflow:
 *   เปิดเว็บ ─► GET /api/auth/me ─► ได้ user (หรือ null) ─► ทุกหน้ารู้ทันทีผ่าน useAuth()
 *   กดเข้าสู่ระบบ ─► POST /api/auth/login | register | demo ─► เซิร์ฟเวอร์ฝากคุกกี้ ─► เก็บ user
 *   กดออกจากระบบ ─► POST /api/auth/logout ─► เซิร์ฟเวอร์ฉีกบัตรผ่าน ─► user = null
 *
 * ข้อมูล user ที่ได้: { id, name, contact, avatar, provider, role: 'buyer' | 'seller', shop_code }
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';


// React Hooks ที่ใช้ในไฟล์นี้:
// createContext = สร้างพื้นที่เก็บข้อมูลบัญชีเพื่อให้หน้าต่าง ๆ ใช้ร่วมกัน
// useCallback = จำฟังก์ชัน login/logout ไว้เพื่อไม่สร้างฟังก์ชันใหม่โดยไม่จำเป็น
// useContext = หน้าต่าง ๆ อ่านข้อมูลผู้ใช้จากพื้นที่ AuthCtx
// useEffect = ทำงานตอนเปิดแอปเพื่อสอบถามสถานะบัญชีจากเซิร์ฟเวอร์
// useState = เก็บข้อมูลผู้ใช้ที่กำลังเข้าสู่ระบบอยู่

// คีย์ cn_user ใน localStorage = "สำเนาโปรไฟล์" ไว้โชว์ชื่อบนเมนูได้ทันทีตอนเปิดหน้า (ไม่ต้องรอเซิร์ฟเวอร์)
// เก็บแค่ชื่อ/รูป/บทบาท ไม่มีรหัสผ่านหรือบัตรผ่าน และจะถูกแทนที่ด้วยคำตอบจริงจากเซิร์ฟเวอร์เสมอ
const CACHE = 'cn_user';
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { return null; } };
const writeCache = u => (u ? localStorage.setItem(CACHE, JSON.stringify(u)) : localStorage.removeItem(CACHE));

// AuthCtx เป็น Context สำหรับระบบบัญชีผู้ใช้
// ค่าเริ่มต้นใช้เมื่อยังไม่มี AuthProvider ครอบหน้าเว็บ
// user = ข้อมูลผู้ใช้ หรือ null เมื่อยังไม่ได้เข้าสู่ระบบ
// ready = true เมื่อเซิร์ฟเวอร์ตอบแล้วว่าใครล็อกอินอยู่ (หน้าที่ต้องล็อกอินรอค่านี้ก่อนจะเด้งไปหน้า /login)
const AuthCtx = createContext({ user: null, ready: false, login: () => {}, logout: () => {}, refresh: () => {} });

// AuthProvider เป็นตัวกลางที่เก็บสถานะบัญชีให้หน้าและคอมโพเนนต์อื่นในแอปใช้ร่วมกัน
export function AuthProvider({ children }) {
  const [user, setUserState] = useState(readCache);
  const [ready, setReady] = useState(false);
  const setUser = useCallback(u => { writeCache(u); setUserState(u); }, []);

  // refresh = ถามเซิร์ฟเวอร์ใหม่ว่าตอนนี้เป็นใคร (ใช้ตอนเปิดเว็บ และหลังเปิดร้าน ซึ่งบทบาทเปลี่ยน)
  const refresh = useCallback(() => api('/api/auth/me')
    .then(d => setUser(d?.user || null))
    // ไม่มีเซิร์ฟเวอร์ (เช่น เปิดเป็นเว็บ static): คงสำเนาเดิมไว้ หน้าเว็บยังเปิดดูได้
    .catch(() => {})
    .finally(() => setReady(true)), [setUser]);

  // useEffect ทำงานครั้งเดียวหลัง AuthProvider ถูกสร้างบนหน้าเว็บ
  useEffect(() => { refresh(); }, [refresh]);

  // login = รับ user ที่เซิร์ฟเวอร์ตอบกลับมาหลังล็อกอินสำเร็จ แล้วเก็บไว้
  // (การเช็กรหัสผ่านเกิดที่เซิร์ฟเวอร์ ไม่ใช่ที่นี่ — ดู server/accounts.js)
  const login = useCallback(u => { setUser(u); setReady(true); }, [setUser]);

  // logout ทำหน้าที่ออกจากระบบ: บอกเซิร์ฟเวอร์ให้ฉีกบัตรผ่าน แล้วล้างข้อมูลฝั่งหน้าเว็บ
  const logout = useCallback(async () => {
    await api('/api/auth/logout', { body: {} }).catch(() => {});
    setUser(null);
  }, [setUser]);

  // ครอบ children ทั้งหมดด้วย Provider เพื่อให้หน้าทั้งเว็บอ่านค่า user, login และ logout ได้
  return <AuthCtx.Provider value={{ user, ready, login, logout, refresh }}>{children}</AuthCtx.Provider>;
}

// useAuth เป็นฟังก์ชันสั้น ๆ ที่หน้าอื่นเรียกเพื่อดึงข้อมูลระบบบัญชี
// ตัวอย่างข้อมูลที่ได้: const { user, ready, login, logout } = useAuth()
export const useAuth = () => useContext(AuthCtx);

/* initials for the avatar: first letter of the first two words (skipping Thai leading vowels เ แ โ ใ ไ) */
// initials สร้างตัวย่อสำหรับแสดงรูปโปรไฟล์ที่ไม่มีรูป
// 1. ลบช่องว่างหัวท้าย
// 2. แยกชื่อเป็นคำ โดยเอาอย่างมาก 2 คำแรก
// 3. แต่ละคำเลือกตัวอักษรตัวแรกที่ไม่ใช่สระหน้า เ แ โ ใ ไ
// 4. รวมตัวอักษรและแปลงเป็นตัวพิมพ์ใหญ่ (มีผลกับภาษาอังกฤษเท่านั้น)
// ตัวอย่าง: "สมชาย ใจดี" → "สจ" (ข้าม ใ ของ "ใจดี" ไปเอา จ),  "john smith" → "JS"
export const initials = name => name.trim().split(/\s+/).slice(0, 2).map(w => (w.match(/[^เแโใไ]/) || [w[0]])[0]).join('').toUpperCase();
