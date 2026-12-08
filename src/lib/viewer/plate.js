/**
 * @file src/lib/viewer/plate.js
 * @description ฐานพิมพ์ในจอ 3 มิติ: ลายแผ่น PEI (canvas), รูปทรงแผ่นฐานมีหูจับ, เงาใต้ชิ้นงาน และกรอบพื้นที่พิมพ์ + แกน XYZ ตามเครื่องของร้าน
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */
import * as THREE from 'three';

/* Slicer-style preview: the model on a dark textured PEI plate (Bambu Studio / OrcaSlicer look),
   a faint build-volume cage, an XYZ gizmo at the plate origin, layer lines and an overhang highlight.
   Scene units are millimetres; three's Y is the printer's Z (up). */
const PX = 8;          // texture pixels per mm
export const LAYER = 0.2;     // layer height drawn on the part, mm

export function plateTexture(w, d) {
  const c = document.createElement('canvas');
  c.width = Math.min(2048, Math.round(w * PX)); c.height = Math.min(2048, Math.round(d * PX));
  const k = c.width / w, g = c.getContext('2d');
  g.fillStyle = '#3A3D42'; g.fillRect(0, 0, c.width, c.height);
  // textured PEI: fine speckle
  for (let i = 0; i < c.width * c.height / 40; i++) {
    g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.08)';
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 1.5, 1.5);
  }
  // purge / calibration zone along the left edge
  const pz = 18 * k;
  g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, 0, pz, c.height);
  g.save(); g.beginPath(); g.rect(0, 0, pz, c.height); g.clip();
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2;
  for (let y = -pz; y < c.height + pz; y += 14) { g.beginPath(); g.moveTo(0, y); g.lineTo(pz, y + pz); g.stroke(); }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.setLineDash([10, 8]); g.strokeRect(1, 1, pz - 2, c.height - 2); g.setLineDash([]);
  g.save(); g.translate(pz / 2, c.height / 2); g.rotate(-Math.PI / 2);
  g.fillStyle = 'rgba(255,255,255,.4)'; g.font = `600 ${5 * k}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PURGE / CALIBRATION ZONE', 0, 0); g.restore();
  // grid: every 10 mm, heavier every 50 mm
  for (let mm = 0; mm <= Math.max(w, d); mm += 10) {
    const major = mm % 50 === 0;
    g.strokeStyle = major ? 'rgba(255,255,255,.32)' : 'rgba(255,255,255,.18)'; g.lineWidth = major ? 2.5 : 1.2;
    if (mm <= w) { g.beginPath(); g.moveTo(mm * k, 0); g.lineTo(mm * k, c.height); g.stroke(); }
    if (mm <= d) { g.beginPath(); g.moveTo(0, mm * k); g.lineTo(c.width, mm * k); g.stroke(); }
  }
  // printed marks near the front edge
  g.fillStyle = 'rgba(255,255,255,.42)'; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
  g.font = `600 ${6.5 * k}px Inter, sans-serif`; g.fillText('CraftNull Textured PEI Plate', c.width - 8 * k, c.height - 14 * k);
  g.font = `500 ${4.5 * k}px "JetBrains Mono", monospace`; g.fillText(`${w} × ${d} mm`, c.width - 8 * k, c.height - 7 * k);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* rounded plate outline with a grip tab front and back, extruded 1.5 mm */
export function plateGeometry(w, d) {
  const r = 6, tw = 40, th = 9, x0 = -w / 2, y0 = -d / 2, x1 = w / 2, y1 = d / 2, s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(-tw / 2, y0); s.quadraticCurveTo(-tw / 2 + 4, y0 - th, 0, y0 - th); s.quadraticCurveTo(tw / 2 - 4, y0 - th, tw / 2, y0);
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(tw / 2, y1); s.quadraticCurveTo(tw / 2 - 4, y1 + th, 0, y1 + th); s.quadraticCurveTo(-tw / 2 + 4, y1 + th, -tw / 2, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.5, bevelEnabled: true, bevelThickness: .3, bevelSize: .3, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(Math.PI / 2); // shape XY → plate XZ, extruded downward from y=0
  return g;
}

export function contactTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(.6, 'rgba(0,0,0,.18)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * วาดฐาน + กรอบพื้นที่พิมพ์ + แกน XYZ ใหม่ตามเครื่องพิมพ์ของร้านที่เลือก
 * [RULE] กรอบพื้นที่พิมพ์เป็นสีแดงเมื่อชิ้นงานใหญ่เกินเครื่องของร้านนี้ (fits = false) — ลูกค้าเห็นทันทีว่าทำไมสั่งไม่ได้
 * @param {object} s สถานะฉาก (t.current)
 * @param {{x:number,y:number,z:number}} printer ขนาดพื้นที่พิมพ์ (mm)
 */
export function buildPlate(s, printer, fits, cyber) {
  s.scene.background = cyber ? new THREE.Color('#07090C') : null;
  s.edgeMat.visible = cyber;
  s.plateGroup.traverse(o => { if (o !== s.plateGroup) { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); } });
  s.plateGroup.clear();
  const { x, y, z } = printer; s.printer = printer;

  const slab = new THREE.Mesh(plateGeometry(x, y), new THREE.MeshStandardMaterial({ color: cyber ? '#0E1015' : '#2E3136', roughness: .6, metalness: .35 }));
  slab.position.y = -.32; s.plateGroup.add(slab);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(x, y), new THREE.MeshStandardMaterial({ map: plateTexture(x, y), roughness: .85, metalness: .1 }));
  top.rotation.x = -Math.PI / 2; top.position.y = .02; s.plateGroup.add(top);

  const hx = x / 2, hz = y / 2, pts = [];
  [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].forEach(([a, b], i, arr) => {
    const [c, d] = arr[(i + 1) % 4];
    pts.push(a, 0, b, a, z, b, a, z, b, c, z, d);
  });
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const cage = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: fits ? (cyber ? 0x00f0ff : 0x94a3b8) : 0xef4444, transparent: true, opacity: fits ? (cyber ? .35 : .2) : .7 }));
  s.plateGroup.add(cage);

  const o = new THREE.Vector3(-hx, .3, hz), L = Math.min(40, x * .16);
  [[new THREE.Vector3(1, 0, 0), 0xef4444], [new THREE.Vector3(0, 0, -1), 0x22c55e], [new THREE.Vector3(0, 1, 0), 0x3b82f6]].forEach(([dir, col]) => {
    const a = new THREE.ArrowHelper(dir, o, L, col, L * .22, L * .12);
    a.line.material.linewidth = 2; s.plateGroup.add(a);
  });
}
