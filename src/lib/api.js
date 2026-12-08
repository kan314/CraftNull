/**
 * @file src/lib/api.js
 * @description "บุรุษไปรษณีย์" ของหน้าเว็บ
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * ทุกหน้าที่อยากคุยกับเซิร์ฟเวอร์ (server/api.js) เรียกผ่านฟังก์ชัน api() ตัวนี้ตัวเดียว
 * มันทำงานซ้ำ ๆ ให้ทุกครั้ง:
 *   1. แนบคุกกี้บัตรผ่าน (credentials: 'same-origin') ให้เซิร์ฟเวอร์รู้ว่าเราเป็นใคร
 *   2. แปลงข้อมูลเป็น JSON และติดป้าย Content-Type (ด่านกันปลอมคำขอที่ฝั่งเซิร์ฟเวอร์ต้องการ)
 *   3. ถ้าเซิร์ฟเวอร์ตอบว่าผิดพลาด → โยน Error ที่มีข้อความภาษาไทยจากเซิร์ฟเวอร์
 *      หน้าเว็บจึงเอา err.message ไปแสดงใน toast ได้เลย
 *
 * ตัวอย่าง:
 *   const orders = await api('/api/orders');                        // อ่านข้อมูล (GET)
 *   const order  = await api('/api/orders', { body: { ... } });     // ส่งข้อมูล (POST อัตโนมัติเมื่อมี body)
 *   await api('/api/seller/shop', { method: 'PATCH', body: { accepting: false } });
 */
export async function api(path, { method, body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method: method || (body !== undefined ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // เซิร์ฟเวอร์ไม่ตอบเลย (ปิดอยู่ / รีสตาร์ท / เน็ตหลุด) — เบราว์เซอร์บอกแค่ "Failed to fetch" จึงแปลเป็นภาษาไทย
    const err = new Error('ติดต่อเซิร์ฟเวอร์ไม่ได้ (เซิร์ฟเวอร์ปิด/รีสตาร์ท หรืออินเทอร์เน็ตหลุด) — ลองใหม่อีกครั้ง');
    err.status = 0;
    throw err;
  }
  const data = await res.json().catch(() => null);   // บางครั้งไม่มีเนื้อหา หรือไม่ใช่ JSON
  if (!res.ok) {
    const err = new Error(data?.error || 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ลองใหม่อีกครั้ง');
    err.status = res.status;   // 401 = ยังไม่ล็อกอิน, 403 = ไม่มีสิทธิ์, 409 = สถานะเปลี่ยนไปแล้ว ...
    throw err;
  }
  return data;
}
