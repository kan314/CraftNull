# ติดตั้ง CraftNull บน Raspberry Pi 5 + Cloudflare Tunnel (3 Sector)

> แยกเป็น 2 เครื่อง (Pi 5 = หน้าเว็บ / PC ลำปาง = ฐานข้อมูล + ไฟล์ + AI ผ่าน Tailscale) → ดู [DEPLOY_HYBRID_GUIDE.md](DEPLOY_HYBRID_GUIDE.md)

```
อินเทอร์เน็ต ──► Cloudflare ──(Tunnel)──► cloudflared ──► web:3000 ──┬──► db:5432   (เครือข่ายภายใน backend)
                                                                    └──► ai:8000   (X-Internal-API-Key)
                                                                          └──► ผู้ให้บริการ LLM (OpenAI-compatible)
```

| Sector | Service | คุยกับใครได้ | ตั้งค่าที่ |
|---|---|---|---|
| 1 Web | `web` (Node, พอร์ต 3000) | db ผ่าน `DATABASE_URL`/`DIRECT_URL`, ai ผ่าน `AI_SERVICE_URL` | `.env` |
| 2 DB | `db` (postgres:16-alpine) | รับจาก web อย่างเดียว ไม่เปิดพอร์ตออกนอกเครื่อง | `POSTGRES_*` |
| 3 AI | `ai` (FastAPI, พอร์ต 8000) | รับจาก web อย่างเดียว ไม่มีสิทธิ์เข้าฐานข้อมูล | `AI_INTERNAL_API_KEY`, `LLM_*` |

## 1. เตรียม Pi 5 (ครั้งเดียว)

แนะนำ Pi 5 RAM 8 GB: web สูงสุด 3 GB + ai 1 GB + Postgres (shared_buffers 1 GB)

```bash
# ติดตั้ง Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # ออกจากระบบแล้วเข้าใหม่

# ดิสก์: NVMe เก็บฐานข้อมูล, HDD 2TB เก็บไฟล์อัปโหลด (mount ไว้ที่ /mnt/nvme และ /mnt/hdd2tb)
sudo mkdir -p /mnt/nvme/craftnull_pgdata /mnt/hdd2tb/craftnull_uploads
# คอนเทนเนอร์ web รันเป็น uid 1000 (ไม่ใช่ root) ต้องเขียนโฟลเดอร์อัปโหลดได้
sudo chown -R 1000:1000 /mnt/hdd2tb/craftnull_uploads
```

## 2. ตั้งค่า

```bash
cp .env.example .env
nano .env
```

ต้องกรอกอย่างน้อย:

- `POSTGRES_PASSWORD`: รหัสผ่านยาว ๆ ที่สุ่มขึ้นมา ใช้รหัสเดียวกันใน `DATABASE_URL` และ `DIRECT_URL`
- `AI_INTERNAL_API_KEY`: สร้างด้วย `openssl rand -hex 32`
- `LLM_BASE_URL`, `LLM_API_KEY`: ค่าของผู้ให้บริการ LLM
  - ถ้าเดิมใช้ `GEMINI_API_KEY` ให้ใส่กุญแจนั้นใน `LLM_API_KEY`
  - ตั้ง `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`
  - ตั้ง `LLM_PRIMARY_MODEL=gemini-2.5-flash`
- `CLOUDFLARE_TUNNEL_TOKEN`: สร้างใน Zero Trust › Networks › Tunnels › Create a tunnel (Cloudflared)
  - ในหน้า Public Hostname ตั้ง Service เป็น `HTTP` → `web:3000`
- `APP_URL`: เช่น `https://craftnull.com`
- `STORAGE_DRIVER="local"` และ `LOCAL_UPLOAD_DIR="/mnt/hdd2tb/craftnull_uploads"`

> `.env` ห้ามส่งขึ้น git และไม่ถูกคัดลอกเข้า Docker image (`.dockerignore`)

## 3. เปิดระบบ

```bash
docker compose up -d --build
docker compose ps            # db ต้องเป็น healthy, web/ai เป็น running
docker compose logs -f web   # ดูว่าเปิดสำเร็จ: "CraftNull on http://localhost:3000"
```

`schema.sql` รันอัตโนมัติทุกครั้งที่ web เปิด และรันซ้ำได้ไม่พัง จึงไม่ต้องสั่ง migrate เอง

## 4. ย้ายส่วนไหนขึ้นคลาวด์ก็ได้ด้วยการแก้ `.env` (ไม่ต้องแก้โค้ด)

| ย้ายอะไร | แก้ `.env` | ใน `docker-compose.yml` |
|---|---|---|
| DB → Supabase | `DATABASE_URL` = pooler `:6543` + `?sslmode=require`, `DIRECT_URL` = ต่อตรง `:5432` | ลบ service `db` และ `depends_on.db` ของ web |
| DB → Neon | `DATABASE_URL` = host ที่มี `-pooler`, `DIRECT_URL` = host ไม่มี `-pooler` (ทั้งคู่ `?sslmode=require`) | เหมือนข้างบน |
| DB → AWS RDS | ทั้งสองค่า = endpoint ของ RDS + `?sslmode=require` | เหมือนข้างบน |
| AI → Cloud Run / Modal / RunPod | `AI_SERVICE_URL=https://...` (ใช้ `AI_INTERNAL_API_KEY` เดิมทั้งสองฝั่ง) | ลบ service `ai` |
| ไฟล์ → Cloudflare R2 | `STORAGE_DRIVER="s3"`, `S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION=auto` | ลบ `volumes` ของ web |
| ไฟล์ → AWS S3 | เหมือนข้างบน แต่ `S3_ENDPOINT=https://s3.<region>.amazonaws.com`, `S3_REGION=<region>` | เหมือนข้างบน |
| Web → Cloud Run | ใช้ image เดียวกัน ตั้ง env ชุดเดียวกัน (Cloud Run ส่ง `PORT` มาเอง) | ไม่ใช้ compose |

ถ้าลบ service ใดออก ระบบก็ยังเปิดได้ เพราะเว็บอ่านที่อยู่จาก `.env` เท่านั้น

**ย้ายไฟล์อัปโหลดเดิม:** คัดลอกโฟลเดอร์ทั้งก้อนขึ้นบักเก็ตโดยเก็บชื่อไว้เหมือนเดิม เช่น
`rclone copy /mnt/hdd2tb/craftnull_uploads r2:<bucket>` แล้วค่อยเปลี่ยน `STORAGE_DRIVER`
ไฟล์ที่เคยเก็บในฐานข้อมูล (ก่อนตั้ง `STORAGE_DRIVER`) ยังเปิดได้ตามเดิมโดยไม่ต้องย้าย

## 5. สร้าง image สำหรับ ARM64 + AMD64 (ถ้าจะ push ขึ้น registry)

```bash
docker buildx create --use
docker buildx build --platform linux/arm64,linux/amd64 -t <registry>/craftnull-web:latest --push .
docker buildx build --platform linux/arm64,linux/amd64 -t <registry>/craftnull-ai:latest --push ai-service
```

## 6. สำรองข้อมูล

ฐานข้อมูลสำรองได้ 4 ทาง — ทุกทางได้ไฟล์ `craftnull_backup_YYYYMMDD_HHMMSS.sql.gz` ใน `BACKUP_DIR`
ลบไฟล์ที่เก่ากว่า 30 วันเอง แต่เก็บ 7 ไฟล์ล่าสุดไว้เสมอ / ตั้ง `S3_BACKUP_BUCKET` = อัปโหลดสำเนาขึ้น R2/S3 ด้วย

| ทาง | คำสั่ง |
|---|---|
| ทุกคืนอัตโนมัติ (cron) | ดูด้านล่าง |
| สั่งเอง | `npm run db:backup` / ดูไฟล์ทั้งหมด `npm run db:backups` |
| ปุ่มในเว็บ | `/admin/database` › **สำรองฐานข้อมูลทันที (Backup Now)** (Super Admin + รหัส Sudo) — ยืนยันรหัสแล้วเบราว์เซอร์ดาวน์โหลดไฟล์ทันที + เก็บสำเนาบนเซิร์ฟเวอร์ |
| ก่อนอัปเดตโครงสร้าง | อัตโนมัติทุกครั้งที่ `server/schema.sql` เปลี่ยน / `npm run db:migrate` สำรองก่อนเสมอ |

ตั้ง cron ตี 3 ทุกวัน (`crontab -e` บน Pi — `.env` ตั้ง `BACKUP_DIR=/mnt/hdd2tb/backups` และ `BACKUP_VIA_DOCKER=db` ถ้าเครื่องไม่มี pg_dump):

```bash
sudo mkdir -p /mnt/hdd2tb/backups && sudo chown 1000:1000 /mnt/hdd2tb/backups
sudo touch /var/log/craftnull-backup.log && sudo chown $USER /var/log/craftnull-backup.log
0 3 * * * cd /opt/craftnull-react && /usr/bin/env bash scripts/backup-db.sh >> /var/log/craftnull-backup.log 2>&1
```

ไฟล์มี 2 แบบ ชื่อเหมือนกัน ดูบรรทัดแรกของไฟล์ (`gunzip -c <ไฟล์> | head -1`):

- `-- craftnull-js-export v1` = จากปุ่ม Backup Now / `npm run db:backup` / ก่อนอัปเดตโครงสร้าง — ส่งออกด้วย Node ล้วน ไม่ต้องมี pg_dump
  เก็บข้อมูลอย่างเดียว (โครงสร้างมาจาก `server/schema.sql`) ใช้ย้ายข้อมูล PGlite ↔ PostgreSQL ได้
- อื่น ๆ = จาก pg_dump ของ cron (มีโครงสร้างครบ)

กู้คืน (ระบบสำรองข้อมูลปัจจุบันให้ก่อนเสมอ แล้วรันทั้งไฟล์ใน transaction เดียว — พังกลางทาง = ไม่เปลี่ยนอะไร):

```bash
# แบบ craftnull-js-export (ไม่ต้องมี psql)
npm run db:restore -- craftnull_backup_20261208_030000.sql.gz --yes
docker compose exec web node server/backup-cli.js restore craftnull_backup_20261208_030000.sql.gz --yes   # Pi 5
# แบบ pg_dump ของ cron บน Pi 5 (psql อยู่ในคอนเทนเนอร์ db)
gunzip -c /mnt/hdd2tb/backups/craftnull_backup_20261208_030000.sql.gz | docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```bash
# ไฟล์อัปโหลด
rsync -a /mnt/hdd2tb/craftnull_uploads/ <ที่สำรองอื่น>/
```

## ความปลอดภัยที่ระบบบังคับไว้

- **ฐานข้อมูลไม่ออกนอกเครื่อง:** `db` ไม่มี `ports:` และอยู่ในเครือข่าย `backend` ที่ตั้งเป็น `internal: true` จึงออกอินเทอร์เน็ตไม่ได้ด้วย
- **ไม่ต้องเปิดพอร์ตบนเราเตอร์:** web ก็ไม่มี `ports:` คนภายนอกเข้าได้ทาง Cloudflare Tunnel ทางเดียว
- **บริการ AI ไม่มีกุญแจฐานข้อมูล:**
  - ไม่ได้ส่ง `DATABASE_URL` เข้าไป และไม่มีไดรเวอร์ Postgres ติดตั้งอยู่
  - ทุกคำขอต้องมี `X-Internal-API-Key` ที่ถูกต้อง ถ้าไม่ได้ตั้งกุญแจไว้ บริการจะปฏิเสธทุกคำขอ
- **ข้อมูลส่วนตัวไม่ถึง LLM:** เว็บส่งแค่ตัวเลขของร้านกับสเปกงานพร้อม `shop_id` บริการ AI ปฏิเสธฟิลด์ที่ไม่รู้จัก (`extra='forbid'`)
- **ไฟล์ออกทาง API เท่านั้น:** ทุกไฟล์ออกทาง API ที่ตรวจสิทธิ์แล้ว บักเก็ต S3/R2 จึงต้องตั้งเป็น private
- **QC ไม่ผ่านเพราะ AI ไม่แน่ใจ:**
  - ถ้า AI ตอบ PASSED แต่ความมั่นใจต่ำกว่า 70% ระบบนับเป็น FAILED
  - ถ้า AI ล่ม ระบบตอบ 502 และไม่ปล่อยงานผ่าน

## ข้อจำกัดที่รู้อยู่แล้ว

- **ไฟล์ค้างในที่เก็บ (orphan):** ตะกร้าที่เกิน 30 วันจะถูกลบเฉพาะแถวในฐานข้อมูล ส่วนการอัปโหลดที่ล้มกลางทางอาจทิ้งไฟล์ไว้ ไฟล์เหล่านี้ไม่มีใครเปิดถึงได้ แต่ยังกินที่ดิสก์ ถ้าต้องการคืนพื้นที่ ให้ทำสคริปต์ล้างไฟล์ที่ไม่มีแถวในฐานข้อมูลอ้างถึง
- **Postgres อยู่ในเครื่องเดียว:** Pi 5 ไม่มีสำรองแบบ realtime ให้ตั้ง `pg_dump` ทุกคืนตามข้อ 6
