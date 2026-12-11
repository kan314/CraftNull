/**
 * @file server/admin.js
 * @description Super Admin: ยืนยันตัวตนซ้ำ (Sudo) • ออเดอร์ทดลอง • คอนโซลฐานข้อมูล
 * @access Private (SUPER_ADMIN — บางคำสั่งต้องยืนยัน Sudo PIN)
 * @dependencies server/admin-guard.js, server/http.js, server/accounts.js, server/sessions.js, server/admin-test-order.js, server/admin-catalog.js, server/admin-backup.js,
 *               server/pricingBaseline.js, server/promos.js, server/admin-tables.js, server/admin-db.js, server/admin-catalog-rows.js
 *               ตาราง: admin_audit_logs, users, admin_sudo_tokens, shops
 *
 * ใครเป็น Super Admin: ตั้งใน .env (ผู้ดูแลกรอกเอง ไม่เก็บในโค้ด)
 *   SUPER_ADMIN_EMAIL = อีเมลบัญชีที่สมัคร/ล็อกอินไว้แล้ว
 *   SUPER_ADMIN_PIN   = รหัสผู้ดูแล อย่างน้อย 6 ตัว (เก็บในฐานข้อมูลเป็น scrypt ใน users.admin_master_pin_hash)
 *   ทุกครั้งที่เปิดเซิร์ฟเวอร์ / บัญชีนั้นล็อกอิน → ตั้ง role = 'SUPER_ADMIN' + อัปเดต PIN
 *   บัญชีอื่นที่เคยเป็น SUPER_ADMIN แต่อีเมลไม่ตรงแล้ว → ลดเป็น buyer/seller ทันที
 *
 * Sudo ("ถามทุกครั้ง"):
 *   POST /api/admin/verify-sudo { password }   ตรวจ PIN → คุกกี้ HttpOnly craftnull_sudo_token อายุ 15 นาที
 *        ใช้ "ดูข้อมูล" ในคอนโซลได้จนหมดอายุ / ใช้ "บันทึกการแก้ไข" หรือ "สั่งออเดอร์ทดลอง" ได้ครั้งเดียว
 *        ผิด 5 ครั้งใน 15 นาที = ล็อก 15 นาที (นับจาก admin_audit_logs)
 *   GET  /api/admin/sudo                       สถานะสิทธิ์ตอนนี้ { active, write_ready, expires_at }
 *   POST /api/admin/lock                       ล็อกสิทธิ์ทันที (ลบสิทธิ์ทุกใบของผู้ดูแลคนนี้ + ลบคุกกี้)
 *   ไม่มีสิทธิ์/สิทธิ์ใช้ไปแล้ว → ตอบ 428 ให้หน้าเว็บเปิดหน้าต่างใส่รหัส
 *
 * ออเดอร์ทดลอง:
 *   GET  /api/admin/test-targets               ร้านปลายทางที่ส่งทดสอบได้ (ร้านทดสอบ + ร้านจริงทุกร้าน)
 *   POST /api/admin/test-orders                สร้างออเดอร์ is_test_order ยอด 0 สถานะ escrow_held (= PAID) ข้าม QR/สลิป
 *        { target: 'sandbox' | 'shop', shop_code?, file, shape, material, color_hex, quality, strength, qty, grams, time, dims }
 *        หลังได้เลขออเดอร์ หน้าเว็บอัปโหลดไฟล์ 3D ต่อที่ POST /api/orders/:code/files (ออเดอร์ทดลองแนบได้ตอนพักเงิน)
 *
 * คอนโซลฐานข้อมูล (/admin/database) — ต้องเป็น SUPER_ADMIN + มีสิทธิ์ Sudo:
 *   GET   /api/admin/database/all-tables           ทุกตารางในฐานข้อมูล (อ่านอย่างเดียว)
 *   GET   /api/admin/database/raw/:name?offset=    ข้อมูลตารางใดก็ได้ ทีละ 100 แถว (อ่านอย่างเดียว)
 *   POST  /api/admin/database/query { sql }        SQL เอง แบบ READ ONLY
 *   GET   /api/admin/database/tables
 *   GET   /api/admin/database/table/:name?q=&col=&val=&offset=&limit=
 *   PATCH /api/admin/database/table/:name/:id { changes: { คอลัมน์: ค่า } }   → บันทึก admin_audit_logs ทุกครั้ง
 *   GET /table/:name/:id/impact, DELETE /table/:name/:id, POST /users/:id/reset-password → server/admin-row-actions.js (Sudo ทุกครั้ง)
 *   POST  /api/admin/database/catalog/:table            เพิ่มแถว materials_catalog / printer_catalog (Sudo ทุกครั้ง)
 *   PATCH /api/admin/database/catalog/:table/:code|:id  แก้แถวแคตตาล็อก (แก้รหัสหลักไม่ได้) → admin_audit_logs + โหลดราคาใหม่
 */
import { deleteRow, impactOf, resetUserPassword } from './admin-row-actions.js';
import { randomBytes } from 'node:crypto';
import { audit, MAX_FAILS, requireSudo, requireSuper, SUDO_COOKIE, SUDO_SEC } from './admin-guard.js';
import { cookies, HttpError, json, readJson, setCookie, text } from './http.js';
import { checkPassword } from './accounts.js';
import { sha256 } from './sessions.js';
import { createTestOrder } from './admin-test-order.js';
import { baselineView, catalogView, saveBaseline, saveCatalog } from './admin-catalog.js';
import { loadPricing } from './pricingBaseline.js';
import { adminPromos } from './promos.js';
import { listTable, qi, TABLES, updateRow } from './admin-tables.js';
import { viewerQuery, viewerTable, viewerTables } from './admin-db.js';
import { adminBackup } from './admin-backup.js';
import { CATALOGS, saveMaterial, savePrinterRow } from './admin-catalog-rows.js';

// ชื่อเดิมที่โมดูลอื่น/สคริปต์ทดสอบ import จาก admin.js — ย้ายไปไฟล์ย่อยแล้ว ส่งต่อไว้ให้ใช้ได้เหมือนเดิม
export { audit, isSuper, SANDBOX } from './admin-guard.js';
export { ensureAdminSetup, syncSuperAdmin } from './admin-setup.js';

/* ---------- เส้นทาง ---------- */
export async function handleAdmin(db, req, res, url, parts) {
  if (parts[0] !== 'admin') return false;
  const route = parts.slice(1).join('/');

  if (req.method === 'POST' && route === 'verify-sudo') {
    const user = await requireSuper(db, req);
    const body = await readJson(req);
    const pw = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    const { rows: [{ n }] } = await db.query(
      `SELECT count(*)::int AS n FROM admin_audit_logs WHERE admin_id = $1 AND action_type = 'SUDO_FAIL' AND created_at > now() - interval '15 minutes'
          AND created_at > coalesce((SELECT max(created_at) FROM admin_audit_logs WHERE admin_id = $1 AND action_type = 'SUDO_OK'), '-infinity')`, [user.id]);
    if (n >= MAX_FAILS) throw new HttpError(429, 'ใส่รหัสผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');
    const { rows: [u] } = await db.query('SELECT admin_master_pin_hash FROM users WHERE id = $1', [user.id]);
    if (!pw || !(await checkPassword(pw, u?.admin_master_pin_hash))) {
      await audit(db, req, user.id, 'SUDO_FAIL', null, null, null, { purpose: text(body.purpose, 40) || null });
      throw new HttpError(401, `รหัสผ่านผู้ดูแลไม่ถูกต้อง (เหลือ ${Math.max(0, MAX_FAILS - n - 1)} ครั้ง)`);
    }
    const token = randomBytes(32).toString('base64url');
    const { rows: [t] } = await db.transaction(async tx => {
      await tx.query('DELETE FROM admin_sudo_tokens WHERE admin_id = $1 OR expires_at < now()', [user.id]);   // ใบเก่าใช้ไม่ได้อีก
      return tx.query(`INSERT INTO admin_sudo_tokens (token_hash, admin_id, expires_at) VALUES ($1, $2, now() + interval '${SUDO_SEC} seconds') RETURNING expires_at`,
        [sha256(token), user.id]);
    });
    setCookie(res, req, SUDO_COOKIE, token, SUDO_SEC);
    await audit(db, req, user.id, 'SUDO_OK', null, null, null, { purpose: text(body.purpose, 40) || null });
    return json(res, 200, { ok: true, expires_at: t.expires_at }), true;
  }

  if (req.method === 'GET' && route === 'sudo') {
    const user = await requireSuper(db, req);
    const tok = cookies(req)[SUDO_COOKIE];
    const { rows: [t] } = tok
      ? await db.query('SELECT expires_at, write_used_at FROM admin_sudo_tokens WHERE token_hash = $1 AND admin_id = $2 AND expires_at > now()', [sha256(tok), user.id])
      : { rows: [] };
    return json(res, 200, { active: !!t, write_ready: !!t && !t.write_used_at, expires_at: t?.expires_at || null }), true;
  }

  if (req.method === 'POST' && route === 'lock') {
    const user = await requireSuper(db, req);
    await db.query('DELETE FROM admin_sudo_tokens WHERE admin_id = $1', [user.id]);
    setCookie(res, req, SUDO_COOKIE, '', 0);
    await audit(db, req, user.id, 'LOCK');
    return json(res, 200, { ok: true }), true;
  }

  if (req.method === 'GET' && route === 'test-targets') {
    await requireSuper(db, req);
    const { rows } = await db.query(
      `SELECT shop_code, shop_name, is_sandbox, accepting FROM shops ORDER BY is_sandbox DESC, shop_name`);
    return json(res, 200, rows), true;
  }

  if (req.method === 'POST' && route === 'test-orders') {
    const user = await requireSuper(db, req);
    return json(res, 201, await createTestOrder(db, req, user, await readJson(req))), true;
  }

  // ---------- ราคากลางขั้นต่ำของทั้งระบบ + รุ่นเครื่องพิมพ์ (/admin/pricing-baseline) ----------
  if (route === 'pricing-baseline') {
    const user = await requireSuper(db, req);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') return json(res, 200, await baselineView(db)), true;
    if (req.method === 'PUT') {
      const body = await readJson(req);
      await db.transaction(async tx => {
        await requireSudo(tx, req, user, { write: true });   // ใส่รหัสผู้ดูแลทุกครั้งที่บันทึก
        await saveBaseline(tx, req, user, body);
      });
      await loadPricing(db, true);   // ทุกร้าน/หน้าประเมินราคาใช้ค่าใหม่ทันที
      return json(res, 200, await baselineView(db)), true;
    }
  }

  // ---------- ฐานข้อมูลกลางสเปกเครื่องพิมพ์ (/admin/printers) ----------
  if (parts[1] === 'printers' && parts.length <= 3) {
    const user = await requireSuper(db, req);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET' && parts.length === 2) return json(res, 200, await catalogView(db)), true;
    const id = parts[2] ? Number(parts[2]) : null;
    if ((req.method === 'POST' && !parts[2]) || (req.method === 'PATCH' && Number.isInteger(id) && id > 0)) {
      const body = await readJson(req);
      const saved = await db.transaction(async tx => {
        await requireSudo(tx, req, user, { write: true });   // ใส่รหัสผู้ดูแลทุกครั้งที่บันทึก
        return saveCatalog(tx, req, user, id, body);
      });
      await loadPricing(db, true);   // ทุกร้าน + หน้าประเมินราคาใช้สเปก/ต้นทุนใหม่ทันที
      return json(res, 200, { saved_id: saved, ...(await catalogView(db)) }), true;
    }
  }

  // ---------- โค้ดส่วนลดของแพลตฟอร์ม (/admin/promos) → server/promos.js ----------
  if (parts[1] === 'promos' && parts.length <= 3) {
    const user = await requireSuper(db, req);
    res.setHeader('Cache-Control', 'no-store');
    const id = parts[2] ? Number(parts[2]) : null;
    if (parts[2] && !(Number.isInteger(id) && id > 0)) throw new HttpError(404, 'ไม่พบโค้ดนี้');
    if (await adminPromos(db, req, res, id, {
      user,
      sudoWrite: tx => requireSudo(tx, req, user, { write: true }),   // ใส่รหัสผู้ดูแลทุกครั้งที่บันทึก
      audit: (tx, action, table, tid, oldData, newData) => audit(tx, req, user.id, action, table, tid, oldData, newData),
    })) return true;
  }

  if (parts[1] === 'database') {
    const user = await requireSuper(db, req);
    res.setHeader('Cache-Control', 'no-store');
    // แถบสถานะ / รายชื่อผู้ใช้ / สำรองฐานข้อมูล → server/admin-backup.js
    if (await adminBackup(db, req, res, url, parts, user)) return true;
    if (req.method === 'GET' && parts[2] === 'tables' && parts.length === 3) {
      await requireSudo(db, req, user);
      const out = [];
      for (const [name, t] of Object.entries(TABLES)) {
        const { rows: [{ n }] } = await db.query(`SELECT count(*)::int AS n FROM ${qi(name)}`);
        out.push({ name, label: t.label, rows: n, read_only: !!t.readOnly });
      }
      return json(res, 200, out), true;
    }
    // ดูทุกตารางแบบอ่านอย่างเดียว + SQL เอง (ย้ายมาจากหน้า /admin/db เดิม — server/admin-db.js)
    if (req.method === 'GET' && parts[2] === 'all-tables' && parts.length === 3) {
      await requireSudo(db, req, user);
      return json(res, 200, await viewerTables(db)), true;
    }
    if (req.method === 'GET' && parts[2] === 'raw' && parts.length === 4) {
      await requireSudo(db, req, user);
      return json(res, 200, await viewerTable(db, decodeURIComponent(parts[3]), url.searchParams.get('offset'))), true;
    }
    if (req.method === 'POST' && parts[2] === 'query' && parts.length === 3) {
      await requireSudo(db, req, user);
      const { sql } = await readJson(req);
      return json(res, 200, await viewerQuery(db, sql)), true;
    }
    const name = parts[3];
    // แคตตาล็อกกลาง (วัสดุ / รุ่นเครื่องพิมพ์): แก้ + เพิ่มแถว ใส่รหัสผู้ดูแลทุกครั้งที่บันทึก → server/admin-catalog-rows.js
    if (parts[2] === 'catalog' && CATALOGS.includes(name) && ((req.method === 'POST' && parts.length === 4) || (req.method === 'PATCH' && parts.length === 5))) {
      const body = await readJson(req);
      const key = parts[4] ? decodeURIComponent(parts[4]) : null;
      const out = await db.transaction(async tx => {
        await requireSudo(tx, req, user, { write: true });   // ใช้บัตรผ่านครั้งนี้ (บันทึกไม่สำเร็จ = ย้อนกลับ ได้สิทธิ์คืน)
        if (name === 'materials_catalog') return saveMaterial(tx, req, user, key && text(key, 40), body);
        const id = key ? Number(key) : null;
        if (key && !(Number.isInteger(id) && id > 0)) throw new HttpError(404, 'ไม่พบรุ่นเครื่องพิมพ์นี้');
        return { saved_id: await savePrinterRow(tx, req, user, id, body) };
      });
      await loadPricing(db, true);   // หน้าประเมินราคา / สต็อกร้าน ใช้แคตตาล็อกใหม่ทันที
      return json(res, req.method === 'POST' ? 201 : 200, out), true;
    }
    // ตั้งรหัสผ่านใหม่ให้ผู้ใช้ (ไม่เห็นรหัสเดิม) — server/admin-row-actions.js
    if (req.method === 'POST' && parts[2] === 'users' && parts[4] === 'reset-password' && parts.length === 5) {
      return json(res, 200, await resetUserPassword(db, req, user, parts[3], await readJson(req))), true;
    }
    if (parts[2] === 'table' && Object.hasOwn(TABLES, name)) {
      if (req.method === 'GET' && parts.length === 6 && parts[5] === 'impact') {
        await requireSudo(db, req, user);
        return json(res, 200, await impactOf(db, user, name, text(parts[4], 60))), true;
      }
      if (req.method === 'DELETE' && parts.length === 5) return json(res, 200, await deleteRow(db, req, user, name, text(parts[4], 60))), true;
      if (req.method === 'GET' && parts.length === 4) {
        await requireSudo(db, req, user);
        return json(res, 200, await listTable(db, name, url.searchParams)), true;
      }
      if (req.method === 'PATCH' && parts.length === 5) {
        const body = await readJson(req);
        return json(res, 200, { row: await updateRow(db, req, user, name, text(parts[4], 60), body.changes) }), true;
      }
    }
    throw new HttpError(404, 'ไม่พบตารางนี้');
  }
  return false;
}
