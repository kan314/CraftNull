#!/usr/bin/env bash
# =============================================================================
# @file scripts/pi-pull-backup.sh
# @description Pi 5 ดึงสำรองฐานข้อมูลจาก PC ลำปาง (ผ่าน Tailscale) มาเก็บบนดิสก์ Pi ทุกคืน — PC ดิสก์พังก็ยังมีสำเนา
# @access Admin / cron บน Pi (ไม่เปิดให้เว็บเรียก)
# @dependencies docker (image postgres:16-alpine ใช้ pg_dump), gzip, infra/raspberry-pi/.env.pi
#
# [PROCESS]
#   1. อ่าน DIRECT_URL (ถ้าไม่มีใช้ DATABASE_URL) จาก .env.pi
#   2. pg_dump ผ่าน docker → gzip → ไฟล์ชั่วคราว
#   3. [RULE] ไฟล์ต้องใหญ่กว่า 10KB และ gzip อ่านได้ครบ ไม่งั้นถือว่าพัง (ลบทิ้ง + exit 1 ให้ cron แจ้ง)
#   4. ย้ายเป็น craftnull_backup_YYYYMMDD_HHMMSS.sql.gz (ชื่อเดียวกับปุ่ม Backup Now → กู้คืนจากหน้าแอดมินได้)
#   5. ลบไฟล์เก่ากว่า BACKUP_RETENTION_DAYS (30) วัน แต่เก็บล่าสุดไว้อย่างน้อย BACKUP_KEEP_MIN (7) ไฟล์เสมอ
#
# cron (crontab -e บน Pi):
#   0 3 * * * /srv/craftnull/app/scripts/pi-pull-backup.sh >> /srv/craftnull/backups/pull.log 2>&1
# ตัวเลือก: ENV_FILE=<path .env.pi>  BACKUP_DIR=<โฟลเดอร์เก็บ ค่าเริ่มต้น /srv/craftnull/backups>
# =============================================================================
set -euo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-$HERE/../infra/raspberry-pi/.env.pi}"
BACKUP_DIR="${BACKUP_DIR:-/srv/craftnull/backups}"
MIN_BYTES=10240

# อ่านค่าเดียวจากไฟล์ env (ไม่ source ทั้งไฟล์ — กันบรรทัดแปลก ๆ ถูกรันเป็นคำสั่ง)
envget() {
  [ -f "$ENV_FILE" ] || return 0
  grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -E 's/^["'\'']//; s/["'\'']$//'
}

log() { echo "[$(date '+%F %T')] $*"; }

DB_URL="$(envget DIRECT_URL)"
[ -n "$DB_URL" ] || DB_URL="$(envget DATABASE_URL)"
if [ -z "$DB_URL" ]; then log "ไม่พบ DIRECT_URL / DATABASE_URL ใน $ENV_FILE"; exit 1; fi
RETENTION="$(envget BACKUP_RETENTION_DAYS)"; RETENTION="${RETENTION:-30}"
KEEP_MIN="$(envget BACKUP_KEEP_MIN)"; KEEP_MIN="${KEEP_MIN:-7}"
[ "$KEEP_MIN" -ge 1 ] 2>/dev/null || KEEP_MIN=7

mkdir -p "$BACKUP_DIR"
NAME="craftnull_backup_$(date +%Y%m%d_%H%M%S).sql.gz"
TMP="$BACKUP_DIR/.$NAME.part"
trap 'rm -f "$TMP"' EXIT

log "เริ่มดึงสำรอง → $NAME"
# [RULE] ส่งที่อยู่ฐานข้อมูลทาง env (-e) ไม่ใส่ในบรรทัดคำสั่ง → รหัสผ่านไม่โผล่ใน ps / log
export PGDUMP_URL="$DB_URL"
docker run --rm --network host -e PGDUMP_URL -e PGCONNECT_TIMEOUT=15 postgres:16-alpine \
  sh -c 'exec pg_dump --dbname="$PGDUMP_URL" --no-owner --no-privileges --clean --if-exists' \
  | gzip -9 > "$TMP"

SIZE=$(wc -c < "$TMP" | tr -d ' ')
if [ "$SIZE" -le "$MIN_BYTES" ]; then log "ไฟล์เล็กผิดปกติ ($SIZE bytes ≤ 10KB) — ไม่เก็บ"; exit 1; fi
if ! gzip -t "$TMP"; then log "ไฟล์ gzip เสีย — ไม่เก็บ"; exit 1; fi
if ! zcat "$TMP" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then log "pg_dump ไม่จบสมบูรณ์ — ไม่เก็บ"; exit 1; fi
mv "$TMP" "$BACKUP_DIR/$NAME"
log "สำเร็จ $NAME ($SIZE bytes)"

# ลบของเก่า: เก่ากว่า RETENTION วัน และไม่ใช่ KEEP_MIN ไฟล์ล่าสุด
mapfile -t ALL < <(ls -1t "$BACKUP_DIR"/craftnull_backup_*.sql.gz 2>/dev/null || true)
i=0
for f in "${ALL[@]}"; do
  i=$((i + 1))
  [ "$i" -le "$KEEP_MIN" ] && continue
  if [ -n "$(find "$f" -mtime +"$RETENTION" 2>/dev/null)" ]; then rm -f "$f"; log "ลบไฟล์เก่า $(basename "$f")"; fi
done
