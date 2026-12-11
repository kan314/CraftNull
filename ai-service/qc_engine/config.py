"""
@file ai-service/qc_engine/config.py
@description ค่าตั้งของเครื่องตรวจ QC: เลือก GPU/CPU อัตโนมัติ, ที่อยู่โมเดล, เกณฑ์ผ่าน/ไม่ผ่าน (แก้ได้จาก env)
@access Internal (ทุกโมดูลใน qc_engine เรียกใช้)
@dependencies torch (ไม่บังคับ — ไม่มี torch = ใช้ CPU)

env ที่แก้ได้ (ไม่มีค่าลับในไฟล์นี้):
  QC_YOLO_MODEL_PATH                  ที่อยู่ไฟล์ YOLO ที่เทรนตำหนิงานพิมพ์ (ค่าเริ่มต้น models/craftnull_yolo11s_qc.pt)
  QC_EMBEDDING_MODEL_NAME             โมเดลฝังภาพ (ค่าเริ่มต้น facebook/dinov2-small)
  QC_STRUCTURAL_SIMILARITY_THRESHOLD  เกณฑ์ความคล้ายโครงสร้าง 0–1 (ค่าเริ่มต้น 0.78)
  QC_DEFECT_CONFIDENCE_THRESHOLD      เกณฑ์ความมั่นใจของตำหนิ 0–1 (ค่าเริ่มต้น 0.45)
  QC_FORCE_CPU=1                      บังคับใช้ CPU (เช่น GPU กำลังใช้งานอื่น)
"""
import gc
import os
from pathlib import Path

# โฟลเดอร์ ai-service/ — ใช้หาไฟล์โมเดลแบบไม่ขึ้นกับว่ารันจากโฟลเดอร์ไหน
SERVICE_ROOT = Path(__file__).resolve().parent.parent


def _env(name: str, default: str) -> str:
    return (os.environ.get(name) or default).strip()


def _env_float(name: str, default: float, lo: float = 0.0, hi: float = 1.0) -> float:
    """อ่านตัวเลขจาก env — ค่าผิด/นอกช่วง → ใช้ค่าเริ่มต้น (ไม่ล้มทั้งบริการเพราะพิมพ์ env ผิด)"""
    try:
        v = float(os.environ.get(name, ""))
    except ValueError:
        return default
    return v if lo <= v <= hi else default


def _detect_device() -> tuple:
    """[VRAM-SAFE] มี CUDA → ใช้ GPU + fp16 (ประหยัด VRAM ครึ่งหนึ่งบน GTX 1650 4GB) / ไม่มี → CPU + fp32"""
    if os.environ.get("QC_FORCE_CPU") == "1":
        return "cpu", False
    try:
        import torch
        if torch.cuda.is_available():
            return "cuda", True
    except Exception:  # ไม่มี torch หรือไดรเวอร์เสีย → CPU
        pass
    return "cpu", False


DEVICE, USE_HALF = _detect_device()

# ไฟล์ YOLO ที่เทรนตำหนิงานพิมพ์ — ไม่มีไฟล์ → ใช้ yolo11s.pt ทั่วไป (ไม่มีคลาสตำหนิ ดู defect_detector.py)
_custom_yolo = Path(_env("QC_YOLO_MODEL_PATH", "models/craftnull_yolo11s_qc.pt"))
if not _custom_yolo.is_absolute():
    _custom_yolo = SERVICE_ROOT / _custom_yolo
YOLO_MODEL_PATH = str(_custom_yolo) if _custom_yolo.is_file() else "yolo11s.pt"
YOLO_IS_CUSTOM = _custom_yolo.is_file()

EMBEDDING_MODEL_NAME = _env("QC_EMBEDDING_MODEL_NAME", "facebook/dinov2-small")
STRUCTURAL_SIMILARITY_THRESHOLD = _env_float("QC_STRUCTURAL_SIMILARITY_THRESHOLD", 0.78)
DEFECT_CONFIDENCE_THRESHOLD = _env_float("QC_DEFECT_CONFIDENCE_THRESHOLD", 0.45)

# คลาสตำหนิที่โมเดล QC ต้องรู้จัก + ชื่อไทยสำหรับข้อความถึงร้าน
DEFECT_CLASSES = ("spaghetti", "warping", "layer_shift")
DEFECT_NAMES_TH = {
    "spaghetti": "ตรวจพบเส้นพลาสติกพันกัน (Spaghetti)",
    "warping": "ตรวจพบชิ้นงานบิดงอ/ขอบยก (Warping)",
    "layer_shift": "ตรวจพบชั้นพิมพ์เลื่อน (Layer Shift)",
}

YOLO_IMGSZ = 640
RENDER_SIZE = 512                 # ขนาดภาพเรนเดอร์อ้างอิง (พิกเซล)
RENDER_COLOR = "#94A3B8"          # สีเทาด้าน
MAX_PHOTOS = 3


def free_vram() -> None:
    """[VRAM-SAFE] คืนหน่วยความจำ GPU หลังจบทุก batch — บริการรัน 24/7 บน VRAM 4GB ห้ามค้างสะสม"""
    gc.collect()
    if DEVICE == "cuda":
        try:
            import torch
            torch.cuda.empty_cache()
        except Exception:
            pass
