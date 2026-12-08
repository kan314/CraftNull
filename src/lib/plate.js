/**
 * @file src/lib/plate.js
 * @description เรขาคณิตของ "ฐานพิมพ์" ในหน้า /quote: ขนาดชิ้นหลังสเกล, จัดเรียงชิ้นงานบนฐาน,
 *              รวมหลายไฟล์เป็นงาน 1 ฐาน (ปริมาตร/พื้นที่ผิว/กรอบรวม) และตรวจชิ้นงานวางทับกัน
 * @access Public (โค้ดฝั่งเบราว์เซอร์ ไม่เรียก API)
 * @dependencies ไม่มี (ฟังก์ชันล้วน ไม่มี state)
 */

/** ใส่ได้สูงสุดกี่ไฟล์ต่อ 1 ฐาน */
export const MAX_PARTS = 20;

/** ระยะห่างระหว่างชิ้นเมื่อจัดเรียงอัตโนมัติ (mm) */
const GAP = 6;

/**
 * ขนาดจริงของชิ้นบนฐาน (mm) แกนเครื่องพิมพ์ x = กว้าง / y = ลึก / z = สูง
 * dims0 = ขนาดที่ 100% ตามแนววางปัจจุบัน (หมุนแล้ว ModelViewer รายงานกลับมา) × scale แยกรายแกน
 * @param {{dims0?: {x:number,y:number,z:number}, base: {dims: {x:number,y:number,z:number}}, scale: {x:number,y:number,z:number}}} p
 */
export const partDims = p => { const d = p.dims0 || p.base.dims; return { x: d.x * p.scale.x, y: d.y * p.scale.y, z: d.z * p.scale.z }; };

/** สเกลเท่ากันทุกแกนหรือไม่ */
export const isUniform = sc => Math.abs(sc.x - sc.y) < 1e-6 && Math.abs(sc.y - sc.z) < 1e-6;

/** ข้อความสเกล เช่น "150%" หรือ "X100% Y120% Z80%" */
export const scaleLabel = sc => isUniform(sc) ? `${+(sc.x * 100).toFixed(1)}%` : `X${+(sc.x * 100).toFixed(1)}% Y${+(sc.y * 100).toFixed(1)}% Z${+(sc.z * 100).toFixed(1)}%`;

/**
 * จำกัดตำแหน่งชิ้นให้อยู่บนฐาน
 * @param {number} v ตำแหน่งที่ลูกค้าพิมพ์ (mm จากกลางฐาน)
 * @param {number} room ขนาดฐาน − ขนาดชิ้น
 */
export const clampPos = (v, room) => { const h = Math.max(0, room / 2); return Math.max(-h, Math.min(h, Number.isFinite(v) ? v : 0)); };

/**
 * จัดเรียงชิ้นงานบนฐานเป็นแถว (ชิ้นลึกก่อน) แล้วเลื่อนทั้งกลุ่มให้อยู่กลางฐาน
 * @param {Array} list ชิ้นงานทั้งหมด
 * @param {{x:number}} plate ขนาดฐานของร้านที่เลือก
 * @returns {Array} ชิ้นงานชุดใหม่ที่มี x, z ใหม่
 */
export function arrange(list, plate) {
  const W = plate.x;
  const order = [...list].sort((a, b) => partDims(b).y - partDims(a).y);
  const pos = {}; let cx = 0, cz = 0, rowD = 0, maxX = 0;
  order.forEach(p => {
    const { x: w, y: d } = partDims(p);
    if (cx > 0 && cx + w > W) { cz += rowD + GAP; cx = 0; rowD = 0; }   // แถวเต็ม → ขึ้นแถวใหม่
    pos[p.id] = { x: cx + w / 2, z: cz + d / 2 };
    cx += w + GAP; rowD = Math.max(rowD, d); maxX = Math.max(maxX, cx - GAP);
  });
  const totalD = cz + rowD;
  return list.map(p => ({ ...p, x: Math.round((pos[p.id].x - maxX / 2) * 10) / 10, z: Math.round((pos[p.id].z - totalD / 2) * 10) / 10 }));
}

/**
 * รวมทุกชิ้นบนฐานเป็น "งาน 1 ฐาน" ไว้คิดราคา
 * [RULE] ปริมาตรคูณ sx·sy·sz เสมอ (ไม่ขึ้นกับการหมุน) / พื้นที่ผิวใช้ค่าเฉลี่ยของสเกลสองแกน (ประมาณการ)
 * @param {Array} parts
 * @returns {null | {volume:number, area:number, dims:{x:number,y:number,z:number}, name:string}}
 */
export function plateModel(parts) {
  if (!parts.length) return null;
  let volume = 0, area = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, h = 0;
  parts.forEach(p => {
    const sc = p.scale, d = partDims(p);
    volume += p.base.volume * sc.x * sc.y * sc.z; area += p.base.area * (sc.x * sc.y + sc.y * sc.z + sc.x * sc.z) / 3;
    x0 = Math.min(x0, p.x - d.x / 2); x1 = Math.max(x1, p.x + d.x / 2);
    z0 = Math.min(z0, p.z - d.y / 2); z1 = Math.max(z1, p.z + d.y / 2);
    h = Math.max(h, d.z);
  });
  return { volume, area, dims: { x: x1 - x0, y: z1 - z0, z: h }, name: parts.length === 1 ? parts[0].name : `${parts.length} ไฟล์ใน 1 ฐาน` };
}

/** มีชิ้นงานวางทับกันบนฐานไหม (ดูจากกรอบรอยเท้าของแต่ละชิ้น) */
export function hasOverlap(parts) {
  const box = p => { const d = partDims(p); return [p.x - d.x / 2, p.x + d.x / 2, p.z - d.y / 2, p.z + d.y / 2]; };
  return parts.some((p, i) => parts.slice(i + 1).some(o => {
    const [a0, a1, b0, b1] = box(p), [c0, c1, d0, d1] = box(o);
    return a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1;
  }));
}

/** "84.0 × 62.0 × 38.0 mm" */
export const fmtDims = d => `${d.x.toFixed(1)} × ${d.y.toFixed(1)} × ${d.z.toFixed(1)} mm`;
/** ตัวเลขดิบในไฟล์ 3 หลักสำคัญ (แถบเตือนหน่วยผิด) */
export const fmtRaw = d => [d.x, d.y, d.z].map(v => +v.toPrecision(3)).join(' × ');
