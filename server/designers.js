/**
 * @file server/designers.js
 * @description API ดีไซเนอร์ / สแกน 3 มิติ (Beta): รายชื่อสาธารณะ + โปรไฟล์ของผู้ใช้ที่ล็อกอิน
 * @access Public (GET /api/designers, POST /api/designers/match) / Private (/api/designers/me — เจ้าของบัญชีเท่านั้น)
 * @dependencies server/designers-lib.js, server/design-match.js, server/sessions.js, server/http.js, src/lib/designers.js, src/lib/thai.js
 *               ตาราง: designer_profiles, shops, shop_capabilities
 *
 *   GET  /api/designers             ดีไซเนอร์ที่เปิดรับงาน
 *   POST /api/designers/match       ส่งบรีฟ → สรุปด้วย AI + Top 3 (server/design-match.js)
 *   GET  /api/designers/me          โปรไฟล์ของฉัน + ร้านของฉัน (ถ้ามี)
 *   POST /api/designers/me/toggle   { on } เปิด/พักรับงาน — เจ้าของร้านกดครั้งเดียวสร้างโปรไฟล์จากข้อมูลร้าน
 *   PUT  /api/designers/me          บันทึกฟอร์มตั้งค่าดีไซเนอร์
 */
import { HttpError, json, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { activeDesigners, cleanContact, DESIGNER_SQL, designerOut, ownShop } from './designers-lib.js';
import { handleDesignMatch } from './design-match.js';
import { CAPABILITIES } from '../src/lib/designers.js';
import { provinceByName } from '../src/lib/thai.js';
import { ENABLE_DESIGNER_BETA } from '../src/lib/feature-flags.js';

async function meOut(db, user) {
  const shop = await ownShop(db, user.id);
  const { rows: [r] } = await db.query(`${DESIGNER_SQL} WHERE d.user_id = $1`, [user.id]);
  return {
    profile: r ? { ...designerOut(r), accepting: r.is_accepting_jobs } : null,
    shop: shop && { shop_code: shop.shop_code, shop_name: shop.shop_name, hidden: shop.location_visibility === 'hidden', province: shop.province },
    name: user.name,
  };
}

/* [RULE] 1 ร้านผูกได้ 1 โปรไฟล์ — ร้านเปลี่ยนเจ้าของ ให้โปรไฟล์ของเจ้าของเดิมหลุดก่อน */
const releaseShop = (tx, shop, userId) => (shop
  ? tx.query('UPDATE designer_profiles SET shop_code = NULL WHERE shop_code = $1 AND user_id <> $2', [shop.shop_code, userId]) : null);
/* [RULE] ร้านซ่อนที่ตั้งอยู่ → ไม่คัดลอกจังหวัดลงโปรไฟล์ */
const shopProvince = shop => (shop.location_visibility === 'hidden' ? null : shop.province);

/* [PROCESS] สวิตช์กดครั้งเดียว: เปิด → สร้าง/อัปเดตโปรไฟล์จากร้าน · ปิด → พักรับงาน (ไม่ลบข้อมูลที่ตั้งไว้) */
async function toggle(db, user, on) {
  if (typeof on !== 'boolean') throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
  await db.transaction(async tx => {
    if (!on) return void await tx.query('UPDATE designer_profiles SET is_accepting_jobs = false, updated_at = now() WHERE user_id = $1', [user.id]);
    const shop = await ownShop(tx, user.id);
    if (!shop) throw new HttpError(400, 'กรอกข้อมูลดีไซเนอร์แล้วกดบันทึกเพื่อเปิดรับงาน');
    await releaseShop(tx, shop, user.id);
    // ความสามารถเริ่มต้น: ออกแบบโมเดล + สแกน (ถ้าร้านลงทะเบียนเครื่องสแกนไว้) — แก้ได้ในฟอร์ม และไม่ทับค่าที่เคยตั้ง
    const { rows: [scan] } = await tx.query(`SELECT 1 FROM shop_capabilities WHERE shop_code = $1 AND tech_category = '3D_SCANNING' AND is_active LIMIT 1`, [shop.shop_code]);
    await tx.query(`INSERT INTO designer_profiles (user_id, shop_code, display_name, province_name, capabilities) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (user_id) DO UPDATE SET shop_code = EXCLUDED.shop_code, display_name = EXCLUDED.display_name, province_name = EXCLUDED.province_name,
        is_accepting_jobs = true, updated_at = now(),
        capabilities = CASE WHEN cardinality(designer_profiles.capabilities) = 0 THEN EXCLUDED.capabilities ELSE designer_profiles.capabilities END`,
    [user.id, shop.shop_code, shop.shop_name, shopProvince(shop), scan ? ['3D_MODELING', '3D_SCANNING'] : ['3D_MODELING']]);
  });
}

/* [PROCESS] บันทึกฟอร์ม: ตรวจความสามารถ → ตรวจลิงก์ → ชื่อ/จังหวัดมาจากร้าน (ไม่มีร้าน = ที่กรอก) → บันทึก */
async function save(db, user, body) {
  const caps = [...new Set(Array.isArray(body.capabilities) ? body.capabilities : [])];
  if (caps.some(c => !Object.hasOwn(CAPABILITIES, c))) throw new HttpError(400, 'ความสามารถที่เลือกไม่ถูกต้อง');
  const accepting = body.accepting !== false;
  if (accepting && !caps.length) throw new HttpError(400, 'เลือกงานที่รับอย่างน้อย 1 อย่าง');
  const link = { line: cleanContact('line', body.line), fastwork: cleanContact('fastwork', body.fastwork) };
  await db.transaction(async tx => {
    const shop = await ownShop(tx, user.id);
    const name = shop ? shop.shop_name : text(body.display_name, 60);
    const prov = shop ? null : provinceByName(text(body.province, 60));
    if (!shop && name.length < 2) throw new HttpError(400, 'ใส่ชื่อที่แสดงอย่างน้อย 2 ตัวอักษร');
    if (!shop && !prov) throw new HttpError(400, 'เลือกจังหวัดของคุณ');
    // [RULE] ไม่มีหน้าร้านในระบบ → ต้องมีช่องทางติดต่อ ไม่งั้นลูกค้าติดต่อไม่ได้
    if (!shop && accepting && !link.line && !link.fastwork) throw new HttpError(400, 'ใส่ช่องทางติดต่ออย่างน้อย 1 ช่อง');
    await releaseShop(tx, shop, user.id);
    await tx.query(`INSERT INTO designer_profiles (user_id, shop_code, display_name, province_name, capabilities, is_accepting_jobs, line_url, fastwork_url)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (user_id) DO UPDATE SET shop_code = EXCLUDED.shop_code, display_name = EXCLUDED.display_name, province_name = EXCLUDED.province_name,
        capabilities = EXCLUDED.capabilities, is_accepting_jobs = EXCLUDED.is_accepting_jobs, line_url = EXCLUDED.line_url,
        fastwork_url = EXCLUDED.fastwork_url, updated_at = now()`,
    [user.id, shop?.shop_code || null, name, shop ? shopProvince(shop) : prov.name, caps, accepting, link.line, link.fastwork]);
  });
}

export async function handleDesigners(db, req, res, parts) {
  if (parts[0] !== 'designers') return false;
  // [FEATURE_FLAG] ปิดโมดูล = ปิดทุกเส้นทางของดีไซเนอร์
  if (!ENABLE_DESIGNER_BETA) return json(res, 503, { status: 'COMING_SOON', error: 'ระบบดีไซเนอร์ปิดให้บริการชั่วคราว' }), true;
  const path = parts.slice(1).join('/');
  if (req.method === 'GET' && path === '') return json(res, 200, { designers: await activeDesigners(db) }), true;
  if (req.method === 'POST' && path === 'match') return handleDesignMatch(db, req, res);
  if (path !== 'me' && path !== 'me/toggle') return false;
  const user = await requireUser(db, req);
  if (req.method === 'POST' && path === 'me/toggle') await toggle(db, user, (await readJson(req)).on);
  else if (req.method === 'PUT' && path === 'me') await save(db, user, await readJson(req));
  else if (req.method !== 'GET' || path !== 'me') return false;
  json(res, 200, await meOut(db, user));
  return true;
}
