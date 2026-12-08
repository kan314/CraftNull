"""
@file ai-service/app/config.py
@description อ่านค่าตั้งของบริการ AI (Sector 3) จาก environment — ไม่มี host/IP/พอร์ตฝังในโค้ด
@access Internal (โมดูลในบริการ AI เรียกใช้)
@dependencies ไม่มี (ใช้แค่ os)

ย้ายผู้ให้บริการ LLM ได้ด้วยการแก้ .env อย่างเดียว:
  LLM_BASE_URL         ที่อยู่ API แบบ OpenAI-compatible เช่น https://api.openai.com/v1
                       (Gemini: https://generativelanguage.googleapis.com/v1beta/openai)
  LLM_API_KEY          กุญแจของผู้ให้บริการ
  LLM_PRIMARY_MODEL    รุ่นหลัก (ค่าเริ่มต้น gpt-4o-mini)
  LLM_FALLBACK_MODEL   รุ่นสำรองเมื่อรุ่นหลักล่ม (ค่าเริ่มต้น qwen-2.5-72b-instruct)
  LLM_VISION_MODEL / LLM_VISION_FALLBACK_MODEL  (ไม่บังคับ) รุ่นที่ดูรูปได้ สำหรับตรวจคุณภาพ QC
  AI_INTERNAL_API_KEY  กุญแจที่เว็บ (Sector 1) ต้องส่งมาใน X-Internal-API-Key
  FILES_DIR            (ไม่บังคับ) โฟลเดอร์ไฟล์งานลูกค้าที่ mount มาแบบอ่านอย่างเดียว เช่น /data/files (app/files.py)
"""
import os
from dataclasses import dataclass


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


@dataclass(frozen=True)
class Settings:
    internal_key: str
    llm_base_url: str
    llm_api_key: str
    primary_model: str
    fallback_model: str
    vision_models: tuple
    timeout_s: float
    max_body_bytes: int
    files_dir: str


def load_settings() -> Settings:
    """อ่านค่าใหม่ทุกครั้งที่เรียก (ทดสอบง่าย และรีสตาร์ทแล้วใช้ค่าใหม่ทันที)"""
    primary = _env("LLM_PRIMARY_MODEL", "gpt-4o-mini")
    fallback = _env("LLM_FALLBACK_MODEL", "qwen-2.5-72b-instruct")
    # [RULE] QC ต้องใช้รุ่นที่ "ดูรูปได้" — ไม่ตั้งรุ่นเฉพาะ ใช้รุ่นหลัก (gpt-4o-mini ดูรูปได้)
    #        รุ่นสำรองของ QC ต้องตั้งเองเท่านั้น เพราะรุ่นสำรองข้อความล้วน (qwen-2.5-72b-instruct) ดูรูปไม่ได้
    vision = [m for m in (_env("LLM_VISION_MODEL") or primary, _env("LLM_VISION_FALLBACK_MODEL")) if m]
    return Settings(
        internal_key=_env("AI_INTERNAL_API_KEY"),
        llm_base_url=_env("LLM_BASE_URL").rstrip("/"),
        llm_api_key=_env("LLM_API_KEY"),
        primary_model=primary,
        fallback_model=fallback,
        vision_models=tuple(dict.fromkeys(vision)),
        timeout_s=float(_env("LLM_TIMEOUT_SECONDS", "45") or 45),
        # รูป QC 3 รูป × 5 MB → base64 ราว 20 MB + ข้อมูลอื่น
        max_body_bytes=int(_env("AI_MAX_BODY_BYTES", str(25 * 1024 * 1024)) or 0),
        files_dir=_env("FILES_DIR"),
    )
