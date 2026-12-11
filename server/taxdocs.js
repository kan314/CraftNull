/**
 * @file server/taxdocs.js
 * @description เอกสารทางบัญชีของลูกค้า: ใบเสนอราคา / ใบเสร็จรับเงิน / ใบกำกับภาษี
 * @access Private (User — ต้องล็อกอิน) — ผู้ซื้อ/ร้านของคำสั่งซื้อนั้น
 * @dependencies server/doc-pdf.js, server/http.js, server/mail.js, server/plans.js, server/sessions.js
 *               API: /api/quotations
 *               ตาราง: order_tax_invoices, orders, shops, shop_materials, quotations
 *
 * 1) ใบเสนอราคา (ก่อนจ่ายเงิน) — ร้านแพ็กเกจ Starter / Pro Studio เท่านั้น
 *      POST /api/quotations { shop_code, contact_name, company, spec, total }  → { quote_no, url }
 *      GET  /api/quotations/:no?t=รหัสลับ[&print=1]                          → หน้าเอกสาร (พิมพ์ / บันทึก PDF)
 * 2) ขอใบเสร็จ / ใบกำกับภาษี — ส่งมากับ POST /api/orders เป็น body.tax_doc (server/orders.js เรียก saveTaxRequest)
 *      RECEIPT      ใบเสร็จรับเงิน ออกในนาม CraftNull (ตัวแทนรับพักเงินกลาง) — ทุกร้าน
 *      TAX_INVOICE  ใบกำกับภาษีเต็มรูป 7% ออกในนามร้าน — เฉพาะร้าน Verified Pro ที่จด VAT และกรอกเลขผู้เสียภาษีแล้ว
 * 3) จ่ายเงินแล้ว (ตรวจสลิปผ่าน / โหมดทดลอง) → issueTaxDocs: PENDING_PAYMENT → ISSUED + ส่งอีเมลแจ้ง
 *      ยกเลิกคำสั่งซื้อ → cancelTaxDocs: CANCELLED
 *      GET /api/orders/:code/tax-doc[?print=1] → หน้าเอกสาร (ผู้ซื้อเจ้าของคำสั่งซื้อ หรือร้านเจ้าของงาน)
 * เอกสารเป็นหน้า HTML ขนาด A4 กด "ดาวน์โหลด PDF" = หน้าต่างพิมพ์ของเบราว์เซอร์ → บันทึกเป็น PDF (ตัวอักษรไทยถูกต้อง 100%)
 */

import { markSvg } from '../src/lib/brand-mark.js';
import { DOC_BTN_CSS, DOC_CSP, docButtons, pdfScript } from './doc-pdf.js';
import { createHash, randomBytes } from 'node:crypto';
import { HttpError, json, readJson, text } from './http.js';
import { sendMail } from './mail.js';
import { can, effectivePlan } from './plans.js';
import { currentUser } from './sessions.js';
import { calculateEscrowSplit } from './escrow.js';

const sha = s => createHash('sha256').update(s).digest('hex');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thDate = d => new Date(d).toLocaleDateString('th-TH', { dateStyle: 'long', timeZone: 'Asia/Bangkok' });
const ym = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).slice(0, 7).replace('-', '');
const THAI_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const THAI_PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

function thaiIntegerText(value, useEt = false) {
  if (value < 1_000_000) {
    if (value === 0) return '';
    let words = '';
    const digits = String(value);
    for (let i = 0; i < digits.length; i++) {
      const digit = Number(digits[i]), place = digits.length - i - 1;
      if (!digit) continue;
      if (place === 1 && digit === 1) words += 'สิบ';
      else if (place === 1 && digit === 2) words += 'ยี่สิบ';
      else if (place === 0 && digit === 1 && (value > 1 || useEt)) words += 'เอ็ด';
      else words += THAI_DIGITS[digit] + THAI_PLACES[place];
    }
    return words;
  }
  const high = Math.floor(value / 1_000_000), low = value % 1_000_000;
  return thaiIntegerText(high) + 'ล้าน' + (low ? thaiIntegerText(low, true) : '');
}

export function thaiBahtText(amount) {
  const satang = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(satang) || satang < 0) throw new RangeError('ยอดเงินสำหรับแปลงเป็นคำอ่านไม่ถูกต้อง');
  const baht = Math.floor(satang / 100), fraction = satang % 100;
  return `${thaiIntegerText(baht) || 'ศูนย์'}บาท${fraction ? `${thaiIntegerText(fraction)}สตางค์` : 'ถ้วน'}`;
}

/* ผู้ออกใบเสร็จในนามแพลตฟอร์ม (ตั้งค่าใน .env ได้) */
const platform = () => ({
  name: process.env.PLATFORM_LEGAL_NAME || 'CraftNull (บัญชีพักเงินกลาง)',
  address: process.env.PLATFORM_ADDRESS || '',
  tax_id: (process.env.PLATFORM_TAX_ID || '').replace(/\D/g, ''),
  branch: process.env.PLATFORM_TAX_ID ? 'สำนักงานใหญ่' : '',
});

/* เลขประจำตัวผู้เสียภาษี 13 หลัก: ตรวจหลักสุดท้ายตามสูตรกรมสรรพากร */
export function validTaxId(id) {
  if (!/^\d{13}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(id[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

/* ร้านออกใบกำกับภาษีได้ไหม: Verified Pro + จด VAT + มีเลขผู้เสียภาษี 13 หลัก (ข้อมูลในเมนูเอกสารของหลังบ้าน) */
export const shopVatOk = s => s.quality_tier === 'pro' && Boolean(s.settings?.vat_registered) && /^\d{13}$/.test(s.settings?.tax_id || '');
/* ร้านออกใบเสนอราคาอัตโนมัติได้ไหม: แพ็กเกจ Starter ขึ้นไป (ยังไม่หมดอายุ) */
export const shopQuoteOk = s => can(effectivePlan(s), 'quotation');

export function renderAccountingDoc({
  title, no, date, seller, buyer, lines, total, vat, orderCode, paidAt, autoPrint,
  documentLabel = vat > 0 ? 'ใบเสร็จรับเงิน / ใบกำกับภาษี' : 'ใบเสร็จรับเงิน',
  englishLabel = vat > 0 ? 'RECEIPT / TAX INVOICE' : 'RECEIPT',
  statusLabel = 'ชำระเงินเรียบร้อยแล้ว',
  statusTone = 'success',
  paymentLabel = 'ชำระผ่านบัญชีพักเงินกลาง CraftNull (Escrow)',
  paymentDetail = paidAt ? `ชำระเมื่อ ${paidAt}` : '',
  settlement = vat > 0 ? 'ราคารวมภาษีมูลค่าเพิ่มแล้ว' : 'CraftNull รับชำระเงินในฐานะตัวแทนรับพักเงินกลาง (Escrow) แทนผู้ขาย',
  backPath = '/orders',
  backLabel = 'กลับไปหน้ารายละเอียดคำสั่งซื้อ',
  referenceLabel = 'อ้างอิงคำสั่งซื้อ',
  referenceCode = orderCode,
  showVat = vat > 0,
  byPlatform = false,   // true = CraftNull เป็นผู้ออกเอกสารเอง (ใบเสร็จรับเงินพัก)
}) {
  const sub = Math.round((total - vat) * 100) / 100;
  const rows = lines.map((line, index) => {
    const qty = Number(line.qty) || 1;
    return `<tr>
      <td class="idx mono">${index + 1}</td>
      <td class="description"><strong>${esc(line.name)}</strong>${line.detail ? `<span class="detail">${esc(line.detail)}</span>` : ''}</td>
      <td class="numeric mono">${esc(qty)}</td>
      <td class="numeric mono">${money(line.amount / qty)}</td>
      <td class="numeric mono">${money(line.amount)}</td>
    </tr>`;
  }).join('');
  const party = (label, value, isBuyer = false) => `<section class="party">
    <span class="eyebrow">${label}</span>
    <strong class="party-name">${esc(value.name)}${value.branch ? ` <span class="branch">(${esc(value.branch)})</span>` : ''}</strong>
    ${value.address ? `<div>${esc(value.address)}</div>` : ''}
    ${value.tax_id ? `<div class="tax-id">เลขประจำตัวผู้เสียภาษี <span class="mono">${esc(value.tax_id)}</span></div>` : ''}
    ${isBuyer && value.contact ? `<div>${esc(value.contact)}</div>` : ''}
  </section>`;
  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} ${esc(no)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>
@page{size:A4;margin:12mm}
*{box-sizing:border-box}
body{margin:0;background:#f1f5f9;color:#0f172a;font:14px/1.55 'IBM Plex Sans Thai',sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.mono{font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums}
.action-bar{width:calc(100% - 32px);max-width:820px;margin:20px auto 0;display:flex;align-items:center;justify-content:space-between;gap:12px}
.action-group{display:flex;align-items:center;gap:10px}
.action{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 15px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#334155;text-decoration:none;font:600 13px 'IBM Plex Sans Thai',sans-serif;cursor:pointer}
.action.primary{border-color:#1d4ed8;background:#1d4ed8;color:#fff;box-shadow:0 2px 5px #1d4ed833}
.action svg{width:17px;height:17px;flex:none}
${DOC_BTN_CSS}
.copy-switch{display:inline-flex;gap:2px;padding:3px;border:1px solid #cbd5e1;border-radius:9px;background:#fff}
.copy-switch button{border:0;border-radius:6px;padding:7px 10px;background:transparent;color:#64748b;font:600 12px 'IBM Plex Sans Thai',sans-serif;cursor:pointer}
.copy-switch button[aria-pressed=true]{background:#e8efff;color:#1d4ed8}
.page{width:calc(100% - 32px);max-width:820px;margin:18px auto 28px;overflow:hidden;border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:0 40px 30px;box-shadow:0 12px 32px #0f172a12}
.accent{height:6px;margin:0 -40px 28px;background:#1d4ed8}
.header{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(270px,.9fr);gap:28px;padding-bottom:22px;border-bottom:1px solid #e2e8f0}
.issuer{display:flex;align-items:flex-start;gap:12px;min-width:0}
.issuer-info{min-width:0}
.brand{display:flex;align-items:center;gap:10px;margin-bottom:12px;font-size:21px;line-height:1;font-weight:700;letter-spacing:-.02em;color:#0f172a}
.brand svg,.footnote svg{flex:none;display:block}
.issuer-name{display:block;font-size:19px;line-height:1.35;font-weight:700;color:#0f172a}
.issuer-line{margin-top:5px;color:#475569;font-size:12.5px}
.tax-id{margin-top:4px;color:#475569;font-size:12px}
.doc-heading{text-align:right}
.doc-title{font-size:20px;line-height:1.35;font-weight:700;color:#0f172a}
.doc-en{margin-top:2px;font:500 10px 'JetBrains Mono',monospace;letter-spacing:.08em;color:#64748b}
.copy-label{display:inline-flex;margin-top:8px;padding:3px 9px;border:1px solid #bfdbfe;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:11px;font-weight:600}
.meta{display:grid;grid-template-columns:auto auto;justify-content:end;gap:5px 16px;margin-top:13px;font-size:12.5px}
.meta dt{color:#64748b;text-align:right}.meta dd{margin:0;text-align:right;font-weight:600}
.status{display:inline-block;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#166534;font-size:11px;white-space:nowrap}
.status.info{background:#dbeafe;color:#1d4ed8}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:20px 0}
.party-box{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:15px 16px;border:1px solid #e2e8f0;border-radius:9px;background:#f8fafc}
.eyebrow{display:block;margin-bottom:4px;color:#64748b;font-size:11.5px;font-weight:500}
.party-name{display:block;color:#0f172a;font-size:14px;font-weight:700}
.branch{font-weight:500;color:#475569;font-size:12px}
.party div{margin-top:3px;color:#475569;font-size:12.5px;overflow-wrap:anywhere}
.payment{margin-top:11px;padding-top:9px;border-top:1px solid #e2e8f0}
.payment strong{display:block;font-size:12.5px}
.table-wrap{width:100%;overflow:visible}
table{width:100%;border-collapse:collapse}
.items{margin:0 0 16px}
.items thead{background:#f1f5f9;color:#334155}
.items th{padding:9px 8px;border-top:1px solid #cbd5e1;border-bottom:1px solid #cbd5e1;text-align:left;font-size:11.5px;font-weight:600}
.items td{padding:10px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}
.items .idx{width:34px;color:#64748b}
.items .description{min-width:210px}
.items .detail{display:block;margin-top:4px;color:#64748b;font-size:11.5px}
.items .numeric{white-space:nowrap;text-align:right}
.totals-area{display:grid;grid-template-columns:minmax(0,1fr) minmax(275px,.8fr);align-items:end;gap:24px}
.amount-words{padding:12px 14px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc}
.amount-words span{display:block;margin-bottom:4px;color:#64748b;font-size:11px}
.amount-words strong{font-size:13px;font-weight:600}
.totals td{padding:5px 8px;border:0}
.totals td:first-child{color:#475569;text-align:right}
.totals td:last-child{width:125px;text-align:right;white-space:nowrap}
.grand td{padding:10px 9px;border-top:2px solid #1d4ed8;border-bottom:2px solid #1d4ed8;background:#eff6ff;color:#0f172a;font-size:15px;font-weight:700}
.grand td:first-child{color:#0f172a}
.settlement{margin-top:12px;color:#64748b;font-size:11.5px}
.signatures{display:grid;grid-template-columns:1fr 1fr;gap:48px;margin-top:42px;break-inside:avoid}
.signature{text-align:center}
.signature-line{height:34px;border-bottom:1px dashed #94a3b8}
.signature-label{margin-top:7px;color:#334155;font-size:12px;font-weight:600}
.signature-date{margin-top:3px;color:#64748b;font-size:11px}
.issuer-sign{margin-top:2px;color:#475569;font-size:11.5px}
.digital-stamp{display:inline-block;margin-top:7px;padding:3px 9px;border:1px dashed #93c5fd;border-radius:5px;color:#64748b;font-size:10px;transform:rotate(-2deg)}
.footnote{display:flex;align-items:center;justify-content:center;gap:6px;margin:25px 0 0;text-align:center;color:#94a3b8;font-size:10.5px}
@media(max-width:640px){
  .action-bar{align-items:stretch;flex-direction:column}
  .action-group{justify-content:space-between}
  .header{grid-template-columns:1fr;gap:18px}
  .doc-heading{text-align:left}
  .meta{justify-content:start}.meta dt,.meta dd{text-align:left}
  .party-box{grid-template-columns:1fr}
  .totals-area{grid-template-columns:1fr}
  .items{font-size:12px}.items th,.items td{padding:7px 5px}.items .description{min-width:130px}
  .page{padding-left:22px;padding-right:22px}
  .accent{margin-left:-22px;margin-right:-22px}
  .signatures{gap:20px}
}
@media print{
  body{background:#fff;font-size:12px}
  .print-hidden{display:none!important}
  .page{width:auto;max-width:none;margin:0;padding:0 24px 12px;border:0;border-radius:0;box-shadow:none;overflow:visible}
  .accent{height:6px;margin:0 -24px 20px;border-radius:0}
  .header{gap:20px;padding-bottom:15px}
  .parties{margin:15px 0}
  .party-box{padding:11px 12px}
  .items{margin-bottom:12px}
  .items th,.items td{padding-top:7px;padding-bottom:7px}
  .signatures{margin-top:30px}
  .footnote{margin-top:18px}
  tr,.party-box,.amount-words,.totals-area,.signatures{break-inside:avoid}
}
</style></head><body>
<nav class="action-bar print-hidden" aria-label="การทำงานกับเอกสาร">
  <a class="action" href="${esc(backPath)}">
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6M7 10h8"/></svg>
    ${esc(backLabel)}
  </a>
  <div class="action-group">
    <div class="copy-switch" role="group" aria-label="สำเนาเอกสาร">
      <button type="button" aria-pressed="true" onclick="setCopy(false)">ต้นฉบับ (Original)</button>
      <button type="button" aria-pressed="false" onclick="setCopy(true)">สำเนา (Copy)</button>
    </div>
${docButtons()}
  </div>
</nav>
<main class="page" id="invoice-paper">
  <div class="accent" aria-hidden="true"></div>
  <header class="header">
    <div class="issuer">
      <div class="issuer-info">
        ${/* [RULE] หัวเอกสารใช้โลโก้ CraftNull เฉพาะใบที่แพลตฟอร์มออกเอง ใบของร้าน = ร้านเป็นผู้ออก */ byPlatform ? `<div class="brand">${markSvg(30)}<span>CraftNull</span></div>` : ''}
        <strong class="issuer-name">${esc(seller.name)}</strong>
        ${seller.branch ? `<div class="issuer-line">(${esc(seller.branch)})</div>` : ''}
        ${seller.address ? `<div class="issuer-line">${esc(seller.address)}</div>` : ''}
        ${seller.tax_id ? `<div class="tax-id">เลขประจำตัวผู้เสียภาษี <span class="mono">${esc(seller.tax_id)}</span></div>` : ''}
      </div>
    </div>
    <div class="doc-heading">
      <div class="doc-title">${esc(documentLabel)}</div>
      <div class="doc-en">${esc(englishLabel)}</div>
      <span class="copy-label" id="copyLabel">ต้นฉบับ</span>
      <dl class="meta">
        <dt>เลขที่เอกสาร</dt><dd class="mono">${esc(no)}</dd>
        <dt>วันที่ออกเอกสาร</dt><dd>${esc(date)}</dd>
        <dt>${esc(referenceLabel)}</dt><dd class="mono">${esc(referenceCode)}</dd>
        <dt>สถานะ</dt><dd><span class="status${statusTone === 'info' ? ' info' : ''}">${esc(statusLabel)}</span></dd>
      </dl>
    </div>
  </header>
  <section class="party-box" aria-label="ข้อมูลผู้ซื้อและการชำระเงิน">
    ${party('ออกให้แก่ (Bill To)', buyer, true)}
    <div>
      <span class="eyebrow">รายละเอียดการชำระเงิน</span>
      <strong class="party-name">${esc(paymentLabel)}</strong>
      <div class="payment"><strong>สกุลเงิน: บาท (THB)</strong>${paymentDetail ? `<div>${esc(paymentDetail)}</div>` : ''}</div>
    </div>
  </section>
  <div class="table-wrap">
    <table class="items">
      <thead><tr><th>#</th><th>รายการสินค้า / บริการ (Description)</th><th class="numeric">จำนวน</th><th class="numeric">ราคาต่อหน่วย</th><th class="numeric">จำนวนเงิน (บาท)</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
  <section class="totals-area" aria-label="สรุปยอดชำระ">
    <div class="amount-words"><span>จำนวนเงินตัวอักษร</span><strong>(${thaiBahtText(total)})</strong></div>
    <table class="totals"><tbody>
      <tr><td>มูลค่าสินค้า/บริการก่อนภาษี</td><td class="mono">${money(sub)}</td></tr>
      ${showVat ? `<tr><td>ภาษีมูลค่าเพิ่ม 7%</td><td class="mono">${money(vat)}</td></tr>` : ''}
      <tr class="grand"><td>จำนวนเงินรวมทั้งสิ้น</td><td class="mono">฿${money(total)}</td></tr>
    </tbody></table>
  </section>
  <p class="settlement">${esc(settlement)}</p>
  <section class="signatures" aria-label="ช่องลงนาม">
    <div class="signature">
      <div class="signature-line"></div>
      <div class="signature-label">ผู้รับเงิน / Collector</div>
      <div class="signature-date">วันที่ ____/____/____</div>
    </div>
    <div class="signature">
      <div class="signature-line"></div>
      <div class="signature-label">ผู้มีอำนาจลงนาม / Authorized Signature</div>
      <div class="issuer-sign">${esc(seller.name)}</div>
      <span class="digital-stamp">ออกเอกสารอัตโนมัติผ่านระบบ CraftNull</span>
    </div>
  </section>
  <p class="footnote">${markSvg(14, '#64748b')}<span>เอกสารฉบับนี้ออกโดยระบบอิเล็กทรอนิกส์ของแพลตฟอร์ม CraftNull ในนามของผู้ขายสินค้า/ผู้ให้บริการ</span></p>
</main>
<script>
function setCopy(copy){document.getElementById('copyLabel').textContent=copy?'สำเนา':'ต้นฉบับ';document.querySelectorAll('.copy-switch button').forEach((button,index)=>button.setAttribute('aria-pressed',String(index===(copy?1:0))))}
${autoPrint ? 'addEventListener("load",()=>setTimeout(()=>print(),400));' : ''}
${pdfScript(no)}
</script></body></html>`;
}
function sendHtml(res, html) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': DOC_CSP,
  });
  res.end(html);
}
const shopParty = s => ({
  name: s.settings?.legal_name || s.shop_name, address: s.settings?.address || s.province || '',
  tax_id: s.settings?.tax_id || '', branch: s.settings?.tax_id ? (s.settings?.branch || 'สำนักงานใหญ่') : '',
});
const specLine = sp => ({
  name: `งานพิมพ์ 3 มิติ: ${sp.file}`,
  detail: [sp.material && `${sp.material} ${sp.color || ''}`.trim(), sp.quality, sp.strength && `ความแข็งแรง ${sp.strength}`, sp.dims && `ขนาด ${sp.dims}`, sp.grams && `${sp.grams} g`, sp.time && `เวลาพิมพ์ ${sp.time}`].filter(Boolean).join(' • '),
});

/* ---------- คำขอเอกสารที่มากับคำสั่งซื้อ ---------- */
/* ตรวจและจัดรูปข้อมูลจากหน้าเว็บ (ไม่ขอ = null) */
export function parseTaxRequest(raw, shop) {
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type === 'TAX_INVOICE' ? 'TAX_INVOICE' : raw.type === 'RECEIPT' ? 'RECEIPT' : null;
  if (!type) throw new HttpError(400, 'เลือกรูปแบบเอกสาร: ใบเสร็จรับเงิน หรือ ใบกำกับภาษี');
  if (type === 'TAX_INVOICE' && !shopVatOk(shop)) throw new HttpError(409, 'ร้านนี้ออกใบกำกับภาษี 7% ไม่ได้ เลือกใบเสร็จรับเงิน หรือกลับไปเลือกร้านที่จด VAT');
  const kind = raw.buyer_kind === 'company' ? 'company' : 'person';
  const r = {
    type, kind, name: text(raw.name, 160), branch: kind === 'company' ? (text(raw.branch, 60) || 'สำนักงานใหญ่') : '',
    tax_id: String(raw.tax_id || '').replace(/\D/g, ''), address: text(raw.address, 400), email: text(raw.email, 120).toLowerCase(),
  };
  if (r.name.length < 2) throw new HttpError(400, kind === 'company' ? 'กรอกชื่อบริษัทสำหรับออกเอกสาร' : 'กรอกชื่อ-นามสกุลสำหรับออกเอกสาร');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) throw new HttpError(400, 'กรอกอีเมลสำหรับรับไฟล์เอกสาร');
  if (type === 'TAX_INVOICE' || r.tax_id) {
    if (!validTaxId(r.tax_id)) throw new HttpError(400, 'เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง (13 หลัก)');
  }
  if (type === 'TAX_INVOICE' && r.address.length < 10) throw new HttpError(400, 'กรอกที่อยู่ตามทะเบียนภาษีให้ครบ');
  return r;
}
export async function saveTaxRequest(tx, orderId, r) {
  await tx.query(
    `INSERT INTO order_tax_invoices (order_id, doc_type, issuer, buyer_kind, buyer_name, branch, tax_id, address, email)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [orderId, r.type, r.type === 'TAX_INVOICE' ? 'SHOP' : 'PLATFORM', r.kind, r.name, r.branch, r.tax_id, r.address, r.email]);
}

/* จ่ายเงินแล้ว → ออกเอกสาร (ใบเสร็จ: แพลตฟอร์มออกทันที / ใบกำกับภาษี: สร้างในนามร้านอัตโนมัติ) แล้วอีเมลแจ้งลูกค้า */
export async function issueTaxDocs(tx, orderId) {
  const { rows: [d] } = await tx.query(
    `SELECT t.*, o.order_code, o.total_thb, s.shop_name, s.province, s.settings
       FROM order_tax_invoices t JOIN orders o ON o.id = t.order_id JOIN shops s ON s.shop_code = o.shop_code
      WHERE t.order_id = $1 AND t.status = 'PENDING_PAYMENT' FOR UPDATE OF t`, [orderId]);
  if (!d) return null;
  const tax = d.doc_type === 'TAX_INVOICE';
  const total = Number(d.total_thb), vat = tax ? Math.round(total * 7 / 107 * 100) / 100 : 0;
  const seller = tax ? shopParty(d) : platform();
  const { rows: [r] } = await tx.query(
    `UPDATE order_tax_invoices SET status = 'ISSUED', issued_at = now(), vat_thb = $2, seller = $3,
            doc_no = $4 || '-' || $5 || '-' || lpad(id::text, 4, '0') WHERE id = $1 RETURNING doc_no`,
    [d.id, vat, JSON.stringify(seller), tax ? 'TX' : 'RC', ym()]);
  const label = tax ? 'ใบกำกับภาษี' : 'ใบเสร็จรับเงิน';
  const site = (process.env.APP_URL || '').replace(/\/$/, '');
  sendMail({
    to: d.email,
    subject: `${label} ${r.doc_no} — คำสั่งซื้อ ${d.order_code}`,
    text: `เรียนคุณ ${d.buyer_name}\n\nระบบตรวจสอบการชำระเงินคำสั่งซื้อ ${d.order_code} เรียบร้อยแล้ว และออก${label}เลขที่ ${r.doc_no} ยอด ${money(total)} บาท${vat ? ` (รวมภาษีมูลค่าเพิ่ม ${money(vat)} บาท)` : ''}\n`
      + `ดาวน์โหลดไฟล์ PDF ได้ที่หน้า "คำสั่งซื้อของฉัน"${site ? `: ${site}/orders` : ''}\n\n— CraftNull`,
  }).catch(e => console.error('[mail] ส่งเอกสารไม่สำเร็จ:', e.message));
  return r.doc_no;
}
export const cancelTaxDocs = (tx, orderId) =>
  tx.query(`UPDATE order_tax_invoices SET status = 'CANCELLED' WHERE order_id = $1 AND status = 'PENDING_PAYMENT'`, [orderId]);

/* รายการในเอกสารของคำสั่งซื้อ: ค่าพิมพ์ + ค่าจัดส่ง/นัดรับ (ถ้ามี) — ราคาก่อน VAT แบ่งตามสัดส่วน ผลรวมเท่ายอดก่อน VAT พอดี */
function orderLines(d, total) {
  const pre = total - Number(d.vat_thb), ship = Number(d.shipping_fee_thb) || 0;
  const shipPre = ship > 0 ? Math.round(ship * pre / total * 100) / 100 : 0;
  const lines = [{ ...specLine({ file: d.file_name, material: d.material, color: d.color_name, quality: d.quality, strength: d.strength, dims: d.dims, grams: d.grams, time: d.print_time }),
    qty: d.qty, amount: Math.round((pre - shipPre) * 100) / 100 }];
  if (ship > 0) lines.push({ name: d.delivery_method === 'dropoff' ? 'ค่าบริการนัดรับสินค้า' : 'ค่าจัดส่งสินค้า (ขนส่งเอกชน)', detail: '', qty: 1, amount: shipPre });
  return lines;
}

/* ---------- เส้นทาง ---------- */
export async function handleTaxDocs(db, req, res, parts) {
  const url = new URL(req.url, 'http://x'), autoPrint = url.searchParams.get('print') === '1';

  // GET /api/orders/:code/tax-doc
  if (parts[0] === 'orders' && parts[2] === 'tax-doc' && parts.length === 3 && req.method === 'GET') {
    const user = await currentUser(db, req);
    if (!user) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
    const { rows: [d] } = await db.query(
      `SELECT t.*, o.order_code, o.total_thb, o.buyer_id, o.shop_code, o.file_name, o.material, o.color_name, o.quality, o.strength, o.dims, o.grams, o.print_time, o.qty, o.paid_at,
              o.shipping_fee_thb, o.delivery_method
         FROM order_tax_invoices t JOIN orders o ON o.id = t.order_id WHERE o.order_code = $1`, [text(parts[1], 30)]);
    if (!d || (d.buyer_id !== user.id && d.shop_code !== user.shop_code)) throw new HttpError(404, 'ไม่พบเอกสารของคำสั่งซื้อนี้');
    if (d.status !== 'ISSUED') throw new HttpError(409, d.status === 'CANCELLED' ? 'คำสั่งซื้อนี้ถูกยกเลิก จึงไม่ออกเอกสาร' : 'เอกสารจะออกหลังระบบตรวจสอบการชำระเงินแล้ว');
    const tax = d.doc_type === 'TAX_INVOICE', total = Number(d.total_thb);
    sendHtml(res, renderAccountingDoc({
      title: tax ? 'ใบกำกับภาษี / ใบเสร็จรับเงิน' : 'ใบเสร็จรับเงิน / ใบยืนยันการรับชำระเงิน',
      no: d.doc_no, date: thDate(d.issued_at), seller: d.seller || platform(),
      buyer: { name: d.buyer_name, branch: d.buyer_kind === 'company' ? d.branch : '', address: d.address, tax_id: d.tax_id },
      lines: orderLines(d, total),
      total, vat: Number(d.vat_thb), orderCode: d.order_code, paidAt: thDate(d.paid_at || d.issued_at), autoPrint,
      documentLabel: tax ? 'ใบเสร็จรับเงิน / ใบกำกับภาษี' : 'ใบเสร็จรับเงิน',
      englishLabel: tax ? 'RECEIPT / TAX INVOICE' : 'RECEIPT',
      taxInvoice: tax, byPlatform: !tax,
    }));
    return true;
  }

  if (parts[0] !== 'quotations') return false;
  // POST /api/quotations — ออกใบเสนอราคา
  if (req.method === 'POST' && parts.length === 1) {
    const b = await readJson(req);
    const { rows: [s] } = await db.query('SELECT shop_code, shop_name, province, quality_tier, saas_plan, plan_expires_at, settings, accepting FROM shops WHERE shop_code = $1 AND NOT is_sandbox', [text(b.shop_code, 20)]);
    if (!s) throw new HttpError(404, 'ไม่พบร้านนี้');
    if (!shopQuoteOk(s)) throw new HttpError(403, 'ร้านค้านี้ยังไม่เปิดใช้งานระบบออกใบเสนอราคาอัตโนมัติ');
    const contact = text(b.contact_name, 120), company = text(b.company, 160);
    if (contact.length < 2) throw new HttpError(400, 'กรอกชื่อผู้ติดต่อ');
    const sp = b.spec || {};
    const spec = {
      file: text(sp.file, 300), material: text(sp.material, 10), color: text(sp.color, 40), quality: text(sp.quality, 60), strength: text(sp.strength, 40),
      dims: text(sp.dims, 60), grams: Math.round(Number(sp.grams)) || 0, time: text(sp.time, 40), qty: Math.round(Number(sp.qty)) || 1,
    };
    const total = Math.round(Number(b.total) * 100) / 100;
    if (!spec.file) throw new HttpError(400, 'ไม่พบชื่อไฟล์ชิ้นงาน');
    if (!Number.isFinite(total) || total <= 0 || total > 1_000_000) throw new HttpError(400, 'ยอดเงินไม่ถูกต้อง');
    if (spec.qty < 1 || spec.qty > 500) throw new HttpError(400, 'จำนวนชิ้นต้องอยู่ระหว่าง 1–500');
    // ราคาไม่ต่ำกว่าราคาขั้นต่ำ (เหมือนตอนสร้างคำสั่งซื้อ)
    const { rows: [m] } = await db.query('SELECT price_per_gram_thb::float8 AS ppg FROM shop_materials WHERE shop_code = $1 AND material_type = $2 LIMIT 1', [s.shop_code, spec.material]);
    if (total + 5 < Math.max(60 * spec.qty * 0.92, spec.grams * (m?.ppg || 0))) throw new HttpError(400, 'ยอดเงินต่ำกว่าราคาขั้นต่ำของร้าน ลองประเมินราคาใหม่');
    const user = await currentUser(db, req);
    const token = randomBytes(18).toString('base64url');
    const { rows: [q] } = await db.query(
      `INSERT INTO quotations (token_hash, shop_code, buyer_id, contact_name, company, spec, total_thb, valid_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7, (now() AT TIME ZONE 'Asia/Bangkok')::date + 7) RETURNING id`,
      [sha(token), s.shop_code, user?.id || null, contact, company, JSON.stringify(spec), total]);
    const { rows: [{ quote_no }] } = await db.query(
      `UPDATE quotations SET quote_no = 'QT-' || $2 || '-' || lpad(id::text, 4, '0') WHERE id = $1 RETURNING quote_no`, [q.id, ym()]);
    json(res, 201, { quote_no, url: `/api/quotations/${quote_no}?t=${token}` });
    return true;
  }

  // GET /api/quotations/:no?t=
  if (req.method === 'GET' && parts.length === 2) {
    const t = url.searchParams.get('t') || '';
    const { rows: [q] } = await db.query(
      `SELECT q.*, s.shop_name, s.province, s.settings, s.quality_tier, s.jobs_done, s.rating_avg::float8 AS rating_avg, s.rating_count FROM quotations q JOIN shops s ON s.shop_code = q.shop_code WHERE q.quote_no = $1 AND q.token_hash = $2`,
      [text(parts[1], 30), sha(t)]);
    if (!q) throw new HttpError(404, 'ไม่พบใบเสนอราคานี้ หรือลิงก์ไม่ถูกต้อง');
    const total = Number(q.total_thb), vat = shopVatOk(q) ? Math.round(total * 7 / 107 * 100) / 100 : 0;
    const validUntil = thDate(q.valid_until);
    const escrow = calculateEscrowSplit(q);
    sendHtml(res, renderAccountingDoc({
      title: 'ใบเสนอราคา', no: q.quote_no, date: thDate(q.created_at), seller: shopParty(q),
      buyer: { name: q.company || q.contact_name, contact: q.company ? `ผู้ติดต่อ: ${q.contact_name}` : '' },
      lines: [{ ...specLine(q.spec), qty: q.spec.qty, amount: total - vat }], total, vat, autoPrint,
      orderCode: q.quote_no,
      referenceLabel: 'เลขที่ใบเสนอราคา',
      referenceCode: q.quote_no,
      documentLabel: 'ใบเสนอราคา',
      englishLabel: 'QUOTATION',
      statusLabel: `ยืนราคาถึง ${validUntil}`,
      statusTone: 'info',
      paymentLabel: 'ยังไม่มีการชำระเงิน',
      paymentDetail: `ยืนราคาถึง ${validUntil}`,
      settlement: `${vat ? 'ราคารวมภาษีมูลค่าเพิ่มแล้ว' : 'ร้านไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม ราคานี้ไม่มี VAT'} • เมื่อลูกค้าสั่งพิมพ์ ร้านจะได้รับเงิน ${escrow.upfrontPct}% ตอนเริ่มงาน และส่วนที่เหลือเมื่อลูกค้าได้รับสินค้า`,
      backPath: '/quote',
      backLabel: 'กลับไปหน้าประเมินราคา',
      showVat: vat > 0,
    }));
    return true;
  }
  return false;
}
