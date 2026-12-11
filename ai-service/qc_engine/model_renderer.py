"""
@file ai-service/qc_engine/model_renderer.py
@description เรนเดอร์ภาพอ้างอิง 3 มุม (หน้า / ไอโซเมตริก / บน) จากไฟล์ .stl .3mf .obj — สีเทาด้านบนพื้นขาว
@access Internal (pipeline.py เรียก)
@dependencies trimesh, numpy, pillow / pyrender (ไม่บังคับ — ใช้ถ้าเปิด EGL/OSMesa ได้)

[RULE] ต้องรันได้แบบไม่มีจอ (headless) ทั้ง Windows และ Linux
       ลำดับ: pyrender (EGL → OSMesa) → ตัวเรนเดอร์ CPU ล้วน (numpy + PIL) ที่ "ไม่มีวันล้ม"
"""
import logging
import os
from pathlib import Path
from typing import List, Tuple

import numpy as np
from PIL import Image, ImageDraw

from . import config

log = logging.getLogger("qc_engine.renderer")

# (ชื่อมุม, มุมเงย elevation °, มุมกวาด azimuth °)
VIEWS: Tuple[Tuple[str, float, float], ...] = (
    ("front", 0.0, 0.0),
    ("isometric", 35.0, 45.0),
    ("top", 90.0, 0.0),
)
ALLOWED_MODEL_EXT = {".stl", ".3mf", ".obj"}
MAX_FACES_CPU = 200_000   # [RULE] โมเดลละเอียดเกิน → ลดรายละเอียดก่อนเรนเดอร์ CPU (กัน RAM/เวลาบาน)


def load_mesh(model_path: str):
    """[PROCESS] โหลดไฟล์ → รวมหลายชิ้น (3mf มักเป็น Scene) → ย้ายจุดกึ่งกลางไป 0 → ย่อให้ด้านยาวสุด = 1"""
    import trimesh

    ext = Path(model_path).suffix.lower()
    if ext not in ALLOWED_MODEL_EXT:
        raise ValueError(f"ไม่รองรับไฟล์ {ext}")
    loaded = trimesh.load(model_path, force=None)
    if isinstance(loaded, trimesh.Scene):
        meshes = [g for g in loaded.dump() if isinstance(g, trimesh.Trimesh) and len(g.faces)]
        if not meshes:
            raise ValueError("ไฟล์ 3D ไม่มีพื้นผิวให้เรนเดอร์")
        mesh = trimesh.util.concatenate(meshes)
    else:
        mesh = loaded
    if not isinstance(mesh, trimesh.Trimesh) or len(mesh.faces) == 0:
        raise ValueError("ไฟล์ 3D ไม่มีพื้นผิวให้เรนเดอร์")
    mesh = mesh.copy()
    mesh.apply_translation(-mesh.bounds.mean(axis=0))
    scale = float(np.max(mesh.extents)) or 1.0
    mesh.apply_scale(1.0 / scale)
    return mesh


def _rotation(elev_deg: float, azim_deg: float) -> np.ndarray:
    """เมทริกซ์หมุนโลก → กล้อง (Z ขึ้นบนแบบไฟล์ 3D พิมพ์ / กล้องมองไปทาง -Y)
    elev=0 azim=0 = มองด้านหน้า, elev=90 = มองลงจากด้านบน"""
    a, e = np.radians(azim_deg), np.radians(elev_deg)
    rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    # หมุนรอบแกน X ให้ "ด้านหน้า" (−Y) หันเข้ากล้อง แล้วเงยตาม elevation
    rx = np.array([[1, 0, 0], [0, np.cos(e), -np.sin(e)], [0, np.sin(e), np.cos(e)]])
    base = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])  # โลก (x, y, z) → กล้อง (x, ขึ้น, ลึก)
    return base @ rx @ rz


def _hex_rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def _render_cpu(mesh, elev: float, azim: float, size: int) -> Image.Image:
    """[PROCESS] ตัวเรนเดอร์สำรอง CPU ล้วน: ฉายแบบออร์โธ + เรียงหน้าไกล→ใกล้ (painter) + แสงแบบ Lambert
    ไม่ต้องใช้ OpenGL / จอ — ช้ากว่าแต่ไม่ล้ม"""
    if len(mesh.faces) > MAX_FACES_CPU:
        try:
            mesh = mesh.simplify_quadric_decimation(face_count=MAX_FACES_CPU)
        except Exception:  # ไม่มีไลบรารีลดรายละเอียด → สุ่มเก็บบางหน้าแทน (พอสำหรับเงาโครงร่าง)
            idx = np.random.default_rng(0).choice(len(mesh.faces), MAX_FACES_CPU, replace=False)
            mesh = mesh.submesh([idx], append=True)
    elif len(mesh.faces) < MAX_FACES_CPU // 4:
        # [PROCESS] หั่นสามเหลี่ยมใหญ่ (ชิ้นงาน CAD เหลี่ยม ๆ) ให้เล็กลง — การเรียงไกล→ใกล้จะได้ไม่ทับผิดชั้น
        try:
            import trimesh
            v, f = trimesh.remesh.subdivide_to_size(mesh.vertices, mesh.faces, max_edge=0.04, max_iter=8)
            if len(f) <= MAX_FACES_CPU:
                mesh = trimesh.Trimesh(v, f, process=False)
        except Exception:
            pass
    r = _rotation(elev, azim)
    v = mesh.vertices @ r.T                       # พิกัดกล้อง: x ขวา, y ขึ้น, z เข้าหากล้อง
    tri = v[mesh.faces]                           # (F, 3, 3)
    normals = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    lens = np.linalg.norm(normals, axis=1)
    keep = lens > 1e-12
    tri, normals = tri[keep], normals[keep] / lens[keep, None]
    light = np.array([0.3, 0.5, 0.8]); light /= np.linalg.norm(light)
    shade = 0.35 + 0.65 * np.abs(normals @ light)   # abs = ไม่สนทิศ normal (ไฟล์ STL หลายไฟล์ normal กลับด้าน)
    base = _hex_rgb(config.RENDER_COLOR)
    colors = np.clip(base[None, :] * shade[:, None], 0, 255).astype(np.uint8)

    margin = 0.08 * size
    span = max(float(np.ptp(v[:, 0])), float(np.ptp(v[:, 1])), 1e-6)
    k = (size - 2 * margin) / span
    cx, cy = (v[:, 0].max() + v[:, 0].min()) / 2, (v[:, 1].max() + v[:, 1].min()) / 2
    px = (tri[:, :, 0] - cx) * k + size / 2
    py = size / 2 - (tri[:, :, 1] - cy) * k

    img = Image.new("RGB", (size, size), "white")
    draw = ImageDraw.Draw(img)
    for i in np.argsort(tri[:, :, 2].mean(axis=1)):   # ไกลก่อน ใกล้ทับทีหลัง
        c = tuple(int(x) for x in colors[i])
        draw.polygon([(px[i, 0], py[i, 0]), (px[i, 1], py[i, 1]), (px[i, 2], py[i, 2])], fill=c, outline=c)
    return img


def _render_pyrender(mesh, size: int) -> List[Image.Image]:
    """เรนเดอร์ด้วย pyrender (เร็ว สวยกว่า) — ต้องมี EGL (Linux+GPU) หรือ OSMesa; ล้ม → ให้คนเรียกไปใช้ CPU"""
    import pyrender  # noqa: E402 — ต้อง import หลังตั้ง PYOPENGL_PLATFORM

    base = _hex_rgb(config.RENDER_COLOR) / 255.0
    material = pyrender.MetallicRoughnessMaterial(baseColorFactor=(*base, 1.0), metallicFactor=0.0, roughnessFactor=1.0)
    renderer = pyrender.OffscreenRenderer(size, size)
    try:
        images = []
        for _, elev, azim in VIEWS:
            scene = pyrender.Scene(bg_color=(1.0, 1.0, 1.0, 1.0), ambient_light=(0.35, 0.35, 0.35))
            pose = np.eye(4)
            pose[:3, :3] = _rotation(elev, azim)          # หมุนโมเดลแทนการย้ายกล้อง
            scene.add(pyrender.Mesh.from_trimesh(mesh, material=material, smooth=False), pose=pose)
            cam_pose = np.eye(4); cam_pose[2, 3] = 2.0
            scene.add(pyrender.OrthographicCamera(xmag=0.6, ymag=0.6), pose=cam_pose)
            scene.add(pyrender.DirectionalLight(color=np.ones(3), intensity=3.0), pose=cam_pose)
            color, _ = renderer.render(scene)
            images.append(Image.fromarray(color).convert("RGB"))
        return images
    finally:
        renderer.delete()


def _try_pyrender(mesh, size: int):
    if os.environ.get("QC_DISABLE_PYRENDER") == "1":
        return None
    original = os.environ.get("PYOPENGL_PLATFORM")
    for platform in ([original] if original else ["egl", "osmesa"]):
        os.environ["PYOPENGL_PLATFORM"] = platform
        try:
            return _render_pyrender(mesh, size)
        except Exception as e:  # ไม่มี pyrender / ไม่มี EGL / Windows → ลองตัวถัดไป
            log.info("pyrender (%s) ใช้ไม่ได้: %s", platform, type(e).__name__)
    if original is None:
        os.environ.pop("PYOPENGL_PLATFORM", None)
    return None


def render_reference_views(model_path: str, output_dir: str) -> List[Image.Image]:
    """[PROCESS] โหลดโมเดล → เรนเดอร์ 3 มุม → บันทึก PNG ลง output_dir (pipeline ลบทิ้งทีหลัง) → คืนรายการภาพ"""
    size = config.RENDER_SIZE
    mesh = load_mesh(model_path)
    images = _try_pyrender(mesh, size)
    renderer = "pyrender"
    if not images:
        images, renderer = [_render_cpu(mesh, e, a, size) for _, e, a in VIEWS], "cpu"
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    for (name, _, _), img in zip(VIEWS, images):
        img.save(out / f"ref_{name}.png")
    log.info("เรนเดอร์ภาพอ้างอิง %d มุม ด้วย %s", len(images), renderer)
    return images
