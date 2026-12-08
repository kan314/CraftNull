# CraftNull — คู่มือสั้นสำหรับ AI (อ่านไฟล์นี้ก่อน ไม่ต้องสแกนทั้ง repo)

## Stack
- Vite + React (`src/`) + Node middleware (`server/api.js` → แยกไฟล์ตามโดเมนใน `server/*.js`)
- ฐานข้อมูล: PGlite (ในเครื่อง, `PGLITE_DIR`) หรือ PostgreSQL จริง (`DATABASE_URL`)
- Schema เดียว: `server/schema.sql` (รันซ้ำได้, ใช้ `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`)
- สเปกที่พูดถึง Next.js / Prisma / TypeScript → ทำใน stack นี้แทน

## คำสั่ง
- `npm run dev` (vite + API ในตัว) · `npm run build` · `npm start` (production `server/index.js`)
- `npm run db:seed` ใส่ข้อมูลตั้งต้น · `npm run db:backup` / `db:restore`

## หาโค้ดเร็ว
- หน้าเว็บ: `src/pages/*.jsx` · ส่วนประกอบ: `src/components/<หมวด>/`
- เส้นทาง API: ดูคอมเมนต์หัวไฟล์ `server/api.js` (บอกว่า `/api/xxx` อยู่ไฟล์ไหน)
- หลังบ้าน Super Admin: `server/admin*.js`, หน้า `/admin/database` = `src/pages/AdminDatabase.jsx`
- ราคา/วัสดุ/เครื่องพิมพ์: `server/pricingBaseline.js` (cache — แก้แคตตาล็อกแล้วเรียก `loadPricing(db, true)`)
- เอกสาร deploy: `docs/`

## มาตรฐานโค้ด (บังคับ)
- ทุกไฟล์มี JSDoc หัวไฟล์: `@file`, `@description`, `@access`, `@dependencies`
- คอมเมนต์ภาษาไทย · business logic ติดแท็ก `// [RULE]` / `// [PROCESS]`
- ไฟล์ละไม่เกิน 250 บรรทัด — เกินให้แยกไฟล์
- การแก้ข้อมูลโดยผู้ดูแล: ต้อง SUPER_ADMIN + Sudo (`requireSudo(tx, req, user, { write: true })` ใน transaction เดียวกัน) และเขียน `admin_audit_logs` ผ่าน `audit()`

## ธีม (ห้ามเปลี่ยน)
พื้นหลัง `#F8FAFC` · การ์ด `#FFFFFF` ขอบ `#E2E8F0` · น้ำเงินหลัก `#1D4ED8`
ฟอนต์ IBM Plex Sans Thai · ตัวเลข JetBrains Mono · ใช้ CSS ธรรมดา (ไม่มี Tailwind)

## ความปลอดภัย
- ห้ามอ่าน / แก้ / zip ไฟล์ `.env` (ดูชื่อตัวแปรได้ที่ `.env.example`) — เจ้าของใส่ค่าลับเอง
- ห้ามพิมพ์รหัสผ่าน / PIN / คีย์จริงลงโค้ดหรือแชท · ทดสอบใช้ค่าที่สร้างขึ้นเองเท่านั้น
- ทดสอบที่ล็อกอินหรือแก้ข้อมูล: ใช้ PGlite แยก (`PGLITE_DIR=<ชั่วคราว>`, `DATABASE_URL=` ว่าง) แล้วลบทิ้ง — ห้ามแตะฐานข้อมูลจริง

## ไม่ต้องอ่าน
`node_modules/`, `dist/`, `backups/`, lock files, `*.log`, ไฟล์โมเดล 3D (`*.stl` `*.3mf` `*.step` `*.gcode`) — ดู `.claudeignore`
