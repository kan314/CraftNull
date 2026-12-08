/**
 * @file server/storefront.js
 * @description ตกแต่งหน้าร้าน (/shop/:code) โดยเจ้าของร้าน
 * @access Public (อ่าน) / Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น) (ตกแต่ง)
 * @dependencies server/http.js, server/sessions.js, server/showcase.js, server/blobs.js, server/media.js (โลโก้ร้าน)
 *               API: /api/images
 *               ตาราง: shops
 *
 * คอลัมน์ใน shops (schema.sql): theme_color, banner_url, banner_position, avatar_url, bio, visibility_settings, about (แท็บ "เกี่ยวกับเรา")
 *
 * เส้นทาง (ต้องล็อกอินเป็นผู้ขายที่มีร้าน — แก้ได้เฉพาะร้านของตัวเอง):
 *   GET   /api/seller/storefront           ค่าที่ตั้งไว้ + ที่ตั้งจริงของร้าน (ไว้แสดงตัวอย่างตอนเปิดสวิตช์ที่ตั้ง)
 *   PATCH /api/seller/storefront           { theme_color, banner_url, banner_position, bio, visibility_settings, about, avatar_url: null }
 *   POST  /api/seller/storefront/banner    อัปโหลดภาพปก (JPEG/PNG/WebP ไฟล์ดิบ ไม่เกิน 5 MB) → ใช้เป็นภาพปกทันที
 *   POST  /api/seller/storefront/avatar    อัปโหลดโลโก้ร้าน (JPEG/PNG/WebP ไฟล์ดิบ ไม่เกิน 2 MB) → ใช้เป็นโลโก้ทันที
 * รูปเก่าที่ร้านอัปโหลดไว้ถูกลบออกจากตาราง images เมื่อเปลี่ยนรูปหรือเลือกภาพปกสำเร็จรูป
 */

import { HttpError, json, readBody, readJson, text } from './http.js';
import { requireUser } from './sessions.js';
import { sniff } from './showcase.js';
import { deleteBlobs, dropImages, insertImage } from './blobs.js';
import { aboutOut, parseAbout } from './shop-about.js';
import { deleteMedia, mediaKeyOf, putMedia } from './media.js';

export const THEME_COLORS = {
  '#1D4ED8': 'CraftNull Blue', '#EA580C': 'Industrial Orange', '#059669': 'Emerald Tech', '#1E293B': 'Slate Monochrome', '#6D28D9': 'Violet Studio',
};
export const BANNER_PRESETS = ['blueprint', 'carbon', 'light', 'grid'];
export const VISIBILITY_KEYS = ['show_location', 'show_queue', 'show_stats', 'show_materials'];
export const DEFAULT_BIO = 'รับพิมพ์ชิ้นงาน 3D คุณภาพสูง ขึ้นรูปต้นแบบและอะไหล่ตามแบบ พร้อมตรวจสอบชิ้นงานก่อนจัดส่งทุกออเดอร์';
const MAX_BANNER = 5 * 1024 * 1024, MAX_AVATAR = 2 * 1024 * 1024, MAX_BIO = 200;
const IMG_URL = /^\/api\/images\/(\d+)$/;

/* ค่าที่หน้าร้านสาธารณะใช้ (ส่งออกใน shopOut) */
export function storefrontOut(r) {
  const v = r.visibility_settings || {};
  return {
    theme_color: THEME_COLORS[r.theme_color] ? r.theme_color : '#1D4ED8',
    banner_url: r.banner_url || 'preset:blueprint',
    banner_position: r.banner_position ?? 50,
    avatar_url: r.avatar_url || null,
    bio: (r.bio || '').trim() || DEFAULT_BIO,
    bio_is_default: !(r.bio || '').trim(),
    visibility: Object.fromEntries(VISIBILITY_KEYS.map(k => [k, v[k] !== false])),
    about: aboutOut(r.about),   // แท็บ "เกี่ยวกับเรา" (server/shop-about.js)
  };
}

const imageId = url => Number(IMG_URL.exec(url || '')?.[1]) || null;

async function myShop(db, req) {
  const user = await requireUser(db, req, 'seller');
  if (!user.shop_code) throw new HttpError(404, 'ยังไม่มีร้าน เปิดร้านก่อนจึงตกแต่งหน้าร้านได้');
  return user;
}
async function view(db, code) {
  const { rows: [r] } = await db.query(
    `SELECT shop_code, bio, theme_color, banner_url, banner_position, avatar_url, visibility_settings, about, province, district, location_visibility
       FROM shops WHERE shop_code = $1`, [code]);
  if (!r) throw new HttpError(404, 'ไม่พบร้าน');
  // ที่ตั้งจริงที่จะแสดงเมื่อเปิดสวิตช์ (ตามระดับที่ร้านเลือกเปิดเผยในหน้าตั้งค่าร้าน)
  const location = r.location_visibility === 'hidden' ? '' : [r.district, r.province ? `จ.${r.province}`.replace('จ.กรุงเทพฯ', 'กรุงเทพฯ') : ''].filter(Boolean).join(' ');
  return { ...storefrontOut(r), bio: r.bio || '', location, location_level: r.location_visibility };
}

/* เปลี่ยนรูป: ใส่รูปใหม่ → ชี้คอลัมน์ไปที่รูปใหม่ → ลบรูปเก่าที่ร้านเคยอัปโหลด */
async function putImage(db, req, code, col, limit, alt, tooBig) {
  // ขนาดเกินตั้งแต่หัวคำขอ = ตอบทันทีโดยไม่ต้องรับไฟล์ทั้งก้อน
  if (Number(req.headers['content-length']) > limit) { req.resume(); throw new HttpError(413, tooBig); }
  const body = await readBody(req, limit).catch(e => { throw e.status === 413 ? new HttpError(413, tooBig) : e; });
  const mime = sniff(body);
  if (!mime) throw new HttpError(415, 'รองรับเฉพาะรูป JPEG, PNG หรือ WebP');
  // [RULE] โลโก้ร้าน → คลังไฟล์ public/avatars (DB เก็บแค่ URL /api/media/...) · ภาพปกยังอยู่ในตาราง images
  const saved = col === 'avatar_url' ? await putMedia('public/avatars', body, mime) : null;
  let gone = [], old = null;
  try {
    await db.transaction(async tx => {
      const { rows: [s] } = await tx.query(`SELECT ${col} AS url FROM shops WHERE shop_code = $1 FOR UPDATE`, [code]);
      old = s?.url;
      const url = saved ? saved.url : `/api/images/${await insertImage(tx, { mime, buf: body, alt })}`;
      await tx.query(`UPDATE shops SET ${col} = $1 WHERE shop_code = $2`, [url, code]);
      gone = await dropImages(tx, [imageId(old)]);
    });
  } catch (e) { if (saved) await deleteMedia([saved.key]); throw e; }   // DB ไม่ผ่าน = ไม่ทิ้งไฟล์กำพร้า
  await deleteBlobs(gone);   // [PROCESS] ลบไฟล์รูปเก่าหลัง COMMIT เท่านั้น
  await deleteMedia([mediaKeyOf(old)]);
}

export async function handleStorefront(db, req, res, url, parts) {
  if (parts[0] !== 'seller' || parts[1] !== 'storefront') return false;
  const user = await myShop(db, req);
  const code = user.shop_code;

  if (req.method === 'GET' && parts.length === 2) { json(res, 200, await view(db, code)); return true; }

  if (req.method === 'POST' && parts.length === 3 && (parts[2] === 'banner' || parts[2] === 'avatar')) {
    const banner = parts[2] === 'banner';
    await putImage(db, req, code, banner ? 'banner_url' : 'avatar_url', banner ? MAX_BANNER : MAX_AVATAR, banner ? 'ภาพปกร้าน' : 'โลโก้ร้าน',
      banner ? 'ภาพปกต้องไม่เกิน 5 MB' : 'โลโก้ต้องไม่เกิน 2 MB');
    if (banner && url.searchParams.has('position')) {
      const p = Math.round(Number(url.searchParams.get('position')));
      if (p >= 0 && p <= 100) await db.query('UPDATE shops SET banner_position = $1 WHERE shop_code = $2', [p, code]);
    }
    json(res, 200, await view(db, code));
    return true;
  }

  if (req.method === 'PATCH' && parts.length === 2) {
    const b = await readJson(req);
    const sets = [], vals = [];
    const put = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    const { rows: [cur] } = await db.query('SELECT banner_url, avatar_url, visibility_settings FROM shops WHERE shop_code = $1', [code]);
    const drop = [];   // รูปที่ร้านอัปโหลดไว้และไม่ได้ใช้แล้ว

    if (b.theme_color !== undefined) {
      const c = String(b.theme_color).toUpperCase();
      if (!THEME_COLORS[c]) throw new HttpError(400, 'เลือกสีธีมจาก 5 สีที่ระบบมีให้');
      put('theme_color', c);
    }
    if (b.banner_url !== undefined) {
      const v = String(b.banner_url || '');
      const preset = /^preset:(\w+)$/.exec(v)?.[1];
      if (preset ? !BANNER_PRESETS.includes(preset) : v !== cur.banner_url) throw new HttpError(400, 'เลือกภาพปกสำเร็จรูป หรืออัปโหลดรูปของร้าน');
      if (preset) { put('banner_url', v); if (imageId(cur.banner_url)) drop.push(imageId(cur.banner_url)); }
    }
    if (b.banner_position !== undefined) {
      const p = Math.round(Number(b.banner_position));
      if (!(p >= 0 && p <= 100)) throw new HttpError(400, 'ตำแหน่งภาพปกต้องอยู่ระหว่าง 0–100');
      put('banner_position', p);
    }
    if (b.avatar_url === null) {   // กลับไปใช้โลโก้เริ่มต้น
      put('avatar_url', null);
      if (imageId(cur.avatar_url)) drop.push(imageId(cur.avatar_url));
    }
    if (b.bio !== undefined) {
      const bio = text(b.bio, 1000).replace(/\s+/g, ' ').trim();
      if (bio.length > MAX_BIO) throw new HttpError(400, `คำแนะนำร้านยาวได้ไม่เกิน ${MAX_BIO} ตัวอักษร`);
      put('bio', bio);
    }
    if (b.visibility_settings !== undefined) {
      const v = b.visibility_settings;
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'การตั้งค่าการแสดงผลไม่ถูกต้อง');
      const out = { ...(cur.visibility_settings || {}) };
      for (const k of VISIBILITY_KEYS) if (v[k] !== undefined) out[k] = v[k] === true;
      put('visibility_settings', JSON.stringify(out));
    }
    // [RULE] แท็บ "เกี่ยวกับเรา": รับเฉพาะช่องที่กำหนด ยาวเกิน = 400 (server/shop-about.js)
    if (b.about !== undefined) put('about', JSON.stringify(parseAbout(b.about)));
    if (!sets.length) throw new HttpError(400, 'ไม่มีอะไรให้บันทึก');
    let gone = [];
    await db.transaction(async tx => {
      vals.push(code);
      await tx.query(`UPDATE shops SET ${sets.join(', ')} WHERE shop_code = $${vals.length}`, vals);
      gone = await dropImages(tx, drop);
    });
    await deleteBlobs(gone);
    if (b.avatar_url === null) await deleteMedia([mediaKeyOf(cur.avatar_url)]);   // โลโก้เก่าในคลังไฟล์
    json(res, 200, await view(db, code));
    return true;
  }
  return false;
}
