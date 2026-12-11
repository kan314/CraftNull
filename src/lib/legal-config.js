/**
 * @file src/lib/legal-config.js
 * @description ข้อมูลผู้ประกอบการสำหรับเอกสารกฎหมายทุกหน้า (/legal/*) — เจ้าของเว็บแก้ที่ไฟล์นี้ที่เดียว
 * @access Public
 * @dependencies ไม่มี
 *
 * [RULE] ค่าที่ยังอยู่ในวงเล็บเหลี่ยม [ ... ] = ยังไม่ได้กรอก หน้าเอกสารจะไฮไลต์สีเหลืองให้เห็น
 * [RULE] แก้เนื้อหาเอกสารแล้ว ให้เปลี่ยน version ด้วย (ใช้อ้างอิงว่าผู้ใช้ยอมรับฉบับไหน)
 */

export const LEGAL_CONFIG = {
  companyName: '[ชื่อบริษัท / ชื่อผู้ประกอบการ]',
  registrationId: '[เลขทะเบียนนิติบุคคล]',
  address: '[ที่อยู่สำนักงาน]',
  dpoEmail: '[privacy@craftnull.com]',
  effectiveDate: '[วันที่เริ่มใช้งาน]',
  // ระยะเวลาเก็บไฟล์ 3D ของลูกค้าหลังปิดงาน — ต้องตรงกับ FILE_RETENTION_DAYS ใน .env (ระบบลบอัตโนมัติ server/file-retention.js)
  fileRetentionDays: '[จำนวนวันที่เก็บไฟล์ 3D หลังปิดงาน]',
  // ช่องทางแจ้งปัญหา / ข้อพิพาท
  supportContact: '[ช่องทางติดต่อฝ่ายดูแลลูกค้า]',
  version: '2569-1',
};

/** รายชื่อเอกสาร (ลำดับ = ลำดับในเมนูท้ายเว็บ) */
export const LEGAL_DOCS = [
  { slug: 'terms', label: 'ระบบพักเงินกลาง & เงื่อนไขการใช้บริการ' },
  { slug: 'seller-agreement', label: 'ข้อตกลงสำหรับร้านค้า' },
  { slug: 'ip-confidentiality', label: 'คุ้มครองลิขสิทธิ์ไฟล์ 3D' },
  { slug: 'privacy', label: 'นโยบาย PDPA' },
  { slug: 'cookies', label: 'นโยบายคุกกี้' },
];

export const legalHref = slug => `/legal/${slug}`;

/** true = ค่านี้ยังเป็นตัวอย่างในวงเล็บเหลี่ยม ยังไม่ได้กรอก */
export const isPlaceholder = v => /^\[.*\]$/.test(String(v || ''));
