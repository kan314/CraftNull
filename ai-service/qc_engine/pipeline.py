"""
@file ai-service/qc_engine/pipeline.py
@description ตัวควบคุมการตรวจ QC: ตรวจคุณภาพรูป → ด่าน 1 YOLO หาตำหนิ → ด่าน 2 เรนเดอร์โมเดล 3D + เทียบโครงสร้าง
             → PASSED/FAILED + ตัวเลขวินิจฉัย + วิธีแก้ภาษาไทย → เก็บเป็นชุดข้อมูลเทรน
@access Internal (routers/qc.py เรียก) / Developer CLI:
        python -m qc_engine.pipeline --model test.stl --photo print.jpg [--photo side.jpg] [--tier pro]
@dependencies qc_engine/{config,model_renderer,defect_detector,structure_comparator,image_quality,remediation,dataset_writer}.py

[RULE] PASSED ได้ก็ต่อเมื่อ "ไม่มีตำหนิ" + "คะแนนโครงสร้าง ≥ เกณฑ์" + "รูปไม่มืด/ไม่เบลอ" — นอกนั้น FAILED
       (QC_FAIL_ON_BAD_PHOTO=0 = รูปมืด/เบลอแค่เตือน ไม่ตัดตก)
[RULE] ยังไม่มีโมเดลตรวจตำหนิ (ไม่มีไฟล์ .pt ที่เทรนเอง) → FAILED พร้อมบอกเหตุผล (ยืนยันไม่ได้ว่าไม่มีตำหนิ)
       ตั้ง QC_REQUIRE_DEFECT_MODEL=0 เพื่อให้ตัดสินจากโครงสร้างอย่างเดียวชั่วคราว (ผลจะมีคำเตือนกำกับ)
[RULE] ภาพเรนเดอร์ชั่วคราวลบทิ้งทุกครั้ง (แม้ล้มกลางทาง) — ไม่เก็บสำเนาไฟล์ลูกค้า
"""
import argparse
import json
import logging
import os
import shutil
import sys
import tempfile
import time
from typing import List, Optional

from PIL import Image, ImageOps

from . import config
from .remediation import issues_th as build_issues, pct, remediation_th as build_remediation

log = logging.getLogger("qc_engine.pipeline")

VIEW_NAMES_TH = ("มุมหน้า", "มุมเฉียง (ไอโซเมตริก)", "มุมบน")
SHOP_TIERS = ("pro", "amateur")
MAX_PHOTO_PIXELS = 40_000_000   # [RULE] กันรูปยักษ์/ไฟล์ระเบิด (decompression bomb) กิน RAM


def _flag(name: str, default: str = "1") -> bool:
    return os.environ.get(name, default).strip() != "0"


def load_photos(paths: List[str]) -> List[Image.Image]:
    """เปิดรูปถ่าย + หมุนตาม EXIF (มือถือชอบเก็บรูปตะแคง)"""
    Image.MAX_IMAGE_PIXELS = MAX_PHOTO_PIXELS
    photos = []
    for p in paths[: config.MAX_PHOTOS]:
        with Image.open(p) as im:
            photos.append(ImageOps.exif_transpose(im).convert("RGB"))
    return photos


def decide(defects: dict, structure: dict, quality: dict) -> dict:
    """[PROCESS] ตัดสิน + สร้างข้อความ (แยกจากโมเดล ทดสอบได้โดยไม่ต้องมี GPU)"""
    defect_gate_ok = defects["defect_model_loaded"] or not _flag("QC_REQUIRE_DEFECT_MODEL")
    photo_ok = not (quality.get("is_low_light") or quality.get("is_blurry")) or not _flag("QC_FAIL_ON_BAD_PHOTO")
    passed = (not defects["has_defects"]) and structure["is_structure_valid"] and defect_gate_ok and photo_ok
    issues = build_issues(defects, structure, quality)
    remediation = build_remediation(defects, structure, quality)
    if passed:
        issues = ["คำเตือน: ตัดสินจากโครงสร้างอย่างเดียว ยังไม่ได้ตรวจตำหนิงานพิมพ์"] if not defects["defect_model_loaded"] else []
        remediation = []
    score_pct = pct(structure["structural_match_score"])
    summary = (f"ผ่าน QC — ชิ้นงานตรงกับโมเดล 3D ต้นฉบับ (ความคล้ายคลึง {score_pct}%)" if passed
               else f"ไม่ผ่าน QC — พบปัญหา {len(issues)} ข้อ: " + " / ".join(issues))
    defect_pct = pct(defects.get("defect_score", 0.0))
    return {
        "status": "PASSED" if passed else "FAILED",
        "summary_th": summary[:1000],
        "issues_th": issues,
        "remediation_th": remediation,
        # ตัวเลขวินิจฉัย (เปอร์เซ็นต์ 0–100) — หน้าจอร้านแสดงตรง ๆ
        "structural_match_score": score_pct,
        "required_threshold": pct(config.STRUCTURAL_SIMILARITY_THRESHOLD),
        "defect_score": defect_pct,
        "surface_integrity_score": (100 - defect_pct) if defects["defect_model_loaded"] else None,
        "detected_issues": defects["detected_issues"],
        "image_quality": quality,
    }


def run_inspection(model_path: str, photo_paths: List[str], order_id: Optional[int] = None,
                   shop_tier: str = "amateur") -> dict:
    """[PROCESS] ตรวจ 1 ออเดอร์: รูปถ่าย 1–3 รูป + ไฟล์โมเดล 3D → ผล JSON (พร้อมก้อน log สำหรับ order_qc_logs)"""
    from .dataset_writer import sample_weight, save_sample
    from .defect_detector import PrintDefectDetector
    from .image_quality import assess
    from .model_renderer import render_reference_views
    from .structure_comparator import StructuralComparator

    if not 1 <= len(photo_paths) <= config.MAX_PHOTOS:
        raise ValueError(f"ต้องมีรูปถ่าย 1–{config.MAX_PHOTOS} รูป")
    if shop_tier not in SHOP_TIERS:
        raise ValueError("shop_tier ต้องเป็น pro หรือ amateur")
    started = time.monotonic()
    photos = load_photos(photo_paths)
    quality = assess(photos)                              # ตรวจรูปก่อน (เร็ว ไม่ใช้ GPU)
    defects = PrintDefectDetector().detect(photos)        # ด่าน 1: ตำหนิงานพิมพ์

    # ---------- ด่าน 2: เรนเดอร์ + เทียบโครงสร้าง ----------
    tmp = tempfile.mkdtemp(prefix="craftnull_qc_")
    try:
        renders = render_reference_views(model_path, tmp)
        structure = StructuralComparator().compare(photos, renders)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)   # [RULE] ลบภาพเรนเดอร์ชั่วคราวเสมอ
        config.free_vram()                        # [VRAM-SAFE]

    verdict = decide(defects, structure, quality)
    weight = sample_weight(shop_tier)
    result = {
        "order_id": order_id,
        "shop_tier": shop_tier,
        "dataset_weight": weight,
        **verdict,
        "structure": {**structure, "best_matched_view_names_th": [VIEW_NAMES_TH[i] for i in structure["best_matched_views"]],
                      "threshold": config.STRUCTURAL_SIMILARITY_THRESHOLD},
        "defects": {**defects, "threshold": config.DEFECT_CONFIDENCE_THRESHOLD},
        "engine": {"device": config.DEVICE, "fp16": config.USE_HALF, "embedding_model": config.EMBEDDING_MODEL_NAME,
                   "elapsed_ms": int((time.monotonic() - started) * 1000)},
    }
    result["dataset"] = save_sample(result, photo_paths, shop_tier, order_id)   # [PROCESS] เก็บเป็นชุดข้อมูลเทรน
    # ก้อนนี้ใส่ order_qc_logs ได้ตรง ๆ (Sector 1 เติม shop_code / checked_by เอง)
    result["log"] = {"order_id": order_id, "status": verdict["status"], "confidence": float(verdict["structural_match_score"]),
                     "reason": verdict["summary_th"], "provider": "vision", "photo_count": len(photos),
                     "shop_tier": shop_tier, "dataset_weight": weight}
    return result


def main(argv: Optional[List[str]] = None) -> int:
    for stream in (sys.stdout, sys.stderr):   # คอนโซล Windows (cp1252/cp874) ต้องพิมพ์ภาษาไทยได้
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="CraftNull QC engine — ตรวจรูปถ่ายชิ้นงานเทียบโมเดล 3D")
    ap.add_argument("--model", required=True, help="ไฟล์ .stl / .3mf / .obj")
    ap.add_argument("--photo", required=True, action="append", help="รูปถ่ายชิ้นงาน (ใส่ซ้ำได้ สูงสุด 3)")
    ap.add_argument("--order-id", type=int, default=None)
    ap.add_argument("--tier", choices=SHOP_TIERS, default="amateur")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    result = run_inspection(args.model, args.photo, args.order_id, args.tier)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["status"] == "PASSED" else 1


if __name__ == "__main__":
    sys.exit(main())
