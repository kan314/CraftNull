"""
@file ai-service/qc_engine/image_quality.py
@description ตรวจคุณภาพรูปถ่ายก่อนตัดสิน QC: ความสว่าง (HSV-V) และความคมชัด (Laplacian variance ของ OpenCV)
@access Internal (pipeline.py เรียก)
@dependencies numpy, pillow, opencv-python-headless (ไม่มี cv2 → ใช้ numpy คำนวณแทน)

env (ไม่บังคับ):
  QC_MIN_BRIGHTNESS   ความสว่างต่ำสุด 0–100 (ค่าเริ่มต้น 35) ต่ำกว่า = แสงน้อย
  QC_MIN_SHARPNESS    Laplacian variance ต่ำสุด (ค่าเริ่มต้น 60) ต่ำกว่า = ภาพเบลอ
[RULE] รูปมืด/เบลอ เทียบโครงสร้างได้ไม่แม่น — แจ้งให้ถ่ายใหม่ (ดู remediation.py)
"""
import os
from typing import List

import numpy as np
from PIL import Image

ANALYZE_MAX_SIDE = 1024   # ย่อก่อนวัด — ค่า Laplacian จะได้เทียบกันได้ไม่ว่ารูปจากมือถือรุ่นไหน


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, ""))
    except ValueError:
        return default


def _gray(img: Image.Image) -> np.ndarray:
    im = img.convert("RGB")
    scale = ANALYZE_MAX_SIDE / max(im.size)
    if scale < 1:
        im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))))
    return np.asarray(im)


def measure(img: Image.Image) -> dict:
    """[PROCESS] รูปเดียว → {brightness_score 0–100, sharpness (Laplacian variance)}"""
    rgb = _gray(img)
    try:
        import cv2
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
        brightness = float(hsv[:, :, 2].mean()) / 255.0 * 100.0
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    except ImportError:  # สำรอง: V = max(R,G,B) / Laplacian 4-neighbour ด้วย numpy
        brightness = float(rgb.max(axis=2).mean()) / 255.0 * 100.0
        g = rgb.astype(np.float64).mean(axis=2)
        lap = -4 * g[1:-1, 1:-1] + g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:]
        sharpness = float(lap.var()) if lap.size else 0.0
    return {"brightness_score": round(brightness, 1), "sharpness": round(sharpness, 1)}


def assess(images: List[Image.Image]) -> dict:
    """[PROCESS] ทุกรูป → สรุป {brightness_score (รูปที่มืดสุด), is_low_light, is_blurry, per_photo}
    รูปใดรูปหนึ่งมืด/เบลอ = ทั้งชุดมีปัญหา (AI จะเทียบรูปนั้นผิด)"""
    min_bright = _env_float("QC_MIN_BRIGHTNESS", 35.0)
    min_sharp = _env_float("QC_MIN_SHARPNESS", 60.0)
    per = []
    for i, img in enumerate(images):
        m = measure(img)
        m.update(photo_index=i, is_low_light=m["brightness_score"] < min_bright, is_blurry=m["sharpness"] < min_sharp)
        per.append(m)
    return {
        "brightness_score": min((p["brightness_score"] for p in per), default=0.0),
        "is_low_light": any(p["is_low_light"] for p in per),
        "is_blurry": any(p["is_blurry"] for p in per),
        "thresholds": {"min_brightness": min_bright, "min_sharpness": min_sharp},
        "per_photo": per,
    }
