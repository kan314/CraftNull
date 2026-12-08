/**
 * @file src/lib/geometry.js
 * @description อ่านและวัดโมเดล 3 มิติ
 * @access Public
 * @dependencies src/lib/model-parse.js, API: /api/showcase
 *
 * Workflow ตอนลูกค้าอัปโหลดไฟล์:
 *   1. parseModelFile(file) อ่านไฟล์ .stl / .obj / .3mf → ได้ "รูปทรง" (ชุดสามเหลี่ยมเล็ก ๆ จำนวนมาก)
 *   2. analyze(รูปทรง) วางชิ้นงานลงกลางฐานพิมพ์ แล้ววัด
 *        - ขนาด กว้าง × ยาว × สูง (mm) → ใช้เช็กว่าใส่เครื่องพิมพ์ของร้านได้ไหม
 *        - ปริมาตร (cm³) และพื้นที่ผิว → ใช้คำนวณน้ำหนักพลาสติก แล้วไปคิดราคาใน pricing.js
 *   ปริมาตรคิดด้วยสูตร "ทรงสี่หน้า" จากจุดศูนย์กลางไปหาทุกสามเหลี่ยม แล้วรวมกัน
 *   (โมเดลต้องเป็นทรงปิดสนิท ไม่มีรูรั่ว ตัวเลขถึงจะถูก)
 * มีรูปทรงตัวอย่างด้วย: sampleVase() แจกันตัวอย่าง, itemGeometry() ทรงจำลองของผลงานในแกลเลอรี
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
// การอ่านไฟล์ + หน่วยวัดย้ายไป model-parse.js — ส่งต่อชื่อเดิมไว้ให้ไฟล์ที่ import จาก geometry.js ใช้ได้เหมือนเดิม
export { UNITS, SANE_MIN, SANE_MAX, guessUnit, inUnit, parseModelFile } from './model-parse.js';

/* Model geometry: file parsing, measurement (volume / area / size) and stand-in shapes for showcase pieces. */

/* Centre on the plate, sit on the bed, and measure. Volume uses signed tetrahedra, so the mesh should be closed.
   Returned dims are Z-up (printer axes); the geometry itself stays Y-up for three.js. */
export function analyze(geom) {
  geom.computeBoundingBox();
  const bb = geom.boundingBox, c = new THREE.Vector3(); bb.getCenter(c);
  geom.translate(-c.x, -bb.min.y, -c.z);
  geom.computeBoundingBox();
  const s = new THREE.Vector3(); geom.boundingBox.getSize(s);
  const pos = geom.attributes.position, idx = geom.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  let vol = 0, area = 0;
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); cc.fromBufferAttribute(pos, i2);
    vol += a.dot(ab.copy(b).cross(cc)) / 6;
    area += ab.subVectors(b, a).cross(ac.subVectors(cc, a)).length() / 2;
  }
  geom.computeVertexNormals();
  return { dims: { x: s.x, y: s.z, z: s.y }, volume: Math.abs(vol), area, tris: n / 3 };
}

/* ---------- sample + showcase stand-ins ---------- */
export function sampleVase() {
  const pts = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(new THREE.Vector2(26 + 11 * Math.sin(t * Math.PI * 1.15 + .2) - 7 * t, t * 120)); }
  pts.push(new THREE.Vector2(0, 120));
  let g = new THREE.LatheGeometry(pts, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), ang = y / 120 * Math.PI * .9, x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * Math.cos(ang) - z * Math.sin(ang), y, x * Math.sin(ang) + z * Math.cos(ang)); }
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  return mergeVertices(g, 1e-3);
}

function lathe(profile, segs) {
  const pts = [new THREE.Vector2(0, profile[0][1]), ...profile.map(([r, y]) => new THREE.Vector2(r, y)), new THREE.Vector2(0, profile[profile.length - 1][1])];
  const g = new THREE.LatheGeometry(pts, segs);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  return mergeVertices(g, 1e-3);
}
function extrude(shape, depth, flat) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
  if (flat) g.rotateX(-Math.PI / 2);
  return g;
}

/* approximate 3D model of a showcase piece, shaped like its gallery art */
export function itemGeometry(it) {
  const k = it.ratio || 1;
  switch (it.shape) {
    case 'vase': { const H = 110 * k, P = []; for (let i = 0; i <= 30; i++) { const t = i / 30; P.push([20 + 16 * Math.sin(Math.PI * (t * .95 + .05)) * (1 - t * .55) - (t > .85 ? (t - .85) * 40 : 0), t * H]); } return lathe(P, 48); }
    case 'lamp': { const H = 100 * k; return lathe([[34, 0], [46, H * .45], [36, H]], 6); }
    case 'planter': { const H = 75 * k; return lathe([[30, 0], [40, H]], 7); }
    case 'figure': {
      const H = 70 * k, P = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40, y = t * H; let r;
        if (t < .62) r = 22 * Math.sqrt(1 - Math.pow(t / .62, 2) * .55);
        else if (t < .66) r = 9;
        else { const u = (t - .66) / .34; r = 15 * Math.sqrt(Math.max(0, 1 - Math.pow(u * 2 - 1, 2))); }
        P.push([Math.max(r, .01), y]);
      }
      return lathe(P, 40);
    }
    case 'gear': {
      const R = 34 * k, n = 14, s = new THREE.Shape();
      for (let i = 0; i < n * 4; i++) { const a = i / (n * 4) * Math.PI * 2, r = (i % 4 < 2) ? R : R - 7; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); }
      s.closePath(); const h = new THREE.Path(); h.absarc(0, 0, R * .28, 0, Math.PI * 2, true); s.holes.push(h);
      return extrude(s, 10, true);
    }
    case 'bracket': {
      const L = 70 * k, T = 8, s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(L, 0); s.lineTo(L, T); s.lineTo(T, T); s.lineTo(T, L * .9); s.lineTo(0, L * .9); s.closePath();
      [[L * .75, T / 2], [T / 2, L * .7]].forEach(([x, y]) => { const h = new THREE.Path(); h.absarc(x, y, 2.6, 0, Math.PI * 2, true); s.holes.push(h); });
      return extrude(s, 24);
    }
    case 'hook': {
      const H = 80 * k, w = 7, r = 14, s = new THREE.Shape();
      s.moveTo(-w / 2, H); s.lineTo(w / 2, H); s.lineTo(w / 2, r);
      s.absarc(w / 2 + r, r, r, Math.PI, Math.PI * 2, false);
      s.lineTo(w / 2 + 2 * r, r + 12); s.lineTo(w / 2 + 2 * r + w, r + 12);
      s.absarc(w / 2 + r, r, r + w, 0, Math.PI, true);
      s.closePath();
      return extrude(s, 14);
    }
    case 'box': default: {
      const W = 70 * k, D = 55, H = 50 * k, rad = 6, s = new THREE.Shape();
      s.moveTo(-W / 2 + rad, -D / 2); s.lineTo(W / 2 - rad, -D / 2); s.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + rad); s.lineTo(W / 2, D / 2 - rad); s.quadraticCurveTo(W / 2, D / 2, W / 2 - rad, D / 2);
      s.lineTo(-W / 2 + rad, D / 2); s.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - rad); s.lineTo(-W / 2, -D / 2 + rad); s.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + rad, -D / 2);
      return extrude(s, H, true);
    }
  }
}

/* ---------- เมชแสดงผล CNM1 (ส่งให้คนดูผลงาน แทนไฟล์ต้นฉบับ) ----------
   'CNM1' | u32 จำนวนจุด | u32 จำนวนดัชนี | f32×3 จุดต่ำสุด | f32×3 ขนาด | u16×3 ต่อจุด (ปัดเป็นตาราง 65,535 ช่อง) | u32 ดัชนี
   ปัดพิกัดแล้ว ไม่มีชื่อไฟล์ หน่วย สี หรือข้อมูล CAD — พอสำหรับหมุนดูและคิดราคา แต่ไม่ใช่ไฟล์งานต้นฉบับ */
export function encodeMesh(geom) {
  const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', geom.attributes.position.clone());
  if (geom.index) g0.setIndex(geom.index.clone());
  const g = mergeVertices(g0.index ? g0.toNonIndexed() : g0, 1e-4);
  g.computeBoundingBox();
  const min = g.boundingBox.min, size = new THREE.Vector3(); g.boundingBox.getSize(size);
  const pos = g.attributes.position, nv = pos.count, idx = g.index.array, ni = idx.length;
  const posBytes = nv * 6, pad = (4 - (posBytes % 4)) % 4;
  const buf = new ArrayBuffer(36 + posBytes + pad + ni * 4), dv = new DataView(buf);
  [67, 78, 77, 49].forEach((c, i) => dv.setUint8(i, c));
  dv.setUint32(4, nv, true); dv.setUint32(8, ni, true);
  [min.x, min.y, min.z, size.x, size.y, size.z].forEach((v, i) => dv.setFloat32(12 + i * 4, v, true));
  const q = new Uint16Array(buf, 36, nv * 3), s = [size.x || 1, size.y || 1, size.z || 1], m = [min.x, min.y, min.z];
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) q[i * 3 + k] = Math.round((pos.array[i * 3 + k] - m[k]) / s[k] * 65535);
  new Uint32Array(buf, 36 + posBytes + pad, ni).set(idx);
  return buf;
}
export function decodeMesh(buf) {
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'CNM1') throw new Error('mesh');
  const nv = dv.getUint32(4, true), ni = dv.getUint32(8, true), f = i => dv.getFloat32(12 + i * 4, true);
  const m = [f(0), f(1), f(2)], s = [f(3), f(4), f(5)], posBytes = nv * 6, pad = (4 - (posBytes % 4)) % 4;
  const q = new Uint16Array(buf, 36, nv * 3), pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) pos[i] = m[i % 3] + q[i] / 65535 * s[i % 3];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(36 + posBytes + pad)), 1));
  return g;
}
/* โหลดเมชของผลงานจากเซิร์ฟเวอร์ (GET /api/showcase/:id/mesh) */
const meshCache = new Map();
export function loadShowcaseMesh(id) {
  if (!meshCache.has(id)) meshCache.set(id, fetch(`/api/showcase/${id}/mesh`, { credentials: 'same-origin' })
    .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .catch(e => { meshCache.delete(id); throw e; }));
  return meshCache.get(id).then(decodeMesh);   // ถอดใหม่ทุกครั้ง (แต่ละหน้าได้รูปทรงของตัวเอง ไม่ชนกัน)
}

// เครื่องมือวิเคราะห์และแปลงโมเดล 3 มิติเพื่อดูขนาด ปริมาตร พื้นผิว และสร้างข้อมูลตัวอย่าง
