"""
@file ai-service/qc_engine/structure_comparator.py
@description ด่านที่ 2: เทียบ "รูปทรง" ของชิ้นงานในรูปถ่ายกับภาพเรนเดอร์ 3 มุมของโมเดลต้นฉบับ
@access Internal (pipeline.py เรียก)
@dependencies rembg (u2netp) + onnxruntime, transformers (DINOv2-small), torch, opencv-python-headless, numpy, pillow

ขั้นตอน:
  1) ลบพื้นหลังรูปถ่ายด้วย rembg u2netp → พื้นขาว + ได้หน้ากากชิ้นงาน (ภาพเรนเดอร์พื้นขาวอยู่แล้ว)
  2) ตัดกรอบรอบชิ้นงาน → จัตุรัส → แปลงเป็น "ขาวดำ" และ "เส้นขอบ" (สีเส้นพลาสติกจึงไม่มีผล)
  3) DINOv2-small → เวกเตอร์ปรับความยาว = 1 → cosine สูงสุดของรูปถ่ายแต่ละรูปเทียบกับ 3 มุม
  4) ตรวจรองด้วยเงาโครงร่าง: อัตราส่วนกว้าง/สูง + IoU ของเงา
[RULE] คะแนนรวม = ค่าเฉลี่ยของ "มุมที่เหมือนที่สุด" ของรูปถ่ายแต่ละรูป — ทุกรูปต้องเหมือนสักมุม
"""
import logging
import os
import threading
from typing import List, Tuple

import numpy as np
from PIL import Image

from . import config

log = logging.getLogger("qc_engine.structure")

SILHOUETTE_MIN = float(os.environ.get("QC_SILHOUETTE_MIN", "0.35") or 0.35)  # เงาต่างกันมาก = ไม่ผ่านแม้ DINO เหมือน
EMBED_SIZE = 224
MASK_SIZE = 128


def _crop_square(img: Image.Image, mask: np.ndarray, pad: float = 0.06) -> Tuple[Image.Image, np.ndarray]:
    """ตัดกรอบรอบชิ้นงาน แล้ววางกลางผืนจัตุรัสพื้นขาว (ขนาด/ตำแหน่งในรูปถ่ายไม่มีผลต่อคะแนน)"""
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return img, mask
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    w, h = x1 - x0, y1 - y0
    side = int(max(w, h) * (1 + 2 * pad)) or 1
    canvas = Image.new("RGB", (side, side), "white")
    m = np.zeros((side, side), dtype=bool)
    ox, oy = (side - w) // 2, (side - h) // 2
    canvas.paste(img.crop((x0, y0, x1, y1)), (ox, oy))
    m[oy:oy + h, ox:ox + w] = mask[y0:y1, x0:x1]
    return canvas, m


def _bbox_norm(mask: np.ndarray):
    """กรอบชิ้นงานแบบ YOLO (cx, cy, w, h เป็นสัดส่วน 0–1 ของรูปต้นฉบับ) — ใช้ทำป้ายชุดข้อมูลเทรน"""
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return None
    h, w = mask.shape
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return [round((x0 + x1) / 2 / w, 6), round((y0 + y1) / 2 / h, 6), round((x1 - x0) / w, 6), round((y1 - y0) / h, 6)]


def _gray_and_edges(img: Image.Image) -> Tuple[Image.Image, Image.Image]:
    """[PROCESS] ภาพสี → ขาวดำ (CLAHE ปรับแสง) + เส้นขอบ Canny — ตัดผลของสีเส้นพลาสติกออก"""
    import cv2

    gray = cv2.cvtColor(np.asarray(img.convert("RGB")), cv2.COLOR_RGB2GRAY)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 40, 120)
    edges = 255 - cv2.dilate(edges, np.ones((3, 3), np.uint8))   # เส้นดำบนพื้นขาว เหมือนภาพลายเส้น
    to_rgb = lambda a: Image.fromarray(a).convert("RGB")  # noqa: E731
    return to_rgb(gray), to_rgb(edges)


def _silhouette(mask_a: np.ndarray, mask_b: np.ndarray) -> float:
    """คะแนนเงาโครงร่าง 0–1 = เฉลี่ย (ความใกล้ของอัตราส่วนกว้าง/สูง, IoU ของเงาหลังย่อเป็นจัตุรัส)"""
    import cv2

    def bbox_ar(m):
        ys, xs = np.nonzero(m)
        return ((xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1)) if len(xs) else 1.0

    def norm(m):
        return cv2.resize(m.astype(np.uint8), (MASK_SIZE, MASK_SIZE), interpolation=cv2.INTER_NEAREST) > 0

    if not mask_a.any() or not mask_b.any():
        return 0.0
    ar_a, ar_b = bbox_ar(mask_a), bbox_ar(mask_b)
    ar_sim = min(ar_a, ar_b) / max(ar_a, ar_b)
    a, b = norm(mask_a), norm(mask_b)
    iou = float((a & b).sum()) / max(float((a | b).sum()), 1.0)
    return 0.5 * ar_sim + 0.5 * iou


class StructuralComparator:
    """โหลด rembg + DINOv2 ครั้งเดียว (lazy) แล้วใช้ซ้ำทุกคำขอ"""

    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                inst = super().__new__(cls)
                inst._rembg = None
                inst._processor = None
                inst._model = None
                inst._infer_lock = threading.Lock()
                cls._instance = inst
        return cls._instance

    # ---------- โหลดโมเดล ----------
    def _load(self) -> None:
        if self._model is None:
            import torch
            from transformers import AutoImageProcessor, AutoModel

            dtype = torch.float16 if config.USE_HALF else torch.float32   # [VRAM-SAFE] fp16 บน GPU
            self._processor = AutoImageProcessor.from_pretrained(config.EMBEDDING_MODEL_NAME)
            self._model = AutoModel.from_pretrained(config.EMBEDDING_MODEL_NAME, torch_dtype=dtype)
            self._model.to(config.DEVICE).eval()
        if self._rembg is None:
            try:
                from rembg import new_session
                self._rembg = new_session("u2netp")   # รุ่นเล็ก ~4MB รันบน CPU ได้สบาย
            except Exception as e:
                log.warning("rembg ใช้ไม่ได้ (%s) — ใช้วิธีแยกพื้นหลังแบบง่ายแทน", type(e).__name__)
                self._rembg = False

    # ---------- เตรียมภาพ ----------
    def _photo_to_white(self, img: Image.Image) -> Tuple[Image.Image, np.ndarray]:
        """[PROCESS] ลบพื้นหลังรูปถ่าย → พื้นขาว + หน้ากากชิ้นงาน"""
        img = img.convert("RGB")
        if self._rembg:
            from rembg import remove
            rgba = remove(img, session=self._rembg).convert("RGBA")
            alpha = np.asarray(rgba)[:, :, 3]
            white = Image.new("RGB", rgba.size, "white")
            white.paste(rgba, mask=rgba.split()[3])
            return white, alpha > 127
        # สำรอง: Otsu บนภาพขาวดำ (ใช้ได้เมื่อถ่ายบนพื้นเรียบ) — แม่นน้อยกว่า rembg
        import cv2
        gray = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2GRAY)
        _, th = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        mask = th > 0
        if mask.mean() > 0.5:   # ชิ้นงานควรเป็นส่วนน้อยของภาพ → กลับด้าน
            mask = ~mask
        out = np.asarray(img).copy()
        out[~mask] = 255
        return Image.fromarray(out), mask

    @staticmethod
    def _render_mask(img: Image.Image) -> np.ndarray:
        return np.asarray(img.convert("L")) < 245   # ภาพเรนเดอร์: ไม่ใช่ขาว = ชิ้นงาน

    def _embed(self, images: List[Image.Image]) -> np.ndarray:
        """DINOv2 → เวกเตอร์ CLS ปรับความยาว = 1 (L2-normalized)"""
        import torch

        with self._infer_lock, torch.inference_mode():
            try:
                inputs = self._processor(images=images, return_tensors="pt")
                pix = inputs["pixel_values"].to(config.DEVICE, dtype=self._model.dtype)
                out = self._model(pixel_values=pix)
                feats = out.pooler_output if getattr(out, "pooler_output", None) is not None else out.last_hidden_state[:, 0]
                feats = torch.nn.functional.normalize(feats.float(), dim=-1).cpu().numpy()
                del inputs, pix, out
                return feats
            finally:
                config.free_vram()   # [VRAM-SAFE]

    # ---------- เทียบ ----------
    def compare(self, photos: List[Image.Image], renders: List[Image.Image]) -> dict:
        """[PROCESS] คืน {structural_match_score, best_matched_views, is_structure_valid, silhouette_score, per_photo}"""
        if not photos or not renders:
            raise ValueError("ต้องมีรูปถ่ายและภาพเรนเดอร์อย่างน้อยอย่างละ 1")
        self._load()
        raw_p = [self._photo_to_white(p) for p in photos[: config.MAX_PHOTOS]]
        prep_p = [_crop_square(img, m) for img, m in raw_p]
        prep_r = [_crop_square(r.convert("RGB"), self._render_mask(r)) for r in renders]

        def reps(items):
            grays, edges = zip(*[_gray_and_edges(img.resize((EMBED_SIZE, EMBED_SIZE))) for img, _ in items])
            return self._embed(list(grays)), self._embed(list(edges))

        pg, pe = reps(prep_p)
        rg, re_ = reps(prep_r)
        # [RULE] ความคล้าย = เฉลี่ยของ (ขาวดำ, เส้นขอบ) → ตาราง รูปถ่าย × มุม
        sim = np.clip(0.5 * (pg @ rg.T) + 0.5 * (pe @ re_.T), 0.0, 1.0)

        per_photo, best_views, sil_scores = [], [], []
        for i in range(sim.shape[0]):
            j = int(np.argmax(sim[i]))
            sil = _silhouette(prep_p[i][1], prep_r[j][1])
            per_photo.append({"photo_index": i, "best_view_index": j, "similarity": round(float(sim[i, j]), 4),
                              "silhouette": round(sil, 4), "bbox_norm": _bbox_norm(raw_p[i][1])})
            best_views.append(j)
            sil_scores.append(sil)
        score = float(np.mean([p["similarity"] for p in per_photo]))
        sil_score = float(np.mean(sil_scores))
        valid = score >= config.STRUCTURAL_SIMILARITY_THRESHOLD and sil_score >= SILHOUETTE_MIN
        return {
            "structural_match_score": round(score, 4),
            "best_matched_views": best_views,
            "is_structure_valid": bool(valid),
            "silhouette_score": round(sil_score, 4),
            "background_removal": "rembg-u2netp" if self._rembg else "otsu-fallback",
            "per_photo": per_photo,
        }
