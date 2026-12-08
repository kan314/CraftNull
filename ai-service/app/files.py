"""
@file ai-service/app/files.py
@description เปิดไฟล์งานลูกค้า (.stl .3mf รูป QC) จากโฟลเดอร์เก็บไฟล์ที่ mount มาแบบอ่านอย่างเดียว (HDD 2TB บน PC ลำปาง)
@access Internal (โมดูลในบริการ AI เรียกใช้ — เตรียมไว้ให้ตัวคำนวณ Slicer / YOLO ในอนาคต)
@dependencies app/config.py (FILES_DIR)

key รูปแบบเดียวกับฝั่งเว็บ (server/storage.js): <ประเภท>/<ปี>/<เดือน>/<uuid>.<นามสกุล> เช่น orders/2026/12/<uuid>.stl
[RULE] ตรวจ key ก่อนแตะดิสก์ทุกครั้ง — กัน ../ และเส้นทางแปลก ๆ / ต้องอยู่ใต้ FILES_DIR เท่านั้น
[RULE] บริการ AI อ่านไฟล์ได้อย่างเดียว (mount :ro) — การเขียน/ลบทำผ่านบริการไฟล์ของเว็บเท่านั้น
"""
import os
import re

from .config import load_settings

# ต้องตรงกับ KEY_RE / PREFIXES ใน server/storage.js
KEY_RE = re.compile(r"^[a-z]+/\d{4}/\d{2}/[0-9a-f-]{36}\.[a-z0-9]{1,5}$")
PREFIXES = {"images", "qc", "orders", "cart", "works", "meshes"}


class FileKeyError(ValueError):
    """key ไม่ถูกรูปแบบ หรือพยายามออกนอกโฟลเดอร์"""


def resolve_key(key: str, root: str | None = None) -> str:
    """แปลง key → path จริงบนดิสก์ (ยังไม่เปิดไฟล์) / key ผิด → FileKeyError"""
    root = root or load_settings().files_dir
    if not root:
        raise FileKeyError("ยังไม่ได้ตั้ง FILES_DIR")
    if not isinstance(key, str) or not KEY_RE.match(key) or key.split("/")[0] not in PREFIXES:
        raise FileKeyError("storage key ไม่ถูกต้อง")
    base = os.path.realpath(root)
    path = os.path.realpath(os.path.join(base, *key.split("/")))
    if os.path.commonpath([base, path]) != base:   # กันลิงก์ลัด (symlink) พาออกนอกโฟลเดอร์
        raise FileKeyError("storage key ไม่ถูกต้อง")
    return path


def read_file(key: str, max_bytes: int = 200 * 1024 * 1024, root: str | None = None) -> bytes:
    """อ่านไฟล์ทั้งไฟล์ (จำกัดขนาด) — ไม่มีไฟล์ → FileNotFoundError"""
    path = resolve_key(key, root)
    if os.path.getsize(path) > max_bytes:
        raise FileKeyError("ไฟล์ใหญ่เกินกำหนด")
    with open(path, "rb") as f:
        return f.read()
