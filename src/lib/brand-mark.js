/**
 * @file src/lib/brand-mark.js
 * @description รูปทรงโลโก้ CraftNull (วงกลมมีเส้นทแยง Ø) — แหล่งเดียวของทั้งเว็บและเอกสารจากเซิร์ฟเวอร์
 * @access Public
 * @dependencies ไม่มี
 *
 * [RULE] วัดจากรูปต้นฉบับ public/images/craftnull-logo.png — แก้รูปทรงที่นี่ที่เดียว
 */
export const MARK_BOX = '92 63 680 680';
export const MARK_RING = 'M107 406.5a325 333.5 0 1 0 650 0a325 333.5 0 1 0-650 0ZM199.3 406.2a233 245.1 0 1 0 466 0a233 245.1 0 1 0-466 0Z';
export const MARK_SLASH = 'M677 67 735 119 189 726 131 673Z';

/** โลโก้แบบข้อความ SVG สำหรับ HTML ที่เซิร์ฟเวอร์สร้าง (ใบเสร็จ / ใบเสนอราคา) */
export const markSvg = (size, color = '#09090B') =>
  `<svg width="${size}" height="${size}" viewBox="${MARK_BOX}" fill="${color}" aria-hidden="true"><path fill-rule="evenodd" d="${MARK_RING}"/><path d="${MARK_SLASH}"/></svg>`;
