"""
@file ai-service/app/security.py
@description ตรวจกุญแจภายใน X-Internal-API-Key — มีแค่เว็บ (Sector 1) ที่เรียกบริการ AI ได้
@access Internal (dependency ของทุก route /v1/*)
@dependencies fastapi, app/config.py

[RULE] ไม่ได้ตั้ง AI_INTERNAL_API_KEY → ปฏิเสธทุกคำขอ (503) ไม่เปิดโล่งโดยไม่ตั้งใจ
[RULE] กุญแจผิด/ไม่ส่ง → 401 และเทียบด้วย hmac.compare_digest (เวลาคงที่ เดากุญแจจากเวลาตอบไม่ได้)
"""
import hmac

from fastapi import Header, HTTPException

from .config import load_settings


async def require_internal_key(x_internal_api_key: str = Header(default="")) -> None:
    expected = load_settings().internal_key
    if not expected:
        raise HTTPException(status_code=503, detail="AI_INTERNAL_API_KEY is not configured")
    if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="invalid internal API key")
