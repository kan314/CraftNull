#!/usr/bin/env bash
# @file scripts/restore-db.sh
# @description กู้คืนฐานข้อมูล CraftNull จากไฟล์สำรอง (สำรองข้อมูลปัจจุบันไว้ก่อนเสมอ)
# @access Internal (ผู้ดูแลเซิร์ฟเวอร์)
# @dependencies server/backup-cli.js (psql สำหรับ PostgreSQL ตัวจริง)
#
#   npm run db:restore -- backups/craftnull_backup_20261208_030000.sql.gz --yes
# [RULE] ต้องพิมพ์ --yes — ข้อมูลปัจจุบันจะถูกแทนที่ทั้งหมด (กู้คืนทั้งไฟล์ใน transaction เดียว พังกลางทาง = ย้อนกลับ)
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -ge 1 ] || { echo "ใช้: npm run db:restore -- <ไฟล์สำรอง> --yes"; exit 2; }
exec node server/backup-cli.js restore "$@"
