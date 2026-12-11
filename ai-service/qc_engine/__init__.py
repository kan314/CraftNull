"""
@file ai-service/qc_engine/__init__.py
@description เครื่องตรวจ QC งานพิมพ์ 3D แบบรันในเครื่อง (ไม่ใช้ LLM): YOLO หาตำหนิ + เทียบโครงสร้างรูปถ่ายกับโมเดล 3D ต้นฉบับ
@access Internal (เรียกจาก app/routers/qc.py หรือ CLI: python -m qc_engine.pipeline)
@dependencies ดู requirements-qc.txt (torch, ultralytics, transformers, trimesh, rembg ...)

[RULE] ห้าม import โมดูลหนัก (torch/ultralytics/transformers) ที่ระดับ package นี้
       — บริการหลักต้องเปิดได้แม้เครื่องไม่ได้ลง requirements-qc.txt
"""

__all__ = ["config", "model_renderer", "defect_detector", "structure_comparator", "pipeline"]
