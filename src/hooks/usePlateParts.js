/**
 * @file src/hooks/usePlateParts.js
 * @description State ของชิ้นงานบนฐานพิมพ์ในหน้า /quote: เพิ่มไฟล์, เดาหน่วย, ย่อ/ขยาย, ย้าย, ลบ, จัดเรียง
 * @access Public (หน้า /quote ไม่ต้องล็อกอิน)
 * @dependencies src/lib/geometry.js (อ่านไฟล์ STL/3MF/OBJ/STEP + วัดขนาด), src/lib/plate.js, src/lib/files.js (ตรวจไฟล์)
 */
import { useState } from 'react';
import * as THREE from 'three';
import { analyze, guessUnit, inUnit, parseModelFile, SANE_MAX, SANE_MIN, UNITS } from '../lib/geometry.js';
import { checkModelFile } from '../lib/files.js';
import { arrange, MAX_PARTS } from '../lib/plate.js';

/**
 * ชิ้นงาน 1 ชิ้น: { id, name, raw (ตัวเลขตามไฟล์), unit, unitWarn, geometry (หน่วย mm), base: analyze(),
 *                  dims0, scale: {x,y,z}, x, z, file (ไฟล์ต้นฉบับ), cartRef (ไฟล์ที่ฝากไว้กับตะกร้า) }
 * @param {object} o
 * @param {React.MutableRefObject<{x:number,y:number,z?:number}>} o.plateRef ขนาดฐานของร้านที่เลือก
 * @param {(a: null | {text:string, info?:boolean}) => void} o.setAlert แถบแจ้งเตือนบนพรีวิว
 * @param {(msg:string) => void} o.toast
 */
export function usePlateParts({ plateRef, setAlert, toast }) {
  const [parts, setParts] = useState([]);
  const [sel, setSel] = useState(null);
  const [fitKey, setFitKey] = useState(0);          // เพิ่มเมื่ออยากให้กล้องจัดมุมพอดีชิ้นงานใหม่
  const [slicing, setSlicing] = useState(null);     // { name, p } แถบความคืบหน้า

  /**
   * เพิ่มชิ้นงานลงฐาน
   * [PROCESS] checkUnit = ไฟล์ที่ลูกค้าอัปโหลด → อ่านหน่วย + เช็กขนาดผิดปกติ (เล็กกว่า 2 mm / ใหญ่กว่า 1,000 mm) แล้วเดาหน่วยให้
   * [PROCESS] at = ตำแหน่ง/หน่วย/สเกลที่บันทึกไว้ในตะกร้า (กด "แก้ไขสเปก") → วางกลับที่เดิม ไม่จัดเรียงใหม่
   * @returns {string} id ของชิ้นใหม่
   */
  const addPart = (raw, name, checkUnit = false, file = null, at = null) => {
    const id = 'p' + Math.random().toString(36).slice(2, 8);
    if (at) {
      const unit = at.unit || raw.userData?.unit || 'mm', geometry = inUnit(raw, unit), base = analyze(geometry);
      setParts(list => [...list, { id, name, raw, unit, unitWarn: null, geometry, base, dims0: base.dims,
        scale: at.scale || { x: 1, y: 1, z: 1 }, x: at.x || 0, z: at.z || 0, file, cartRef: at.ref || null }]);
      setSel(id); setFitKey(k => k + 1);
      return id;
    }
    const fileUnit = raw.userData?.unit || 'mm';
    raw.computeBoundingBox();
    const rs = raw.boundingBox.getSize(new THREE.Vector3()), rawMax = Math.max(rs.x, rs.y, rs.z);
    const guess = checkUnit ? guessUnit(rawMax, fileUnit) : null, unit = guess || fileUnit;
    const mmMax = rawMax * UNITS[unit].k;
    const unitWarn = checkUnit && (guess || mmMax < SANE_MIN || mmMax > SANE_MAX)
      ? { fileUnit, auto: guess, raw: { x: rs.x, y: rs.z, z: rs.y } } : null;
    const geometry = inUnit(raw, unit), base = analyze(geometry);
    setParts(list => arrange([...list, { id, name, raw, unit, unitWarn, geometry, base, dims0: base.dims, scale: { x: 1, y: 1, z: 1 }, x: 0, z: 0, file }], plateRef.current));
    setSel(id); setFitKey(k => k + 1);
    return id;
  };

  /** ลูกค้าสลับหน่วยของไฟล์ (จากแถบแจ้งเตือน) → คำนวณรูปทรงใหม่ สเกลกลับเป็น 100% */
  const setUnit = (id, unit) => {
    setParts(list => arrange(list.map(p => {
      if (p.id !== id) return p;
      const geometry = inUnit(p.raw, unit), base = analyze(geometry);
      return { ...p, unit, geometry, base, dims0: base.dims, scale: { x: 1, y: 1, z: 1 }, unitWarn: p.unitWarn && { ...p.unitWarn, picked: true } };
    }), plateRef.current));
    setFitKey(k => k + 1);
  };

  /** [RULE] สเกลแต่ละแกนอยู่ระหว่าง 0.1% – 10,000% */
  const scalePart = (id, scale) => setParts(list => list.map(p => {
    if (p.id !== id) return p;
    const sc = { x: Math.min(100, Math.max(.001, scale.x)), y: Math.min(100, Math.max(.001, scale.y)), z: Math.min(100, Math.max(.001, scale.z)) };
    return { ...p, scale: sc };
  }));

  /** ตั้งสเกลแกน X เป็น kx แล้วแกนอื่นตามสัดส่วนเดิม (แถบเลื่อนในแผงขวา) */
  const scaleBy = (p, kx) => { const r = kx / p.scale.x; scalePart(p.id, { x: kx, y: p.scale.y * r, z: p.scale.z * r }); };

  /** ปรับพอดีฐานพิมพ์: ขยาย/ย่อแบบคงสัดส่วนให้ใหญ่ที่สุดที่ยังลงเครื่องของร้านได้ (เผื่อ 0.5%) แล้ววางกลางฐาน */
  const fitToPlate = id => {
    const pr = plateRef.current;
    setParts(list => list.map(p => {
      if (p.id !== id) return p;
      const d = p.dims0 || p.base.dims;
      const k = Math.floor(Math.min(pr.x / d.x, pr.y / d.y, (pr.z || pr.x) / d.z) * 0.995 * 1000) / 1000;
      return { ...p, scale: { x: k, y: k, z: k }, x: 0, z: 0 };
    }));
    setFitKey(k => k + 1);
  };

  /** ModelViewer รายงานขนาดหลังวางราบ/หมุน — [RULE] เปลี่ยนจริงเท่านั้นถึงอัปเดต (กันวนซ้ำไม่จบ) */
  const measured = (id, d) => setParts(list => {
    const p = list.find(x => x.id === id); if (!p) return list;
    const o = p.dims0 || p.base.dims;
    if (Math.abs(o.x - d.x) + Math.abs(o.y - d.y) + Math.abs(o.z - d.z) < .01) return list;
    return list.map(x => x.id === id ? { ...x, dims0: d } : x);
  });
  const patchPart = (id, patch) => setParts(list => list.map(p => p.id === id ? { ...p, ...patch } : p));
  const removePart = id => { setParts(list => list.filter(p => p.id !== id)); setSel(s => s === id ? null : s); };
  const arrangeAll = plate => setParts(list => arrange(list, plate));

  /** แถบ "กำลังผ่าชิ้นงาน" (แสดงระหว่างอ่านไฟล์) */
  const runSlicing = name => new Promise(res => {
    let p = 0;
    setSlicing({ name, p: 0 });
    const t = setInterval(() => {
      p += 9 + Math.random() * 10;
      setSlicing({ name, p: Math.min(100, p) });
      if (p >= 100) { clearInterval(t); setTimeout(() => { setSlicing(null); res(); }, 200); }
    }, 120);
  });

  /** อ่านไฟล์ 1 ไฟล์ → เพิ่มลงฐาน (เก็บไฟล์ต้นฉบับไว้ส่งให้ร้านตอนสั่งซื้อ) */
  async function loadFile(file) {
    const err = checkModelFile(file);
    if (err) { setAlert({ text: err }); return; }
    setAlert(null);
    const parsing = parseModelFile(file).then(g => ({ g }), e => ({ e }));
    await runSlicing(file.name);
    const { g, e } = await parsing;
    if (e) { console.error(e); setAlert({ text: 'ไฟล์โมเดลมีโครงสร้างไม่สมบูรณ์ (Non-manifold) กรุณาซ่อมแซมไฟล์ หรือกดคุยกับผู้ช่วย AI เพื่อขอคำแนะนำ' }); return; }
    addPart(g, file.name, true, file);
    toast(`เพิ่ม ${file.name} ลงฐานแล้ว`);
  }

  /** [RULE] ใส่ได้สูงสุด MAX_PARTS ไฟล์ต่อ 1 ฐาน — เกินแล้วตัดไฟล์ส่วนเกินทิ้ง */
  async function loadFiles(files) {
    const list = [...files];
    if (parts.length + list.length > MAX_PARTS) { setAlert({ text: `ใส่ได้สูงสุด ${MAX_PARTS} ไฟล์ต่อ 1 ฐาน` }); list.length = Math.max(0, MAX_PARTS - parts.length); }
    for (const f of list) await loadFile(f);
  }

  return { parts, sel, setSel, fitKey, slicing, addPart, setUnit, scalePart, scaleBy, fitToPlate, measured, patchPart, removePart, arrangeAll, loadFile, loadFiles };
}
