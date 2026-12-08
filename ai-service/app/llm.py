"""
@file ai-service/app/llm.py
@description เรียก LLM แบบ OpenAI-compatible (/chat/completions) พร้อมรุ่นสำรอง — เปลี่ยนผู้ให้บริการได้ด้วย .env
@access Internal (main.py เรียกใช้)
@dependencies httpx, app/config.py

[PROCESS] ลองรุ่นตามลำดับ (รุ่นหลัก → รุ่นสำรอง) ตัวไหนตอบเป็น JSON ที่อ่านได้ก่อนใช้ตัวนั้น
          ทุกตัวล้มเหลว → LlmError → main.py ตอบ 502 ให้เว็บไปใช้ทางสำรองของตัวเอง
[RULE] ไม่บันทึก prompt หรือคำตอบลง log (ข้อมูลร้านเป็นความลับทางธุรกิจ) — log แค่ชื่อรุ่นและชนิดข้อผิดพลาด
"""
import json
import logging
from typing import List, Optional, Tuple

import httpx

from .config import Settings

log = logging.getLogger("craftnull.ai")

# ทดสอบ: ใส่ httpx.MockTransport ตรงนี้แทนการยิงออกอินเทอร์เน็ตจริง
transport: Optional[httpx.AsyncBaseTransport] = None


class LlmError(Exception):
    """ไม่มีรุ่นไหนตอบได้ / ยังไม่ได้ตั้งค่า LLM"""


def _extract_json(text: str) -> dict:
    """บางรุ่นห่อ JSON ด้วย ```json ... ``` — ตัดออกก่อน parse"""
    t = (text or "").strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else ""
        t = t.rsplit("```", 1)[0]
    data = json.loads(t)
    if not isinstance(data, dict):
        raise ValueError("answer is not a JSON object")
    return data


async def chat_json(cfg: Settings, models: List[str], messages: list, max_tokens: int = 1200) -> Tuple[dict, str]:
    """คืน (JSON ที่ได้, ชื่อรุ่นที่ตอบ)"""
    if not cfg.llm_base_url or not cfg.llm_api_key:
        raise LlmError("LLM_BASE_URL / LLM_API_KEY not configured")
    headers = {"Authorization": f"Bearer {cfg.llm_api_key}", "Content-Type": "application/json"}
    async with httpx.AsyncClient(base_url=cfg.llm_base_url, timeout=cfg.timeout_s, transport=transport) as client:
        for model in [m for m in dict.fromkeys(models) if m]:
            body = {
                "model": model,
                "messages": messages,
                "temperature": 0.3,
                "max_tokens": max_tokens,
                "response_format": {"type": "json_object"},
            }
            try:
                r = await client.post("/chat/completions", json=body, headers=headers)
                if r.status_code >= 400:
                    raise LlmError(f"HTTP {r.status_code}")
                content = r.json()["choices"][0]["message"]["content"]
                if isinstance(content, list):  # บางผู้ให้บริการคืนเป็นชิ้น ๆ
                    content = "".join(p.get("text", "") for p in content if isinstance(p, dict))
                return _extract_json(content), model
            except (httpx.HTTPError, LlmError, KeyError, IndexError, TypeError, ValueError) as e:
                log.warning("llm model=%s failed: %s", model, type(e).__name__ if not isinstance(e, LlmError) else e)
    raise LlmError("all models failed")
