/**
 * @file server/materials.js
 * @description ฐานข้อมูลวัสดุกลาง (materials_catalog) + คำขอวัสดุที่ยังไม่มีร้านรับ
 * @access Public (GET) / Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN) (แก้ราคากลาง)
 * @dependencies server/http.js, server/mail.js, server/pricingBaseline.js, server/sessions.js, src/data/catalog.js
 *               ตาราง: material_requests, users
 *
 * GET  /api/materials           วัสดุทั้งหมด 3 เทคโนโลยี (FDM / SLA / SLS) + ต้นทุนมาตรฐานสำหรับราคาประเมินเบื้องต้น
 * POST /api/material-requests   { material, note?, spec? }  ลูกค้าขอให้แจ้งเมื่อมีร้านรับวัสดุนี้ (ต้องล็อกอิน)
 * notifyMaterialRequests()      ร้านเพิ่มสต็อกวัสดุที่มีคนรอ (และมีเครื่องพิมพ์ได้) → ส่งอีเมลแจ้งผู้ขอ แล้วจด notified_at
 */

import { HttpError, json, readJson } from './http.js';
import { sendMail } from './mail.js';
import { estimateCosts, materialsOut } from './pricingBaseline.js';
import { requireUser } from './sessions.js';
import { MATERIAL_INFO } from '../src/data/catalog.js';

const text = (v, n) => String(v ?? '').trim().slice(0, n);
const num = v => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : undefined);

export async function handleMaterials(db, req, res, parts) {
  if (req.method === 'GET' && parts[0] === 'materials' && parts.length === 1) {
    res.setHeader('Cache-Control', 'no-store');
    return json(res, 200, { materials: materialsOut(), estimate: estimateCosts() }), true;
  }
  if (req.method === 'POST' && parts[0] === 'material-requests' && parts.length === 1) {
    const user = await requireUser(db, req);
    const b = await readJson(req);
    const code = text(b.material, 20);
    if (!MATERIAL_INFO[code]) throw new HttpError(400, 'ไม่พบวัสดุนี้');
    // เก็บเฉพาะตัวเลขสเปกที่ใช้ดูความต้องการตลาด (ไม่เก็บชื่อไฟล์หรือข้อมูลอื่นของลูกค้า)
    const s = b.spec || {};
    const spec = Object.fromEntries(['x', 'y', 'z', 'volume', 'qty', 'nozzle', 'layer'].map(k => [k, num(s[k])]).filter(([, v]) => v !== undefined));
    const { rowCount } = await db.query(
      `INSERT INTO material_requests (user_id, material_code, note, spec) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, material_code) WHERE notified_at IS NULL DO NOTHING`,
      [user.id, code, text(b.note, 500), JSON.stringify(spec)]);
    const { rows: [u] } = await db.query('SELECT email FROM users WHERE id = $1', [user.id]);
    json(res, 200, { ok: true, already: rowCount === 0, email: Boolean(u?.email) });
    return true;
  }
  return false;
}

/* ร้านเริ่มมีวัสดุนี้ → แจ้งทุกคนที่รออยู่ (อีเมล) — เรียกหลังร้านเพิ่มสต็อกสำเร็จ */
export async function notifyMaterialRequests(db, code, shopName) {
  const { rows } = await db.query(
    `SELECT r.id, u.email, u.name FROM material_requests r JOIN users u ON u.id = r.user_id
      WHERE r.material_code = $1 AND r.notified_at IS NULL ORDER BY r.id LIMIT 200`, [code]);
  if (!rows.length) return 0;
  const label = MATERIAL_INFO[code]?.name || code, site = (process.env.APP_URL || '').replace(/\/$/, '');
  for (const r of rows) {
    if (r.email) {
      await sendMail({
        to: r.email, subject: `CraftNull: มีร้านรับพิมพ์ ${label} แล้ว`,
        text: `สวัสดีคุณ ${r.name}\n\nร้าน ${shopName} เปิดรับพิมพ์วัสดุ ${label} ที่คุณขอไว้แล้ว ประเมินราคาและสั่งพิมพ์ได้ที่ ${site ? `${site}/quote` : 'หน้าประเมินราคาของ CraftNull'}\n\nทีมงาน CraftNull`,
      }).catch(() => false);
    }
    await db.query('UPDATE material_requests SET notified_at = now() WHERE id = $1', [r.id]);
  }
  return rows.length;
}
