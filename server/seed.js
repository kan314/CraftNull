/**
 * @file server/seed.js
 * @description ไม่มีร้านจำลองให้ seed อีกแล้ว — คงไว้ให้ vite.config.js / npm run db:seed เรียกได้เหมือนเดิม
 * @access Internal (เครื่องมือนักพัฒนา / CLI)
 * @dependencies server/backup.js (สำรองก่อนล้าง)
 *
 * ร้านทุกร้านต้องมีบัญชีผู้ใช้จริงเป็นเจ้าของ (shops.user_id → users.id) จึงเกิดได้ 2 ทางเท่านั้น:
 *   1. ผู้ใช้สมัครแล้วกด "เปิดร้าน" ที่ /sell  (POST /api/seller/shop ใน server/seller.js)
 *   2. ตอนพัฒนาเว็บ: บัญชีผู้ขายตัวอย่าง (demo seller) สร้างร้านของตัวเองใน server/demo.js
 * ปกติ (ไม่ใส่ --force) ไม่แตะข้อมูลใด ๆ เลย — ข้อมูลผู้ใช้ ร้าน และคำสั่งซื้อปลอดภัย
 *   --force = ล้างร้าน ผลงาน รูป และคำสั่งซื้อทั้งหมด (ผู้ใช้ยังอยู่)
 * [RULE] --force ใช้ได้เฉพาะ PGlite ในเครื่องนักพัฒนา + ต้องตั้ง CRAFTNULL_ALLOW_WIPE=yes เอง
 *        และระบบสำรองฐานข้อมูลให้ก่อนล้างทุกครั้ง (สำรองไม่สำเร็จ = ไม่ล้าง)
 */

export async function seed(db, _load, { force = false } = {}) {
  if (!force) return { seeded: false, shops: 0 };
  if (db.kind !== 'pglite') throw new Error('ไม่อนุญาตให้ล้างข้อมูลบน PostgreSQL ตัวจริง (--force ใช้ได้เฉพาะ PGlite ในเครื่องนักพัฒนา)');
  if (process.env.CRAFTNULL_ALLOW_WIPE !== 'yes') throw new Error('--force จะลบร้านและคำสั่งซื้อทั้งหมด: ตั้ง CRAFTNULL_ALLOW_WIPE=yes ก่อนถ้าต้องการจริง ๆ');
  const { createBackup } = await import('./backup.js');
  const b = await createBackup(db, { reason: 'before-seed-force' });
  await db.exec('TRUNCATE orders, showcase_items, images, shop_materials, shops RESTART IDENTITY CASCADE');
  return { seeded: true, shops: 0, backup: b.name };
}
