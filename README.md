# CraftNull

แพลตฟอร์มเครือข่ายการผลิต 3 มิติ 0% GP และระบบหลังบ้านร้านค้า (3D Print B2B2C SaaS) — *From Null to Craft*

เอกสารข้อกำหนดทั้งหมดอยู่ใน [`docs/`](docs/) (PRD, TRD, App Flow, Design Brief, Backend Schema, Implementation Plan)

## สถานะการพัฒนา (ตาม `docs/06-implementation-plan.md`)

| ช่วง | เนื้อหา | สถานะ |
| --- | --- | --- |
| 1 | ฐานข้อมูล 10 ตาราง, สมัคร/ล็อกอินแยกบทบาท, KYC + แอดมินอนุมัติ, หน้าแรก, `/shop/[shop_code]`, `/explore` | ✅ เสร็จ |
| 2 | `/quote` ดูโมเดล 3D (Three.js) + Slicer CLI + Engineering Cost Engine | ⏳ |
| 3 | สั่งซื้อ, พักเงินกลาง 50/50, ตรวจสลิป, `/my-orders`, `/dashboard/orders`, Payout Ledger | ⏳ |
| 4 | สต็อกอัตโนมัติ, White-Label/Custom Domain, ขนส่ง, เอกสาร SME, AI | ⏳ |
| 5 | Closed Beta | ⏳ |

## เครื่องมือ

Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 · PostgreSQL + Drizzle ORM · JWT session (jose) + bcrypt · Zod

## เริ่มใช้งานบนเครื่อง

```bash
npm install
docker compose up -d            # PostgreSQL 16 (หรือใช้ Postgres ที่มีอยู่แล้ว)
cp .env.example .env.local      # แล้วตั้ง AUTH_SECRET
npm run db:migrate              # สร้าง 10 ตาราง
npm run db:seed                 # ข้อมูลตัวอย่าง (ร้าน 6 ร้าน, ผลงาน 28 ชิ้น, แอดมิน)
npm run dev                     # http://localhost:3000
```

บัญชีตัวอย่างหลัง seed:

- แอดมิน: `admin@craftnull.local` / `admin12345` → `/admin`
- ร้านค้า: `maker1@demo.craftnull.local` … `maker6@…` / `demo12345` → `/dashboard`
- ลูกค้า: `buyer@demo.craftnull.local` / `demo12345`

คำสั่งอื่น: `npm test` (unit tests), `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:generate` (สร้าง migration ใหม่หลังแก้ `src/db/schema.ts`)

## โครงสร้างหลัก

```
src/db/schema.ts          10 ตารางตาม docs/05-backend-schema.md
drizzle/                  SQL migrations
src/lib/public-shop.ts    ตัวกรองข้อมูลร้านก่อนส่งออกสาธารณะ (location_visibility, ซ่อนเบอร์/บัญชี/KYC)
src/lib/queries.ts        query หน้าสาธารณะ (explore, shop profile)
src/lib/auth.ts           session + ตรวจสิทธิ์ตามบทบาท (Data Access Layer)
src/lib/storage.ts        ที่เก็บไฟล์ 2 โซน: public (/media/...) และ private (/api/private/..., แอดมินเท่านั้น)
src/app/(site)/           หน้าสาธารณะ: /, /explore, /shop/[shop_code], /login, /register
src/app/dashboard/        หลังบ้านร้านค้า
src/app/admin/            แอดมิน: ตรวจ KYC, ป้าย Pro, ดูแลคลังผลงาน
scripts/seed.ts           ข้อมูลตัวอย่าง
```

## ข้อสมมติที่ใช้แทนคำถามที่ยังรอเจ้าของตอบ

| เรื่อง | ค่าที่ใช้ตอนนี้ | ที่มา |
| --- | --- | --- |
| ช่องทางล็อกอิน | อีเมล + รหัสผ่าน (มีคอลัมน์ `oauth_provider` เผื่อ Google/LINE) | TRD §2.6 |
| ค่าเริ่มต้นการแสดงที่ตั้งร้าน | แสดงเฉพาะจังหวัด | PRD ฟีเจอร์ 3 |
| ขนาดไฟล์ 3D สูงสุด | 50 MB | PRD ฟีเจอร์ 4 |
| รูปผลงานใน `/explore` | แสดงทันทีไม่จำกัดจำนวน แอดมินซ่อนทีหลังได้ | App Flow §3 ข้อ 5 |
| การได้ป้าย Pro Studio | แอดมินกดอนุมัติเอง | PRD §5 ข้อ 2 |
| ร้านที่ยังไม่ผ่าน KYC | ยังไม่แสดงต่อสาธารณะ (เจ้าของ/แอดมินดูพรีวิวได้) | การตัดสินใจของทีมพัฒนา |
| เปลี่ยนบัญชีรับเงินหลังผ่าน KYC | ล็อกไว้ ต้องติดต่อแอดมิน | Schema §5 ข้อ 2 (ยังรอคำตอบ) |
| รหัสร้าน | `CN-XXXXX` สุ่ม ไม่ผูกกับ Tier เพื่อให้ลิงก์ไม่เปลี่ยน | ตัวอย่าง `PRO-BKK04` ใน Schema |
| โทนสี / ฟอนต์ | `#1D4ED8`, IBM Plex Sans Thai + Sarabun + JetBrains Mono | Design Brief §2–3 |
| อีเมลแจ้งเตือน | Resend เมื่อมี `RESEND_API_KEY` ไม่งั้นพิมพ์ลง console | TRD §2.8 |
| ที่เก็บไฟล์ | โฟลเดอร์ `./storage` บนเครื่อง (เตรียม env สำหรับ R2 ไว้แล้ว) | TRD §2.5 |
