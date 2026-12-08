/**
 * @file server/admin-setup.js
 * @description ตั้งค่าตอนเปิดเซิร์ฟเวอร์: สร้างร้านทดลองของผู้ดูแล (ADMIN-SANDBOX) และซิงก์บัญชี Super Admin จาก SUPER_ADMIN_EMAIL
 * @access Internal (เรียกจาก db.js / sessions.js ตอนเริ่มระบบ)
 * @dependencies server/admin-guard.js, server/accounts.js
 *               ตาราง: users, shops, shop_materials
 */
import { SANDBOX } from './admin-guard.js';
import { checkPassword, hashPassword } from './accounts.js';

/* ---------- ตั้งค่าตอนเปิดเซิร์ฟเวอร์ ---------- */
const PRINTER = { model: 'Bambu Lab X1C', x: 256, y: 256, z: 256 };
const SANDBOX_MATS = [['PLA', 'ขาว', '#F4F4F1'], ['PLA', 'ดำ', '#22252B'], ['PETG', 'ดำ', '#22252B'], ['PETG', 'ใส', '#C9DCE6'],
  ['ABS', 'เทา', '#9AA3AE'], ['ASA', 'ขาว', '#F4F4F1'], ['TPU', 'ดำ', '#22252B']];

/* ร้านทดสอบ ADMIN-SANDBOX: เจ้าของเป็นบัญชีระบบที่ล็อกอินไม่ได้ (ไม่มีรหัสผ่าน) — Super Admin เปิดคิวร้านนี้ได้ที่ /dashboard */
async function ensureSandbox(db) {
  const { rows: [owner] } = await db.query(
    `INSERT INTO users (provider, provider_id, name, role) VALUES ('local', 'system:admin-sandbox', 'CraftNull Admin Test Lab', 'seller')
     ON CONFLICT (provider, provider_id) DO UPDATE SET name = EXCLUDED.name RETURNING id`);
  const { rowCount } = await db.query('SELECT 1 FROM shops WHERE shop_code = $1', [SANDBOX]);
  if (!rowCount) {
    await db.transaction(async tx => {
      await tx.query(
        `INSERT INTO shops (shop_code, shop_name, logo_color, quality_tier, saas_plan, location_visibility, province, district, full_address, bio,
                            printer, cost, accepting, user_id, printers, allow_dropoff_pickup, dropoff_instructions, is_sandbox)
         VALUES ($1, 'CraftNull Admin Test Lab', '#6D28D9', 'pro', 'pro_studio', 'hidden', 'กรุงเทพมหานคร', 'เขตปทุมวัน', '', $2,
                 $3, $4, true, $5, $6, true, 'ออเดอร์ทดลองระบบ ไม่ต้องจัดส่งจริง', true)`,
        [SANDBOX, 'ร้านทดสอบภายในของผู้ดูแลระบบ ลูกค้าไม่เห็นร้านนี้', JSON.stringify(PRINTER),
          JSON.stringify({ depr: 9, elec: 3.2, nozzle: 1.5, fail: 5, margin: 30 }), owner.id,
          JSON.stringify([{ id: 'P1', name: 'เครื่องทดสอบ 1', ...PRINTER, loaded: null, queue: [] }])]);
      for (const [type, name, hex] of SANDBOX_MATS)
        await tx.query(
          `INSERT INTO shop_materials (shop_code, material_type, color_name, color_hex, price_per_gram_thb, stock_remaining_grams, low_stock_alert_grams)
           VALUES ($1,$2,$3,$4,0.8,999999,0)`, [SANDBOX, type, name, hex]);
    });
  }
  await db.query('UPDATE shops SET is_sandbox = true WHERE shop_code = $1 AND NOT is_sandbox', [SANDBOX]);
}

/* Super Admin จาก .env — เรียกตอนเปิดเซิร์ฟเวอร์ และหลังผู้ใช้ล็อกอิน (sessions.js) */
export async function syncSuperAdmin(db) {
  const email = String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const pin = String(process.env.SUPER_ADMIN_PIN || '');
  const ok = !!email && pin.length >= 6;
  const match = `(lower(coalesce(email, '')) = $1 OR (provider = 'local' AND lower(provider_id) = $1))`;
  // ใครเป็น SUPER_ADMIN แต่ไม่ตรงกับ .env แล้ว → ลดสิทธิ์ + ลบ PIN
  await db.query(
    `UPDATE users u SET role = CASE WHEN EXISTS (SELECT 1 FROM shops s WHERE s.user_id = u.id) THEN 'seller' ELSE 'buyer' END, admin_master_pin_hash = NULL
      WHERE (role = 'SUPER_ADMIN' OR admin_master_pin_hash IS NOT NULL) AND NOT ($2 AND ${match})`, [email, ok]);
  if (!email) return { status: 'unset' };
  if (!ok) { console.warn('[admin] SUPER_ADMIN_PIN ใน .env ต้องยาวอย่างน้อย 6 ตัว — ยังไม่ตั้ง Super Admin'); return { status: 'weak_pin' }; }
  const { rows } = await db.query(`SELECT id, role, admin_master_pin_hash FROM users WHERE ${match} ORDER BY id`, [email]);
  if (!rows.length) return { status: 'no_account' };
  for (const u of rows) {
    const fresh = await checkPassword(pin, u.admin_master_pin_hash) ? u.admin_master_pin_hash : await hashPassword(pin);
    if (u.role !== 'SUPER_ADMIN' || fresh !== u.admin_master_pin_hash)
      await db.query(`UPDATE users SET role = 'SUPER_ADMIN', admin_master_pin_hash = $2 WHERE id = $1`, [u.id, fresh]);
  }
  return { status: 'ok', count: rows.length };
}

export async function ensureAdminSetup(db) {
  await ensureSandbox(db);
  const r = await syncSuperAdmin(db);
  if (r.status === 'no_account') console.log('[admin] ยังไม่พบบัญชีของ SUPER_ADMIN_EMAIL — สมัคร/ล็อกอินด้วยอีเมลนั้น แล้วระบบจะตั้งสิทธิ์ให้อัตโนมัติ');
}
