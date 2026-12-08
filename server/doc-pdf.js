/**
 * @file server/doc-pdf.js
 * @description ปุ่ม "พิมพ์เอกสาร" + "ดาวน์โหลด PDF" ของหน้าเอกสารบัญชี (ใบเสนอราคา / ใบวางบิล / ใบเสร็จ / ใบกำกับภาษี)
 *              และส่งไฟล์ html2canvas + jsPDF จาก node_modules ของเราเอง (ไม่พึ่ง CDN)
 * @access Public (ไฟล์ไลบรารีอย่างเดียว ไม่มีข้อมูลผู้ใช้) — ตัวเอกสารยังตรวจสิทธิ์ที่ server/taxdocs.js / server/seller-docs.js
 * @dependencies html2canvas, jspdf (node_modules), server/http.js
 *
 * GET /api/doc-vendor/html2canvas.js | /api/doc-vendor/jspdf.js   → ไฟล์ UMD (cache 1 วัน)
 * [PROCESS] กด "ดาวน์โหลด PDF" → โหลดไลบรารีครั้งแรก → จับภาพ #invoice-paper ที่ scale 2 (ตัวอักษรไทยคม)
 *           → ตัดเป็นหน้า A4 → ดาวน์โหลด <เลขเอกสาร>-<original|copy>.pdf ทันที
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { HttpError } from './http.js';

const require = createRequire(import.meta.url);
// [RULE] ส่งได้เฉพาะ 2 ไฟล์นี้เท่านั้น (ชื่อตายตัว กันการขอไฟล์อื่นใน node_modules)
const VENDOR = {
  'html2canvas.js': () => require.resolve('html2canvas/dist/html2canvas.min.js'),
  'jspdf.js': () => require.resolve('jspdf/dist/jspdf.umd.min.js'),
};
const cache = new Map();

/** CSP ของหน้าเอกสาร: เพิ่มสคริปต์จากเว็บเราเอง + รูป data:/blob: (html2canvas วาด SVG ผ่าน data URL) */
export const DOC_CSP = "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
  + "script-src 'unsafe-inline' 'self'; img-src 'self' data: blob:";

export async function handleDocVendor(req, res, parts) {
  if (parts[0] !== 'doc-vendor' || parts.length !== 2) return false;
  if (req.method !== 'GET' || !Object.hasOwn(VENDOR, parts[1])) throw new HttpError(404, 'ไม่พบไฟล์');
  if (!cache.has(parts[1])) cache.set(parts[1], await readFile(VENDOR[parts[1]]()));
  res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.end(cache.get(parts[1]));
  return true;
}

const ICON_PRINT = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 7V2.8h9V7M5 14H3.5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 3.5 7h13A1.5 1.5 0 0 1 18 8.5v4a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M5 11h10v6H5zM15 9.5h.01"/></svg>';
const ICON_DOWNLOAD = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3.5 16.5h13"/></svg>';

/** ปุ่มคู่ในแถบบนขวา: ซ้าย = พิมพ์ (ปุ่มขอบ) / ขวา = ดาวน์โหลด PDF (ปุ่มน้ำเงิน) */
export const docButtons = () => `
    <button class="action" type="button" onclick="print()">${ICON_PRINT}พิมพ์เอกสาร</button>
    <button class="action primary" type="button" id="pdfBtn" onclick="downloadPdf()">${ICON_DOWNLOAD}<span>ดาวน์โหลด PDF</span></button>`;

/** สไตล์เสริม: hover ปุ่ม + วงหมุนตอนสร้างไฟล์ */
export const DOC_BTN_CSS = `.action:hover{background:#f8fafc}.action.primary:hover{background:#1e40af;border-color:#1e40af}
.action[disabled]{opacity:.75;cursor:progress}.spin{width:15px;height:15px;border:2px solid #ffffff66;border-top-color:#fff;border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}`;

/** สคริปต์สร้าง PDF จริง — docNo มาจากเซิร์ฟเวอร์ (ทำความสะอาดชื่อไฟล์แล้ว) */
export function pdfScript(docNo) {
  const base = JSON.stringify(String(docNo || 'document').replace(/[^A-Za-z0-9-]/g, '') || 'document');
  return `
function loadLib(src){return new Promise((ok,bad)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>bad(new Error('โหลดตัวสร้าง PDF ไม่สำเร็จ'));document.head.appendChild(s)})}
async function downloadPdf(){
  const btn=document.getElementById('pdfBtn'),label=btn.querySelector('span'),old=label.textContent,icon=btn.querySelector('svg');
  btn.disabled=true;label.textContent='กำลังสร้างไฟล์ PDF...';const sp=document.createElement('i');sp.className='spin';icon.replaceWith(sp);
  try{
    if(!window.html2canvas)await loadLib('/api/doc-vendor/html2canvas.js');
    if(!window.jspdf)await loadLib('/api/doc-vendor/jspdf.js');
    await document.fonts.ready;
    const paper=document.getElementById('invoice-paper');
    const canvas=await html2canvas(paper,{scale:2,backgroundColor:'#ffffff',useCORS:true,logging:false});
    const pdf=new jspdf.jsPDF({unit:'mm',format:'a4',orientation:'portrait',compress:true});
    const W=210,H=297,imgH=canvas.height*W/canvas.width,img=canvas.toDataURL('image/jpeg',0.95);
    // [RULE] เอกสารยาวเกิน 1 หน้า → ตัดต่อหน้า A4 ด้วยการเลื่อนภาพเดียวกันขึ้นทีละหน้า
    for(let y=0;y<imgH-0.5;y+=H){if(y)pdf.addPage();pdf.addImage(img,'JPEG',0,-y,W,imgH)}
    const copy=document.getElementById('copyLabel').textContent.trim()==='สำเนา'?'copy':'original';
    pdf.save(${base}+'-'+copy+'.pdf');
  }catch(e){alert(e.message||'สร้าง PDF ไม่สำเร็จ ลองกด "พิมพ์เอกสาร" แล้วเลือกบันทึกเป็น PDF แทน')}
  finally{btn.disabled=false;label.textContent=old;sp.replaceWith(icon)}
}`;
}
