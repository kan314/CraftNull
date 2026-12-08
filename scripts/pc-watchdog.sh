#!/usr/bin/env bash
# =============================================================================
# @file scripts/pc-watchdog.sh
# @description Pi 5 เฝ้า PC ลำปางทุก 2 นาที: ping / ฐานข้อมูล (5432) / บริการไฟล์ / AI — ล่มหรือกลับมา → แจ้ง Discord และ/หรือ LINE
# @access Admin / cron บน Pi
# @dependencies bash, ping, curl, timeout, infra/raspberry-pi/.env.pi
#
# [RULE] แจ้งเฉพาะตอนสถานะเปลี่ยน (ล่ม → แจ้ง / กลับมา → แจ้ง) + เตือนซ้ำทุก 30 นาทีระหว่างยังล่ม — ไม่ส่งรัวทุก 2 นาที
# [RULE] ช่องทางแจ้ง:
#          Discord  ALERT_DISCORD_WEBHOOK_URL
#          LINE     LINE_ALERT_CHANNEL_TOKEN + LINE_ALERT_TO (Messaging API push — LINE Notify ปิดไปแล้ว 31 มี.ค. 2025)
# [RULE] ข้อความแจ้งไม่มีรหัสผ่าน / กุญแจ — บอกแค่ส่วนไหนล่ม
#
# cron (crontab -e บน Pi):
#   */2 * * * * /srv/craftnull/app/scripts/pc-watchdog.sh >> /srv/craftnull/backups/watchdog.log 2>&1
# ทดสอบส่งข้อความ: scripts/pc-watchdog.sh --test
# ตัวเลือก: ENV_FILE=<path .env.pi>  STATE_FILE=<ไฟล์จำสถานะ ค่าเริ่มต้น /srv/craftnull/watchdog.state>
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-$HERE/../infra/raspberry-pi/.env.pi}"
STATE_FILE="${STATE_FILE:-/srv/craftnull/watchdog.state}"
REMIND_SEC=1800

envget() {
  [ -f "$ENV_FILE" ] || return 0
  grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -E 's/^["'\'']//; s/["'\'']$//'
}
log() { echo "[$(date '+%F %T')] $*"; }

# ทำข้อความให้ปลอดภัยใน JSON (\ " ขึ้นบรรทัดใหม่ แท็บ)
json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"; s="${s//\"/\\\"}"; s="${s//$'\n'/\\n}"; s="${s//$'\r'/}"; s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

notify() {
  local text; text="$(json_escape "$1")"
  local discord line_token line_to sent=0
  discord="$(envget ALERT_DISCORD_WEBHOOK_URL)"
  line_token="$(envget LINE_ALERT_CHANNEL_TOKEN)"
  line_to="$(envget LINE_ALERT_TO)"
  if [ -n "$discord" ]; then
    curl -fsS -m 10 -H 'Content-Type: application/json' -d "{\"content\":\"$text\"}" "$discord" >/dev/null \
      && sent=1 || log "ส่ง Discord ไม่สำเร็จ"
  fi
  if [ -n "$line_token" ] && [ -n "$line_to" ]; then
    # [RULE] ส่งกุญแจทาง header จากไฟล์ชั่วคราว ไม่ใส่ในบรรทัดคำสั่ง (ไม่โผล่ใน ps)
    local hdr; hdr="$(mktemp)"; chmod 600 "$hdr"
    printf 'Authorization: Bearer %s\nContent-Type: application/json\n' "$line_token" > "$hdr"
    curl -fsS -m 10 -H @"$hdr" -d "{\"to\":\"$(json_escape "$line_to")\",\"messages\":[{\"type\":\"text\",\"text\":\"$text\"}]}" \
      https://api.line.me/v2/bot/message/push >/dev/null && sent=1 || log "ส่ง LINE ไม่สำเร็จ"
    rm -f "$hdr"
  fi
  [ "$sent" = 1 ] || log "ไม่ได้ตั้งช่องทางแจ้งเตือน (ALERT_DISCORD_WEBHOOK_URL / LINE_ALERT_CHANNEL_TOKEN + LINE_ALERT_TO)"
}

if [ "${1:-}" = "--test" ]; then
  notify "🧪 CraftNull watchdog: ทดสอบส่งข้อความจาก Pi ($(hostname)) — $(date '+%F %T')"
  exit 0
fi

PC="$(envget PC_TAILSCALE_IP)"
if [ -z "$PC" ]; then log "ไม่พบ PC_TAILSCALE_IP ใน $ENV_FILE"; exit 1; fi
FILES_URL="$(envget FILE_STORAGE_URL)"; FILES_URL="${FILES_URL:-http://$PC:9100}"
AI_URL="$(envget AI_SERVICE_URL)"; AI_URL="${AI_URL:-http://$PC:8000}"

# ---------- ตรวจทีละส่วน ----------
DOWN=()
ping -c 2 -W 3 "$PC" >/dev/null 2>&1 || DOWN+=("PC (ping ไม่ตอบ)")
timeout 5 bash -c ">/dev/tcp/$PC/5432" 2>/dev/null || DOWN+=("ฐานข้อมูล :5432")
[ "$(envget STORAGE_DRIVER)" = "s3" ] || curl -fsS -m 5 "${FILES_URL%/}/health" >/dev/null 2>&1 || DOWN+=("บริการไฟล์ :9100")
curl -fsS -m 5 "${AI_URL%/}/health" >/dev/null 2>&1 || DOWN+=("บริการ AI :8000")

NOW=$(date +%s)
PREV_STATUS="up"; PREV_SINCE=$NOW; PREV_NOTIFIED=0
# shellcheck disable=SC1090
[ -f "$STATE_FILE" ] && read -r PREV_STATUS PREV_SINCE PREV_NOTIFIED < "$STATE_FILE"

if [ ${#DOWN[@]} -eq 0 ]; then
  if [ "$PREV_STATUS" = "down" ]; then
    MINS=$(( (NOW - PREV_SINCE) / 60 ))
    notify "✅ CraftNull: PC ลำปางกลับมาปกติแล้ว (ล่มไปประมาณ ${MINS} นาที)"
    log "กลับมาปกติ (ล่ม ${MINS} นาที)"
  fi
  echo "up $NOW 0" > "$STATE_FILE"
  exit 0
fi

LIST="$(printf -- '• %s\n' "${DOWN[@]}")"
if [ "$PREV_STATUS" != "down" ]; then
  notify "🚨 CraftNull: PC ลำปางมีปัญหา
$LIST
หน้าเว็บยังเปิดได้ แต่ลูกค้าจะเห็นแถบ \"กำลังอัปเดตชั่วคราว\" — ตรวจไฟ / เน็ต / Tailscale ที่ PC"
  log "ล่ม: ${DOWN[*]}"
  echo "down $NOW $NOW" > "$STATE_FILE"
elif [ $((NOW - PREV_NOTIFIED)) -ge $REMIND_SEC ]; then
  MINS=$(( (NOW - PREV_SINCE) / 60 ))
  notify "⏰ CraftNull: PC ลำปางยังล่มอยู่ (${MINS} นาทีแล้ว)
$LIST"
  log "ยังล่ม ${MINS} นาที: ${DOWN[*]}"
  echo "down $PREV_SINCE $NOW" > "$STATE_FILE"
else
  log "ยังล่ม: ${DOWN[*]}"
fi
