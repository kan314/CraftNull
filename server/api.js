/**
 * @file server/api.js
 * @description "พนักงานต้อนรับ" ของระบบหลังบ้าน
 * @access Public (ตัวกระจายคำขอ — แต่ละ handler ตรวจสิทธิ์เอง)
 * @dependencies server/accounts.js, server/passwordReset.js, server/admin.js, server/auth.js, server/db.js, server/demo.js, src/lib/pricing.js,
 *               server/recommend.js, server/reviews.js, server/qc.js, server/storefront.js, server/pricingBaseline.js, server/materials.js,
 *               server/products.js, server/http.js, server/orders.js, server/taxdocs.js, server/orderFiles.js, server/profile.js, server/queues.js,
 *               server/payments.js, server/seller.js, server/showcase.js, server/transfers.js, server/promos.js, server/cartFiles.js,
 *               server/cart.js, server/explore.js, server/blobs.js, server/storage.js, server/site-hero.js, server/categories.js (/api/categories), server/designers.js (/api/designers), server/cnc.js (/api/cnc), server/alliance.js (/api/alliance, /api/collab), server/onboarding.js (/api/user)
 *               API: /api/orders/ORD-1/pay, /api/images, /api/hero-3d (โมเดลหน้าแรก → server/site-hero.js) · ตาราง: shops, showcase_items, images, users
 * ทุกคำขอที่ขึ้นต้นด้วย /api/ จะมาถึงไฟล์นี้ก่อน แล้วถูกส่งต่อไปยังแผนกที่ดูแล:
 *
 *   /api/auth/register, login, demo   → server/accounts.js  (สมัคร/ล็อกอินด้วยรหัสผ่าน, บัญชีตัวอย่าง)
 *   /api/auth/me, logout, google, ...  → server/auth.js      (ใครล็อกอินอยู่, Google/LINE)
 *   /api/orders/:code/payment-qr, verify-slip → server/payments.js (QR พร้อมเพย์ + ตรวจสลิป)
 *   /api/orders/:code/check-expiration, /api/cron/expire-orders → server/order-expiration.js (หมดเวลาชำระ 15 นาที)
 *   /api/cron/purge-files → server/file-retention.js · /api/orders/:code/dispute, /api/cron/release-escrow → server/order-release.js (+ /api/admin/disputes → server/disputes.js)
 *   /api/orders...                     → server/orders.js    (คำสั่งซื้อของผู้ซื้อ + ปุ่มเปลี่ยนสถานะ)
 *   /api/seller/payments/:code/...     → server/payments.js  (ร้านจ่ายค่าแพ็กเกจ / เติมกระเป๋าค่าส่ง ด้วย QR)
 *   /api/seller/...                    → server/seller.js    (หลังบ้านร้าน แยกทีละร้าน + สิทธิ์ตามแพ็กเกจ)
 *   /api/admin/...                     → server/admin.js  (Super Admin: Sudo, ออเดอร์ทดลอง, คอนโซลฐานข้อมูล /admin/database)
 *   ที่เหลือ (ร้าน ผลงาน รูป)           → อยู่ในไฟล์นี้เลย
 *
 * เส้นทางที่อยู่ในไฟล์นี้:
 *   GET  /api/health                  สถานะฐานข้อมูล / AI / บริการไฟล์ (server/outage.js) — ตอบได้แม้ฐานข้อมูลล่ม
 *   GET  /api/shops                   รายชื่อร้าน + สต็อกเส้นพลาสติก
 *   GET  /api/showcase                ผลงานทั้งหมด (กรองได้: category, material, shop)
 *   GET  /api/showcase/:id            ผลงาน 1 ชิ้น
 *   GET  /api/images/:id              ไฟล์รูปที่เก็บในฐานข้อมูล
 *   GET  /api/media/public/...        รูปสาธารณะจากคลังไฟล์บนดิสก์ (server/media.js) — private/* ตอบ 404
 *   POST /api/showcase/:id/image      เปลี่ยนรูปผลงานเป็นรูปถ่ายจริง (ส่งไฟล์ JPEG/PNG/WebP ดิบ ๆ มา)
 *   GET  /api/showcase/:id/mesh       เมชแสดงผล 3 มิติของผลงาน (ไม่ใช่ไฟล์ต้นฉบับ) → server/showcase.js
 *   /api/transfer-requests, /api/seller/transfer-requests → server/transfers.js (ขออนุญาตร้านเจ้าของแบบ)
 *
 * ไฟล์นี้เขียนเป็นฟังก์ชัน (req, res, next) ธรรมดา จึงใช้ได้ทั้งตอนพัฒนา (Vite: npm run dev)
 * และตอนเปิดเว็บจริง (server/index.js: npm start)
 */
import { createHash } from 'node:crypto';
import { handleAccounts, demoAllowed } from './accounts.js';
import { handlePasswordReset } from './passwordReset.js';
import { handleAdmin } from './admin.js';
import { handleAuth } from './auth.js';
import { getDb } from './db.js';
import { ensureDemo } from './demo.js';
import { priceFor } from '../src/lib/pricing.js';
import { handleRecommend, materialsByShop, specFrom } from './recommend.js';
import { handleReviews } from './reviews.js';
import { handleQc } from './qc.js';
import { handleQcAppeal } from './qc-appeal.js';
import { handleStorefront } from './storefront.js';
import { loadPricing } from './pricingBaseline.js';
import { handleMaterials } from './materials.js';
import { handleProducts } from './products.js';
import { assertOrigin, assertSameSite, json, readBody } from './http.js';
import { handleOrders } from './orders.js';
import { handleTaxDocs } from './taxdocs.js';
import { handleDocVendor } from './doc-pdf.js';
import { deleteMedia, handleMedia, mediaKeyOf } from './media.js';
import { handleOrderFiles } from './orderFiles.js';
import { handleProfile } from './profile.js';
import { handleQueues, shopQueues } from './queues.js';
import { handlePayments } from './payments.js';
import { handleOrderExpiry, startExpirySweep } from './order-expiration.js';
import { handleFileRetention, startFileRetentionSweep } from './file-retention.js';
import { handleOrderRelease, startReleaseSweep } from './order-release.js'; import { handleCategories } from './categories.js'; import { handleClients } from './clients.js'; import { handleDesigners } from './designers.js'; import { handleCnc } from './cnc.js'; import { handleAlliance } from './alliance.js'; import { handleOnboarding } from './onboarding.js';
import { handleSeller } from './seller.js';
import { handleBoost } from './boost.js';
import { handleDirectory } from './seo-pages.js';
import { handleMesh, handleWorks, ITEM_SQL, itemOut, SHOP_COLS, shopOut, sniff } from './showcase.js';
import { handleTransfers } from './transfers.js';
import { handlePromos } from './promos.js';
import { handleCartFiles } from './cartFiles.js';
import { handleCart } from './cart.js';
import { handleExplore } from './explore.js';
import { handleSiteHero } from './site-hero.js';
import { deleteBlobs, dropImages, insertImage } from './blobs.js';
import { readBlob } from './storage.js';
import { healthReport, isServiceDown, MAINT_MESSAGE } from './outage.js';

const MAX_UPLOAD = 5 * 1024 * 1024;   // รูปใหญ่สุด 5 MB

/* เตรียมบัญชีตัวอย่างครั้งเดียวตอนมีคำขอแรก (ถ้าล้มเหลว ครั้งหน้าจะลองใหม่) */
let demoReady = null;
const prepareDemo = db => (demoReady ??= ensureDemo(db).catch(e => { demoReady = null; console.error('[demo]', e.message); }));

/* ใครอัปโหลดรูปได้: ถ้าตั้ง ADMIN_TOKEN ไว้ ต้องแนบรหัสนี้มา / ถ้าไม่ได้ตั้ง ให้เฉพาะคนที่ใช้เครื่องเซิร์ฟเวอร์เอง */
function mayUpload(req) {
  const token = process.env.ADMIN_TOKEN;
  if (token) return req.headers.authorization === `Bearer ${token}`;
  if (process.env.NODE_ENV === 'production') return false;   // [RULE] หลัง Cloudflare Tunnel ทุกคำขออาจดูเหมือนมาจาก 127.0.0.1 — production ต้องใช้ ADMIN_TOKEN
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
}

/* ===== ตัวจัดการหลัก: ทุกคำขอ /api/ เริ่มที่นี่ ===== */
export async function handleApi(req, res, next) {
  const url = new URL(req.url, 'http://local');
  if (!url.pathname.startsWith('/api/')) return next?.();     // ไม่ใช่ API → ให้ส่วนอื่น (หน้าเว็บ) จัดการ
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // "/api/orders/ORD-1/pay" → ['orders', 'ORD-1', 'pay']
  try {
    // ตรวจสถานะก่อนเปิดฐานข้อมูล — ฐานข้อมูลล่มก็ยังตอบได้
    if (req.method === 'GET' && parts[0] === 'health' && parts.length === 1) return json(res, 200, await healthReport());
    const db = await getDb();
    startExpirySweep(getDb);   // กวาดคำสั่งซื้อที่หมดเวลาชำระทุก 1 นาที (เริ่มครั้งเดียว)
    startReleaseSweep(getDb);   // ยืนยันรับสินค้าอัตโนมัติ 7 วันหลังร้านแจ้งจัดส่ง (ปล่อยเงินงวดสอง)
    startFileRetentionSweep(getDb);   // ลบไฟล์ 3D ลูกค้าเมื่อปิดงานครบ FILE_RETENTION_DAYS (ไม่ตั้ง = ปิด)
    if (demoAllowed()) await prepareDemo(db);
    await loadPricing(db);   // ราคากลางของ Admin + รุ่นเครื่องพิมพ์ (โหลดครั้งแรกครั้งเดียว)

    // คำขอที่ "เปลี่ยนข้อมูล" ต้องมาจากเว็บเราเองและส่งเป็น JSON (กันเว็บอื่นแอบสั่งแทนผู้ใช้)
    // ยกเว้นการอัปโหลดรูป ซึ่งส่งไฟล์ดิบและมีด่านรหัสผู้ดูแลของมันเอง
    // สลิปโอนเงินส่งเป็นไฟล์รูปดิบ (ไม่ใช่ JSON) จึงตรวจแค่ว่ามาจากเว็บเราเอง
    const isUpload = parts[0] === 'showcase' && parts[2] === 'image';
    const isWorkPhoto = parts[0] === 'seller' && parts[1] === 'works' && ['image', 'model', 'mesh'].includes(parts[3]);   // รูป / ไฟล์ 3 มิติ / เมช ของผลงาน ส่งเป็นไฟล์ดิบ
    const isOrderFile = (parts[0] === 'orders' && ['files', 'ai-qc'].includes(parts[2])) || (parts[0] === 'reviews' && parts[2] === 'photos');   // ไฟล์ 3 มิติของคำสั่งซื้อ / รูปรีวิว ส่งเป็นไฟล์ดิบ
    const isSlip = parts.at(-1) === 'verify-slip' && (parts[0] === 'orders' || (parts[0] === 'seller' && parts[1] === 'payments'));
    const isShopImage = req.method === 'POST' && parts[0] === 'seller' && parts[1] === 'storefront' && ['banner', 'avatar'].includes(parts[2]);   // ภาพปก / โลโก้ร้าน ส่งเป็นไฟล์ดิบ
    const isCartFile = req.method === 'POST' && parts[0] === 'cart-files' && parts.length === 1;   // ไฟล์ 3D ของงานในตะกร้า ส่งเป็นไฟล์ดิบ
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && !isUpload) (isSlip || isWorkPhoto || isOrderFile || isShopImage || isCartFile ? assertOrigin(req) : assertSameSite(req));

    // ส่งต่อให้แผนกต่าง ๆ — แผนกไหนรับเรื่องจะตอบ true แล้วจบตรงนี้
    if (await handleAccounts(db, req, res, parts)) return;
    if (await handlePasswordReset(db, req, res, parts)) return;
    if (await handleAuth(db, req, res, url, parts)) return;
    if (await handleProfile(db, req, res, parts) || await handleOnboarding(db, req, res, parts)) return;
    if (await handleMedia(req, res, parts)) return;            // รูปสาธารณะจากคลังไฟล์ STORAGE_ROOT_DIR/public (server/media.js)
    if (await handleDocVendor(req, res, parts)) return;        // ไฟล์ html2canvas / jsPDF ของปุ่มดาวน์โหลด PDF (server/doc-pdf.js)
    if (await handleTaxDocs(db, req, res, parts)) return;
    if (await handleOrderFiles(db, req, res, parts)) return;
    if (await handleReviews(db, req, res, parts)) return;
    if (await handleQc(db, req, res, parts)) return;
    if (await handleQcAppeal(db, req, res, parts)) return;   // คำร้องโต้แย้งผล AI QC (ร้าน pro) + หน้าแอดมิน (server/qc-appeal.js)
    if (await handleMaterials(db, req, res, parts)) return;
    if (await handleSiteHero(db, req, res, parts)) return;   // โมเดล 3D หน้าแรก + หน้าแอดมินเปลี่ยนโมเดล
    if (await handleExplore(db, req, res, parts)) return;    // ฟีดหน้าสำรวจ: ผลงาน + สินค้าพร้อมขาย (server/explore.js)
    if (await handleProducts(db, req, res, parts)) return;   // สินค้าหน้าร้าน + สั่งซื้อจากตะกร้า (server/products.js)
    if (await handlePromos(db, req, res, parts)) return;     // โค้ดส่วนลด: ตรวจโค้ด + โค้ดของร้าน (server/promos.js)
    if (await handleCartFiles(db, req, res, parts)) return;  // ไฟล์ 3D ของงานในตะกร้า (server/cartFiles.js)
    if (await handleCart(db, req, res, parts)) return;       // ตะกร้าของผู้ใช้ที่ล็อกอิน (server/cart.js)
    if (await handleRecommend(db, req, res, url, parts)) return;
    if (await handleDirectory(db, req, res, parts)) return;
    if (await handleOrderRelease(db, req, res, parts) || await handleCategories(db, req, res, parts) || await handleClients(db, req, res, parts) || await handleDesigners(db, req, res, parts) || await handleCnc(db, req, res, parts) || await handleAlliance(db, req, res, parts)) return;   // แจ้งปัญหา + ยืนยันอัตโนมัติ / หมวดหมู่ผลงาน
    if (await handleFileRetention(db, req, res, parts)) return;   // /api/cron/purge-files (server/file-retention.js)
    if (await handleOrderExpiry(db, req, res, parts)) return;   // หมดเวลาชำระ → Soft-Cancel (server/order-expiration.js)
    if (await handlePayments(db, req, res, parts)) return;
    if (await handleOrders(db, req, res, parts)) return;
    if (await handleTransfers(db, req, res, url, parts)) return;
    if (await handleBoost(db, req, res, parts)) return;
    if (await handleSeller(db, req, res, parts)) return;
    if (await handleWorks(db, req, res, url, parts)) return;
    if (await handleStorefront(db, req, res, url, parts)) return;
    if (await handleMesh(db, req, res, parts)) return;
    if (await handleQueues(db, req, res, parts)) return;
    if (await handleAdmin(db, req, res, url, parts)) return;

    // ร้านทั้งหมด (รวมร้านที่ปิดรับงานชั่วคราว ให้หน้าร้านเปิดดูได้) — เฉพาะร้านที่มีบัญชีผู้ใช้จริงเป็นเจ้าของ
    if (req.method === 'GET' && parts[0] === 'shops' && parts.length === 1) {
      const [{ rows }, mats] = await Promise.all([db.query(`SELECT ${SHOP_COLS} FROM shops s INNER JOIN users u ON u.id = s.user_id WHERE NOT s.is_sandbox ORDER BY s.created_at, s.shop_code`), materialsByShop(db)]);
      return json(res, 200, rows.map(r => ({ ...shopOut(r), materials: mats[r.shop_code] || [] })));
    }

    /* GET /api/shops/available — ร้านที่เปิดรับงานอยู่ทุกร้านในระบบ (INNER JOIN users) + คิวปัจจุบัน + ราคาประเมิน
       ส่งสเปกชิ้นงานมาด้วยเพื่อให้คิดราคาด้วยสูตรเดียวกับหน้าเว็บ (src/lib/pricing.js):
         ?mat=PLA&quality=standard&strength=display&qty=1&volume=<mm³>&area=<mm²>&x=&y=&z=<mm>&supports=0
       ไม่ส่งสเปก = ได้รายชื่อร้าน + คิว (estimate = null) / ร้านที่พิมพ์สเปกนี้ไม่ได้ได้ estimate.why บอกเหตุผล */
    if (req.method === 'GET' && parts[0] === 'shops' && parts[1] === 'available' && parts.length === 2) {
      const [{ rows }, mats, queues] = await Promise.all([
        db.query(`SELECT ${SHOP_COLS} FROM shops s INNER JOIN users u ON u.id = s.user_id WHERE s.accepting = true AND NOT s.is_sandbox ORDER BY s.created_at, s.shop_code`),
        materialsByShop(db), shopQueues(db)]);
      const q = url.searchParams, num = k => Number(q.get(k)), spec = specFrom(q, num);
      res.setHeader('Cache-Control', 'no-store');
      return json(res, 200, rows.map(r => {
        const shop = { ...shopOut(r), materials: mats[r.shop_code] || [] }, qu = queues[r.shop_code] || { wait_h: 0, ahead: 0, printers: 1 };
        let estimate = null;
        if (spec) { const p = priceFor(shop, spec); estimate = p.why ? { why: p.why } : { total: p.total, unit: Math.round(p.unit * 100) / 100, grams: Math.round(p.grams * 10) / 10, hours: Math.round(p.hours * 100) / 100 }; }
        return { ...shop, queue: { wait_h: qu.wait_h, ahead: qu.ahead, printers: qu.printers }, estimate };
      }));
    }

    if (req.method === 'GET' && parts[0] === 'showcase' && parts.length === 1) {
      const where = [], params = [];
      for (const [key, col] of [['category', 'i.category'], ['material', 'i.material_used'], ['shop', 'i.shop_code']]) {
        const v = url.searchParams.get(key);
        if (v) { params.push(v); where.push(`${col} = $${params.length}`); }
      }
      const { rows } = await db.query(`${ITEM_SQL}${where.map(w => ' AND ' + w).join('')} ORDER BY i.sort_order, i.created_at DESC, i.showcase_id DESC`, params);
      return json(res, 200, rows.map(itemOut));
    }

    if (req.method === 'GET' && parts[0] === 'showcase' && parts.length === 2) {
      const id = Number(parts[1]);
      if (!Number.isInteger(id)) return json(res, 400, { error: 'รหัสผลงานไม่ถูกต้อง' });
      const { rows: [r] } = await db.query(`${ITEM_SQL} AND i.showcase_id = $1`, [id]);
      return r ? json(res, 200, itemOut(r)) : json(res, 404, { error: 'ไม่พบผลงานนี้' });
    }

    if (req.method === 'GET' && parts[0] === 'images' && parts.length === 2) {
      const id = Number(parts[1]);
      if (!Number.isInteger(id)) return json(res, 400, { error: 'รหัสรูปไม่ถูกต้อง' });
      const { rows: [img] } = await db.query('SELECT mime_type, bytes, storage_key FROM images WHERE id = $1', [id]);
      if (!img) return json(res, 404, { error: 'ไม่พบรูปนี้' });
      const bytes = await readBlob(img.bytes, img.storage_key);   // ในฐานข้อมูล หรือดิสก์/S3 (server/storage.js)
      const etag = '"' + createHash('sha1').update(bytes).digest('base64url') + '"';
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
      res.setHeader('Content-Type', img.mime_type);
      res.setHeader('Content-Length', bytes.length);
      return res.end(bytes);
    }

    if (req.method === 'POST' && parts[0] === 'showcase' && parts[2] === 'image' && parts.length === 3) {
      if (!mayUpload(req)) return json(res, 403, { error: 'ไม่มีสิทธิ์อัปโหลดรูป' });
      const id = Number(parts[1]);
      if (!Number.isInteger(id)) return json(res, 400, { error: 'รหัสผลงานไม่ถูกต้อง' });
      const body = await readBody(req, MAX_UPLOAD);
      const mime = sniff(body);
      if (!mime) return json(res, 415, { error: 'รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP' });
      const width = Number(url.searchParams.get('width')) || null, height = Number(url.searchParams.get('height')) || null;
      let gone = [], oldPath = null;
      const out = await db.transaction(async tx => {
        const { rows: [item] } = await tx.query('SELECT image_id, image_path, title FROM showcase_items WHERE showcase_id = $1 FOR UPDATE', [id]);
        if (!item) return null;
        const imgId = await insertImage(tx, { mime, buf: body, width, height, alt: item.title });
        await tx.query('UPDATE showcase_items SET image_id = $1, image_path = NULL, ratio = COALESCE($2, ratio) WHERE showcase_id = $3',
          [imgId, width && height ? Math.round(height / width * 100) / 100 : null, id]);
        gone = await dropImages(tx, [item.image_id]);
        oldPath = item.image_path;
        return imgId;
      });
      await deleteBlobs(gone);
      await deleteMedia([mediaKeyOf(oldPath)]);
      return out ? json(res, 201, { image_url: `/api/images/${out}` }) : json(res, 404, { error: 'ไม่พบผลงานนี้' });
    }

    return json(res, 404, { error: 'ไม่พบ API นี้' });
  } catch (e) {
    // error ที่ตั้งใจ (HttpError) → ส่งข้อความภาษาไทยให้ผู้ใช้อ่าน / error อื่น → จดไว้ในหน้าจอเซิร์ฟเวอร์ และตอบแบบกลาง ๆ
    if (e.status) return json(res, e.status, { error: e.message });
    // [RULE] PC หลังบ้าน (ฐานข้อมูล / ไฟล์) ไม่ตอบ → 503 + ข้อความไทย ไม่ใช่ 500 — หน้าเว็บบอกผู้ใช้ให้รอสักครู่
    if (isServiceDown(e)) {
      console.warn('[api] backend unreachable:', e.code || '', e.message);
      res.setHeader('Retry-After', '30');
      return json(res, 503, { error: MAINT_MESSAGE, maintenance: true });
    }
    console.error('[api]', e);
    return json(res, 500, { error: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' });
  }
}
