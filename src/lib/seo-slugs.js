/**
 * @file src/lib/seo-slugs.js
 * @description ชื่อในลิงก์ (slug) ของหน้า SEO: จังหวัด (/shops/province/lampang) และวัสดุ (/shops/material/petg)
 * @access Public (ใช้ทั้งหน้าเว็บและเซิร์ฟเวอร์ — server/seo-pages.js)
 * @dependencies src/lib/thai.js (รหัส/ชื่อจังหวัด)
 *
 * [RULE] slug จังหวัดเป็นภาษาอังกฤษตัวเล็กคั่นด้วย - (ตามชื่อทางการ) — เปลี่ยนแล้วลิงก์เก่าบน Google เสีย ห้ามแก้ของเดิม
 */
import { provinceByCode } from './thai.js';

/** รหัสจังหวัด → slug */
export const PROVINCE_SLUGS = {
  10: 'bangkok', 11: 'samut-prakan', 12: 'nonthaburi', 13: 'pathum-thani', 14: 'phra-nakhon-si-ayutthaya', 15: 'ang-thong',
  16: 'lopburi', 17: 'sing-buri', 18: 'chai-nat', 19: 'saraburi', 20: 'chonburi', 21: 'rayong', 22: 'chanthaburi', 23: 'trat',
  24: 'chachoengsao', 25: 'prachinburi', 26: 'nakhon-nayok', 27: 'sa-kaeo', 30: 'nakhon-ratchasima', 31: 'buriram', 32: 'surin',
  33: 'sisaket', 34: 'ubon-ratchathani', 35: 'yasothon', 36: 'chaiyaphum', 37: 'amnat-charoen', 38: 'bueng-kan',
  39: 'nong-bua-lamphu', 40: 'khon-kaen', 41: 'udon-thani', 42: 'loei', 43: 'nong-khai', 44: 'maha-sarakham', 45: 'roi-et',
  46: 'kalasin', 47: 'sakon-nakhon', 48: 'nakhon-phanom', 49: 'mukdahan', 50: 'chiang-mai', 51: 'lamphun', 52: 'lampang',
  53: 'uttaradit', 54: 'phrae', 55: 'nan', 56: 'phayao', 57: 'chiang-rai', 58: 'mae-hong-son', 60: 'nakhon-sawan',
  61: 'uthai-thani', 62: 'kamphaeng-phet', 63: 'tak', 64: 'sukhothai', 65: 'phitsanulok', 66: 'phichit', 67: 'phetchabun',
  70: 'ratchaburi', 71: 'kanchanaburi', 72: 'suphan-buri', 73: 'nakhon-pathom', 74: 'samut-sakhon', 75: 'samut-songkhram',
  76: 'phetchaburi', 77: 'prachuap-khiri-khan', 80: 'nakhon-si-thammarat', 81: 'krabi', 82: 'phang-nga', 83: 'phuket',
  84: 'surat-thani', 85: 'ranong', 86: 'chumphon', 90: 'songkhla', 91: 'satun', 92: 'trang', 93: 'phatthalung', 94: 'pattani',
  95: 'yala', 96: 'narathiwat',
};
const BY_SLUG = Object.fromEntries(Object.entries(PROVINCE_SLUGS).map(([c, s]) => [s, c]));

export const provinceSlug = code => PROVINCE_SLUGS[String(code || '').trim()] || null;
/** slug → { code, name, ... } หรือ null */
export const provinceBySlug = slug => (BY_SLUG[slug] ? provinceByCode(BY_SLUG[slug]) : null);

/** หน้าวัสดุแบบรวมทั้งเทคโนโลยี (เรซิน / ผงไนลอน) — วัสดุเดี่ยวใช้รหัสวัสดุตัวเล็ก เช่น petg, abs */
export const TECH_SLUGS = {
  'resin-sla': { tech: 'SLA', name: 'เรซิน (SLA)', phrase: 'งานเรซินละเอียดสูง' },
  'nylon-sls': { tech: 'SLS', name: 'ผงไนลอน (SLS)', phrase: 'งานไนลอนแข็งแรงไม่ต้องมีซัพพอร์ต' },
};
export const materialSlug = code => String(code || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const provinceUrl = code => (provinceSlug(code) ? `/shops/province/${provinceSlug(code)}` : null);
export const materialUrl = code => `/shops/material/${materialSlug(code)}`;
