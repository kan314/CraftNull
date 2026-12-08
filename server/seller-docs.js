/**
 * @file server/seller-docs.js
 * @description เอกสารของร้าน (Pro Studio): ใบเสนอราคา / ใบแจ้งหนี้ / ใบกำกับภาษี / ใบเสร็จ เป็นหน้า HTML ให้กดพิมพ์หรือบันทึก PDF
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/http.js, server/plans.js, server/taxdocs.js
 *               ตาราง: orders
 */
import { HttpError, text } from './http.js';
import { requireFeature } from './plans.js';
import { DOC_CSP } from './doc-pdf.js';
import { renderAccountingDoc, shopVatOk } from './taxdocs.js';

/* ---------- เอกสาร (Pro Studio): หน้า HTML ที่กดพิมพ์ / บันทึกเป็น PDF จากเบราว์เซอร์ได้ ---------- */
const DOCS = { quote: 'ใบเสนอราคา', invoice: 'ใบวางบิล / ใบแจ้งหนี้', tax: 'ใบเสร็จรับเงิน / ใบกำกับภาษี' };
const thDate = date => new Date(date).toLocaleDateString('th-TH', { dateStyle: 'long', timeZone: 'Asia/Bangkok' });
function documentHtml(type, shop, order) {
  const settings = shop.settings || {};
  const total = Number(order.total_thb);
  const taxInvoice = type === 'tax';
  const vat = settings.vat_registered ? Math.round(total * 7 / 107 * 100) / 100 : 0;
  const no = `${{ quote: 'QT', invoice: 'IV', tax: 'TX' }[type]}-${order.order_code.slice(4)}`;
  const date = thDate(new Date());
  const paidAt = order.paid_at ? thDate(order.paid_at) : '';
  const quoteValidUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const dateText = type === 'quote' ? thDate(quoteValidUntil) : paidAt;
  const seller = {
    name: settings.legal_name || shop.shop_name,
    address: settings.address || shop.province || '',
    tax_id: settings.tax_id || '',
    branch: settings.tax_id ? settings.branch || 'สำนักงานใหญ่' : '',
  };
  const totalBeforeTax = Math.round((total - vat) * 100) / 100;
  return renderAccountingDoc({
    title: DOCS[type],
    no,
    date,
    seller,
    buyer: { name: order.ship_name || 'ลูกค้าคำสั่งซื้อ', address: order.ship_address || '' },
    lines: [{
      name: `งานพิมพ์ 3 มิติ: ${order.file_name}`,
      detail: [`วัสดุ ${order.material} ${order.color_name}`, `${order.grams} g`, `รหัสงาน ${order.order_code}`].join(' • '),
      qty: order.qty,
      amount: totalBeforeTax,
    }],
    total,
    vat,
    orderCode: order.order_code,
    paidAt: dateText,
    documentLabel: DOCS[type],
    englishLabel: { quote: 'QUOTATION', invoice: 'BILLING / INVOICE', tax: 'RECEIPT / TAX INVOICE' }[type],
    taxInvoice,
    statusLabel: type === 'quote' ? `ยืนราคาถึง ${thDate(quoteValidUntil)}` : 'ชำระเงินเรียบร้อยแล้ว',
    statusTone: type === 'quote' ? 'info' : 'success',
    paymentLabel: type === 'quote' ? 'ยังไม่มีการชำระเงิน' : 'ชำระผ่านบัญชีพักเงินกลาง CraftNull (Escrow)',
    paymentDetail: type === 'quote' ? `ยืนราคาถึง ${thDate(quoteValidUntil)}` : paidAt ? `ชำระเมื่อ ${paidAt}` : '',
    settlement: type === 'quote' ? 'ราคานี้ยืนยันภายใน 7 วัน' : taxInvoice ? 'ราคารวมภาษีมูลค่าเพิ่มแล้ว' : 'เอกสารประกอบคำสั่งซื้อที่ชำระผ่านระบบพักเงินกลาง CraftNull',
    backPath: '/dashboard?tab=queue',
    backLabel: 'กลับไปหน้าจัดการคำสั่งซื้อ',
  });
}
/**
 * GET /api/seller/documents/:order_code?type=quote|invoice|tax|receipt → หน้า HTML ให้กดพิมพ์ / บันทึก PDF
 * @param {object} ctx { db, req, res, what, id, sub, reply, user, row, plan, shop } — สร้างใน handleSeller หลังตรวจว่าเป็นเจ้าของร้าน
 * @returns {Promise<boolean>} true = ตอบคำขอแล้ว
 */
export async function handleSellerDocs(ctx) {
  const { db, req, res, what, id, row, plan, shop } = ctx;
  // ---------- เอกสาร (Pro Studio) ----------
  if (req.method === 'GET' && what === 'documents' && id) {
    requireFeature(plan, 'documents');
    const type = new URL(req.url, 'http://x').searchParams.get('type') || 'tax';
    if (!DOCS[type]) throw new HttpError(400, 'ชนิดเอกสารไม่ถูกต้อง');
    const { rows: [o] } = await db.query(`SELECT * FROM orders WHERE order_code = $1 AND shop_code = $2 AND status <> 'awaiting_payment'`, [text(id, 30), shop]);
    if (!o) throw new HttpError(404, 'ไม่พบงานนี้ในร้านคุณ');
    // ใบกำกับภาษีออกได้เฉพาะร้านที่จด VAT จริง (Verified Pro + จดภาษีมูลค่าเพิ่ม + เลขผู้เสียภาษี 13 หลัก)
    if (type === 'tax' && !shopVatOk(row)) throw new HttpError(403, 'ร้านยังไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม จึงออกใบกำกับภาษีไม่ได้ ตั้งค่าได้ที่ "ตั้งค่าร้านและเอกสาร"');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': DOC_CSP });
    res.end(documentHtml(type, row, o));
    return true;
  }
  return false;
}
