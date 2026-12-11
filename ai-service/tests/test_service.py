"""
@file ai-service/tests/test_service.py
@description ทดสอบบริการ AI: กุญแจภายใน, การกรองฟิลด์ (PII), รุ่นสำรอง, กฎ QC — ไม่ยิง LLM จริง (ใช้ MockTransport)
@access Developer (รัน: cd ai-service && python -m unittest discover -s tests -v)
@dependencies fastapi.testclient, httpx, app/*
"""
import base64
import json
import os
import secrets
import unittest

import httpx
from fastapi.testclient import TestClient

from app import llm
from app.main import app

KEY = secrets.token_hex(16)  # กุญแจทดสอบสุ่มใหม่ทุกครั้ง
STATS = {
    "month": "2026-12", "sales_total_thb": 1200, "stock_count": 2,
    "sales_by_material": [{"material": "PLA", "orders": 3, "baht": 1200, "pieces": 4, "grams": 300, "share_pct": 100}],
    "orders_by_status": {"escrow_held": 1}, "failures": [{"reason": "warping", "times": 1, "grams": 20}],
    "low_stock": [{"material": "PETG", "color": "ดำ", "grams": 100, "alert": 200}],
    "printers": [{"name": "K1C", "queue": 2, "loaded": "PLA ขาว"}],
}
IMG = {"angle": "front", "mime": "image/png", "data_b64": base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 64).decode()}


class Llm:
    """ผู้ให้บริการ LLM ปลอม: ตอบตามรุ่นที่ขอ และจำ body ที่ได้รับ"""
    def __init__(self, answers):
        self.answers, self.calls = answers, []

    def __call__(self, request: httpx.Request):
        body = json.loads(request.content)
        self.calls.append({"model": body["model"], "auth": request.headers.get("authorization"), "body": body, "path": request.url.path})
        a = self.answers.get(body["model"])
        if a is None:
            return httpx.Response(500, json={"error": "down"})
        return httpx.Response(200, json={"choices": [{"message": {"content": a if isinstance(a, str) else json.dumps(a)}}]})


class ServiceTest(unittest.TestCase):
    def setUp(self):
        os.environ.update({
            "AI_INTERNAL_API_KEY": KEY, "LLM_BASE_URL": "https://llm.test/v1", "LLM_API_KEY": "sk-test-" + secrets.token_hex(4),
            "LLM_PRIMARY_MODEL": "primary-m", "LLM_FALLBACK_MODEL": "fallback-m",
        })
        for k in ("LLM_VISION_MODEL", "LLM_VISION_FALLBACK_MODEL"):
            os.environ.pop(k, None)
        self.c = TestClient(app)
        self.h = {"X-Internal-API-Key": KEY}

    def use(self, answers):
        fake = Llm(answers)
        llm.transport = httpx.MockTransport(fake)
        return fake

    def test_health_open_and_quiet(self):
        r = self.c.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"ok": True, "configured": True})

    def test_key_required(self):
        self.use({"primary-m": {"bullets": ["a"]}})
        body = {"shop_id": "PRO-BKK04", "stats": STATS}
        self.assertEqual(self.c.post("/v1/shop-summary", json=body).status_code, 401)
        self.assertEqual(self.c.post("/v1/shop-summary", json=body, headers={"X-Internal-API-Key": "wrong"}).status_code, 401)
        os.environ["AI_INTERNAL_API_KEY"] = ""
        self.assertEqual(self.c.post("/v1/shop-summary", json=body, headers=self.h).status_code, 503)

    def test_summary_primary(self):
        fake = self.use({"primary-m": {"bullets": ["ข้อ 1", "ข้อ 2", "", "x" * 900]}})
        r = self.c.post("/v1/shop-summary", json={"shop_id": "PRO-BKK04", "stats": STATS}, headers=self.h)
        self.assertEqual(r.status_code, 200, r.text)
        d = r.json()
        self.assertEqual(d["model"], "primary-m")
        self.assertEqual(d["bullets"][:2], ["ข้อ 1", "ข้อ 2"])
        self.assertEqual(len(d["bullets"][2]), 400)
        self.assertEqual(fake.calls[0]["path"], "/v1/chat/completions")
        self.assertTrue(fake.calls[0]["auth"].startswith("Bearer sk-test-"))
        self.assertEqual(fake.calls[0]["body"]["response_format"], {"type": "json_object"})

    def test_summary_fallback(self):
        fake = self.use({"fallback-m": "```json\n{\"bullets\": [\"สำรอง\"]}\n```"})
        r = self.c.post("/v1/shop-summary", json={"shop_id": "PRO-BKK04", "stats": STATS}, headers=self.h)
        self.assertEqual(r.json(), {"bullets": ["สำรอง"], "model": "fallback-m"})
        self.assertEqual([c["model"] for c in fake.calls], ["primary-m", "fallback-m"])

    def test_summary_all_down_502(self):
        self.use({})
        r = self.c.post("/v1/shop-summary", json={"shop_id": "PRO-BKK04", "stats": STATS}, headers=self.h)
        self.assertEqual(r.status_code, 502)

    def test_pii_fields_rejected_without_echo(self):
        fake = self.use({"primary-m": {"bullets": ["a"]}})
        bad = {"shop_id": "PRO-BKK04", "stats": {**STATS, "customer_phone": "0812345678"}}
        r = self.c.post("/v1/shop-summary", json=bad, headers=self.h)
        self.assertEqual(r.status_code, 422)
        self.assertNotIn("0812345678", r.text)
        self.assertIn("stats.customer_phone", r.json()["fields"])
        r = self.c.post("/v1/shop-summary", json={"stats": STATS}, headers=self.h)  # ไม่มี shop_id
        self.assertEqual(r.status_code, 422)
        r = self.c.post("/v1/qc", json={"shop_id": "X", "order_id": "ORD-1", "images": [IMG], "buyer_name": "สมชาย"}, headers=self.h)
        self.assertEqual(r.status_code, 422)
        self.assertNotIn("สมชาย", r.text)
        self.assertEqual(fake.calls, [])

    def test_qc_pass_and_vision_payload(self):
        fake = self.use({"primary-m": {"status": "passed", "confidence": 91.6, "reason": "ผิวเรียบ"}})
        r = self.c.post("/v1/qc", json={"shop_id": "PRO-BKK04", "order_id": "ORD-1", "shape": "cube", "material": "PLA", "dims": "20 × 20 × 20 mm", "images": [IMG]}, headers=self.h)
        self.assertEqual(r.json(), {"status": "PASSED", "confidence": 92, "reason": "ผิวเรียบ", "model": "primary-m"})
        parts = fake.calls[0]["body"]["messages"][1]["content"]
        self.assertTrue(parts[1]["image_url"]["url"].startswith("data:image/png;base64,"))
        self.assertNotIn("ORD-1", json.dumps(fake.calls[0]["body"], ensure_ascii=False))  # เลขออเดอร์ไม่ต้องไปถึง LLM

    def test_qc_low_confidence_fails(self):
        self.use({"primary-m": {"status": "PASSED", "confidence": 55, "reason": "น่าจะโอเค"}})
        d = self.c.post("/v1/qc", json={"shop_id": "PRO-BKK04", "order_id": "ORD-1", "images": [IMG]}, headers=self.h).json()
        self.assertEqual(d["status"], "FAILED")
        self.assertIn("55%", d["reason"])

    def test_qc_text_only_fallback_not_used(self):
        fake = self.use({"fallback-m": {"status": "PASSED", "confidence": 99, "reason": "x"}})
        r = self.c.post("/v1/qc", json={"shop_id": "PRO-BKK04", "order_id": "ORD-1", "images": [IMG]}, headers=self.h)
        self.assertEqual(r.status_code, 502)
        self.assertEqual([c["model"] for c in fake.calls], ["primary-m"])

    def test_qc_bad_answer_502(self):
        self.use({"primary-m": {"status": "MAYBE", "confidence": 80}})
        r = self.c.post("/v1/qc", json={"shop_id": "PRO-BKK04", "order_id": "ORD-1", "images": [IMG]}, headers=self.h)
        self.assertEqual(r.status_code, 502)

    def test_design_brief(self):
        fake = self.use({"primary-m": {"summary": " งานสแกนอะไหล่ แนะนำ PETG ", "materials": ["PETG", "ASA", "", "PLA", "ABS"], "complexity": "hard"}})
        body = {"shop_id": "PLATFORM", "category": "3D_SCANNING", "prompt": "ฝาครอบเครื่องซักผ้า", "images": [{"mime": IMG["mime"], "data_b64": IMG["data_b64"]}]}
        r = self.c.post("/v1/design-brief", json=body, headers=self.h)
        self.assertEqual(r.json(), {"summary": "งานสแกนอะไหล่ แนะนำ PETG", "materials": ["PETG", "ASA", "PLA"], "complexity": "HARD", "model": "primary-m"})
        self.assertEqual(len(fake.calls[0]["body"]["messages"][1]["content"]), 2)
        self.assertEqual(self.c.post("/v1/design-brief", json=body).status_code, 401)
        self.assertEqual(self.c.post("/v1/design-brief", json={**body, "guest_contact": "x"}, headers=self.h).status_code, 422)

    def test_design_brief_auto_category(self):
        body = {"shop_id": "PLATFORM", "category": "AUTO", "prompt": "ฝาครอบแตก"}
        fake = self.use({"primary-m": {"summary": "งานอะไหล่", "category": "cad_parts"}})
        self.assertEqual(self.c.post("/v1/design-brief", json=body, headers=self.h).json()["category"], "CAD_PARTS")
        self.assertIn("3D_SCANNING", fake.calls[0]["body"]["messages"][0]["content"])
        self.use({"primary-m": {"summary": "งานอะไหล่", "category": "HACK"}})
        self.assertNotIn("category", self.c.post("/v1/design-brief", json=body, headers=self.h).json())

    def test_design_brief_no_text_model_for_images(self):
        fake = self.use({"fallback-m": {"summary": "ok"}})
        body = {"shop_id": "PLATFORM", "category": "CAD_PARTS", "prompt": "บานพับ"}
        self.assertEqual(self.c.post("/v1/design-brief", json=body, headers=self.h).status_code, 200)
        r = self.c.post("/v1/design-brief", json={**body, "images": [{"mime": IMG["mime"], "data_b64": IMG["data_b64"]}]}, headers=self.h)
        self.assertEqual((r.status_code, [c["model"] for c in fake.calls]), (502, ["primary-m", "fallback-m", "primary-m"]))

    def test_body_limit(self):
        os.environ["AI_MAX_BODY_BYTES"] = "1000"
        try:
            r = self.c.post("/v1/qc", content=b"x" * 2000, headers={**self.h, "content-type": "application/json"})
            self.assertEqual(r.status_code, 413)
        finally:
            os.environ.pop("AI_MAX_BODY_BYTES")


if __name__ == "__main__":
    unittest.main()
