"""
@file ai-service/qc_engine/dataset_writer.py
@description เก็บรูป QC เป็นชุดข้อมูลเทรน YOLO อัตโนมัติ: ผ่าน → train_pool/positive (+ป้าย good_print) / ไม่ผ่าน → review_queue/negative
@access Internal (pipeline.py เรียกหลังตัดสินผล)
@dependencies qc_engine/config.py (ใช้แค่ไลบรารีมาตรฐาน)

env:
  QC_DATASET_DIR       โฟลเดอร์ราก เช่น /mnt/hdd2tb/ai_dataset (ไม่ตั้ง = ai-service/data/ai_dataset)
  QC_DATASET_ENABLED   0 = ปิดการเก็บ (ค่าเริ่มต้นเปิด)
โครงสร้าง:
  <root>/dataset/classes.txt
  <root>/dataset/train_pool/positive/{images,labels,meta}/<ชื่อ>.*     ← เทรนได้ทันที (ป้าย YOLO class good_print)
  <root>/dataset/review_queue/negative/{images,meta}/<ชื่อ>.*         ← คนตรวจ/ติดป้ายก่อนเทรนรอบเดือน
[RULE] น้ำหนักตัวอย่าง (sample_weight): ร้าน pro = 2.0 / amateur = 1.0 — ร้านมืออาชีพถ่ายมาตรฐานกว่า
[RULE] เก็บไม่สำเร็จ (ดิสก์เต็ม/ไม่มีสิทธิ์) ต้องไม่ทำให้ผล QC ล้ม — คืน {saved: false, error}
[RULE] เก็บแค่รูปชิ้นงาน + คะแนน ไม่มีข้อมูลลูกค้า (เลขออเดอร์เป็นตัวเลขภายในเท่านั้น)
"""
import json
import logging
import os
import shutil
import time
import uuid
from pathlib import Path
from typing import List, Optional

from . import config

log = logging.getLogger("qc_engine.dataset")

# ลำดับคลาสของชุดข้อมูล — ต้องตรงกับไฟล์ YOLO ที่เทรน (models/craftnull_yolo11s_qc.pt)
CLASSES = ("spaghetti", "warping", "layer_shift", "good_print")
TIER_WEIGHT = {"pro": 2.0, "amateur": 1.0}


def dataset_root() -> Path:
    raw = (os.environ.get("QC_DATASET_DIR") or "").strip()
    return Path(raw) if raw else config.SERVICE_ROOT / "data" / "ai_dataset"


def sample_weight(shop_tier: str) -> float:
    return TIER_WEIGHT.get(shop_tier, 1.0)


def yolo_line(class_name: str, bbox_norm: Optional[list]) -> str:
    """แถวป้าย YOLO: '<class_id> cx cy w h' (0–1) — ไม่รู้กรอบ = ทั้งภาพ"""
    cx, cy, w, h = bbox_norm if bbox_norm and len(bbox_norm) == 4 else (0.5, 0.5, 1.0, 1.0)
    clamp = lambda v: min(1.0, max(0.0, float(v)))  # noqa: E731
    return f"{CLASSES.index(class_name)} {clamp(cx):.6f} {clamp(cy):.6f} {clamp(w):.6f} {clamp(h):.6f}"


def save_sample(result: dict, photo_paths: List[str], shop_tier: str, order_id: Optional[int]) -> dict:
    """[PROCESS] คัดลอกรูปต้นฉบับ (ไม่แก้ไฟล์เดิม) + เขียนป้าย/ข้อมูลประกอบ → คืน {saved, split, count, sample_weight}"""
    if os.environ.get("QC_DATASET_ENABLED", "1").strip() == "0":
        return {"saved": False, "reason": "disabled"}
    passed = result.get("status") == "PASSED"
    split = ("train_pool", "positive") if passed else ("review_queue", "negative")
    weight = sample_weight(shop_tier)
    try:
        root = dataset_root() / "dataset"
        base = root.joinpath(*split)
        for sub in ("images", "meta") + (("labels",) if passed else ()):
            (base / sub).mkdir(parents=True, exist_ok=True)
        classes_file = root / "classes.txt"
        if not classes_file.exists():
            classes_file.write_text("\n".join(CLASSES) + "\n", encoding="utf-8")

        stamp = time.strftime("%Y%m%d-%H%M%S")
        per_photo = {p.get("photo_index"): p for p in result.get("structure", {}).get("per_photo", [])}
        iq = (result.get("image_quality") or {}).get("per_photo") or []
        saved = []
        for i, src in enumerate(photo_paths):
            name = f"o{order_id or 0}_{stamp}_{i}_{uuid.uuid4().hex[:8]}"
            ext = Path(src).suffix.lower() or ".jpg"
            shutil.copyfile(src, base / "images" / f"{name}{ext}")
            if passed:
                bbox = (per_photo.get(i) or {}).get("bbox_norm")
                (base / "labels" / f"{name}.txt").write_text(yolo_line("good_print", bbox) + "\n", encoding="utf-8")
            meta = {
                "order_id": order_id, "photo_index": i, "status": result.get("status"),
                "shop_tier": shop_tier, "sample_weight": weight,
                "structural_match_score": result.get("structural_match_score"),
                "defect_score": result.get("defect_score"),
                "detected_issues": [d for d in result.get("detected_issues", []) if d.get("view_index") == i],
                "image_quality": iq[i] if i < len(iq) else None,
                "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            }
            (base / "meta" / f"{name}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
            saved.append(name)
        return {"saved": True, "split": "/".join(split), "count": len(saved), "sample_weight": weight}
    except Exception as e:  # [RULE] เก็บไม่สำเร็จไม่ทำให้ QC ล้ม
        log.warning("เก็บชุดข้อมูลไม่สำเร็จ: %s", type(e).__name__)
        return {"saved": False, "error": type(e).__name__, "sample_weight": weight}
