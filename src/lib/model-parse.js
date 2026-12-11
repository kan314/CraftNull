/**
 * @file src/lib/model-parse.js
 * @description อ่านไฟล์ 3 มิติที่ลูกค้า/ร้านอัปโหลด (STL, OBJ, 3MF รวมไฟล์โปรเจกต์ของ Slicer, STEP) ในเบราว์เซอร์ และจัดการหน่วยวัดของไฟล์ (mm/cm/in ฯลฯ)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */
import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { unzipSync } from 'three/addons/libs/fflate.module.js';

/* Fallback 3MF reader for slicer project files (Bambu Studio / Orca / Prusa)
   whose objects live in separate .model parts linked by p:path components. */
function parse3MFRaw(buf) {
  const files = unzipSync(new Uint8Array(buf)), dec = new TextDecoder(), docs = {};
  const norm = p => p.replace(/^\//, '');
  for (const [p, data] of Object.entries(files)) if (/\.model$/i.test(p)) docs[norm(p)] = new DOMParser().parseFromString(dec.decode(data), 'application/xml');
  const root = Object.keys(docs).find(p => /^3D\/3dmodel\.model$/i.test(p)) || Object.keys(docs)[0];
  if (!root) throw new Error('no model');
  const tag = (el, n) => Array.from(el.getElementsByTagNameNS('*', n));
  const attr = (el, n) => el.getAttribute(n) ?? Array.from(el.attributes).find(a => a.localName === n)?.value;
  const mtx = s => {
    const m = new THREE.Matrix4(); if (!s) return m;
    const v = s.trim().split(/\s+/).map(Number);
    m.set(v[0], v[3], v[6], v[9], v[1], v[4], v[7], v[10], v[2], v[5], v[8], v[11], 0, 0, 0, 1); return m;
  };
  const group = new THREE.Group();
  const place = (path, id, M, depth = 0) => {
    const doc = docs[path]; if (!doc || depth > 8) return;
    const o = tag(doc, 'object').find(x => x.getAttribute('id') === String(id)); if (!o) return;
    const mesh = tag(o, 'mesh')[0];
    if (mesh) {
      const vs = tag(mesh, 'vertex').map(v => [+v.getAttribute('x'), +v.getAttribute('y'), +v.getAttribute('z')]);
      const tris = tag(mesh, 'triangle'), pos = new Float32Array(tris.length * 9);
      tris.forEach((t, i) => ['v1', 'v2', 'v3'].forEach((k, j) => pos.set(vs[+t.getAttribute(k)], i * 9 + j * 3)));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.Mesh(g); m.applyMatrix4(M); group.add(m);
    }
    tag(o, 'component').forEach(c => place(norm(attr(c, 'path') || path), c.getAttribute('objectid'), M.clone().multiply(mtx(c.getAttribute('transform'))), depth + 1));
  };
  tag(docs[root], 'item').forEach(it => place(norm(attr(it, 'path') || root), it.getAttribute('objectid'), mtx(it.getAttribute('transform'))));
  return group;
}

/* STEP (.step/.stp): แปลง B-rep เป็นสามเหลี่ยมด้วย OpenCascade (occt-import-js, WebAssembly ~7 MB โหลดเฉพาะตอนใช้) */
async function parseStep(buf) {
  const [{ default: occtimportjs }, { default: wasmUrl }] = await Promise.all([
    import('occt-import-js'), import('occt-import-js/dist/occt-import-js.wasm?url')]);
  const occt = await occtimportjs({ locateFile: () => wasmUrl });
  const r = occt.ReadStepFile(new Uint8Array(buf), null);
  if (!r?.success || !r.meshes?.length) throw new Error('step');
  const parts = r.meshes.map(m => {
    const p = m.attributes.position.array, ix = m.index?.array;
    if (!ix) return Float32Array.from(p);
    const out = new Float32Array(ix.length * 3);
    for (let i = 0; i < ix.length; i++) { out[i * 3] = p[ix[i] * 3]; out[i * 3 + 1] = p[ix[i] * 3 + 1]; out[i * 3 + 2] = p[ix[i] * 3 + 2]; }
    return out;
  });
  const arr = new Float32Array(parts.reduce((n, a) => n + a.length, 0));
  let off = 0; parts.forEach(a => { arr.set(a, off); off += a.length; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  g.rotateX(-Math.PI / 2);   // STEP เป็นแกน Z ขึ้น เหมือน STL
  return g;
}

/* ---------- หน่วยวัดของไฟล์ ----------
   ตัวเลขในไฟล์ 3 มิติไม่มีหน่วยในตัว: STL / OBJ ไม่บอกหน่วยเลย (ปกติเป็น mm), 3MF บอกใน <model unit="...">
   เราเก็บรูปทรงเป็น "ตัวเลขตามไฟล์" แล้วคูณ UNITS[หน่วย] ตอนใช้ จึงสลับหน่วยทีหลังได้โดยไม่ต้องอ่านไฟล์ใหม่ */
export const UNITS = {
  mm: { k: 1, label: 'มิลลิเมตร' }, cm: { k: 10, label: 'เซนติเมตร' }, m: { k: 1000, label: 'เมตร' },
  in: { k: 25.4, label: 'นิ้ว (Inch)' }, ft: { k: 304.8, label: 'ฟุต' }, um: { k: 0.001, label: 'ไมครอน' },
};
const UNIT_3MF = { micron: 'um', millimeter: 'mm', centimeter: 'cm', inch: 'in', foot: 'ft', meter: 'm' };
function read3MFUnit(buf) {
  try {
    const files = unzipSync(new Uint8Array(buf));
    const key = Object.keys(files).find(n => /^\/?3D\/3dmodel\.model$/i.test(n)) || Object.keys(files).find(n => /\.model$/i.test(n));
    const xml = key ? new TextDecoder().decode(files[key]) : '';
    const u = /<model\s[^>]*?\bunit\s*=\s*["']([a-z]+)["']/i.exec(xml)?.[1]?.toLowerCase();
    return UNIT_3MF[u] || 'mm';   // ไม่ระบุ = millimeter ตามมาตรฐาน 3MF
  } catch { return 'mm'; }
}
export const SANE_MIN = 2, SANE_MAX = 1000;   // ชิ้นงานที่ด้านยาวสุดอยู่นอกช่วงนี้ (mm) = น่าจะอ่านหน่วยผิด
/* เดาหน่วยเมื่อขนาดผิดปกติ: เล็กกว่า 2 mm → ลองเมตร / นิ้ว / เซนติเมตร, ใหญ่กว่า 1,000 mm → ลองไมครอน
   คืน null ถ้าขนาดปกติอยู่แล้ว หรือเดาไม่ได้ */
export function guessUnit(rawMax, unit) {
  const mm = rawMax * UNITS[unit].k;
  if (mm >= SANE_MIN && mm <= SANE_MAX) return null;
  const tries = mm < SANE_MIN ? ['m', 'in', 'cm'] : ['um'];
  return tries.find(u => u !== unit && rawMax * UNITS[u].k >= SANE_MIN && rawMax * UNITS[u].k <= SANE_MAX) || null;
}
/* รูปทรงตามหน่วยที่เลือก (สำเนาใหม่ ไม่แตะต้นฉบับ) */
export function inUnit(raw, unit) {
  const g = raw.clone(), k = UNITS[unit].k;
  if (k !== 1) g.scale(k, k, k);
  return g;
}

/* Parse an uploaded STL / OBJ / 3MF / STEP into one position-only BufferGeometry (Y-up). Throws on a broken file.
   ตัวเลขยังเป็นหน่วยตามไฟล์: geometry.userData.unit บอกหน่วย (3MF อ่านจากไฟล์, STEP แปลงเป็น mm แล้ว, STL/OBJ ถือว่า mm) */
export async function parseModelFile(file) {
  const g = await parseRaw(file);
  if (!g.userData.unit) g.userData.unit = 'mm';
  return g;
}
async function parseRaw(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const buf = await file.arrayBuffer();
  if (ext === 'stl') { const g = new STLLoader().parse(buf); g.rotateX(-Math.PI / 2); for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); return g; }
  if (ext === 'step' || ext === 'stp') return parseStep(buf);
  let obj;
  if (ext === 'obj') obj = new OBJLoader().parse(new TextDecoder().decode(buf));
  else if (ext === 'glb') {   // glTF binary (โมเดลหน้าแรกของแอดมิน) — โหลดตัวอ่านเฉพาะตอนใช้ หน่วยมาตรฐาน glTF = เมตร แกน Y ขึ้นอยู่แล้ว
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    obj = await new Promise((ok, no) => new GLTFLoader().parse(buf, '', g => ok(g.scene), no));
  }
  else {
    try { obj = new ThreeMFLoader().parse(buf); }
    catch (e) { console.warn('3MFLoader failed, using fallback', e); obj = parse3MFRaw(buf); }
  }
  const geoms = [];
  obj.updateMatrixWorld(true);
  obj.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    geoms.push(g);
  });
  if (!geoms.length) throw new Error('empty');
  const total = geoms.reduce((n, g) => n + g.attributes.position.count, 0), arr = new Float32Array(total * 3);
  let off = 0;
  geoms.forEach(g => { arr.set(g.attributes.position.array, off); off += g.attributes.position.array.length; });
  const geom = new THREE.BufferGeometry(); geom.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  if (ext === '3mf') { geom.rotateX(-Math.PI / 2); geom.userData.unit = read3MFUnit(buf); geom.userData.declared = true; }
  if (ext === 'glb') { geom.userData.unit = 'm'; geom.userData.declared = true; }
  return geom;
}
