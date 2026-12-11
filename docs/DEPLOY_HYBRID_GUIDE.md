# CraftNull — ติดตั้งแบบ 2 เครื่อง (Raspberry Pi 5 + PC ลำปาง)

> ไฟล์ที่เกี่ยวข้อง: `infra/raspberry-pi/*`, `infra/lampang-pc/*`, `scripts/pi-pull-backup.sh`, `scripts/pc-watchdog.sh`
> แบบเครื่องเดียว (ทุกอย่างบน Pi) ยังใช้ `docker-compose.yml` ที่รากโปรเจกต์ได้ตามเดิม — ดู `docs/DEPLOY.md`

```
 อินเทอร์เน็ต ──► Cloudflare ──(Tunnel)──► Raspberry Pi 5 ─────────── Tailscale (เข้ารหัส) ──────────► PC ลำปาง
                                           ├ web :3000 (ไม่เปิดพอร์ต)                                   ├ db    PostgreSQL :5432  (SSD)
                                           ├ cloudflared                                                ├ files บริการไฟล์ :9100   (HDD 2TB)
                                           ├ cron 03:00 ดึงสำรอง DB → /srv/craftnull/backups             └ ai    FastAPI :8000      (อ่านไฟล์ HDD แบบ :ro)
                                           └ cron */2 เฝ้า PC → Discord / LINE
```

| เครื่อง | ทำอะไร | ถ้าเครื่องนี้ดับ |
|---|---|---|
| Pi 5 | หน้าเว็บ + API + ทางเข้า Cloudflare + เก็บสำรอง DB + เฝ้า PC | เว็บเข้าไม่ได้ (ข้อมูลยังอยู่บน PC ครบ) |
| PC ลำปาง | ฐานข้อมูล + ไฟล์งานลูกค้า + AI | เว็บยังเปิดได้ `/quote` ขึ้นแถบ "ระบบคำนวณราคาและ AI กำลังอัปเดตชั่วคราว กรุณารอสักครู่" / API ตอบ 503 ภาษาไทย / watchdog แจ้งเตือน |

กฎหลัก:
- พอร์ตของ PC (5432 / 9100 / 8000) ผูกกับ **IP Tailscale + 127.0.0.1 เท่านั้น** ห้าม forward พอร์ตบนเราเตอร์
- รหัสผ่าน / กุญแจ อยู่ใน `.env.pc` และ `.env.pi` เท่านั้น (`chmod 600`) ห้ามส่งเข้า git / zip / แชต

---

## 1. ติดตั้ง Tailscale (ทั้ง 2 เครื่อง)

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up            # เปิดลิงก์ที่ขึ้นมา แล้วล็อกอินบัญชีเดียวกันทั้ง 2 เครื่อง
tailscale ip -4              # จด IP (100.x.y.z) — ของ PC ใส่ PC_TAILSCALE_IP ทั้งใน .env.pc และ .env.pi
```

ในหน้า Tailscale Admin (login.tailscale.com › Machines):
1. ที่ PC และ Pi กด `…` › **Disable key expiry** — ไม่งั้นครบ 180 วันเครื่องจะหลุดเอง
2. (แนะนำ) Access controls: อนุญาตแค่ Pi → PC พอร์ต 5432, 9100, 8000 เช่น
   ```json
   { "acls": [ { "action": "accept", "src": ["tag:pi"], "dst": ["tag:pc:5432,9100,8000"] } ] }
   ```
3. ทดสอบจาก Pi: `ping -c 3 <PC_TAILSCALE_IP>`

---

## 2. เตรียม PC ลำปาง

### 2.1 BIOS: ไฟดับแล้วเปิดเครื่องเอง
เข้า BIOS (กด `Del` / `F2` ตอนเปิดเครื่อง) หาเมนูชื่อประมาณนี้ (แต่ละยี่ห้อเรียกต่างกัน):
- `Restore on AC Power Loss` / `AC Back` / `After Power Failure` / `State After G3`
- ตั้งเป็น **Power On** (หรือ `Last State`) → Save & Exit

ทดสอบ: ถอดปลั๊กทั้งที่เครื่องเปิดอยู่ รอ 10 วินาที เสียบคืน — เครื่องต้องเปิดเอง (แนะนำ UPS เล็ก ๆ ให้ Postgres ปิดตัวทัน)

### 2.2 ดิสก์
```bash
sudo mkdir -p /mnt/ssd/craftnull_pgdata /mnt/hdd2tb/craftnull_storage
sudo chown -R 1000:1000 /mnt/hdd2tb/craftnull_storage       # ผู้ใช้ node ในบริการไฟล์
# ใส่ดิสก์ใน /etc/fstab ด้วย UUID + nofail (ดู UUID: sudo blkid) เช่น
# UUID=xxxx  /mnt/hdd2tb  ext4  defaults,nofail  0  2
```

### 2.3 Docker เริ่มเองตอนเปิดเครื่อง + รอ Tailscale ก่อน
```bash
curl -fsSL https://get.docker.com | sh
sudo systemctl enable docker tailscaled
# Docker ต้องเริ่ม "หลัง" Tailscale ได้ IP แล้ว ไม่งั้นผูกพอร์ตกับ 100.x.y.z ไม่ได้ (คอนเทนเนอร์จะไม่ขึ้น)
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/10-after-tailscale.conf <<'EOF'
[Unit]
After=tailscaled.service network-online.target
Wants=tailscaled.service network-online.target
[Service]
ExecStartPre=/bin/sh -c 'for i in $(seq 1 60); do tailscale ip -4 >/dev/null 2>&1 && exit 0; sleep 2; done; exit 0'
EOF
sudo systemctl daemon-reload
```
ทุกบริการตั้ง `restart: unless-stopped` แล้ว → Docker เปิด = ทุกตัวกลับมาเอง

### 2.4 เปิดบริการ
```bash
cd /srv/craftnull/app/infra/lampang-pc        # โฟลเดอร์โปรเจกต์บน PC
cp .env.pc.example .env.pc && chmod 600 .env.pc
nano .env.pc                                  # กรอก PC_TAILSCALE_IP / POSTGRES_PASSWORD / FILE_STORAGE_KEY / AI_INTERNAL_API_KEY / LLM_*
docker compose --env-file .env.pc -f docker-compose.pc.yml up -d --build
docker compose --env-file .env.pc -f docker-compose.pc.yml ps      # db = healthy
curl http://127.0.0.1:9100/health && curl http://127.0.0.1:8000/health
```
สุ่มกุญแจ: `openssl rand -hex 32` (คนละค่ากันสำหรับ FILE_STORAGE_KEY กับ AI_INTERNAL_API_KEY)

ตรวจว่าไม่เปิดออก LAN: จากเครื่องอื่นในบ้าน (ที่ไม่ได้อยู่ใน Tailscale) `nc -zv <IP LAN ของ PC> 5432` ต้อง **ต่อไม่ได้**

---

## 3. เตรียม Raspberry Pi 5

```bash
curl -fsSL https://get.docker.com | sh
sudo systemctl enable docker tailscaled
sudo mkdir -p /srv/craftnull/backups /srv/craftnull/media && sudo chown -R 1000:1000 /srv/craftnull/backups /srv/craftnull/media
# วางโปรเจกต์ที่ /srv/craftnull/app แล้ว:
cd /srv/craftnull/app/infra/raspberry-pi
cp .env.pi.example .env.pi && chmod 600 .env.pi
nano .env.pi        # IP ของ PC / รหัส DB / กุญแจ 2 ตัวให้ตรงกับ .env.pc / CLOUDFLARE_TUNNEL_TOKEN / ค่าเว็บจาก .env เดิม
docker compose --env-file .env.pi -f docker-compose.pi.yml up -d --build
docker compose --env-file .env.pi -f docker-compose.pi.yml exec web \
  node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.json()).then(console.log)"
# ต้องได้ degraded: false
```

**Cloudflare Tunnel:** Zero Trust › Networks › Tunnels › Create › คัดลอก token ใส่ `.env.pi` › Public Hostname: Service = `http://web:3000`

ถ้าคอนเทนเนอร์ web มองไม่เห็น IP 100.x.y.z (บาง distro): เพิ่ม `network_mode: host` ให้ web และลบ `networks:` ของ web ออก
แล้วเปลี่ยน Public Hostname เป็น `http://localhost:3000` + ให้ cloudflared ใช้ `network_mode: host` ด้วย

### 3.1 cron บน Pi
`crontab -e` แล้ววาง:
```cron
# ดึงสำรองฐานข้อมูลจาก PC ทุกตี 3 (เก็บ 30 วัน เหลืออย่างน้อย 7 ไฟล์เสมอ)
0 3 * * * /srv/craftnull/app/scripts/pi-pull-backup.sh >> /srv/craftnull/backups/pull.log 2>&1
# เฝ้า PC ทุก 2 นาที
*/2 * * * * /srv/craftnull/app/scripts/pc-watchdog.sh >> /srv/craftnull/backups/watchdog.log 2>&1
```
```bash
chmod +x /srv/craftnull/app/scripts/*.sh
sudo usermod -aG docker $USER            # ให้ cron ของผู้ใช้นี้เรียก docker ได้ (ออกแล้วล็อกอินใหม่)
/srv/craftnull/app/scripts/pc-watchdog.sh --test    # ต้องได้ข้อความทดสอบใน Discord / LINE
/srv/craftnull/app/scripts/pi-pull-backup.sh         # ลองสำรอง 1 ครั้ง
```

### 3.2 ช่องทางแจ้งเตือน (ตั้งอย่างใดอย่างหนึ่งหรือทั้งคู่ใน .env.pi)
- **Discord:** Server Settings › Integrations › Webhooks › New Webhook › Copy Webhook URL → `ALERT_DISCORD_WEBHOOK_URL`
- **LINE:** LINE Notify ปิดบริการไปแล้ว (31 มี.ค. 2025) → ใช้ **Messaging API**
  1. developers.line.biz › สร้าง Provider › สร้าง Messaging API channel (ได้ LINE OA ฟรี)
  2. แท็บ Messaging API › Channel access token (long-lived) › Issue → `LINE_ALERT_CHANNEL_TOKEN`
  3. แอด OA เป็นเพื่อน แล้วเอา **Your user ID** (แท็บ Basic settings) → `LINE_ALERT_TO`
     (ส่งเข้ากลุ่ม: เชิญ OA เข้ากลุ่ม แล้วใช้ groupId ที่ขึ้นต้นด้วย `C`)
  4. แผนฟรีส่งได้จำนวนจำกัดต่อเดือน — watchdog ส่งเฉพาะตอนสถานะเปลี่ยน + เตือนซ้ำทุก 30 นาที จึงใช้ไม่เปลือง

---

## 4. ตอน PC ดับ เกิดอะไรขึ้น

1. เว็บ (Pi) ต่อฐานข้อมูลไม่ติดภายใน 5 วินาที (`DB_CONNECT_TIMEOUT_MS`) → ไม่ค้าง
2. API ตอบ `503` + `{"error":"ระบบคำนวณราคาและ AI กำลังอัปเดตชั่วคราว กรุณารอสักครู่","maintenance":true}`
3. `/api/health` ยังตอบ 200 พร้อม `degraded: true` → หน้า `/quote` แสดงแถบเหลือง (เช็กซ้ำทุก 30 วินาที หายเองเมื่อกลับมา)
4. watchdog แจ้ง Discord / LINE ภายใน 2 นาที และแจ้งอีกครั้งเมื่อกลับมาปกติ
5. PC ไฟกลับ → BIOS เปิดเครื่อง → Tailscale → Docker → db/files/ai กลับเอง → เว็บต่อใหม่ได้เองในคำขอถัดไป

---

## 5. กู้คืนจากไฟล์สำรองบน Pi

ไฟล์ `craftnull_backup_*.sql.gz` ที่ได้จาก `pi-pull-backup.sh` เป็น pg_dump แบบข้อความ:
```bash
cd /srv/craftnull/app
# สำรองของปัจจุบันก่อนเสมอ
scripts/pi-pull-backup.sh
# กู้คืน (หยุดเว็บก่อน เพื่อไม่ให้มีคนเขียนระหว่างกู้)
docker compose --env-file infra/raspberry-pi/.env.pi -f infra/raspberry-pi/docker-compose.pi.yml stop web
export PGURL="$(grep '^DIRECT_URL=' infra/raspberry-pi/.env.pi | cut -d= -f2- | tr -d '"')"
zcat /srv/craftnull/backups/craftnull_backup_YYYYMMDD_HHMMSS.sql.gz | \
  docker run --rm -i --network host -e PGURL postgres:16-alpine sh -c 'psql "$PGURL" -v ON_ERROR_STOP=1 --single-transaction -q'
unset PGURL
docker compose --env-file infra/raspberry-pi/.env.pi -f infra/raspberry-pi/docker-compose.pi.yml start web
```
ไฟล์จากปุ่ม Backup Now (หน้าแอดมิน) กู้ได้จากหน้าแอดมินตามเดิม

---

## 6. ย้าย PC ใหม่ / เปลี่ยน IP
แก้ `PC_TAILSCALE_IP` + IP ใน `DATABASE_URL`, `DIRECT_URL`, `FILE_STORAGE_URL`, `AI_SERVICE_URL` ใน `.env.pi` แล้ว
`docker compose --env-file .env.pi -f docker-compose.pi.yml up -d` (ไม่ต้อง build ใหม่)

---

## 7. ย้ายขึ้นคลาวด์ใน 5 นาที (Neon / Supabase + Cloudflare R2)

ไม่ต้องแก้โค้ด — แก้ `.env.pi` อย่างเดียว

**ก่อนวันย้าย (เตรียมล่วงหน้า):**
1. สร้างฐานข้อมูล Neon หรือ Supabase (region สิงคโปร์) จดค่า pooled URL + direct URL
2. สร้างบักเก็ต R2 + API token (Object Read & Write) จด Account ID / Access Key / Secret
3. คัดลอกไฟล์งานจาก HDD ขึ้น R2 ตาม key เดิม (ทำซ้ำได้ ส่งเฉพาะไฟล์ใหม่):
   ```bash
   # บน PC — rclone config ตั้ง remote ชื่อ r2 (type s3, provider Cloudflare)
   rclone copy /mnt/hdd2tb/craftnull_storage r2:<ชื่อบักเก็ต> --transfers 8 --progress
   ```

**วันย้าย (~5 นาที):**
1. หยุดเว็บ: `docker compose --env-file .env.pi -f docker-compose.pi.yml stop web`
2. สำรองล่าสุด: `scripts/pi-pull-backup.sh`
3. โหลดเข้าฐานข้อมูลใหม่ (ใช้ **direct URL** ไม่ผ่าน pooler):
   ```bash
   export PGURL='<direct URL ของ Neon/Supabase>'
   zcat /srv/craftnull/backups/<ไฟล์ล่าสุด>.sql.gz | \
     docker run --rm -i --network host -e PGURL postgres:16-alpine sh -c 'psql "$PGURL" -v ON_ERROR_STOP=1 --single-transaction -q'
   unset PGURL
   ```
4. ส่งไฟล์ส่วนที่เหลือขึ้น R2: `rclone copy /mnt/hdd2tb/craftnull_storage r2:<ชื่อบักเก็ต>`
5. แก้ `.env.pi`:
   ```env
   DATABASE_URL="<pooled URL>?sslmode=require"
   DIRECT_URL="<direct URL>?sslmode=require"
   STORAGE_DRIVER=s3
   S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com
   S3_BUCKET=<ชื่อบักเก็ต>
   S3_ACCESS_KEY=...
   S3_SECRET_KEY=...
   S3_REGION=auto
   # AI: ปล่อยไว้ที่ PC ต่อได้ หรือเว้นว่าง AI_SERVICE_URL= (สรุปร้านใช้สูตรในเว็บแทน) หรือชี้ไปบริการ AI บนคลาวด์
   ```
6. `docker compose --env-file .env.pi -f docker-compose.pi.yml up -d` → เช็ก `/api/health` ต้อง `degraded: false`
7. watchdog: ถ้าไม่ใช้ PC แล้ว ลบบรรทัด cron ของ `pc-watchdog.sh` / `pi-pull-backup.sh` ยังใช้กับฐานข้อมูลคลาวด์ได้ (อ่าน DIRECT_URL)

**ย้ายกลับมา PC:** ทำย้อนกลับแบบเดียวกัน (pg_dump จากคลาวด์ → psql เข้า PC, `rclone copy r2:<บักเก็ต> /mnt/hdd2tb/craftnull_storage`, ตั้ง `STORAGE_DRIVER=remote`)

---

## 8. ยังไม่รวมในรอบนี้
- ตัวคำนวณ Slicer (OrcaSlicer CLI) และ YOLO ตรวจงานพิมพ์ — โครงพร้อมแล้ว: บริการ AI อ่านไฟล์งานได้ผ่าน `ai-service/app/files.py` (`FILES_DIR=/data/files`)
- ยังไม่ได้ทดสอบบน Docker / Tailscale จริง — ทดสอบบนเครื่องพัฒนาด้วยการจำลองเท่านั้น ควรลองข้อ 2–4 ก่อนเปิดใช้จริง
