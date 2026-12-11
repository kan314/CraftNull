"""
@file ai-service/routers/qc.py
@description POST /ai/qc/inspect — ตรวจ QC ด้วยเครื่องตรวจในเครื่อง (qc_engine): YOLO หาตำหนิ + เทียบโครงสร้างกับโมเดล 3D
@access Internal (เฉพาะเว็บ Sector 1 + X-Internal-API-Key ผ่าน app/security.py)
@dependencies fastapi, app/security.py, qc_engine/pipeline.py (import ตอนเรียกครั้งแรก — บริการหลักเปิดได้แม้ไม่ได้ลง torch)

รับ JSON หรือ multipart/form-data:
  order_id          เลขออเดอร์ (จำนวนเต็มบวก)
  model_file_path   ไฟล์ .stl/.3mf/.obj ใต้ QC_FILES_DIR (ไม่ตั้ง = ใช้ FILES_DIR)
  photo_paths       รูป .jpg/.jpeg/.png/.webp 1–3 รูป ใต้โฟลเดอร์เดียวกัน
  shop_tier         "pro" | "amateur" (ไม่ส่ง = amateur) — ใช้ถ่วงน้ำหนักชุดข้อมูลเทรน (pro 2.0 / amateur 1.0)
                    (multipart: ส่งช่อง photo_paths ซ้ำได้ หรือส่งเป็น JSON array ในช่องเดียว)
[RULE] path ต้องอยู่ใต้โฟลเดอร์ที่อนุญาตเท่านั้น — ห้าม .. / ลิงก์ลัดพาออกนอก / นามสกุลแปลก → 400
[RULE] ไม่ส่ง path จริงบนดิสก์กลับในข้อความ error (ไม่บอกโครงสร้างโฟลเดอร์ HDD ลำปาง)
[RULE] งานหนัก (GPU) รันใน thread แยก และทีละคำขอ (VRAM 4GB) — คำขอถัดไปรอคิว
"""
import asyncio
import json
import logging
import os
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app.security import require_internal_key

log = logging.getLogger("routers.qc")
router = APIRouter(prefix="/ai/qc", tags=["qc"])

MODEL_EXT = {".stl", ".3mf", ".obj"}
PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp"}
MAX_MODEL_BYTES = 200 * 1024 * 1024
MAX_PHOTO_BYTES = 25 * 1024 * 1024
_gpu_queue = asyncio.Semaphore(1)   # [VRAM-SAFE] ตรวจทีละงาน


def _base_dir() -> str:
    root = (os.environ.get("QC_FILES_DIR") or os.environ.get("FILES_DIR") or "").strip()
    if not root:
        # [RULE] ไม่ได้ตั้งโฟลเดอร์ → ปฏิเสธ ไม่เปิดให้อ่านทั้งดิสก์
        raise HTTPException(status_code=503, detail="QC_FILES_DIR is not configured")
    return os.path.realpath(root)


def safe_path(raw, allowed_ext: set, max_bytes: int, field: str, base: Optional[str] = None) -> str:
    """[PROCESS] ตรวจ path ก่อนแตะดิสก์: ชนิด → ห้าม .. → อยู่ใต้ base (หลังคลายลิงก์ลัด) → นามสกุล → มีไฟล์จริง → ขนาด"""
    base = base or _base_dir()
    if not isinstance(raw, str) or not raw.strip() or len(raw) > 1024 or "\x00" in raw:
        raise HTTPException(status_code=400, detail=f"{field}: invalid path")
    parts = raw.replace("\\", "/").split("/")
    if any(p == ".." for p in parts):
        raise HTTPException(status_code=400, detail=f"{field}: path traversal is not allowed")
    candidate = raw if os.path.isabs(raw) else os.path.join(base, *[p for p in parts if p])
    path = os.path.realpath(candidate)
    try:
        inside = os.path.commonpath([base, path]) == base
    except ValueError:   # Windows: คนละไดรฟ์
        inside = False
    if not inside:
        raise HTTPException(status_code=400, detail=f"{field}: path is outside the allowed directory")
    if os.path.splitext(path)[1].lower() not in allowed_ext:
        raise HTTPException(status_code=400, detail=f"{field}: file type is not allowed")
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail=f"{field}: file not found")
    if os.path.getsize(path) > max_bytes:
        raise HTTPException(status_code=413, detail=f"{field}: file too large")
    return path


def _as_list(value) -> List[str]:
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        s = value.strip()
        if s.startswith("["):
            try:
                v = json.loads(s)
                return v if isinstance(v, list) else []
            except ValueError:
                return []
        return [s] if s else []
    return []


async def _read_body(request: Request) -> dict:
    """รับได้ทั้ง JSON และ multipart/form-data (ไม่ประกาศ Form() เพื่อไม่บังคับลง python-multipart ตอนเปิดบริการ)"""
    ctype = request.headers.get("content-type", "").lower()
    if ctype.startswith("application/json"):
        try:
            data = await request.json()
        except ValueError:
            raise HTTPException(status_code=400, detail="invalid JSON")
        if not isinstance(data, dict):
            raise HTTPException(status_code=400, detail="invalid JSON")
        return {"order_id": data.get("order_id"), "model_file_path": data.get("model_file_path"),
                "photo_paths": _as_list(data.get("photo_paths")), "shop_tier": data.get("shop_tier")}
    if ctype.startswith("multipart/form-data") or ctype.startswith("application/x-www-form-urlencoded"):
        try:
            form = await request.form()
        except AssertionError:   # ไม่ได้ลง python-multipart
            raise HTTPException(status_code=415, detail="multipart is not available; send JSON")
        photos: List[str] = []
        for v in form.getlist("photo_paths"):
            photos.extend(_as_list(v) if isinstance(v, str) else [])
        return {"order_id": form.get("order_id"), "model_file_path": form.get("model_file_path"),
                "photo_paths": photos, "shop_tier": form.get("shop_tier")}
    raise HTTPException(status_code=415, detail="use application/json or multipart/form-data")


@router.post("/inspect", dependencies=[Depends(require_internal_key)])
async def inspect(request: Request):
    # [PROCESS] ตรวจคำขอ → ตรวจ path → (คิว GPU) รัน pipeline ใน thread → JSON พร้อมก้อน log สำหรับ order_qc_logs
    body = await _read_body(request)
    try:
        order_id = int(str(body["order_id"]).strip())
        if order_id <= 0:
            raise ValueError
    except (TypeError, ValueError, KeyError):
        raise HTTPException(status_code=400, detail="order_id must be a positive integer")
    shop_tier = body.get("shop_tier") or "amateur"
    if shop_tier not in ("pro", "amateur"):
        raise HTTPException(status_code=400, detail="shop_tier must be pro or amateur")
    photos_raw = body["photo_paths"]
    if not 1 <= len(photos_raw) <= 3:
        raise HTTPException(status_code=400, detail="photo_paths must contain 1-3 paths")
    base = _base_dir()
    model_path = safe_path(body["model_file_path"], MODEL_EXT, MAX_MODEL_BYTES, "model_file_path", base)
    photo_paths = [safe_path(p, PHOTO_EXT, MAX_PHOTO_BYTES, f"photo_paths[{i}]", base) for i, p in enumerate(photos_raw)]

    try:
        from qc_engine.pipeline import run_inspection
    except ImportError as e:
        log.error("qc_engine โหลดไม่ได้: %s", type(e).__name__)
        raise HTTPException(status_code=503, detail="QC engine is not installed (requirements-qc.txt)")

    async with _gpu_queue:
        try:
            result = await run_in_threadpool(run_inspection, model_path, photo_paths, order_id, shop_tier)
        except ValueError as e:   # ไฟล์ 3D เสีย/ว่าง ฯลฯ — ข้อความจาก qc_engine ไม่มี path
            raise HTTPException(status_code=422, detail=str(e)[:200])
        except Exception as e:
            log.exception("QC engine ล้ม (order %s)", order_id)
            raise HTTPException(status_code=503, detail=f"QC engine failed ({type(e).__name__})")
    return result
