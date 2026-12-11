"""
@file ai-service/app/schemas.py
@description รูปแบบข้อมูลเข้า/ออกของบริการ AI (Pydantic) — ด่านกรองข้อมูลส่วนบุคคลชั้นที่ 2
@access Internal (main.py ใช้ตรวจ body ของทุกคำขอ)
@dependencies pydantic

[RULE] PII-sanitization boundary: ทุกโมเดลตั้ง extra='forbid'
       → ฟิลด์ที่ไม่ได้ประกาศไว้ (เช่น ชื่อลูกค้า เบอร์โทร ที่อยู่ ชื่อไฟล์) ถูกปฏิเสธ 422 ทันที ไม่หลุดไปถึง LLM
       ชั้นแรกอยู่ฝั่งเว็บ (server/ai.js shopStats, server/qc.js) ที่เลือกส่งแต่ตัวเลขและสเปกงาน
[RULE] ทุกคำขอต้องมี shop_id — ผลลัพธ์ผูกกับร้านเดียว บริการนี้ไม่มีสิทธิ์เข้าฐานข้อมูล จึงเห็นแค่ที่เว็บส่งมา
"""
from typing import Annotated, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

ShopId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")]
Short = Annotated[str, StringConstraints(max_length=80)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- สรุปรายเดือนของร้าน ----------
class MaterialSales(Strict):
    material: Short
    orders: int = 0
    baht: Optional[float] = 0
    pieces: Optional[int] = 0
    grams: Optional[int] = 0
    share_pct: int = 0


class Failure(Strict):
    reason: Annotated[str, StringConstraints(max_length=200)]
    times: int = 0
    grams: Optional[int] = 0


class LowStock(Strict):
    material: Short
    color: Short
    grams: float = 0
    alert: float = 0


class Printer(Strict):
    name: Short
    queue: int = 0
    loaded: Optional[Short] = None


class ShopStats(Strict):
    month: Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}$")]
    sales_total_thb: float = 0
    sales_by_material: List[MaterialSales] = Field(default_factory=list, max_length=50)
    orders_by_status: Dict[Short, int] = Field(default_factory=dict)
    failures: List[Failure] = Field(default_factory=list, max_length=50)
    low_stock: List[LowStock] = Field(default_factory=list, max_length=100)
    stock_count: int = 0
    printers: List[Printer] = Field(default_factory=list, max_length=50)


class SummaryRequest(Strict):
    shop_id: ShopId
    stats: ShopStats


class SummaryResponse(BaseModel):
    bullets: List[str]
    model: str


# ---------- ตรวจคุณภาพชิ้นงานจากรูป (QC) ----------
class QcImage(Strict):
    angle: Literal["front", "angle45", "base"]  # มุมตรง / มุมเฉียง 45° / มุมฐานพิมพ์ (ตรงกับ server/qc.js)
    mime: Literal["image/jpeg", "image/png", "image/webp"]
    data_b64: Annotated[str, StringConstraints(min_length=16, max_length=8 * 1024 * 1024)]


class QcRequest(Strict):
    shop_id: ShopId
    order_id: Annotated[str, StringConstraints(max_length=40)]
    shape: Short = ""
    material: Short = ""
    dims: Short = ""
    images: List[QcImage] = Field(min_length=1, max_length=3)


# ---------- สรุปบรีฟงานออกแบบ / สแกน 3 มิติ (server/design-match.js) ----------
class BriefImage(Strict):
    mime: Literal["image/jpeg", "image/png", "image/webp"]
    data_b64: Annotated[str, StringConstraints(min_length=16, max_length=4 * 1024 * 1024)]


class BriefRequest(Strict):
    shop_id: ShopId  # "PLATFORM" = บรีฟยังไม่ผูกกับร้านไหน
    category: Literal["AUTO", "3D_MODELING", "CAD_PARTS", "3D_SCANNING"]  # AUTO = ให้ AI เลือกประเภท
    prompt: Annotated[str, StringConstraints(min_length=1, max_length=2400)]
    dims: Annotated[str, StringConstraints(max_length=120)] = ""
    images: List[BriefImage] = Field(default_factory=list, max_length=3)


class BriefResponse(BaseModel):
    summary: str
    category: Optional[Literal["3D_MODELING", "CAD_PARTS", "3D_SCANNING"]] = None  # มีเฉพาะตอนส่ง AUTO มา
    materials: List[str]
    complexity: Literal["EASY", "MEDIUM", "HARD"]
    model: str


class QcResponse(BaseModel):
    status: Literal["PASSED", "FAILED"]
    confidence: int
    reason: str
    model: str
