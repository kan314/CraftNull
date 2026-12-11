/**
 * @file src/components/ModelViewer.jsx
 * @description จอแสดงโมเดล 3 มิติแบบโปรแกรม Slicer
 * @access Public
 * @dependencies src/lib/viewer/scene.js, src/lib/viewer/plate.js, src/lib/viewer/text.js, src/lib/viewer/placement.js,
 *               src/components/viewer/ViewerToolbar.jsx, src/components/viewer/ViewerTextPanel.jsx
 *
 * ใช้ไลบรารี three.js วาดฉาก 3 มิติในหน้า /quote ให้เหมือนโปรแกรมเตรียมพิมพ์ (Bambu Studio / OrcaSlicer)
 * Workflow:
 *   1. สร้างฉาก: กล้อง + แสง + แผ่นฐานพิมพ์ลาย PEI (ขนาดตามเครื่องพิมพ์ของร้านที่เลือก)
 *   2. ได้ชิ้นงาน (หลายไฟล์ได้ใน 1 ฐาน) → วางตามตำแหน่ง/ขนาดที่ลูกค้าตั้ง → ทาสีตามเส้นพลาสติกที่เลือก + วาดเส้นชั้นพิมพ์ทุก 0.2 mm
 *      และระบายส่วน "ยื่นลอย" (overhang) ที่อาจต้องมีตัวค้ำ
 *   3. ปุ่มเครื่องมือ: วางราบ / หมุน 90° / สีส่วนยื่น / เพิ่มตัวอักษร (T) / โหมดเลื่อนมุมมอง (มือ) / มุมมอง Isometric
 *   4. เมาส์แบบ SolidWorks: คลิกซ้ายลาก = หมุนรอบชิ้นงาน / ปุ่มกลางลาก หรือ Shift/Ctrl + คลิกซ้ายลาก = เลื่อน (Pan)
 *      / ล้อเมาส์ = ซูมเข้าหาตำแหน่งเคอร์เซอร์ / กดค้างบนชิ้นงานแล้วลาก = ย้ายชิ้นงานบนฐาน
 *   5. เพิ่มตัวอักษร (สไตล์ Add Text ของ Bambu Studio): เลื่อนเมาส์บนผิวชิ้นงาน → Raycaster หาจุดและทิศของผิว (normal)
 *      → ตัวอักษร 3D แนบผิวตามเมาส์ คลิกเพื่อวาง / ลากตัวอักษรที่วางแล้วเพื่อย้าย / หมุนองศาได้
 *      ตัวนูน (Emboss) ยื่นออกจากผิว / แกะสลัก (Deboss) แสดงเป็นร่องสีเข้มเสมอผิว (ร้านตัดจริงตอนผ่าชิ้นงาน)
 *      ฟอนต์ที่มีในตัวรองรับตัวอักษรอังกฤษ ตัวเลข และสัญลักษณ์
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { initViewer } from '../lib/viewer/scene.js';
import { buildPlate } from '../lib/viewer/plate.js';
import { placeCoin } from '../lib/viewer/coin.js';
import { loadFont, TEXT_DEFAULT } from '../lib/viewer/text.js';
import { frameCamera, layFlat as layFlatPart, rotate90 as rotatePart, seat as seatPart } from '../lib/viewer/placement.js';
import ViewerToolbar from './viewer/ViewerToolbar.jsx';
import ViewerTextPanel from './viewer/ViewerTextPanel.jsx';

/* parts = [{ id, geometry, scale: {x,y,z}, x, z }]  (x, z = ตำแหน่งบนฐาน หน่วย mm จากกลางฐาน; ระบบ three: z บวก = ด้านหน้า)
   scale แยกแกนตามแกนเครื่องพิมพ์ (x กว้าง / y ลึก / z สูง) ใส่ไว้ที่ "scaler" ระหว่างกลุ่มกับ mesh จึงยืดตามแกนฐานเสมอแม้หมุนชิ้นงานแล้ว
   selected = id ที่เลือกอยู่ / onSelect(id) / onMove(id, x, z) เมื่อปล่อยเมาส์หลังลาก
   onMeasure(id, {x,y,z}) = ขนาดที่ 100% ตามแนววางปัจจุบัน (หลังวางราบ/หมุน) / fitKey เปลี่ยน = จัดกล้องพอดีชิ้นงานใหม่
   tool / setTool = แผงที่เปิดอยู่ ทีละแผง: 'scale' (แผงอยู่ในหน้า /quote) | 'text' | null / coinOn = เหรียญ 10 บาทเทียบขนาด */
export default function ModelViewer({ parts = [], selected, onSelect, onMove, onTexts, onMeasure, fitKey = 0, tool = null, setTool, coinOn = false, setCoinOn, palette = [], color, printer, fits, cyber, restoreTexts = null, restoreKey = null }) {
  const hostRef = useRef(null);
  const t = useRef(null);
  const cb = useRef({});
  cb.current = { onSelect, onMove, onTexts, onMeasure };
  const [overhang, setOverhang] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const textOn = tool === 'text';        // แผง Add Text เปิดอยู่ = โหมดวางตัวอักษร
  const [tOpts, setTOpts] = useState(TEXT_DEFAULT);   // ค่าในแผง (ใช้กับตัวอักษรที่จะวาง หรือที่เลือกอยู่)
  const [selText, setSelText] = useState(null);
  const [textTip, setTextTip] = useState('');


  // สร้างฉากครั้งเดียว (src/lib/viewer/scene.js) แล้วทำลายเมื่อออกจากหน้า
  useEffect(() => initViewer(hostRef.current, t, cb), []);

  /* วางชิ้นงานให้แตะฐานพอดี (หลังหมุน/ย่อขยาย) แล้วปรับเงาใต้ชิ้นตามรอยเท้า */
  /* กึ่งกลางชิ้นอยู่ที่ตำแหน่งของกลุ่ม (X, Y บนฐาน) และจุดต่ำสุดแตะฐานพอดี (Z = 0) ไม่ลอย ไม่จม
     แล้วรายงานขนาดที่ 100% ตามแนววางปัจจุบันกลับไปให้หน้า /quote ใช้คิดราคา */
  const seat = p => seatPart(p, cb.current.onMeasure);
  const frame = (iso = false) => frameCamera(t.current, iso);

  // ซิงก์รายการชิ้นงาน: เพิ่ม/ลบ mesh, ย่อขยาย, ตำแหน่ง
  useEffect(() => {
    const s = t.current; if (!s) return;
    const ids = new Set(parts.map(p => p.id));
    s.parts.forEach((p, id) => {
      if (ids.has(id)) return;
      s.scene.remove(p.group); p.mesh.children.forEach(c => c.geometry.dispose()); p.shadow.geometry.dispose(); s.parts.delete(id); s.dropTextsOf(id);
    });
    parts.forEach(part => {
      let p = s.parts.get(part.id);
      if (!p || p.geometry !== part.geometry) {
        if (p) { s.scene.remove(p.group); p.mesh.children.forEach(c => c.geometry.dispose()); s.dropTextsOf(part.id); }
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(part.geometry, s.meshMat); mesh.userData.id = part.id;
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(part.geometry, 28), s.edgeMat));
        const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), s.shadowMat);
        shadow.rotation.x = -Math.PI / 2; shadow.position.y = .06; shadow.renderOrder = 1;
        const scaler = new THREE.Group(); scaler.add(mesh);
        group.add(scaler, shadow); s.scene.add(group);
        p = { id: part.id, group, scaler, mesh, shadow, geometry: part.geometry, scaleKey: '' };
        s.parts.set(part.id, p);
      }
      p.group.position.set(part.x, 0, part.z);
      p.group.updateMatrixWorld(true);
      const sc = part.scale || { x: 1, y: 1, z: 1 }, key = `${sc.x},${sc.y},${sc.z}`;
      if (p.scaleKey !== key) { p.scaler.scale.set(sc.x, sc.z, sc.y); p.scaleKey = key; }   // three: y = ความสูง
      seat(p);
    });
    if (parts.length && !s.framed) { frame(); s.framed = true; }
    if (!parts.length) s.framed = false;
  }, [parts]); // eslint-disable-line react-hooks/exhaustive-deps
  // ตัวอักษรที่บันทึกไว้ในตะกร้า: รอชิ้นงานครบก่อน แล้ววางกลับทีละอัน (ครั้งเดียวต่อ restoreKey)
  const restored = useRef(null);
  useEffect(() => {
    const s = t.current;
    if (!s || !restoreTexts?.length || restored.current === restoreKey || !restoreTexts.every(x => s.parts.has(x.part))) return;
    restored.current = restoreKey;
    (async () => {
      for (const x of restoreTexts) {
        const font = await loadFont(x.font || 'sans').catch(() => null);
        if (font && t.current === s) s.restoreText(x, font);
      }
      if (t.current === s) s.report();
    })();
  }, [parts, restoreTexts, restoreKey]);
  // เพิ่มไฟล์ / สลับหน่วย / ปรับพอดีฐาน → จัดกล้องให้เห็นชิ้นงานพอดีตาอีกครั้ง
  useEffect(() => { if (fitKey && t.current?.parts.size) frame(); }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const s = t.current; if (!s) return; s.shift = tool ? 150 : coinOn ? 70 : 0; s.reshift(); }, [tool, coinOn]);
  // เหรียญเทียบขนาด: วางใหม่เมื่อชิ้นงานย้าย/ย่อขยาย หรือเปลี่ยนฐาน
  useEffect(() => (coinOn && t.current?.printer ? placeCoin(t.current) : undefined), [coinOn, parts, printer]);

  useEffect(() => { if (t.current) t.current.selected = selected ?? null; }, [selected]);
  useEffect(() => { t.current?.meshMat.color.set(color || '#F4F4F1'); }, [color]);
  useEffect(() => { if (t.current) t.current.uniforms.uOver.value = overhang ? 1 : 0; }, [overhang]);

  // โหมดเลื่อนมุมมอง (ปุ่มรูปมือ สำหรับทัชแพด): คลิกซ้าย/นิ้วเดียว = Pan
  useEffect(() => {
    const s = t.current; if (!s) return;
    s.st.panMode = panMode;
    s.controls.mouseButtons.LEFT = panMode ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    s.controls.touches.ONE = panMode ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  }, [panMode]);

  // แผง Add Text: โหลดฟอนต์ แล้วส่งค่าในแผงให้ตัวอย่าง/ตัวอักษรที่เลือก
  useEffect(() => {
    const s = t.current; if (!s) return;
    s.st.textMode = textOn;
    if (!textOn) { s.ghost.visible = false; setSelText(null); }
    s.onSelectText = (id, opts) => { setSelText(id); if (opts) setTOpts(opts); };
  }, [textOn]);
  useEffect(() => {
    const s = t.current; if (!s || !textOn) return;
    let alive = true;
    loadFont(tOpts.font).then(font => {
      if (!alive || !t.current) return;
      // ตัดตัวอักษรที่ฟอนต์ไม่มี (เช่น ภาษาไทย) ออก แล้วบอกผู้ใช้
      const okText = [...tOpts.text].filter(ch => ch === ' ' || font.data.glyphs[ch]).join('');
      setTextTip(okText !== tOpts.text ? 'ฟอนต์นี้รองรับเฉพาะ A–Z ตัวเลข และสัญลักษณ์ ตัดตัวอักษรที่ไม่รองรับออกแล้ว' : '');
      const opts = { ...tOpts, text: okText.slice(0, 40), size: Math.min(60, Math.max(1, +tOpts.size || 1)), depth: Math.min(10, Math.max(.2, +tOpts.depth || .2)) };
      s.st.font = font; s.st.opts = opts; s.st.ghostKey = '';
      if (selText) s.updateText(selText, opts, font);
    }).catch(() => setTextTip('โหลดฟอนต์ไม่สำเร็จ'));
    return () => { alive = false; };
  }, [tOpts, textOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const setT = patch => setTOpts(o => ({ ...o, ...patch }));
  const textColors = [...new Set(['#FFFFFF', '#111827', '#1D4ED8', '#DC2626', '#F59E0B', ...palette])].slice(0, 9);

  // plate, cage and gizmo follow the selected shop's printer and the theme
  useEffect(() => {
    const s = t.current; if (!s) return;
    buildPlate(s, printer, fits, cyber);
    const { x, y, z } = printer;
    // จัดกล้องใหม่เฉพาะเมื่อขนาดฐานเปลี่ยน (เปลี่ยนร้านที่ฐานเท่าเดิม = มุมมองที่ผู้ใช้หมุนไว้ไม่หาย)
    const key = `${x}x${y}x${z}`;
    if (s.plateKey !== key) { s.plateKey = key; frame(); }
  }, [printer, fits, cyber]); // eslint-disable-line react-hooks/exhaustive-deps

  /* toolbar actions: ทำกับชิ้นที่เลือก (ไม่ได้เลือก = ชิ้นแรก) */
  const target = () => { const s = t.current; return s && (s.parts.get(s.selected) || s.parts.values().next().value); };
  const layFlat = () => { const p = target(); if (!p) return; layFlatPart(p); seat(p); };
  const rotate90 = () => { const p = target(); if (!p) return; rotatePart(p); seat(p); };

  return (
    <>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {parts.length > 0 && <ViewerToolbar layFlat={layFlat} rotate90={rotate90} overhang={overhang} setOverhang={setOverhang} tool={tool} setTool={setTool} coinOn={coinOn} setCoinOn={setCoinOn}
        panMode={panMode} setPanMode={setPanMode} frame={frame} />}
      {textOn && parts.length > 0 && <ViewerTextPanel selText={selText} setSelText={setSelText} tOpts={tOpts} setT={setT} textTip={textTip}
        textColors={textColors} setTextOn={() => setTool(null)} onRemove={id => t.current?.removeText(id)} />}
      {(overhang || coinOn) && parts.length > 0 && <div className="v-legends">
        {coinOn && <div className="v-legend"><i className="is-coin" />เหรียญ 10 บาท กว้าง 26 mm</div>}
        {overhang && <div className="v-legend"><i />พื้นที่ยื่นเกิน 45° ต้องใช้ซัพพอร์ต</div>}
      </div>}
    </>
  );
}
