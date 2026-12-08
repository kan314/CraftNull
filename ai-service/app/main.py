"""
@file ai-service/app/main.py
@description บริการ AI ของ CraftNull (Sector 3): สรุปรายเดือนของร้าน + ตรวจคุณภาพชิ้นงานจากรูป (QC)
@access Internal (เรียกได้เฉพาะเว็บ Sector 1 ผ่านเครือข่ายภายใน + X-Internal-API-Key) / GET /health เปิดให้ healthcheck
@dependencies fastapi, app/config.py, app/llm.py, app/schemas.py, app/security.py
              API: POST /v1/shop-summary, POST /v1/qc, GET /health

[RULE] บริการนี้ "ไม่มีสิทธิ์เข้าฐานข้อมูล" — ไม่มี DATABASE_URL ไม่มีไดรเวอร์ฐานข้อมูล เห็นแค่ JSON ที่เว็บกรองแล้วส่งมา
[RULE] ไม่ log body ของคำขอ และ error 422 ไม่สะท้อนค่าที่ส่งมากลับไป (กันข้อมูล/รูปรั่วไปใน log ของฝั่งเว็บ)
"""
import logging

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import llm
from .config import load_settings
from .schemas import QcRequest, QcResponse, SummaryRequest, SummaryResponse
from .security import require_internal_key

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)  # ไม่ต้อง log ทุกคำขอที่ยิงไปหา LLM
app = FastAPI(title="CraftNull AI", docs_url=None, redoc_url=None, openapi_url=None)

SUMMARY_SYSTEM = (
    "คุณคือผู้ช่วยวิเคราะห์ธุรกิจของร้านรับพิมพ์ 3D ในไทย เขียนสรุปภาษาไทยสั้น กระชับ เป็นกันเอง "
    'ตอบเป็น JSON รูปแบบ {"bullets": ["...", "..."]} 3–5 ข้อ ข้อละไม่เกิน 2 ประโยค '
    "ทุกข้อต้องอ้างตัวเลขจากข้อมูลที่ให้ และมีคำแนะนำที่ทำได้จริง (เช่น สั่งเส้นอะไรก่อน แก้สาเหตุงานเสียอย่างไร) "
    "ห้ามแต่งตัวเลขที่ไม่มีในข้อมูล ถ้าข้อมูลน้อยให้บอกตรง ๆ"
)
QC_SYSTEM = (
    "คุณคือผู้ตรวจคุณภาพงานพิมพ์ 3D (FDM/Resin) ดูรูปชิ้นงานแล้วตัดสินว่าพร้อมส่งให้ลูกค้าหรือไม่ "
    "ตรวจหา: บิดงอ (warping), ชั้นเลื่อน (layer shift), เส้นใยห้อย (stringing), พลาสติกออกไม่พอ (under-extrusion), "
    "ฐานไม่ติด, รอยแตก, ซัพพอร์ตค้าง, รูปทรงไม่ตรงกับสเปก "
    'ตอบเป็น JSON เท่านั้น: {"status": "PASSED" หรือ "FAILED", "confidence": 0-100, "reason": "เหตุผลภาษาไทยไม่เกิน 2 ประโยค"} '
    "ถ้ารูปไม่ชัดหรือไม่ใช่ชิ้นงานพิมพ์ 3D ให้ตอบ FAILED พร้อมบอกให้ถ่ายใหม่"
)
# [RULE] ผ่าน QC ได้ก็ต่อเมื่อ AI มั่นใจพอ — PASSED แต่ความมั่นใจต่ำกว่าเกณฑ์ = FAILED (ส่งของเสียแพงกว่าตรวจซ้ำ)
QC_MIN_PASS_CONFIDENCE = 70


@app.middleware("http")
async def limit_body(request: Request, call_next):
    """[RULE] จำกัดขนาด body ก่อนอ่าน — กันกิน RAM เกิน mem_limit 1g"""
    if request.method == "POST":
        size = request.headers.get("content-length")
        if size is None:
            return JSONResponse({"detail": "Content-Length required"}, status_code=411)
        if not size.isdigit() or int(size) > load_settings().max_body_bytes:
            return JSONResponse({"detail": "payload too large"}, status_code=413)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def invalid_body(_: Request, exc: RequestValidationError):
    # [RULE] บอกแค่ "ช่องไหนผิด" ไม่ส่งค่าที่รับมากลับ (exc.errors() มีค่า input อยู่ด้วย)
    fields = sorted({".".join(str(p) for p in e.get("loc", ())[1:]) or "body" for e in exc.errors()})
    return JSONResponse({"detail": "invalid request", "fields": fields[:20]}, status_code=422)


@app.exception_handler(llm.LlmError)
async def llm_down(_: Request, exc: llm.LlmError):
    return JSONResponse({"detail": "AI model unavailable"}, status_code=502)


@app.get("/health")
async def health():
    # ไม่บอกรุ่น/กุญแจ/ที่อยู่ผู้ให้บริการ — บอกแค่ว่ามีชีวิตและตั้งค่าครบไหม
    cfg = load_settings()
    return {"ok": True, "configured": bool(cfg.internal_key and cfg.llm_base_url and cfg.llm_api_key)}


@app.post("/v1/shop-summary", response_model=SummaryResponse, dependencies=[Depends(require_internal_key)])
async def shop_summary(req: SummaryRequest):
    # [PROCESS] ตัวเลขของร้านเดียว (shop_id) → LLM เขียนสรุป 3–5 ข้อ → ตัดให้สั้นก่อนส่งกลับ
    cfg = load_settings()
    stats = req.stats.model_dump_json()
    messages = [
        {"role": "system", "content": SUMMARY_SYSTEM},
        {"role": "user", "content": f"ข้อมูลร้านเดือน {req.stats.month} (หน่วยเงิน บาท, น้ำหนัก กรัม):\n{stats}"},
    ]
    data, model = await llm.chat_json(cfg, [cfg.primary_model, cfg.fallback_model], messages)
    bullets = [str(b).strip()[:400] for b in (data.get("bullets") or []) if str(b).strip()][:5]
    if not bullets:
        raise llm.LlmError("empty answer")
    return SummaryResponse(bullets=bullets, model=model)


@app.post("/v1/qc", response_model=QcResponse, dependencies=[Depends(require_internal_key)])
async def qc(req: QcRequest):
    # [PROCESS] สเปกงาน (ไม่มีข้อมูลลูกค้า) + รูป 1–3 มุม → รุ่นที่ดูรูปได้ → PASSED/FAILED + ความมั่นใจ
    cfg = load_settings()
    spec = f"สเปกงาน: รูปทรง {req.shape or '-'}, วัสดุ {req.material or '-'}, ขนาด {req.dims or '-'}"
    content = [{"type": "text", "text": spec}] + [
        {"type": "image_url", "image_url": {"url": f"data:{img.mime};base64,{img.data_b64}"}} for img in req.images
    ]
    messages = [{"role": "system", "content": QC_SYSTEM}, {"role": "user", "content": content}]
    data, model = await llm.chat_json(cfg, list(cfg.vision_models), messages, max_tokens=400)
    status = str(data.get("status", "")).upper()
    try:
        confidence = max(0, min(100, int(round(float(data.get("confidence"))))))
    except (TypeError, ValueError):
        raise llm.LlmError("bad confidence")
    if status not in ("PASSED", "FAILED"):
        raise llm.LlmError("bad status")
    reason = str(data.get("reason") or "").strip()[:500]
    if status == "PASSED" and confidence < QC_MIN_PASS_CONFIDENCE:
        status = "FAILED"
        reason = f"AI ยังไม่มั่นใจพอ ({confidence}%) ถ่ายรูปให้ชัดขึ้นแล้วตรวจใหม่" + (f" — {reason}" if reason else "")
    return QcResponse(status=status, confidence=confidence, reason=reason or "-", model=model)
