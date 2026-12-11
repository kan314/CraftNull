/**
 * @file src/lib/interests.js
 * @description หมวดความสนใจของลูกค้า 8 หมวด + ตัวแปลง "หมวดของร้าน" (ข้อความไทยที่ร้านตั้งเอง) → รหัสความสนใจ
 * @access Public (ใช้ร่วมกันทั้งหน้าเว็บและเซิร์ฟเวอร์ — ไม่มี UI ไม่มีฐานข้อมูล)
 * @dependencies ไม่มี
 */

/** code = ค่าที่เก็บใน users.preferred_categories · label = ชื่อบนการ์ด · short = ชื่อในแถบแนะนำ · words = คำที่จับจากหมวด/ชื่องาน */
export const INTERESTS = [
  { code: 'SMART_HOME', label: 'Smart Home & ของใช้ในบ้าน', short: 'ของใช้ในบ้าน', words: /smart.?home|ของใช้|ในบ้าน|ตกแต่งบ้าน|โคมไฟ|แจกัน|กระถาง|ครัว|ห้องน้ำ|ที่แขวน|ตะขอ/i },
  { code: 'ENGINEERING_PARTS', label: 'อะไหล่วิศวกรรม & ซ่อมแซม', short: 'อะไหล่วิศวกรรม', words: /อะไหล่|วิศวกรรม|ซ่อม|เฟือง|เกียร์|จิ๊ก|ฟิกซ์เจอร์|เครื่องจักร|bracket|gear|\bjig\b|fixture/i },
  { code: 'DESK_SETUP', label: 'จัดโต๊ะคอม & Gadget', short: 'จัดโต๊ะคอม', words: /โต๊ะ|desk|gadget|แกดเจ็ต|หูฟัง|คีย์บอร์ด|keyboard|keycap|จอคอม|สายไฟ|ที่วางมือถือ|ขาตั้งมือถือ/i },
  { code: 'ROBOTICS_MAKER', label: 'หุ่นยนต์ โดรน & อิเล็กทรอนิกส์', short: 'หุ่นยนต์และโดรน', words: /หุ่นยนต์|โดรน|อิเล็กทรอนิกส์|robot|drone|arduino|esp32|raspberry|เมกเกอร์|\bmaker\b/i },
  { code: 'FIGURINES_ART', label: 'โมเดลตั้งโชว์ & Art Toy', short: 'โมเดลและ Art Toy', words: /โมเดลตั้งโชว์|ฟิกเกอร์|art.?toy|อาร์ตทอย|figure|figurine|ประติมากรรม|รูปปั้น|กันดั้ม|gundam/i },
  { code: 'CUSTOM_GIFTS', label: 'ของขวัญ & ป้ายสลักชื่อ', short: 'ของขวัญสลักชื่อ', words: /ของขวัญ|ของชำร่วย|สลัก|ป้ายชื่อ|พวงกุญแจ|\bgift|keychain|name.?tag|โล่รางวัล/i },
  { code: 'MIXED_MEDIA', label: 'งานผสม 3D + CNC + Laser', short: 'งานผสม 3D + CNC', words: /mixed.?media|งานผสม|\bcnc\b|เลเซอร์|laser/i },
  { code: 'PROTOTYPE_B2B', label: 'ชิ้นงานต้นแบบธุรกิจ (Prototype)', short: 'ต้นแบบธุรกิจ', words: /ต้นแบบ|prototype|\bmockup\b|ม็อกอัป|ผลิตภัณฑ์ใหม่/i },
];
export const INTEREST_CODES = INTERESTS.map(i => i.code);
export const interestBy = Object.fromEntries(INTERESTS.map(i => [i.code, i]));

/** รับเฉพาะรหัสที่รู้จัก ไม่ซ้ำ เรียงตามลำดับมาตรฐาน (กันค่าที่ส่งมั่วมาจากหน้าเว็บ) */
export const cleanInterests = v => (Array.isArray(v) ? INTEREST_CODES.filter(c => v.includes(c)) : []);

/**
 * ชิ้นงานนี้ตรงกับความสนใจหมวดไหนบ้าง
 * [RULE] ร้านตั้งชื่อหมวดเองได้ จึงดูหมวดก่อน ถ้าไม่ตรงหมวดไหนเลยค่อยดูจากชื่องาน
 * [RULE] สินค้าที่สลักชื่อได้ นับเป็น "ของขวัญ & ป้ายสลักชื่อ" ด้วยเสมอ
 * @param {{category:?string, title:?string, customizable?:boolean}} item
 * @returns {string[]}
 */
export function interestsOf(item) {
  const hit = s => (s ? INTERESTS.filter(i => i.words.test(s)).map(i => i.code) : []);
  const codes = hit(item.category);
  if (!codes.length) codes.push(...hit(item.title));
  if (item.customizable && !codes.includes('CUSTOM_GIFTS')) codes.push('CUSTOM_GIFTS');
  return codes;
}
