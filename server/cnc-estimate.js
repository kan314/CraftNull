/**
 * @file server/cnc-estimate.js
 * @description สูตรคิดราคา CNC แบบแผ่น (2D) + ตัวอ่านไฟล์ DXF หาขนาดกรอบและความยาวเส้นตัด
 * @access Internal (server/cnc.js)
 * @dependencies server/http.js
 *
 * [RULE] ราคา = พื้นที่แผ่น × ราคาแผ่น + (ความยาวตัด × จำนวนรอบกัด ÷ ความเร็วตัด) × ค่าเครื่องต่อชั่วโมง
 */
import { HttpError } from './http.js';

const UNIT_MM = { 0: 1, 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };   // $INSUNITS ใน DXF (0 = ไม่ระบุ ถือเป็น mm)
const CURVES = ['SPLINE', 'ELLIPSE', 'POLYLINE', 'INSERT', 'HATCH', 'REGION'];   // ยังวัดไม่ได้ → ต้องบอก ไม่ใช่คิดราคาขาด
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const rad = deg => deg * Math.PI / 180;

/* จุดบนส่วนโค้ง (ใช้หากรอบ) */
const arcPts = (cx, cy, r, from, sweep) => Array.from({ length: 65 }, (_, i) => { const a = from + sweep * i / 64; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

/* เส้นระหว่าง 2 จุดของ LWPOLYLINE · bulge = tan(มุมโค้ง / 4), 0 = เส้นตรง */
function segment([x1, y1, b], [x2, y2]) {
  const d = Math.hypot(x2 - x1, y2 - y1);
  if (!b || !d) return { len: d, pts: [[x1, y1], [x2, y2]] };
  const sweep = 4 * Math.atan(b), k = (1 - b * b) / (4 * b), r = d * (1 + b * b) / (4 * Math.abs(b));
  const cx = (x1 + x2) / 2 - (y2 - y1) * k, cy = (y1 + y2) / 2 + (x2 - x1) * k;
  return { len: r * Math.abs(sweep), pts: arcPts(cx, cy, r, Math.atan2(y1 - cy, x1 - cx), sweep) };
}

/** [PROCESS] อ่าน DXF แบบข้อความ → เก็บเฉพาะเส้นใน ENTITIES → { width, height, cut } หน่วย mm */
export function measureDxf(src) {
  const lines = String(src).split(/\r\n|\r|\n/), pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]), lines[i + 1].trim()]);
  const u = pairs.findIndex(([c, v]) => c === 9 && v === '$INSUNITS');
  const scale = u < 0 ? 1 : UNIT_MM[Number(pairs[u + 1]?.[1])];
  if (!scale) throw new HttpError(422, 'หน่วยในไฟล์ DXF ไม่รองรับ ใช้ mm, cm, m, นิ้ว หรือฟุต');
  const start = pairs.findIndex(([c, v]) => c === 2 && v === 'ENTITIES');
  if (start < 0) throw new HttpError(422, 'อ่านไฟล์ DXF ไม่ได้ บันทึกเป็น DXF แบบ ASCII แล้วลองใหม่');
  const ents = [];
  for (const [c, v] of pairs.slice(start + 1)) {
    if (c === 0) { if (v === 'ENDSEC') break; ents.push({ type: v, codes: [] }); } else ents.at(-1)?.codes.push([c, v]);
  }
  const bad = [...new Set(ents.map(e => e.type).filter(t => CURVES.includes(t)))];
  if (bad.length) throw new HttpError(422, `ไฟล์มีเส้นชนิด ${bad.join(', ')} ที่ยังวัดไม่ได้ แปลงเป็น LWPOLYLINE ก่อน`);
  let cut = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = ({ len, pts }) => { cut += len; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } };
  for (const { type, codes } of ents) {
    const n = k => Number(codes.find(([c]) => c === k)?.[1] ?? 0);
    if (type === 'LINE') add(segment([n(10), n(20), 0], [n(11), n(21)]));
    else if (type === 'CIRCLE') add({ len: 2 * Math.PI * n(40), pts: arcPts(n(10), n(20), n(40), 0, 2 * Math.PI) });
    else if (type === 'ARC') { const s = ((n(51) - n(50)) % 360 + 360) % 360 || 360; add({ len: n(40) * rad(s), pts: arcPts(n(10), n(20), n(40), rad(n(50)), rad(s)) }); }
    else if (type === 'LWPOLYLINE') {
      const v = [];
      for (const [c, x] of codes) { if (c === 10) v.push([Number(x), 0, 0]); else if (v.length && c === 20) v.at(-1)[1] = Number(x); else if (v.length && c === 42) v.at(-1)[2] = Number(x); }
      for (let i = 0; i < v.length - 1; i++) add(segment(v[i], v[i + 1]));
      if (n(70) & 1 && v.length > 1) add(segment(v.at(-1), v[0]));
    }
  }
  if (!(cut > 0) || !Number.isFinite(cut + x0 + x1 + y0 + y1)) throw new HttpError(422, 'ไม่พบเส้นตัดในไฟล์ DXF');
  return { width: (x1 - x0) * scale, height: (y1 - y0) * scale, cut: cut * scale };
}

/** คิดราคาจากขนาด + วัสดุ + ระดับเครื่อง · ค่าเครื่องเป็นช่วง จึงคืนราคาต่ำสุด–สูงสุด */
export function estimateCnc({ width, height, cut, qty }, material, machine) {
  const area = width * height / 1e6;
  const passes = Math.ceil(material.thickness_mm / material.pass_depth_mm);
  const hours = cut * passes / material.feed_rate_mm_per_min / 60;
  const sheet = area * material.sheet_price_per_sqm_thb;
  const price = rate => round((sheet + hours * rate) * qty);
  return {
    sheet_area_sqm: round(area, 4), cut_length_mm: round(cut, 1), passes, machine_minutes: round(hours * 60 * qty, 1), quantity: qty,
    material_thb: round(sheet * qty), machining_min_thb: round(hours * machine.hourly_rate_min_thb * qty), machining_max_thb: round(hours * machine.hourly_rate_max_thb * qty),
    total_min_thb: price(machine.hourly_rate_min_thb), total_max_thb: price(machine.hourly_rate_max_thb),
  };
}
