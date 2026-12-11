/**
 * @file server/designers-lib.js
 * @description ส่วนกลางของระบบดีไซเนอร์ (Beta): อ่านรายชื่อที่เปิดรับงาน, ตรวจลิงก์ติดต่อ, จัดอันดับจับคู่ Top 3
 * @access Internal (ฝั่งเซิร์ฟเวอร์ — server/designers.js และ server/design-match.js เรียกใช้)
 * @dependencies server/http.js, src/lib/designers.js · ตาราง: designer_profiles, shops, users
 */
import { HttpError, text } from './http.js';
import { CATEGORIES } from '../src/lib/designers.js';

/* [RULE] โปรไฟล์ที่ผูกร้าน → ชื่อ / จังหวัด / โลโก้อ่านสดจากร้าน ร้านแก้แล้วตรงกันทันที
   [RULE] ร้านที่ตั้งค่า "ซ่อนที่ตั้ง" → จังหวัดเป็น NULL ทั้งหน้าเว็บและการจัดอันดับ (ไม่ให้เดาที่ตั้งได้)
   [RULE] ร้านต้องเป็นของผู้ใช้คนนั้นจริง และไม่ใช่ร้านทดสอบของระบบ */
export const DESIGNER_SQL = `SELECT d.id, d.bio, d.capabilities, d.is_accepting_jobs, d.line_url, d.fastwork_url,
    d.starting_price_thb::float8 AS starting_price_thb, COALESCE(s.shop_name, d.display_name) AS name, s.shop_code, s.logo_color, s.quality_tier,
    COALESCE(s.avatar_url, CASE WHEN s.shop_code IS NOT NULL THEN u.avatar_url END) AS logo_url, s.rating_avg::float8 AS rating, s.rating_count AS reviews,
    CASE WHEN s.shop_code IS NULL THEN d.province_name WHEN s.location_visibility = 'hidden' THEN NULL
         ELSE COALESCE((th_province_of(s.province)).name, s.province) END AS province
  FROM designer_profiles d JOIN users u ON u.id = d.user_id
  LEFT JOIN shops s ON s.shop_code = d.shop_code AND s.user_id = d.user_id AND NOT s.is_sandbox`;

/** [RULE] ไม่ส่ง user_id / อีเมล / เบอร์ ออกหน้าเว็บ — มีแค่ช่องทางที่ดีไซเนอร์ใส่เอง */
export const designerOut = r => ({
  id: r.id, name: r.name, bio: r.bio || '', province: r.province || null, capabilities: r.capabilities, starting_price: r.starting_price_thb,
  shop: r.shop_code ? { shop_code: r.shop_code, shop_name: r.name, logo: r.logo_color, logo_url: r.logo_url, quality_tier: r.quality_tier } : null,
  rating: r.reviews > 0 ? r.rating : null, reviews: r.reviews || 0,
  contacts: { line: r.line_url, fastwork: r.fastwork_url },
});

/**
 * ดีไซเนอร์ที่แสดงต่อสาธารณะได้
 * [RULE] ต้องเปิดรับงาน + มีความสามารถอย่างน้อย 1 อย่าง + ติดต่อได้จริง (มีลิงก์ติดต่อ หรือมีหน้าร้านในระบบ)
 */
export async function activeDesigners(db) {
  const { rows } = await db.query(`${DESIGNER_SQL}
    WHERE d.is_accepting_jobs AND cardinality(d.capabilities) > 0
      AND (d.line_url IS NOT NULL OR d.fastwork_url IS NOT NULL OR s.shop_code IS NOT NULL)
    ORDER BY (s.shop_code IS NOT NULL) DESC, s.rating_avg DESC NULLS LAST, d.created_at, d.id LIMIT 200`);
  return rows.map(designerOut);
}

/** ร้านจริงของผู้ใช้ (ไม่นับร้านทดสอบของระบบ) — server/designers.js, server/alliance.js */
export const ownShop = async (q, userId) => (await q.query(
  `SELECT shop_code, shop_name, location_visibility, COALESCE((th_province_of(province)).name, province) AS province
     FROM shops WHERE user_id = $1 AND NOT is_sandbox ORDER BY created_at LIMIT 1`, [userId])).rows[0] || null;

export const SHOP_BOOST = 0.35, PROVINCE_BOOST = 0.30;

/**
 * [PROCESS] จัดอันดับ: กรองความสามารถให้ตรงงาน → ให้คะแนน → เอา 3 อันดับแรก
 * [RULE] ความสามารถต้องตรงเท่านั้น (ไม่ตรง = ไม่แนะนำ แม้จะได้ไม่ครบ 3 คน)
 * [RULE] +35% มีร้านปริ้นในตัว · +30% จังหวัดเดียวกับลูกค้า (เฉพาะงานสแกน เพราะต้องส่งของจริง)
 * [RULE] คะแนนเท่ากัน → ดาวเฉลี่ยของร้านสูงกว่าก่อน → ลำดับเดิมจากฐานข้อมูล
 */
export function rankDesigners(list, { category, province }, top = 3) {
  const need = CATEGORIES[category]?.need;
  return list.filter(d => d.capabilities.includes(need)).map(d => {
    const near = category === '3D_SCANNING' && Boolean(province) && d.province === province;
    return { ...d, near, score: Math.round(100 * (1 + (d.shop ? SHOP_BOOST : 0) + (near ? PROVINCE_BOOST : 0))) };
  }).sort((a, b) => b.score - a.score || (b.rating || 0) - (a.rating || 0)).slice(0, top);
}

/* โดเมนที่ยอมรับของแต่ละช่องทาง (รวมซับโดเมน) */
const HOSTS = { line: ['line.me', 'lin.ee'], fastwork: ['fastwork.co'] };
const LABEL = { line: 'LINE', fastwork: 'Fastwork' };

/**
 * ตรวจลิงก์ติดต่อ → URL https ที่ปลอดภัย / ว่าง = null
 * [RULE] รับเฉพาะโดเมนของแพลตฟอร์มนั้น กันลิงก์หลอกและ javascript: ไปโผล่เป็นปุ่มบนเว็บ
 */
export function cleanContact(kind, value) {
  const v = text(value, 301);
  if (!v) return null;
  const bad = new HttpError(400, `ลิงก์ ${LABEL[kind]} ไม่ถูกต้อง ใช้ลิงก์จาก ${HOSTS[kind].join(' / ')} เท่านั้น`);
  if (v.length > 300) throw bad;
  // LINE รับเป็น ID ได้: @shop หรือ shop_id → ลิงก์เพิ่มเพื่อน
  if (kind === 'line' && /^@?[a-zA-Z0-9._-]{2,40}$/.test(v) && !HOSTS.line.some(h => v.toLowerCase() === h)) {
    return `https://line.me/R/ti/p/${v.startsWith('@') ? `%40${v.slice(1)}` : `~${v}`}`;
  }
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`); } catch { throw bad; }
  const host = u.hostname.toLowerCase();
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.port || !HOSTS[kind].some(h => host === h || host.endsWith(`.${h}`))) throw bad;
  if (u.pathname.length < 2 && !u.search) throw new HttpError(400, `ลิงก์ ${LABEL[kind]} ต้องชี้ไปที่โปรไฟล์ของคุณ ไม่ใช่หน้าแรก`);
  u.protocol = 'https:';
  return u.href;
}
