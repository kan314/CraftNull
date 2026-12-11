/**
 * @file server/terms-consent.js
 * @description บันทึกหลักฐานการยอมรับเงื่อนไข (Clickwrap): ฉบับเอกสาร + เวลาที่ยอมรับ ลงในคำสั่งซื้อ / ร้าน
 * @access Internal (เรียกจาก server/orders-create.js, server/products-checkout.js, server/seller.js)
 * @dependencies server/http.js — ตาราง: orders, shops (คอลัมน์ terms_version, terms_accepted_at)
 *
 * [RULE] หน้าเว็บส่ง terms_version = LEGAL_CONFIG.version (src/lib/legal-config.js) มาเมื่อผู้ใช้ติ๊กยอมรับแล้วเท่านั้น
 * [RULE] ใช้เวลาของฐานข้อมูล (now()) ไม่เชื่อเวลาจากเครื่องผู้ใช้ · ไม่ส่งมา = ไม่บันทึก (คำขอจาก API เดิมยังใช้ได้)
 */
import { text } from './http.js';

const TABLES = { orders: 'id', shops: 'shop_code' };
const VERSION_RE = /^[\w.-]{1,20}$/;

/** อ่านฉบับเอกสารที่ผู้ใช้ยอมรับจาก body (ไม่ถูกรูปแบบ = null) */
export const termsVersionOf = body => {
  const v = text(body?.terms_version, 20);
  return VERSION_RE.test(v) ? v : null;
};

/** [PROCESS] บันทึกการยอมรับลงแถวที่เพิ่งสร้าง (ใช้ใน transaction เดียวกับการสร้าง) */
export async function recordTerms(tx, table, key, body) {
  const v = termsVersionOf(body);
  if (!v || !TABLES[table]) return null;
  await tx.query(`UPDATE ${table} SET terms_version = $1, terms_accepted_at = now() WHERE ${TABLES[table]} = $2`, [v, key]);
  return v;
}
