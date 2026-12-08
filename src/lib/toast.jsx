/**
 * @file src/lib/toast.jsx
 * @description ข้อความแจ้งเตือนสั้น ๆ (Toast)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * เรียก const toast = useToast(); แล้ว toast('บันทึกแล้ว') → กล่องข้อความโผล่ล่างจอ 2–3 วินาทีแล้วหายเอง
 * ใช้บอกผลหลังกดปุ่ม เช่น "สร้างรายการชำระเงินแล้ว" หรือข้อความ error จากเซิร์ฟเวอร์
 */

import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastCtx = createContext(() => {});

export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('');
  const [show, setShow] = useState(false);
  const timer = useRef();
  const toast = useCallback(text => {
    setMsg(text); setShow(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShow(false), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className={`toast${show ? ' show' : ''}`} role="status">{msg}</div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
// ระบบแจ้งเตือนชั่วคราวแบบ Toast สำหรับแสดงข้อความหลังคลิกปุ่มหรือทำรายการสำเร็จ
