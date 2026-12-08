/**
 * @file server/slip.js
 * @description ส่งรูปสลิปไปให้ "บริการตรวจสลิป" อ่าน แล้วแปลงคำตอบให้อยู่รูปแบบเดียวกัน
 * @access Internal (ฝั่งเซิร์ฟเวอร์ ไม่มี Route ให้เรียกตรง)
 * @dependencies server/http.js
 *
 * เราอ่านสลิปเองไม่ได้ (ต้องถามธนาคารว่ารายการโอนนี้มีจริงไหม) จึงใช้บริการภายนอก 1 เจ้า เลือกในไฟล์ .env:
 *   SLIP_PROVIDER=slipok    + SLIPOK_API_KEY, SLIPOK_BRANCH_ID
 *   SLIP_PROVIDER=easyslip  + EASYSLIP_API_KEY
 * ไม่ว่าเจ้าไหน ฟังก์ชัน readSlip() คืนรูปแบบเดียวกัน:
 *   { transRef: เลขอ้างอิงรายการโอน, amount: ยอดเงิน, paidAt: เวลาโอน | null,
 *     receiverNames: [ชื่อบัญชีผู้รับ...], receiverAccounts: [เลขบัญชี/พร้อมเพย์ผู้รับ...] }
 * ถ้าสลิปใช้ไม่ได้ จะโยน HttpError พร้อมเหตุผลภาษาไทย
 *
 * หมายเหตุ: ชื่อช่องในคำตอบของแต่ละเจ้าอ้างอิงจากเอกสาร API ของเขา
 * ก่อนเปิดใช้จริง ให้ลองส่งสลิปจริง 1 ใบ แล้วเทียบคำตอบกับฟังก์ชัน fromSlipOK / fromEasySlip อีกครั้ง
 */

import { HttpError } from './http.js';

export const slipProvider = () => {
  const p = (process.env.SLIP_PROVIDER || '').toLowerCase();
  if (p === 'slipok' && process.env.SLIPOK_API_KEY && process.env.SLIPOK_BRANCH_ID) return 'slipok';
  if (p === 'easyslip' && process.env.EASYSLIP_API_KEY) return 'easyslip';
  return null;   // ยังไม่ได้ตั้งค่า
};

const list = (...v) => v.flat().filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());

/* ---------- SlipOK ---------- */
const SLIPOK_ERRORS = {
  1007: 'รูปนี้ไม่ใช่สลิปโอนเงิน หรือ QR บนสลิปอ่านไม่ออก',
  1008: 'รูปนี้ไม่ใช่สลิปโอนเงิน หรือ QR บนสลิปอ่านไม่ออก',
  1010: 'ธนาคารยังไม่ยืนยันรายการนี้ รอสักครู่แล้วอัปโหลดใหม่',
  1012: 'สลิปนี้เคยถูกใช้แล้ว',
};
function fromSlipOK(d) {
  return {
    transRef: d.transRef, amount: Number(d.amount),
    paidAt: d.transTimestamp || (d.transDate && d.transTime ? `${d.transDate.slice(0, 4)}-${d.transDate.slice(4, 6)}-${d.transDate.slice(6, 8)}T${d.transTime}+07:00` : null),
    receiverNames: list(d.receiver?.displayName, d.receiver?.name),
    receiverAccounts: list(d.receiver?.account?.value, d.receiver?.proxy?.value),
  };
}
async function slipOK(bytes, mime) {
  const form = new FormData();
  form.append('files', new Blob([bytes], { type: mime }), 'slip');
  form.append('log', 'true');   // ให้ SlipOK จำสลิปไว้ด้วย (ตรวจซ้ำอีกชั้น)
  const r = await fetch(`https://api.slipok.com/api/line/apikey/${encodeURIComponent(process.env.SLIPOK_BRANCH_ID)}`, {
    method: 'POST', headers: { 'x-authorization': process.env.SLIPOK_API_KEY }, body: form, signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success || !j.data) {
    throw new HttpError(422, SLIPOK_ERRORS[j.code] || `ตรวจสลิปไม่ผ่าน${j.message ? `: ${j.message}` : ''}`);
  }
  return fromSlipOK(j.data);
}

/* ---------- EasySlip ---------- */
const EASYSLIP_ERRORS = {
  invalid_image: 'รูปนี้ไม่ใช่สลิปโอนเงิน หรือ QR บนสลิปอ่านไม่ออก',
  image_size_too_large: 'รูปสลิปใหญ่เกินไป',
  slip_not_found: 'ไม่พบรายการโอนนี้ในระบบธนาคาร',
  qrcode_not_found: 'ไม่พบ QR บนสลิป ลองถ่ายให้เห็น QR ชัด ๆ',
  duplicate_slip: 'สลิปนี้เคยถูกใช้แล้ว',
};
function fromEasySlip(d) {
  const acc = d.receiver?.account || {};
  return {
    transRef: d.transRef, amount: Number(d.amount?.amount ?? d.amount),
    paidAt: d.date || null,
    receiverNames: list(acc.name?.th, acc.name?.en),
    receiverAccounts: list(acc.bank?.account, acc.proxy?.account),
  };
}
async function easySlip(bytes, mime) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime }), 'slip');
  form.append('checkDuplicate', 'true');
  const r = await fetch('https://developer.easyslip.com/api/v1/verify', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.EASYSLIP_API_KEY}` }, body: form, signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status !== 200 || !j.data) throw new HttpError(422, EASYSLIP_ERRORS[j.message] || 'ตรวจสลิปไม่ผ่าน ลองอัปโหลดใหม่อีกครั้ง');
  return fromEasySlip(j.data);
}

/* ส่งสลิปให้บริการที่ตั้งค่าไว้อ่าน */
export async function readSlip(bytes, mime) {
  const p = slipProvider();
  if (!p) throw new HttpError(503, 'ระบบตรวจสลิปยังไม่พร้อม (ผู้ดูแลต้องตั้งค่า SLIP_PROVIDER ในไฟล์ .env)');
  let s;
  try { s = p === 'slipok' ? await slipOK(bytes, mime) : await easySlip(bytes, mime); }
  catch (e) {
    if (e instanceof HttpError) throw e;
    console.error('[slip]', p, e.message);
    throw new HttpError(502, 'เชื่อมต่อระบบตรวจสลิปไม่สำเร็จ ลองใหม่อีกครั้งในอีกสักครู่');
  }
  if (!s.transRef || !Number.isFinite(s.amount)) throw new HttpError(422, 'อ่านข้อมูลจากสลิปไม่ครบ ลองถ่ายรูปสลิปใหม่ให้ชัด');
  return { ...s, provider: p };
}

/* ---------- ชื่อผู้รับตรงกับบัญชีกลางของ CraftNull ไหม ----------
   ธนาคารมักย่อ/ปิดบางส่วนของชื่อ เช่น "บจก. คราฟท์นัล" อาจแสดงเป็น "บริษัท คราฟท์นxx"
   จึงตัดคำนำหน้าและช่องว่างทิ้ง แล้วเทียบ "ส่วนที่ไม่ถูกปิด" กับชื่อที่ตั้งไว้ใน CLEARING_ACCOUNT_NAMES
   (ใส่ได้หลายแบบ คั่นด้วยจุลภาค เช่น ชื่อไทย และชื่ออังกฤษ)
   ไม่เทียบแค่เลขบัญชี 4 ตัวท้าย เพราะบัญชีคนอื่นอาจลงท้ายเหมือนกันได้ */
const PREFIX = /^(บริษัท|บจก\.?|หจก\.?|ห้างหุ้นส่วนจำกัด|นาย|นางสาว|นาง|น\.ส\.|mr\.?|mrs\.?|ms\.?|miss|co\.?,?\s*ltd\.?)\s*/i;
const norm = s => s.toLowerCase().replace(PREFIX, '').replace(/(จำกัด|co\.?,?\s*ltd\.?|limited)$/i, '').replace(/[\s.,()\-]/g, '');

export function receiverMatches(slip) {
  const want = (process.env.CLEARING_ACCOUNT_NAMES || '').split(',').map(norm).filter(Boolean);
  for (const name of slip.receiverNames) {
    const got = norm(name), visible = got.split(/x{2,}|\*+/)[0];   // ส่วนหน้าที่ไม่ถูกปิด
    // ตรงเป๊ะ หรือ ส่วนที่มองเห็น (อย่างน้อย 4 ตัว) เป็นจุดเริ่มของชื่อเรา / ชื่อเราเป็นจุดเริ่มของส่วนที่มองเห็น
    if (want.some(w => w === got || (visible.length >= Math.min(4, w.length) && (w.startsWith(visible) || visible.startsWith(w))))) return true;
  }
  return false;
}
