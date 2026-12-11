# CraftNull (React)

ต้นแบบเว็บ CraftNull ตลาดสั่งพิมพ์ 3D เวอร์ชัน React (Vite + React 18 + React Router + three.js + Framer Motion)

## เริ่มใช้งาน

ต้องมี Node.js 18 ขึ้นไป

```
npm install
npm run dev      # เปิด http://localhost:5179
npm run build    # สร้างไฟล์สำหรับขึ้นเว็บไว้ในโฟลเดอร์ dist/
npm run preview  # ลองเปิดไฟล์ใน dist/
```

## หน้าเว็บ

| เส้นทาง | หน้า |
|---|---| 
| `/` | หน้าแรกสำหรับลูกค้า อัปโหลดไฟล์ |
| `/sell` | หน้าสำหรับร้านพิมพ์: GP 0% วิธีรับเงิน แพ็กเกจ คำถามที่พบบ่อย (`#plans` ไปที่แพ็กเกจ) |
| `/explore` | คลังผลงานแบบ Masonry ค้นหาและกรองด้วยปุ่ม เลื่อนโหลดเพิ่มอัตโนมัติ (`#item-3` เปิดแผงรายละเอียด) |
| `/shop/:code` | หน้าร้าน (`?wl=1` ดูแบบลิงก์ส่วนตัว ไม่มีเมนู) |
| `/quote` | ดูโมเดล 3 มิติ ประเมินราคา เทียบร้าน (`?item=` `?shop=` `?from=upload`) |
| `/checkout` | ชำระเงินเข้าบัญชีพักเงินกลาง |
| `/orders` | ติดตามคำสั่งซื้อ |
| `/login` | เข้าสู่ระบบ / สมัครสมาชิก (`?next=` กลับไปหน้าเดิมหลังล็อกอิน) |
| `/dashboard` | หลังบ้านร้าน (`?tab=queue` `pricing` `inventory` `shipping` `settings`) |

## โครงสร้าง

```
src/
  main.jsx, App.jsx        จุดเริ่มต้นและเส้นทาง
  data/catalog.js          ข้อมูลวัสดุและฟังก์ชันช่วย (ไม่มีร้านหรือผลงานจำลอง)
  lib/                     สูตรราคา (pricing), อ่านไฟล์ 3D (geometry), ธีม, toast, ส่งไฟล์ข้ามหน้า (files)
  components/              ส่วนที่ใช้ร่วมกัน: เมนู, ป๊อปอัป, การ์ดผลงาน, ตัวแสดงโมเดล 3D ฯลฯ
  pages/                   หน้าแต่ละหน้า + CSS ของหน้านั้น (ครอบด้วยคลาส .pg-ชื่อหน้า)
  styles/                  CSS กลางและธีม Cyberpunk
```

## ขึ้นเว็บจริง

เป็น Single Page App: ตั้งค่าเซิร์ฟเวอร์ให้ทุกเส้นทางส่ง `index.html` กลับไป
(Netlify: ไฟล์ `_redirects` ใส่ `/* /index.html 200`, Vercel: rewrite ไป `/index.html`)

## ฐานข้อมูลและ API (PostgreSQL)

ข้อมูลร้าน สต็อกฟิลาเมนต์ ผลงาน และรูปภาพ เก็บอยู่ใน PostgreSQL (`server/schema.sql`) หน้าแรกและหน้าสำรวจผลงานดึงจาก `/api/showcase` เท่านั้น (เฉพาะผลงานเผยแพร่ของผู้ใช้จริง) ถ้าเรียก API ไม่ได้จะแจ้งว่าโหลดไม่สำเร็จ ไม่มีข้อมูลสำรองปลอม

- `npm run dev` เปิดเว็บพร้อม API ในคำสั่งเดียว ครั้งแรกจะสร้างตารางและใส่ข้อมูลตั้งต้นให้เอง
- ไม่ได้ตั้ง `DATABASE_URL` → ใช้ PGlite (PostgreSQL ที่รันใน Node ไม่ต้องติดตั้ง) เก็บไฟล์ไว้ที่ `server/data/pgdata`
- ตั้ง `DATABASE_URL=postgres://user:pass@host:5432/craftnull` → ใช้ PostgreSQL จริงด้วย SQL ชุดเดียวกัน
- ไม่มีร้านจำลองให้ seed: ร้านเกิดจากผู้ใช้กดเปิดร้านที่ `/sell` เท่านั้น (ตอนพัฒนา บัญชีผู้ขายตัวอย่างสร้างร้าน PRO-BKK04 ของตัวเองใน `server/demo.js`) / `npm run db:seed -- --force` ล้างร้าน ผลงาน และคำสั่งซื้อ (ปิด `npm run dev` ก่อน)
- `npm run build && npm start` เปิดเว็บที่ build แล้วพร้อม API บนพอร์ต `PORT` (ค่าเริ่มต้น 8080)

| API | ใช้ทำอะไร |
|---|---|
| `GET /api/health` | ประเภทฐานข้อมูลและจำนวนแถว |
| `GET /api/shops` | ร้านทั้งหมดที่มีบัญชีผู้ใช้จริงเป็นเจ้าของ (INNER JOIN users) พร้อมสต็อกวัสดุ โลโก้ = `users.avatar_url` ของเจ้าของ |
| `GET /api/shops/available?mat=&quality=&strength=&qty=&volume=&area=&x=&y=&z=&supports=` | ร้านที่เปิดรับงานทุกร้าน + คิวปัจจุบัน (`queue`) + ราคาประเมิน (`estimate`, สูตรเดียวกับ `src/lib/pricing.js`; ไม่ส่งสเปก = `null`) |
| `GET /api/showcase?category=&material=&shop=` | รายการผลงานที่เผยแพร่ (INNER JOIN users + shops) |
| `GET/POST /api/seller/works`, `PATCH/DELETE /api/seller/works/:id`, `POST /api/seller/works/:id/image` | ร้านจัดการผลงานของตัวเอง |
| `GET/PATCH /api/profile`, `POST /api/profile/password` | ตั้งค่าโปรไฟล์ (บันทึกลงตาราง users) |
| `GET /api/showcase/:id` | ผลงานชิ้นเดียว (`has_model`, `has_mesh`, `model_metrics`, `allow_external_print` — ไม่มีที่เก็บไฟล์ต้นฉบับ) |
| `GET /api/showcase/:id/mesh` | เมชแสดงผล 3 มิติ (CNM1, พิกัด 16 บิต) ของผลงานที่เผยแพร่ — ไม่ใช่ไฟล์ต้นฉบับ ไม่มีชื่อไฟล์ |
| `POST /api/seller/works/:id/model?format=`, `POST /api/seller/works/:id/mesh`, `GET/DELETE /api/seller/works/:id/model` | ร้านแนบไฟล์ 3 มิติ (.STL/.3MF/.OBJ/.STEP ≤ 50 MB) เก็บในตาราง `model_files` (Private) — โหลดคืนได้เฉพาะเจ้าของร้าน |
| `GET/POST /api/transfer-requests`, `POST /api/transfer-requests/:id/seen` | ลูกค้าขออนุญาตร้านเจ้าของแบบ ให้ร้านอื่นพิมพ์ผลงานแทน / ดูผล |
| `GET /api/seller/transfer-requests`, `POST /api/seller/transfer-requests/:id/approve\|reject` | ร้านเจ้าของแบบตอบคำขอ (อยู่ใน `/api/seller/dashboard` → `transfers` ด้วย) |
| `GET /api/queues` | คิวงานของทุกร้าน แบบปกปิดลูกค้า (ลำดับ, รหัส `#CN-xxxx` ที่ย้อนกลับไม่ได้, วัสดุ, % ความคืบหน้า, เวลาเหลือ) ใช้ทำป้ายเวลารอคิว/วันพร้อมส่งในหน้า `/quote` |
| `GET /api/images/:id` | ไฟล์รูปจากตาราง `images` |
| `POST /api/shops/recommend` | ร้านแนะนำ: body `{ address: { province_code, district_name }, spec: { mat, quality, strength, qty, volume, area, x, y, z, supports }, delivery }` → ทุกร้านที่พิมพ์ได้ เรียงตามคะแนน 100 (ใกล้บ้าน 30 / มาตรฐานร้าน 25 / คุณภาพ 25 / ราคารวมค่าส่ง 20) พร้อมค่าส่งทั้ง 2 วิธี |
| `GET /api/shipping/quote?shop=&province=&grams=` | ค่าส่งของร้านเดียว `{ courier?, dropoff? }` |
| `POST /api/orders/:code/review`, `POST /api/reviews/:id/photos` | ลูกค้ารีวิวร้าน (หลังยืนยันรับของ 1 ครั้งต่อคำสั่งซื้อ) ดาว 3 หัวข้อ + ความเห็น + รูป ≤ 3 |
| `GET /api/shops/:code/reviews` | รีวิวสาธารณะของร้าน + สรุปดาว (ชื่อลูกค้าแบบย่อ) |
| `POST /api/showcase/:id/image?width=&height=` | เปลี่ยนรูปผลงานเป็นรูปถ่ายจริง ส่งไฟล์ JPEG/PNG/WebP เป็น body (สูงสุด 5 MB) |

การอัปโหลดรูป: ถ้าตั้ง `ADMIN_TOKEN` ต้องส่ง `Authorization: Bearer <ADMIN_TOKEN>` ถ้าไม่ตั้ง อนุญาตเฉพาะจากเครื่องตัวเอง

```
curl -X POST --data-binary @photo.jpg "http://localhost:5179/api/showcase/2/image?width=1200&height=1500"
```

## ผู้ซื้อ ผู้ขาย และคำสั่งซื้อ

อ่านคำอธิบายแบบเข้าใจง่ายทั้งระบบได้ที่ [docs/WORKFLOWS.md](docs/WORKFLOWS.md)

| เส้นทาง | ใช้ทำอะไร |
|---|---|
| `POST /api/auth/register` `{name, contact, password}` | สมัครด้วยอีเมลหรือเบอร์โทร |
| `POST /api/auth/login` `{contact, password}` | เข้าสู่ระบบ (ผิด 5 ครั้งใน 15 นาที ล็อกชั่วคราว) |
| `POST /api/auth/forgot` `{email}` | ลืมรหัสผ่าน: ส่งลิงก์ตั้งรหัสใหม่ไปที่อีเมล (อายุ 30 นาที ใช้ครั้งเดียว ตอบเหมือนกันเสมอ) |
| `POST /api/auth/reset-check` `{token}` | เช็กว่าลิงก์ตั้งรหัสใหม่ยังใช้ได้ |
| `POST /api/auth/reset` `{token, password}` | ตั้งรหัสใหม่ ออกจากระบบทุกเครื่องเดิม แล้วล็อกอินให้ |
| `POST /api/quotations` `{shop_code, contact_name, company, spec, total}` | ออกใบเสนอราคา QT- (ร้าน Starter / Pro Studio) ได้ลิงก์ `/api/quotations/:no?t=` |
| `GET /api/orders/:code/tax-doc[?print=1]` | ใบเสร็จรับเงิน / ใบกำกับภาษีของคำสั่งซื้อ (ออกอัตโนมัติหลังจ่ายเงิน ถ้าขอไว้ตอนสั่งซื้อผ่าน `tax_doc`) |
| `POST /api/orders/:code/files?name=&format=` | ผู้ซื้อแนบไฟล์ 3 มิติต้นฉบับ (ไฟล์ดิบ ≤ 50 MB, สูงสุด 10 ไฟล์, ก่อนชำระเงิน) |
| `GET /api/orders/:code/download-model[?file=ID]` | ร้านที่รับงานดาวน์โหลดไฟล์ไปสไลซ์ (หลังชำระเงิน / หลายไฟล์ = .zip / บันทึก `order_download_logs`) |
| `POST /api/auth/demo` `{role: buyer \| seller}` | บัญชีตัวอย่าง (ปิดเองเมื่อ `NODE_ENV=production` เว้นแต่ `ALLOW_DEMO=1`) |
| `GET /api/orders` / `POST /api/orders` | คำสั่งซื้อของฉัน / สร้างคำสั่งซื้อ |
| `GET /api/orders/:code/payment-qr` (POST = สร้างใหม่) | QR พร้อมเพย์ + ยอดเศษสตางค์ไม่ซ้ำ หมดอายุ 15 นาที |
| `POST /api/orders/:code/verify-slip` (ส่งไฟล์ jpg/png ตรง ๆ) | ตรวจสลิปอัตโนมัติ ผ่านแล้วเป็นพักเงินในระบบ |
| `POST /api/orders/:code/cancel \| confirm` | ปุ่มของผู้ซื้อ (`pay` ใช้ได้เฉพาะโหมดทดลอง) |
| `POST /api/orders/:code/start \| ship` | ปุ่มของร้าน |
| `GET /api/seller/dashboard` | หลังบ้านร้าน: ร้าน สต็อก คิวงาน |
| `POST /api/seller/shop` / `PATCH /api/seller/shop` | เปิดร้าน / ตั้งค่าร้าน |
| `POST /api/seller/materials` / `materials/:id/adjust` | เพิ่มม้วน (บันทึกยี่ห้อ/อุณหภูมิใน JSON) / แก้ยอดคงเหลือ |
| `POST·PATCH·DELETE /api/seller/printers[/:id]`, `POST printers/:id/queue` | เครื่องพิมพ์และคิวงานแต่ละเครื่อง (JSON ใน `shops.printers`) |
| `POST /api/seller/failures` | บันทึกงานพิมพ์เสีย (ตัดสต็อก) |
| `PATCH /api/seller/pricing` / `settings` | สูตรราคา (Starter+) / ข้อมูลเอกสารและโดเมน (Pro Studio) |
| `POST /api/seller/plan` · `wallet/topup` | ซื้อ/ต่ออายุแพ็กเกจ · เติมกระเป๋าค่าส่ง → ได้รายการไปจ่าย QR ที่ `/api/seller/payments/:code/(payment-qr\|verify-slip)` |
| `POST /api/seller/ai-summary` | AI สรุปเดือนนี้ผ่านบริการ AI (Pro Studio, ตั้ง `AI_SERVICE_URL` — ดู docs/DEPLOY.md) |
| `GET /api/seller/documents/:order?type=quote\|invoice\|tax` | เอกสารพร้อมพิมพ์ (Pro Studio) |
| `POST /api/admin/verify-sudo` `{ password }` | Super Admin ใส่ Admin PIN → คุกกี้ HttpOnly `craftnull_sudo_token` 15 นาที (ดูข้อมูลได้จนหมดอายุ / บันทึกได้ 1 ครั้งต่อการใส่รหัส) ผิด 5 ครั้ง = รอ 15 นาที |
| `GET /api/admin/sudo`, `POST /api/admin/lock` | สถานะสิทธิ์ Sudo / ล็อกสิทธิ์ทันที |
| `GET /api/admin/test-targets`, `POST /api/admin/test-orders` | ออเดอร์ทดลอง (Bypass Payment): ยอด ฿0 สถานะ `escrow_held` ทันที ไปร้าน `ADMIN-SANDBOX` หรือร้านจริงที่เลือก (ต้องผ่าน Sudo) |
| `GET /api/admin/database/tables`, `table/:name?q=&col=&val=`, `PATCH table/:name/:id` | หน้า **/admin/database** คอนโซลแก้ข้อมูลของ Super Admin ทุกการบันทึกเขียน `admin_audit_logs` |
| `GET /api/admin/database/all-tables`, `raw/:name`, `POST query` | แท็บ "ทุกตาราง" / "เขียน SQL" ในคอนโซล **/admin/database** อ่านอย่างเดียว (Super Admin + Sudo — รวมหน้า /admin/db เดิมแล้ว) |

ตั้งค่าการรับเงินใน `.env`: `CLEARING_PROMPTPAY_ID`, `CLEARING_ACCOUNT_NAMES`, `SLIP_PROVIDER` และกุญแจของ SlipOK หรือ EasySlip (ดู `.env.example`)

คำขอที่เปลี่ยนข้อมูลต้องส่งเป็น JSON จากเว็บเดียวกัน (กัน CSRF) หน้าเว็บเรียกผ่าน `src/lib/api.js` ซึ่งทำให้อัตโนมัติ

## เข้าสู่ระบบด้วย Google / LINE

ระบบทำ OAuth ฝั่งเซิร์ฟเวอร์ (`server/auth.js`) ผู้ใช้ถูกเก็บในตาราง `users` และ session ในตาราง `sessions` (เก็บเฉพาะ hash ของ token, เบราว์เซอร์ถือ cookie แบบ httpOnly) ปุ่มจะใช้งานได้เมื่อใส่คีย์ในไฟล์ `.env` (คัดลอกจาก `.env.example`) แล้วเปิด `npm run dev` ใหม่

**Google** — [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
1. สร้างโปรเจกต์ → OAuth consent screen (External) ใส่ชื่อแอปและอีเมลติดต่อ
2. Credentials → Create credentials → OAuth client ID → Web application
3. Authorized redirect URIs: `http://localhost:5179/api/auth/google/callback` (และ `https://โดเมนจริง/api/auth/google/callback` ตอนขึ้นจริง)
4. ใส่ `GOOGLE_CLIENT_ID` และ `GOOGLE_CLIENT_SECRET` ใน `.env`

**LINE** — [LINE Developers Console](https://developers.line.biz/console/)
1. Create a new channel → LINE Login (App type: Web app)
2. แท็บ LINE Login → Callback URL: `https://โดเมนจริง/api/auth/line/callback` (และ `http://localhost:5179/api/auth/line/callback` ตอนทดสอบในเครื่อง)
3. ใส่ `LINE_CHANNEL_ID` และ `LINE_CHANNEL_SECRET` (แท็บ Basic settings) ใน `.env`
4. channel ใหม่เป็น Developing มีแค่ Admin/Tester ที่เข้าได้ ต้องกดเป็น Published ก่อนเปิดให้คนทั่วไป
5. อยากได้อีเมลลูกค้า: ยื่นขอ Email address permission ในแท็บ Basic settings ผ่านแล้วค่อยใส่ `LINE_EMAIL_PERMISSION=1`

ตอนขึ้นเว็บจริงให้ตั้ง `APP_URL=https://โดเมนจริง` เพื่อให้ cookie เป็นแบบ Secure และ callback ชี้โดเมนที่ถูกต้อง
