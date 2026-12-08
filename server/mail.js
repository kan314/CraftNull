/**
 * @file server/mail.js
 * @description ส่งอีเมลออกจากระบบ (ตอนนี้ใช้กับ "ลืมรหัสผ่าน")
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * ตั้งค่าใน .env (ดู .env.example):
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
 * ใช้ Gmail ได้: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=อีเมล Gmail ของร้าน,
 * SMTP_PASS = "App password" 16 ตัวจาก https://myaccount.google.com/apppasswords
 * (ไม่ใช่รหัสผ่าน Gmail ปกติ และบัญชีต้องเปิดยืนยันตัวตน 2 ขั้นก่อน)
 *
 * ถ้ายังไม่ได้ตั้งค่า SMTP:
 *   - ตอนพัฒนา: ไม่ส่งจริง แต่พิมพ์อีเมล (รวมลิงก์) ไว้ในหน้าต่างเซิร์ฟเวอร์ ให้กดทดสอบได้
 *   - บนเว็บจริง (NODE_ENV=production): ไม่ส่ง และเตือนในบันทึกของเซิร์ฟเวอร์
 */

import nodemailer from 'nodemailer';

const env = k => (process.env[k] || '').trim();
export const mailConfigured = () => Boolean(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS'));

/* ตอนพัฒนา (ไม่มี SMTP) เก็บอีเมล 20 ฉบับล่าสุดไว้ให้สคริปต์ทดสอบอ่าน */
export const devOutbox = [];

let transport = null;
function getTransport() {
  if (transport) return transport;
  const port = Number(env('SMTP_PORT')) || 465;
  transport = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: port === 465,             // 465 = TLS ตั้งแต่ต้น, 587 = STARTTLS
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
  });
  return transport;
}

/* ส่งอีเมล 1 ฉบับ — คืน true ถ้าส่งออกไปแล้ว (หรือพิมพ์ลงหน้าต่างเซิร์ฟเวอร์ตอนพัฒนา) */
export async function sendMail({ to, subject, text, html }) {
  if (!mailConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[mail] ยังไม่ได้ตั้งค่า SMTP_* ใน .env จึงส่งอีเมลไม่ได้:', subject);
      return false;
    }
    devOutbox.push({ to, subject, text });
    if (devOutbox.length > 20) devOutbox.shift();
    console.log(`\n[mail:dev] ยังไม่ได้ตั้งค่า SMTP จึงไม่ได้ส่งจริง — อีเมลที่จะส่งถึง ${to}\nหัวข้อ: ${subject}\n${text}\n`);
    return true;
  }
  const from = env('MAIL_FROM') || `CraftNull <${env('SMTP_USER')}>`;
  await getTransport().sendMail({ from, to, subject, text, html });
  return true;
}
