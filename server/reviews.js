/**
 * @file server/reviews.js
 * @description รีวิวร้านจากลูกค้าจริง (ตาราง shop_reviews + review_photos)
 * @access Public (อ่านรีวิว) / Private (User — ต้องล็อกอิน) (เขียนรีวิวเฉพาะคำสั่งซื้อที่ได้รับของแล้ว)
 * @dependencies server/http.js, server/sessions.js, server/showcase.js, server/blobs.js
 *               API: /api/images
 *               ตาราง: orders, shop_reviews, shops, review_photos, users
 *
 * POST /api/orders/:code/review   { rating_quality, rating_accuracy, rating_on_time (1–5), comment }
 *      ได้เฉพาะผู้ซื้อเจ้าของคำสั่งซื้อ / หลังยืนยันรับของแล้ว (completed_paid_100) / 1 รีวิวต่อคำสั่งซื้อ (ซ้ำ = 409)
 *      บันทึกแล้ว trigger ใน schema.sql คำนวณ rating_avg / rating_count / on_time_delivery_rate ของร้านใหม่ทันที
 * POST /api/reviews/:id/photos     ไฟล์รูปดิบ JPEG/PNG/WebP ไม่เกิน 5 MB — เจ้าของรีวิวเท่านั้น สูงสุด 3 รูป
 * GET  /api/shops/:code/reviews    รีวิวทั้งหมดของร้าน (สาธารณะ) ชื่อลูกค้าแสดงแบบย่อ เช่น "สมชาย ใ."
 */

import { HttpError, json, readBody, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { sniff } from './showcase.js';
import { insertImage } from './blobs.js';

const MAX_PHOTOS = 3, MAX_PHOTO = 5 * 1024 * 1024;
const star = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
/* ชื่อลูกค้าแบบย่อ: ชื่อแรกเต็ม + อักษรแรกของนามสกุล */
const maskName = n => {
  const [a = 'ลูกค้า', b] = String(n || '').trim().split(/\s+/);
  return b ? `${a} ${[...b][0]}.` : a;
};

export const reviewOut = r => ({
  id: r.id, order_id: r.order_code, rating: Number(r.rating),
  rating_quality: r.rating_quality, rating_accuracy: r.rating_accuracy, rating_on_time: r.rating_on_time,
  comment: r.comment, created_at: r.created_at, buyer: maskName(r.buyer_name),
  material: r.material, photos: (r.photo_ids || []).filter(Boolean).map(id => `/api/images/${id}`),
});

export async function handleReviews(db, req, res, parts) {
  // ---------- ลูกค้าเขียนรีวิว ----------
  if (req.method === 'POST' && parts[0] === 'orders' && parts[2] === 'review' && parts.length === 3) {
    const user = await requireUser(db, req);
    const body = await readJson(req);
    const q = star(body.rating_quality), a = star(body.rating_accuracy), t = star(body.rating_on_time);
    if (!q || !a || !t) throw new HttpError(400, 'ให้ดาว 1–5 ดวงให้ครบทั้ง 3 หัวข้อ');
    const comment = text(body.comment, 1000);
    const { rows: [o] } = await db.query('SELECT id, buyer_id, shop_code, status, is_test_order FROM orders WHERE order_code = $1', [text(parts[1], 30)]);
    if (!o || o.buyer_id !== user.id) throw new HttpError(404, 'ไม่พบคำสั่งซื้อนี้');
    if (o.is_test_order) throw new HttpError(409, 'ออเดอร์ทดลองระบบรีวิวร้านไม่ได้ (ไม่นับในคะแนนร้าน)');
    if (o.status !== 'completed_paid_100') throw new HttpError(409, 'รีวิวได้หลังกดยืนยันรับสินค้าแล้วเท่านั้น');
    const { rows: [r] } = await db.query(
      `INSERT INTO shop_reviews (order_id, shop_code, buyer_id, rating_quality, rating_accuracy, rating_on_time, comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (order_id) DO NOTHING RETURNING id, rating`,
      [o.id, o.shop_code, user.id, q, a, t, comment]);
    if (!r) throw new HttpError(409, 'คำสั่งซื้อนี้รีวิวไปแล้ว');
    const { rows: [s] } = await db.query('SELECT rating_avg::float8 AS rating_avg, rating_count FROM shops WHERE shop_code = $1', [o.shop_code]);
    return json(res, 201, { id: r.id, rating: Number(r.rating), shop: s }), true;
  }

  // ---------- แนบรูปประกอบรีวิว ----------
  if (req.method === 'POST' && parts[0] === 'reviews' && parts[2] === 'photos' && parts.length === 3) {
    const user = await requireUser(db, req);
    const id = Number(parts[1]);
    const { rows: [rv] } = Number.isInteger(id) ? await db.query('SELECT id, buyer_id FROM shop_reviews WHERE id = $1', [id]) : { rows: [] };
    if (!rv || rv.buyer_id !== user.id) throw new HttpError(404, 'ไม่พบรีวิวนี้');
    const body = await readBody(req, MAX_PHOTO);
    const mime = sniff(body);
    if (!mime || mime === 'image/svg+xml') throw new HttpError(415, 'รองรับเฉพาะรูป JPEG, PNG หรือ WebP');
    const url = await db.transaction(async tx => {
      const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM review_photos WHERE review_id = $1', [id]);
      if (n >= MAX_PHOTOS) throw new HttpError(400, `แนบรูปได้สูงสุด ${MAX_PHOTOS} รูปต่อรีวิว`);
      const imgId = await insertImage(tx, { mime, buf: body, alt: 'รูปจากรีวิวลูกค้า' });
      await tx.query('INSERT INTO review_photos (review_id, image_id, position) VALUES ($1,$2,$3)', [id, imgId, n]);
      return `/api/images/${imgId}`;
    });
    return json(res, 201, { url }), true;
  }

  // ---------- รีวิวทั้งหมดของร้าน (สาธารณะ) ----------
  if (req.method === 'GET' && parts[0] === 'shops' && parts[2] === 'reviews' && parts.length === 3) {
    const code = text(parts[1], 30);
    const { rows: [s] } = await db.query(
      `SELECT rating_avg::float8 AS rating_avg, rating_count, on_time_delivery_rate::float8 AS on_time_delivery_rate,
              print_defect_rate::float8 AS print_defect_rate, jobs_done FROM shops WHERE shop_code = $1 AND NOT is_sandbox`, [code]);
    if (!s) throw new HttpError(404, 'ไม่พบร้านนี้');
    const { rows } = await db.query(
      `SELECT r.*, o.order_code, o.material, u.name AS buyer_name,
              array_agg(p.image_id ORDER BY p.position) AS photo_ids
         FROM shop_reviews r JOIN orders o ON o.id = r.order_id JOIN users u ON u.id = r.buyer_id
         LEFT JOIN review_photos p ON p.review_id = r.id
        WHERE r.shop_code = $1 GROUP BY r.id, o.order_code, o.material, u.name ORDER BY r.created_at DESC, r.id DESC LIMIT 100`, [code]);
    // แจกแจงจำนวนรีวิวตามดาว (ปัดดาวเฉลี่ยของแต่ละรีวิว)
    const dist = [5, 4, 3, 2, 1].map(n => ({ stars: n, count: rows.filter(r => Math.round(Number(r.rating)) === n).length }));
    res.setHeader('Cache-Control', 'no-store');
    // order_id ใช้ภายในเท่านั้น ไม่เปิดเผยเลขคำสั่งซื้อของลูกค้าต่อสาธารณะ
    return json(res, 200, { summary: s, distribution: dist, reviews: rows.map(r => ({ ...reviewOut(r), order_id: undefined })) }), true;
  }
  return false;
}
