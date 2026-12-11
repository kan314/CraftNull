"""
@file ai-service/tests/test_qc_engine.py
@description ทดสอบ /ai/qc/inspect (กุญแจ, path ปลอดภัย) + ตรรกะตัดสินของ qc_engine — ไม่โหลด YOLO/DINOv2 จริง (ใช้ตัวปลอม)
@access Developer (รัน: cd ai-service && python -m unittest tests.test_qc_engine -v)
@dependencies fastapi.testclient, pillow, numpy / trimesh (ไม่บังคับ — ไม่มีจะข้ามเทสต์ pipeline)
"""
import os
import secrets
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app


def sharp_photo(level=150):
    """รูปทดสอบที่ "คมและสว่างพอ": ตารางหมากรุกบนพื้นเทา"""
    import numpy as np
    a = np.full((96, 96, 3), level, dtype=np.uint8)
    a[::8, :, :] = 20
    a[:, ::8, :] = 230
    return Image.fromarray(a)

KEY = secrets.token_hex(16)  # กุญแจทดสอบสุ่มใหม่ทุกครั้ง


class QcRouterTest(unittest.TestCase):
    def setUp(self):
        self.base = tempfile.mkdtemp(prefix="qc_base_")
        os.makedirs(os.path.join(self.base, "orders"))
        Path(self.base, "orders", "m.stl").write_bytes(b"solid x\nendsolid x\n")
        Image.new("RGB", (8, 8), "white").save(os.path.join(self.base, "orders", "p.jpg"))
        self.env = mock.patch.dict(os.environ, {"AI_INTERNAL_API_KEY": KEY, "QC_FILES_DIR": self.base})
        self.env.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.env.stop()
        shutil.rmtree(self.base, ignore_errors=True)

    def post(self, body, key=KEY):
        return self.client.post("/ai/qc/inspect", json=body, headers={"X-Internal-API-Key": key})

    def body(self, **kw):
        return {"order_id": 7, "model_file_path": "orders/m.stl", "photo_paths": ["orders/p.jpg"], **kw}

    def test_key_required(self):
        self.assertEqual(self.post(self.body(), key="wrong").status_code, 401)
        with mock.patch.dict(os.environ, {"AI_INTERNAL_API_KEY": ""}):
            self.assertEqual(self.post(self.body()).status_code, 503)

    def test_rejects_bad_paths(self):
        for bad in ("../secret.stl", "orders/../../x.stl", os.path.abspath(os.sep + "x.stl"), "orders/m.exe"):
            self.assertIn(self.post(self.body(model_file_path=bad)).status_code, (400,), bad)
        self.assertEqual(self.post(self.body(photo_paths=[])).status_code, 400)
        self.assertEqual(self.post(self.body(photo_paths=["orders/p.jpg"] * 4)).status_code, 400)
        self.assertEqual(self.post(self.body(order_id="abc")).status_code, 400)

    def test_ok_calls_engine(self):
        fake = {"status": "PASSED", "log": {"confidence": 90.0}}
        with mock.patch("qc_engine.pipeline.run_inspection", return_value=fake) as run:
            r = self.post(self.body())
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["status"], "PASSED")
        model, photos, order, tier = run.call_args.args
        self.assertTrue(os.path.realpath(model).startswith(os.path.realpath(self.base)))
        self.assertEqual((len(photos), order, tier), (1, 7, "amateur"))
        with mock.patch("qc_engine.pipeline.run_inspection", return_value=fake) as run:
            self.assertEqual(self.post(self.body(shop_tier="pro")).status_code, 200)
        self.assertEqual(run.call_args.args[3], "pro")
        self.assertEqual(self.post(self.body(shop_tier="vip")).status_code, 400)


@unittest.skipUnless(shutil.which("python") and __import__("importlib").util.find_spec("trimesh"), "no trimesh")
class PipelineDecisionTest(unittest.TestCase):
    """ด่าน 2 ใช้ตัวเรนเดอร์ CPU จริง แต่ตัวตรวจตำหนิ/ตัวเทียบเป็นของปลอม"""

    def setUp(self):
        import trimesh
        self.dir = tempfile.mkdtemp(prefix="qc_pipe_")
        self.stl = os.path.join(self.dir, "box.stl")
        trimesh.creation.box(extents=(10, 20, 5)).export(self.stl)
        self.photo = os.path.join(self.dir, "p.png")
        sharp_photo().save(self.photo)
        self.env = mock.patch.dict(os.environ, {"QC_DATASET_DIR": os.path.join(self.dir, "ds")})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        shutil.rmtree(self.dir, ignore_errors=True)

    def run_with(self, defects, score, valid=True, env=None, tier="amateur"):
        from qc_engine import pipeline
        det = mock.Mock(); det.detect.return_value = defects
        cmp_ = mock.Mock(); cmp_.compare.return_value = {
            "structural_match_score": score, "best_matched_views": [1], "is_structure_valid": valid, "silhouette_score": 0.9}
        with mock.patch("qc_engine.defect_detector.PrintDefectDetector", return_value=det), \
                mock.patch("qc_engine.structure_comparator.StructuralComparator", return_value=cmp_), \
                mock.patch.dict(os.environ, env or {}), \
                mock.patch("qc_engine.model_renderer._try_pyrender", return_value=None):
            res = pipeline.run_inspection(self.stl, [self.photo], 5, tier)
        self.assertEqual(len(cmp_.compare.call_args.args[1]), 3)   # ได้ภาพเรนเดอร์ 3 มุม
        return res

    @staticmethod
    def defects(loaded=True, issues=()):
        return {"has_defects": bool(issues), "detected_issues": list(issues), "defect_score": 0.0,
                "defect_model_loaded": loaded, "note": ""}

    def test_pass(self):
        r = self.run_with(self.defects(), 0.9)
        self.assertEqual(r["status"], "PASSED")
        self.assertEqual(r["log"]["confidence"], 90.0)

    def test_low_structure_fails_thai(self):
        r = self.run_with(self.defects(), 0.61, valid=False)
        self.assertEqual(r["status"], "FAILED")
        self.assertIn("สัดส่วนโครงสร้างไม่ตรงกับโมเดล 3D ต้นฉบับ (ความคล้ายคลึง 61%)", r["issues_th"])

    def test_defect_fails(self):
        r = self.run_with(self.defects(issues=[{"class": "spaghetti", "confidence": 0.8, "view_index": 0}]), 0.95)
        self.assertEqual(r["status"], "FAILED")
        self.assertTrue(r["issues_th"][0].startswith("ตรวจพบเส้นพลาสติกพันกัน (Spaghetti) บริเวณมุมที่ 1"))

    def test_no_defect_model(self):
        self.assertEqual(self.run_with(self.defects(loaded=False), 0.95)["status"], "FAILED")
        r = self.run_with(self.defects(loaded=False), 0.95, env={"QC_REQUIRE_DEFECT_MODEL": "0"})
        self.assertEqual(r["status"], "PASSED")
        self.assertTrue(r["issues_th"][0].startswith("คำเตือน"))

    def test_pro_tier_diagnostics_and_dataset(self):
        r = self.run_with(self.defects(), 0.9, tier="pro")
        self.assertEqual((r["shop_tier"], r["dataset_weight"], r["log"]["dataset_weight"]), ("pro", 2.0, 2.0))
        self.assertEqual((r["structural_match_score"], r["required_threshold"], r["surface_integrity_score"]), (90, 78, 100))
        self.assertFalse(r["image_quality"]["is_blurry"] or r["image_quality"]["is_low_light"])
        self.assertEqual(r["dataset"]["split"], "train_pool/positive")
        lab = os.path.join(self.dir, "ds", "dataset", "train_pool", "positive", "labels")
        self.assertEqual(len(os.listdir(lab)), 1)

    def test_failed_has_remediation_and_goes_to_review(self):
        r = self.run_with(self.defects(issues=[{"class": "warping", "confidence": 0.7, "view_index": 0}]), 0.61, valid=False)
        self.assertEqual(r["status"], "FAILED")
        self.assertIn("รูปทรง/สัดส่วนไม่ตรงตามแบบ 3D (ได้ 61% / เกณฑ์ 78%)", r["remediation_th"][0])
        self.assertTrue(r["remediation_th"][1].startswith("ไม่ได้มาตรฐานผิวงาน ตรวจพบ ชิ้นงานบิดงอ (Warping)"))
        self.assertEqual(r["dataset"]["split"], "review_queue/negative")

    def test_dark_photo_fails_with_light_advice(self):
        Image.new("RGB", (96, 96), (12, 12, 12)).save(self.photo)
        r = self.run_with(self.defects(), 0.95)
        self.assertEqual(r["status"], "FAILED")
        self.assertTrue(r["image_quality"]["is_low_light"])
        self.assertEqual(r["remediation_th"][0], "แสงสว่างไม่เพียงพอหรือภาพเบลอ กรุณาเปิดไฟเพิ่มและถ่ายใหม่ให้เห็นขอบชิ้นงานชัดเจน")
        self.assertEqual(self.run_with(self.defects(), 0.95, env={"QC_FAIL_ON_BAD_PHOTO": "0"})["status"], "PASSED")


class ImageQualityTest(unittest.TestCase):
    def test_measures(self):
        from qc_engine.image_quality import assess
        q = assess([sharp_photo()])
        self.assertFalse(q["is_low_light"] or q["is_blurry"])
        q = assess([Image.new("RGB", (96, 96), (200, 200, 200))])   # สว่างแต่ไม่มีขอบเลย = เบลอ
        self.assertTrue(q["is_blurry"] and not q["is_low_light"])
        self.assertTrue(assess([sharp_photo(), Image.new("RGB", (50, 50), "black")])["is_low_light"])   # รูปเดียวมืด = ทั้งชุด


class DatasetWriterTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="qc_ds_")
        self.photo = os.path.join(self.dir, "p.png")
        sharp_photo().save(self.photo)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def test_positive_and_negative(self):
        import json
        from qc_engine.dataset_writer import save_sample, yolo_line
        root = os.path.join(self.dir, "root")
        res = {"status": "PASSED", "structure": {"per_photo": [{"photo_index": 0, "bbox_norm": [0.5, 0.4, 0.3, 0.2]}]}}
        with mock.patch.dict(os.environ, {"QC_DATASET_DIR": root}):
            out = save_sample(res, [self.photo], "pro", 9)
            self.assertEqual((out["saved"], out["sample_weight"]), (True, 2.0))
            base = os.path.join(root, "dataset", "train_pool", "positive")
            label = Path(base, "labels", os.listdir(os.path.join(base, "labels"))[0]).read_text(encoding="utf-8")
            self.assertEqual(label.strip(), "3 0.500000 0.400000 0.300000 0.200000")   # good_print = คลาส 3
            meta = json.loads(Path(base, "meta", os.listdir(os.path.join(base, "meta"))[0]).read_text(encoding="utf-8"))
            self.assertEqual((meta["shop_tier"], meta["sample_weight"]), ("pro", 2.0))
            out = save_sample({"status": "FAILED"}, [self.photo], "amateur", 9)
            self.assertEqual((out["split"], out["sample_weight"]), ("review_queue/negative", 1.0))
            self.assertFalse(os.path.exists(os.path.join(root, "dataset", "review_queue", "negative", "labels")))
            self.assertEqual(Path(root, "dataset", "classes.txt").read_text(encoding="utf-8").split(), ["spaghetti", "warping", "layer_shift", "good_print"])
        self.assertEqual(yolo_line("good_print", None), "3 0.500000 0.500000 1.000000 1.000000")
        with mock.patch.dict(os.environ, {"QC_DATASET_ENABLED": "0"}):
            self.assertFalse(save_sample(res, [self.photo], "pro", 9)["saved"])
        with mock.patch.dict(os.environ, {"QC_DATASET_DIR": self.photo}):   # ชี้ไปที่ไฟล์ = เขียนไม่ได้ → ไม่ล้ม
            self.assertFalse(save_sample(res, [self.photo], "pro", 9)["saved"])


if __name__ == "__main__":
    unittest.main()
