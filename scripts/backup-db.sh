#!/usr/bin/env bash
# @file scripts/backup-db.sh
# @description สำรองฐานข้อมูล CraftNull เป็นไฟล์ .sql.gz + ลบไฟล์เก่า + อัปโหลดสำเนาขึ้น S3 (ถ้าตั้งไว้) — ใช้กับ cron บนเซิร์ฟเวอร์
# @access Internal (ผู้ดูแลเซิร์ฟเวอร์)
# @dependencies pg_dump, gzip, find (+ aws cli เมื่อตั้ง S3_BACKUP_BUCKET) / ไม่ตั้ง DATABASE_URL หรือไม่มี pg_dump → node server/backup-cli.js
#
# ตัวแปร (อ่านจาก .env ของโปรเจกต์ได้):
#   DIRECT_URL / DATABASE_URL   ฐานข้อมูลที่จะสำรอง (ใช้ DIRECT_URL ก่อน — ไม่ผ่าน pooler)
#   BACKUP_DIR                  ที่เก็บไฟล์ (ค่าเริ่มต้น ./backups — Pi 5: /mnt/hdd2tb/backups)
#   BACKUP_RETENTION_DAYS=30    BACKUP_KEEP_MIN=7   ลบไฟล์ที่เก่ากว่า 30 วัน แต่เก็บ 7 ไฟล์ล่าสุดไว้เสมอ
#   BACKUP_VIA_DOCKER=db        รัน pg_dump ในคอนเทนเนอร์ชื่อบริการ db (docker compose) ไม่ต้องลง pg_dump ในเครื่อง
#   S3_BACKUP_BUCKET + S3_ENDPOINT + S3_ACCESS_KEY + S3_SECRET_KEY (+ S3_REGION)   อัปโหลดสำเนาขึ้น R2 / S3
# [RULE] รหัสผ่านไม่อยู่ในบรรทัดคำสั่ง — แยก URL เป็น PGHOST/PGUSER/PGPASSWORD ให้ pg_dump อ่านจาก env
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi

URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [ -z "$URL" ]; then
  # PGlite (เครื่องนักพัฒนา): ปิดเว็บก่อน หรือใช้ปุ่มในหน้า /admin/database ระหว่างเว็บเปิดอยู่
  exec node server/backup-cli.js backup
fi
if [ -z "${BACKUP_VIA_DOCKER:-}" ] && ! command -v pg_dump >/dev/null 2>&1; then
  # ไม่มี pg_dump ในเครื่อง → ส่งออกด้วย Node แทน (ไฟล์แบบเดียวกับปุ่ม Backup Now กู้คืนด้วย npm run db:restore)
  echo "[$(date '+%F %T')] ไม่พบ pg_dump — ใช้ตัวส่งออกของ Node แทน"
  exec node server/backup-cli.js backup
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DAYS="${BACKUP_RETENTION_DAYS:-30}"
KEEP="${BACKUP_KEEP_MIN:-7}"
mkdir -p "$BACKUP_DIR"
NAME="craftnull_backup_$(date +%Y%m%d_%H%M%S).sql.gz"
FILE="$BACKUP_DIR/$NAME"

echo "[$(date '+%F %T')] backup → $FILE"
if [ -n "${BACKUP_VIA_DOCKER:-}" ]; then
  # Pi 5 (docker compose): รัน pg_dump ในคอนเทนเนอร์ฐานข้อมูลเอง — รุ่นตรงกับฐานข้อมูล ไม่ต้องลงอะไรบนเครื่อง
  # ต่อผ่าน socket ในคอนเทนเนอร์ด้วย POSTGRES_USER / POSTGRES_DB ของคอนเทนเนอร์ (ไม่ต้องส่งรหัสผ่าน)
  docker compose exec -T "$BACKUP_VIA_DOCKER" sh -c 'pg_dump -U "$POSTGRES_USER" -d "${POSTGRES_DB:-$POSTGRES_USER}" --no-owner --no-acl --clean --if-exists'     | gzip > "$FILE.part"
else
  # แยก postgresql://user:pass@host:port/db?sslmode=x → ตัวแปร PG* (ถอดรหัส %xx) — ไม่ใช้ eval กันอักขระพิเศษในรหัสผ่าน
  pg_part() { node -e 'const u = new URL(process.argv[1]); const v = { host: u.hostname, port: u.port || "5432", user: decodeURIComponent(u.username),
    pass: decodeURIComponent(u.password), db: decodeURIComponent(u.pathname.slice(1)), ssl: u.searchParams.get("sslmode") || "" }; process.stdout.write(v[process.argv[2]]);' "$URL" "$1"; }
  export PGHOST="$(pg_part host)" PGPORT="$(pg_part port)" PGUSER="$(pg_part user)" PGPASSWORD="$(pg_part pass)" PGDATABASE="$(pg_part db)"
  SSL="$(pg_part ssl)"; [ -n "$SSL" ] && export PGSSLMODE="$SSL"
  pg_dump --no-owner --no-acl --clean --if-exists | gzip > "$FILE.part"
fi
# ไฟล์ครึ่ง ๆ (pg_dump ล้ม) ไม่ได้ชื่อจริง — set -o pipefail ทำให้หยุดก่อนถึงบรรทัดนี้
mv "$FILE.part" "$FILE"
[ -s "$FILE" ] || { echo "ไฟล์สำรองว่างเปล่า" >&2; exit 1; }
echo "ok: $(du -h "$FILE" | cut -f1)"
# คลังไฟล์ (โลโก้ / รูปผลงาน ใน STORAGE_ROOT_DIR) → $BACKUP_DIR/media — พังก็ไม่ทำให้สำรอง DB ล้ม
node server/backup-cli.js media-backup || echo "คำเตือน: สำรองคลังไฟล์ไม่สำเร็จ" >&2

if [ -n "${S3_BACKUP_BUCKET:-}" ]; then
  if command -v aws >/dev/null 2>&1; then
    AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$S3_SECRET_KEY" AWS_DEFAULT_REGION="${S3_REGION:-auto}" \
      aws s3 cp "$FILE" "s3://$S3_BACKUP_BUCKET/db-backups/$NAME" --endpoint-url "$S3_ENDPOINT" --only-show-errors \
      && echo "อัปโหลด S3 แล้ว" || echo "คำเตือน: อัปโหลด S3 ไม่สำเร็จ (ไฟล์ในเครื่องยังอยู่)" >&2
  else
    echo "คำเตือน: ตั้ง S3_BACKUP_BUCKET แต่ไม่พบ aws cli — ข้ามการอัปโหลด" >&2
  fi
fi

# [RULE] ลบไฟล์เก่ากว่า $DAYS วัน แต่ไม่แตะ $KEEP ไฟล์ล่าสุด (เรียงตามชื่อ = ตามเวลา)
ls -1 "$BACKUP_DIR" | grep -E '^craftnull_(backup|pglite)_[0-9]{8}_[0-9]{6}\.(sql|tar)\.gz$' | sort -t_ -k3,4 -r | tail -n +"$((KEEP + 1))" |
  while read -r f; do
    if [ -n "$(find "$BACKUP_DIR/$f" -mtime +"$DAYS" -print)" ]; then rm -f -- "$BACKUP_DIR/$f"; echo "ลบไฟล์เก่า: $f"; fi
  done
