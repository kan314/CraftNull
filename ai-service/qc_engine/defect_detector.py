"""
@file ai-service/qc_engine/defect_detector.py
@description ด่านที่ 1: YOLO11 หาตำหนิงานพิมพ์ (spaghetti / warping / layer_shift) จากรูปถ่าย 1–3 มุม
@access Internal (pipeline.py เรียก)
@dependencies ultralytics, torch, pillow, qc_engine/config.py

[RULE] โหลดโมเดลครั้งเดียวทั้งโปรเซส (singleton) — โหลดซ้ำทุกคำขอ = VRAM 4GB เต็มและช้า
[RULE] ไฟล์ yolo11s.pt ทั่วไป (COCO) ไม่มีคลาสตำหนิ → ถือว่า "ยังไม่มีโมเดลตรวจตำหนิ"
       ห้ามแปลงคลาส COCO เป็นตำหนิ และห้ามแต่งผลขึ้นเอง — บอกตรง ๆ ในผลลัพธ์ (defect_model_loaded=false)
"""
import logging
import threading
from typing import Dict, List

from PIL import Image

from . import config

log = logging.getLogger("qc_engine.defect")


class PrintDefectDetector:
    """ตัวตรวจตำหนิแบบ singleton — เรียก PrintDefectDetector() กี่ครั้งก็ได้ตัวเดิม"""

    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                inst = super().__new__(cls)
                inst._init()
                cls._instance = inst
        return cls._instance

    def _init(self) -> None:
        self.model = None
        self.model_path = config.YOLO_MODEL_PATH
        self.defect_class_ids: Dict[int, str] = {}
        self.load_error = ""
        self._infer_lock = threading.Lock()  # [VRAM-SAFE] รันทีละคำขอ — กัน 2 batch แย่ง VRAM พร้อมกัน
        if not config.YOLO_IS_CUSTOM:
            # [RULE] ไม่มีไฟล์โมเดลที่เทรนเอง → ไม่โหลด yolo11s.pt ทั่วไปเลย (โหลดไปก็ไม่มีคลาสตำหนิ
            #        และ ultralytics จะพยายามดาวน์โหลดไฟล์จากเน็ต) — ประหยัด VRAM ด้วย
            self.load_error = f"ไม่พบไฟล์โมเดลตรวจตำหนิ ({self.model_path} ถูกใช้แทน แต่ไม่มีคลาสตำหนิ)"
            log.warning(self.load_error)
            return
        try:
            from ultralytics import YOLO
            self.model = YOLO(self.model_path)
            names = getattr(self.model, "names", {}) or {}
            # [PROCESS] จับคู่เฉพาะคลาสที่ชื่อตรงกับตำหนิที่รู้จัก (ไม่สนตัวพิมพ์ / ขีด)
            for cid, name in names.items():
                key = str(name).strip().lower().replace("-", "_").replace(" ", "_")
                if key in config.DEFECT_CLASSES:
                    self.defect_class_ids[int(cid)] = key
            if not self.defect_class_ids:
                self.load_error = "โมเดล YOLO ไม่มีคลาส spaghetti/warping/layer_shift"
                log.warning(self.load_error)
                self.model = None
        except Exception as e:
            self.load_error = f"โหลดโมเดล YOLO ไม่สำเร็จ ({type(e).__name__})"
            log.exception("โหลด YOLO ไม่สำเร็จ")
            self.model = None

    @property
    def is_ready(self) -> bool:
        return self.model is not None

    def detect(self, images: List[Image.Image]) -> dict:
        """[PROCESS] รูปถ่าย (สูงสุด 3) → YOLO imgsz=640 (fp16 บน GPU) → ตำหนิที่มั่นใจ ≥ เกณฑ์
        คืน {has_defects, detected_issues:[{class, confidence, view_index}], defect_score, defect_model_loaded, note}"""
        result = {
            "has_defects": False,
            "detected_issues": [],
            "defect_score": 0.0,
            "defect_model_loaded": self.is_ready,
            "model_path": self.model_path,
            "note": self.load_error,
        }
        if not self.is_ready or not images:
            return result
        batch = [img.convert("RGB") for img in images[: config.MAX_PHOTOS]]
        issues = []
        with self._infer_lock:
            try:
                preds = self.model.predict(
                    batch,
                    imgsz=config.YOLO_IMGSZ,
                    conf=config.DEFECT_CONFIDENCE_THRESHOLD,
                    device=0 if config.DEVICE == "cuda" else "cpu",
                    half=config.USE_HALF,
                    classes=sorted(self.defect_class_ids),
                    verbose=False,
                )
                for view_index, pred in enumerate(preds):
                    boxes = getattr(pred, "boxes", None)
                    if boxes is None or len(boxes) == 0:
                        continue
                    for cid, conf in zip(boxes.cls.tolist(), boxes.conf.tolist()):
                        name = self.defect_class_ids.get(int(cid))
                        if name and conf >= config.DEFECT_CONFIDENCE_THRESHOLD:
                            issues.append({"class": name, "confidence": round(float(conf), 4), "view_index": view_index})
                del preds
            finally:
                config.free_vram()  # [VRAM-SAFE] คืน VRAM ทุกครั้ง แม้ predict ล้ม
        # รวมตำหนิซ้ำ (คลาสเดียวกันในรูปเดียวกัน) เหลือกล่องที่มั่นใจสุด
        best: Dict[tuple, dict] = {}
        for it in issues:
            k = (it["class"], it["view_index"])
            if k not in best or it["confidence"] > best[k]["confidence"]:
                best[k] = it
        merged = sorted(best.values(), key=lambda x: -x["confidence"])
        result["detected_issues"] = merged
        result["has_defects"] = bool(merged)
        result["defect_score"] = max((it["confidence"] for it in merged), default=0.0)
        return result
