/**
 * @file src/data/contact.js
 * @description ช่องทางติดต่อทั้งหมดในที่เดียว (ใช้ใน Footer) แก้ชื่อบัญชี/ลิงก์ที่นี่ — ค่าปัจจุบันเป็นตัวอย่าง
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */

export const CHANNELS = [
  { id: 'line', name: 'LINE Official', handle: '@craftnull', href: 'https://line.me/R/ti/p/@craftnull', use: 'ถามราคา ติดตามออเดอร์ แจ้งปัญหางานพิมพ์', color: '#06C755', cta: 'แอดไลน์' },
  { id: 'facebook', name: 'Facebook', handle: 'CraftNull', href: 'https://facebook.com/craftnull', use: 'ข่าวสาร ผลงานใหม่ และโปรโมชัน', color: '#1877F2', cta: 'ไปที่เพจ' },
  { id: 'youtube', name: 'YouTube', handle: '@craftnull', href: 'https://youtube.com/@craftnull', use: 'สอนเตรียมไฟล์ เลือกวัสดุ และรีวิวงานพิมพ์', color: '#FF0000', cta: 'ดูช่อง' },
  { id: 'tiktok', name: 'TikTok', handle: '@craftnull', href: 'https://tiktok.com/@craftnull', use: 'คลิปสั้นงานพิมพ์จริงจากร้านในเครือข่าย', color: '#111111', cta: 'ดูคลิป' },
  { id: 'instagram', name: 'Instagram', handle: '@craftnull', href: 'https://instagram.com/craftnull', use: 'แกลเลอรีผลงานพิมพ์ 3D', color: '#E1306C', cta: 'ติดตาม' },
  { id: 'email', name: 'อีเมล', handle: 'hello@craftnull.com', href: 'mailto:hello@craftnull.com', use: 'ธุรกิจ พาร์ตเนอร์ และเอกสาร', color: '#1E4FD8', cta: 'ส่งอีเมล' },
];
export const HOURS = 'ทุกวัน 9:00–21:00 น.';
// ข้อมูลช่องทางติดต่อและลิงก์สังคมสำหรับส่วนติดต่อหรือส่วนท้ายของเว็บ
