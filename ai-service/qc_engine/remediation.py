"""
@file ai-service/qc_engine/remediation.py
@description แปลงผลตรวจเป็นข้อความไทย: issues_th (พบอะไร) และ remediation_th (ร้านต้องแก้อย่างไร)
@access Internal (pipeline.py เรียก)
@dependencies qc_engine/config.py

[RULE] ข้อความแก้ไข 3 แบบตามสเปก: แสง/เบลอ, รูปทรงไม่ตรง (ได้ X% / เกณฑ์ Y%), ตำหนิผิวงาน
"""
from typing import List

from . import config

MSG_PHOTO = "แสงสว่างไม่เพียงพอหรือภาพเบลอ กรุณาเปิดไฟเพิ่มและถ่ายใหม่ให้เห็นขอบชิ้นงานชัดเจน"
MSG_SHAPE = ("รูปทรง/สัดส่วนไม่ตรงตามแบบ 3D (ได้ {score}% / เกณฑ์ {threshold}%) "
             "กรุณาจัดมุมกล้องให้ตรงกับเส้นโครงร่างอ้างอิง หรือตรวจสอบว่าชิ้นงานพิมพ์ครบทุกส่วน")
MSG_DEFECT = "ไม่ได้มาตรฐานผิวงาน ตรวจพบ {names} — แนะนำให้ทำความสะอาดฐานพิมพ์ ปรับอุณหภูมิ/Support และพิมพ์ใหม่"
DEFECT_SHORT_TH = {"spaghetti": "เส้นพลาสติกพันกัน (Spaghetti)", "warping": "ชิ้นงานบิดงอ (Warping)",
                   "layer_shift": "ชั้นพิมพ์เลื่อน (Layer Shift)"}


def pct(x: float) -> int:
    return int(round(max(0.0, min(1.0, x)) * 100))


def issues_th(defects: dict, structure: dict, quality: dict) -> List[str]:
    """[PROCESS] รายการปัญหาที่พบ — 1 ปัญหา 1 บรรทัด"""
    out = []
    for it in defects["detected_issues"]:
        name = config.DEFECT_NAMES_TH.get(it["class"], it["class"])
        out.append(f"{name} บริเวณมุมที่ {it['view_index'] + 1} (มั่นใจ {pct(it['confidence'])}%)")
    if not defects["defect_model_loaded"]:
        out.append("ยังไม่มีโมเดลตรวจตำหนิงานพิมพ์ (spaghetti/warping/layer shift) — ระบบยังยืนยันไม่ได้ว่าไม่มีตำหนิ")
    score = structure.get("structural_match_score", 0.0)
    if score < config.STRUCTURAL_SIMILARITY_THRESHOLD:
        out.append(f"สัดส่วนโครงสร้างไม่ตรงกับโมเดล 3D ต้นฉบับ (ความคล้ายคลึง {pct(score)}%)")
    elif not structure.get("is_structure_valid", False):
        out.append(f"เงาโครงร่างของชิ้นงานต่างจากโมเดล 3D ต้นฉบับ (ตรงกัน {pct(structure.get('silhouette_score', 0))}%)")
    if quality.get("is_low_light") or quality.get("is_blurry"):
        what = " และ ".join(w for w, on in (("แสงน้อย", quality.get("is_low_light")), ("ภาพเบลอ", quality.get("is_blurry"))) if on)
        out.append(f"รูปถ่าย{what} (ความสว่าง {round(quality.get('brightness_score', 0))}%)")
    return out


def remediation_th(defects: dict, structure: dict, quality: dict) -> List[str]:
    """[PROCESS] วิธีแก้ที่ร้านทำได้ทันที — เรียงจากสิ่งที่แก้ง่ายสุด (ถ่ายใหม่) ไปยากสุด (พิมพ์ใหม่)"""
    out = []
    if quality.get("is_low_light") or quality.get("is_blurry"):
        out.append(MSG_PHOTO)
    score = structure.get("structural_match_score", 0.0)
    if score < config.STRUCTURAL_SIMILARITY_THRESHOLD or not structure.get("is_structure_valid", True):
        out.append(MSG_SHAPE.format(score=pct(score), threshold=pct(config.STRUCTURAL_SIMILARITY_THRESHOLD)))
    if defects.get("has_defects"):
        names = list(dict.fromkeys(DEFECT_SHORT_TH.get(i["class"], i["class"]) for i in defects["detected_issues"]))
        out.append(MSG_DEFECT.format(names=", ".join(names)))
    return out
