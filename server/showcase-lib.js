/**
 * @file server/showcase-lib.js
 * @description ผลงานของร้าน (showcase): SQL ข้อมูลร้าน/ผลงาน แปลงเป็น JSON, ตรวจชนิดไฟล์รูป/ไฟล์ 3 มิติ/เมชแสดงผล และขีดจำกัดขนาด
 * @access Internal (โมดูลฝั่งเซิร์ฟเวอร์เรียกใช้)
 * @dependencies server/plans.js, server/pricingBaseline.js, server/storefront.js
 *               API: /api/images
 *               ตาราง: users, img, showcase_items, shops, images, model_files
 */
import { EFFECTIVE_PLAN_SQL } from './plans.js';
import { machinesOut, MATERIAL_KEYS, NOZZLES_SQL, resolveCost } from './pricingBaseline.js';
import { storefrontOut } from './storefront.js';
import { calculateEscrowSplit } from './escrow.js';
import { handlingOf } from '../src/lib/ship-date.js';

// saas_plan = แพ็กเกจที่ "ใช้ได้จริงตอนนี้" (หมดอายุแล้ว = free) หน้าร้านจึงไม่โชว์สิทธิ์ของแพ็กเกจที่หมดไปแล้ว
// ซ่อนที่ตั้ง = ไม่ส่งทั้งจังหวัด เขต และที่อยู่ / แสดงเขต = จังหวัด + เขต / ที่อยู่เต็ม = ทั้งหมด
// ร้านปิดสวิตช์ "แสดงที่ตั้งร้าน" ในหน้าตกแต่งหน้าร้าน = ซ่อนเหมือนเลือก hidden (ไม่ส่งจังหวัดออกไปเลย)
const HIDE_LOC = `(s.location_visibility = 'hidden' OR s.visibility_settings->>'show_location' = 'false')`;
export const SHOP_COLS = `s.shop_code, s.shop_name, s.logo_color, s.quality_tier, ${EFFECTIVE_PLAN_SQL} AS saas_plan,
  CASE WHEN ${HIDE_LOC} THEN 'hidden' ELSE s.location_visibility END AS location_visibility,
  CASE WHEN ${HIDE_LOC} THEN '' ELSE s.province END AS province,
  CASE WHEN ${HIDE_LOC} THEN '' ELSE s.district END AS district,
  CASE WHEN s.location_visibility = 'full_address' THEN s.full_address ELSE '' END AS full_address,
  CASE WHEN ${HIDE_LOC} THEN NULL ELSE s.province_code END AS province_code,
  s.bio, s.theme_color, s.banner_url, s.banner_position, s.avatar_url, s.visibility_settings, s.about,
  s.printer, s.printers, ${NOZZLES_SQL} AS nozzles, s.cost, s.pricing, s.pricing_model_id, s.on_time_pct::float8 AS on_time_pct, s.jobs_done, s.accepting, u.avatar_url AS owner_avatar,
  s.rating_avg::float8 AS rating_avg, s.rating_count, s.on_time_delivery_rate::float8 AS on_time_delivery_rate, s.print_defect_rate::float8 AS print_defect_rate,
  s.allow_courier_delivery, s.allow_dropoff_pickup, s.dropoff_fee_thb::float8 AS dropoff_fee_thb, s.dropoff_instructions,
  s.order_handling_hours, s.daily_cutoff_hour, s.working_days,
  (s.quality_tier = 'pro' AND COALESCE((s.settings->>'vat_registered')::boolean, false) AND COALESCE(s.settings->>'tax_id', '') ~ '^[0-9]{13}$') AS is_vat_registered`;   // ต้อง JOIN users u ON u.id = s.user_id

export const shopOut = r => ({
  shop_code: r.shop_code, shop_name: r.shop_name, logo: r.logo_color, quality_tier: r.quality_tier, saas_plan: r.saas_plan,
  location_visibility: r.location_visibility, province: r.province, district: r.district, full_address: r.full_address, bio: r.bio,
  province_code: r.province_code || null,
  // ต้นทุนที่ใช้คิดราคาจริง: รุ่นเครื่อง + ราคากลางของ Admin + ค่าที่ร้านตั้ง (ไม่ต่ำกว่าเกณฑ์) — server/pricingBaseline.js
  printer: r.printer, cost: resolveCost({ plan: r.saas_plan, modelId: r.pricing_model_id, pricing: r.pricing }), accepting: r.accepting,
  // เครื่องทุกเครื่องของร้าน + สเปกจาก printer_catalog + ต้นทุนต่อเครื่อง (หน้า /quote เลือกเครื่องที่ใส่ชิ้นงานได้และรองรับวัสดุ)
  machines: machinesOut({ plan: r.saas_plan, printers: r.printers, pricingModelId: r.pricing_model_id, pricing: r.pricing, nozzles: r.nozzles }),
  // สถิติจากข้อมูลจริง (refresh_shop_stats ใน schema.sql): onTime / defect = null คือยังไม่มีข้อมูลพอ
  stats: { onTime: r.on_time_delivery_rate, done: r.jobs_done, rating: r.rating_avg, reviews: r.rating_count, defect: r.print_defect_rate },
  rating_avg: r.rating_avg, rating_count: r.rating_count, on_time_delivery_rate: r.on_time_delivery_rate, print_defect_rate: r.print_defect_rate,
  // วิธีจัดส่งที่ร้านเปิด: ส่งผ่านขนส่ง (คิดตามโซน+น้ำหนัก ลดตามแพ็กเกจ) / นัดรับ (ราคาที่ร้านตั้ง)
  delivery: { courier: r.allow_courier_delivery !== false, dropoff: Boolean(r.allow_dropoff_pickup), dropoff_fee_thb: Number(r.dropoff_fee_thb) || 0, dropoff_instructions: r.dropoff_instructions || '' },
  allow_courier_delivery: r.allow_courier_delivery !== false, allow_dropoff_pickup: Boolean(r.allow_dropoff_pickup),
  dropoff_fee_thb: Number(r.dropoff_fee_thb) || 0, dropoff_instructions: r.dropoff_instructions || '',
  // เวลาเตรียมงาน + ตัดรอบส่ง + วันทำการ → หน้า /quote คิดวันพร้อมส่ง / วันถึงมือ (src/lib/ship-date.js)
  ...handlingOf(r),
  // [RULE] สัดส่วนเงินพักของร้านนี้ (งวดแรก 20–50% ตามระดับยืนยันตัวตน + ประวัติ) — src/lib/escrow.js
  escrow: calculateEscrowSplit(r),
  is_vat_registered: Boolean(r.is_vat_registered),   // ออกใบกำกับภาษี 7% ได้ (Verified Pro + จด VAT + มีเลขผู้เสียภาษี)
  logo_url: r.avatar_url || r.owner_avatar || null,   // โลโก้ที่ร้านอัปโหลด > รูปโปรไฟล์เจ้าของร้าน > สีโลโก้ + อักษรย่อ
  // ตกแต่งหน้าร้าน (server/storefront.js)
  storefront: storefrontOut(r),
});

/* [RULE] ลูกค้า/บริษัทที่ผูกกับผลงาน (server/clients.js): ผูกร้านในระบบ = ใช้ชื่อ/โลโก้ปัจจุบันของร้านนั้น
   clientDraft = ทุกสถานะ (เจ้าของผลงาน/ผู้ดูแลเท่านั้น) · client_profile ใน itemOut = เฉพาะที่ผู้ดูแลตรวจแล้ว */
export const CLIENT_LINK_SQL = `(SELECT json_build_object('name', ps.shop_name, 'logo', ps.avatar_url) FROM shops ps WHERE ps.shop_code = i.client_shop_code AND NOT ps.is_sandbox)`;
export const clientDraft = r => (r.client_status ? {
  status: r.client_status, name: r.client_link?.name || r.client_company_name, logo_url: r.client_link?.logo || r.client_logo_url || null,
  shop_code: r.client_link ? r.client_shop_code : null, user_id: r.client_user_id || null, industry: r.client_industry_tag || null,
  website: r.client_website_url || null, bio: r.client_bio || null, featured: !!r.is_featured_client,
} : null);
const clientProfile = r => {
  if (r.client_status !== 'VERIFIED') return null;
  const { status, user_id, ...pub } = clientDraft(r);   // ไม่ส่งรหัสผู้ใช้ออกสาธารณะ
  return pub;
};

export const itemOut = r => ({
  showcase_id: r.showcase_id, shop_code: r.shop_code, title: r.title, category: r.category, material_used: r.material_used,
  layer_height_mm: r.layer_height_mm, color: r.color_hex, shape: r.shape, ratio: r.ratio, bg: r.bg_hex,
  client: r.client_name ? { name: r.client_name, type: r.client_type, qty: r.client_qty, date: r.client_date } : null,
  // [RULE] รูปในคลังไฟล์ (image_path) มาก่อน · รูปเก่าในตาราง images ยังเปิดได้ตามเดิม
  image_url: r.image_path || (r.image_id ? `/api/images/${r.image_id}?v=${r.image_ver}` : null),
  is_public: r.is_public,
  has_model: !!r.model_file_format,                      // มีไฟล์ 3 มิติจริง (ไม่ใช่ทรงจำลอง)
  model_format: r.model_file_format || null,
  has_mesh: !!r.mesh_size,                               // มีเมชให้หมุนดูในหน้าเว็บ
  model_metrics: r.model_metrics || null,
  allow_external_print: !!r.allow_external_print,
  collab: r.is_customer_collab ? r.collab_credit_name || 'ลูกค้า' : null,   // Collab กับลูกค้า (server/collab.js)
  collab_avatar_url: r.collab_avatar_url || null, collab_is_platform: !!r.collab_is_platform,
  client_profile: clientProfile(r),
  source_type: r.is_customer_collab ? 'CUSTOMER_COLLAB' : 'SHOP_UPLOAD',   // [RULE] ทั้งสองแบบโชว์ถาวร ไม่มีวันหมดอายุ
  showcase: r.is_customer_collab ? { status: r.showcase_status, published_at: r.showcase_published_at } : null,
  shop: shopOut(r),
});

/* [RULE] โลโก้คู่ Collab: ร้านของลูกค้า (ถ้ามี) > รูปโปรไฟล์ลูกค้า · ลูกค้าเลือกแสดงเป็น "User #id" = ไม่ส่งรูป (ไม่เปิดเผยตัวตน)
   ไม่มีรูป → หน้าเว็บใช้อักษรย่อแทน */
const COLLAB_AVATAR_SQL = `CASE WHEN i.is_customer_collab THEN (SELECT CASE WHEN o.collab_display_name = 'User #' || o.buyer_id THEN NULL
    ELSE COALESCE((SELECT ps.avatar_url FROM shops ps WHERE ps.user_id = o.buyer_id AND NOT ps.is_sandbox AND ps.avatar_url IS NOT NULL LIMIT 1), pu.avatar_url) END
  FROM orders o JOIN users pu ON pu.id = o.buyer_id WHERE o.id = i.source_order_id) END`;
/* [RULE] ใช้โลโก้ Ø ได้เฉพาะเมื่อเจ้าของงานเป็นบัญชีทีมงานจริง — คนทั่วไปตั้งชื่อ "CraftNull" เองไม่ได้โลโก้ทางการ */
const COLLAB_PLATFORM_SQL = `(i.is_customer_collab AND replace(lower(i.collab_credit_name), ' ', '') = 'craftnull'
  AND EXISTS (SELECT 1 FROM orders o JOIN users pu ON pu.id = o.buyer_id WHERE o.id = i.source_order_id AND pu.role IN ('admin', 'SUPER_ADMIN')))`;
export const ITEM_COLS = `i.showcase_id, i.created_at, i.shop_code, i.title, i.category, i.material_used, to_char(i.layer_height_mm, 'FM0.00') AS layer_height_mm,
  i.color_hex, i.shape, i.ratio::float8 AS ratio, i.bg_hex, i.client_name, i.client_type, i.client_qty, i.client_date, i.is_public,
  i.image_id, i.image_path, extract(epoch FROM img.created_at)::bigint AS image_ver, i.model_file_format, i.allow_external_print, i.is_customer_collab, i.collab_credit_name, i.showcase_status, i.showcase_published_at, ${COLLAB_AVATAR_SQL} AS collab_avatar_url, ${COLLAB_PLATFORM_SQL} AS collab_is_platform,
  i.client_user_id, i.client_shop_code, i.client_company_name, i.client_logo_url, i.client_industry_tag, i.client_website_url, i.client_bio, i.client_status, i.is_featured_client, ${CLIENT_LINK_SQL} AS client_link,
  mf.metrics AS model_metrics, mf.preview_size AS mesh_size, ${SHOP_COLS}`;
export const ITEM_FROM = `FROM showcase_items i
  INNER JOIN users u ON u.id = i.user_id                                        -- ต้องมีเจ้าของเป็นผู้ใช้จริง
  INNER JOIN shops s ON s.shop_code = i.shop_code AND s.user_id = u.id    -- และเป็นร้านของคนนั้นจริง (ชื่อ/โลโก้/Tier มาจากร้านนี้)
  LEFT JOIN images img ON img.id = i.image_id
  LEFT JOIN model_files mf ON mf.showcase_id = i.showcase_id   -- ดึงแค่ขนาด/ตัวเลข ไม่ดึงไฟล์
`;

/* ผลงานที่คนทั่วไปเห็นได้ — ต่อท้ายด้วย " AND ..." เพื่อกรองเพิ่ม */
/* [RULE] ผลงาน Collab โชว์เมื่อร้านกดรับแล้ว (PUBLISHED) และไม่หมดอายุ — เวลา 7 วันใช้กับคำขอที่รอกดรับเท่านั้น (server/collab.js) */
export const COLLAB_LIVE = `(NOT i.is_customer_collab OR i.showcase_status = 'PUBLISHED')`;
export const ITEM_SQL = `SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE i.is_public = true AND ${COLLAB_LIVE}`;

/* ดูชนิดไฟล์จาก "ไบต์แรก ๆ ของไฟล์จริง" ไม่เชื่อชื่อไฟล์หรือหัวจดหมาย
   (ไฟล์ JPEG ขึ้นต้นด้วย FF D8 FF เสมอ, PNG ขึ้นต้นด้วย 89 50 4E 47 ...) */
export function sniff(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/* ค่าที่ร้านเลือกได้ (ตรงกับตัวกรองในหน้าสำรวจผลงาน) */
export const CATEGORIES = ['Smart Home', 'อะไหล่วิศวกรรม', 'Mixed Media', 'โมเดลตั้งโชว์'];
export const WORK_MATERIALS = MATERIAL_KEYS;   // วัสดุทุกชนิดใน materials_catalog
export const SHAPES = { 'Smart Home': 'lamp', 'อะไหล่วิศวกรรม': 'bracket', 'Mixed Media': 'box', 'โมเดลตั้งโชว์': 'figure' };
export const BGS = ['#E9ECF0', '#EEE9E2', '#E4EAE6', '#ECE6EA', '#E3E8EF', '#F0EDE6'];
export const MAX_PHOTO = 5 * 1024 * 1024;
export const MAX_MODEL = 50 * 1024 * 1024;
export const MAX_MESH = 40 * 1024 * 1024;
export const MODEL_FORMATS = { stl: 'stl', '3mf': '3mf', obj: 'obj', step: 'step', stp: 'step' };

/* ตรวจไฟล์โมเดลจากไบต์จริง: 3MF = ZIP (PK..) / STEP = มีหัว ISO-10303-21 / STL = binary หรือ "solid" / OBJ = ข้อความที่มีบรรทัด v */
export function modelOk(fmt, b) {
  if (b.length < 84) return false;
  if (fmt === '3mf') return b[0] === 0x50 && b[1] === 0x4b;
  const head = b.toString('latin1', 0, Math.min(b.length, 4096));
  if (fmt === 'step') return /ISO-10303-21/.test(head);
  if (fmt === 'obj') return /^\s*v\s+-?[\d.]/m.test(head) && !head.includes('\x00');
  if (fmt === 'stl') return /^\s*solid/.test(head) || b.length === 84 + b.readUInt32LE(80) * 50;
  return false;
}

/* เมชแสดงผล CNM1: 'CNM1' | u32 จำนวนจุด | u32 จำนวนดัชนี | f32×3 จุดต่ำสุด | f32×3 ขนาด | u16 จุด×3 (เติมให้ครบ 4 ไบต์) | u32 ดัชนี */
export function meshOk(b) {
  if (b.length < 36 || b.toString('ascii', 0, 4) !== 'CNM1') return null;
  const nv = b.readUInt32LE(4), ni = b.readUInt32LE(8);
  if (!nv || !ni || ni % 3 || nv > 4e6 || ni > 12e6) return null;
  const posBytes = nv * 6, pad = (4 - (posBytes % 4)) % 4;
  if (b.length !== 36 + posBytes + pad + ni * 4) return null;
  const size = [b.readFloatLE(24), b.readFloatLE(28), b.readFloatLE(32)];
  if (!size.every(v => Number.isFinite(v) && v >= 0 && v < 5000)) return null;
  return { nv, ni, size };
}
export const num = v => (Number.isFinite(+v) && +v > 0 ? Math.round(+v * 100) / 100 : null);
export const MAX_WORKS = 60;
