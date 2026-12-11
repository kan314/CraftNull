/**
 * @file src/lib/preview-scene.js
 * @description ฉาก three.js ของโมเดลตัวอย่างหน้าแรก: ไฟสตูดิโอ พื้นรับเงา เคสเซ็นเซอร์ 84 × 62 × 38 มม. ที่สร้างจากโค้ด
 *              (หรือเมชที่แอดมินอัปโหลด — server/site-hero.js) การลากหมุน และวัสดุ 3 แบบ
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * [PROCESS] three.js โหลดแบบ dynamic import หลังหน้าแรกแสดงแล้ว จึงรับ THREE เป็นพารามิเตอร์แทนการ import ตรง (หน้าแรกเปิดเร็ว)
 * [RULE] หยุดวาดเมื่อเลื่อนพ้นจอหรือสลับแท็บ และไม่หมุนเองเมื่อผู้ใช้ตั้ง "ลดการเคลื่อนไหว" (prefers-reduced-motion)
 * [RULE] สีตัวชิ้นงาน = สีจุดบนปุ่มวัสดุ 1:1 (ไฟสีขาวกลาง ไม่ย้อมสีฟ้า) · น็อต/ขอบเลนส์ใช้เทาเข้มโลหะ #1E293B คงที่ ไม่เปลี่ยนตามวัสดุ
 */

/* วัสดุตัวอย่างและขนาดชิ้นงาน (mm) */
export const MATS = [
  { id: 'pla', name: 'PLA Matte', note: 'ผิวด้าน ไม่สะท้อนแสง เหมาะกับงานต้นแบบและตั้งโชว์', color: '#334155', rough: .78, metal: .05, clear: 0, env: .35, layered: true, layer: '0.20', time: '2 ชม. 05 นาที', price: 98.5 },
  { id: 'petg', name: 'PETG', note: 'เหนียว ทนแดดและความชื้น เหมาะกับเคสอุปกรณ์ใช้งานจริง', color: '#1D4ED8', rough: .35, metal: .1, clear: .2, env: .55, layered: true, layer: '0.20', time: '2 ชม. 15 นาที', price: 115 },
  { id: 'resin', name: 'Resin', note: 'ผิวเรียบเนียน ขอบคม เก็บรายละเอียดเล็กได้ดีที่สุด', color: '#E2E8F0', rough: .18, metal: .05, clear: .3, env: .6, layered: false, layer: '0.05', time: '3 ชม. 10 นาที', price: 189 },
];

/* ---- sensor housing, all sizes in mm (84 × 62 × 38) ---- */
const HW = 42, HD = 31, CR = 6;              // outer half-width / half-depth, corner radius
const WALL = 2.4, IX = HW - WALL, IY = HD - WALL;
const BX = 36, BY = 25, BR = 5.5, SCREW = 1.7; // screw bosses in the corners
const WIN = { x: -14, y: 0, r: 10.5 };        // sensor window in the lid
const VENTS = [6, 11.5, 17, 22.5, 28];        // lid vent slots (x), 2.6 wide, 24 long
const SIDE = { from: -24, to: 24, n: 8, w: 3 }; // side vent slots on both long walls
const Y = { bottom: 12, slots: 24, top: 34, lid: 38 };

/**
 * สร้างฉากบน canvas แล้วผูกคำสั่งไว้ที่ api.current (setMat, turn, reset, setAuto)
 * @param {object} THREE โมดูล three ที่โหลดมาแล้ว
 * @param {Function} RoomEnvironment
 * @param {HTMLCanvasElement} cv
 * @param {{current:object}} api
 * @param {number} mat วัสดุเริ่มต้น (ดัชนีใน MATS)
 * @param {boolean} auto หมุนเองตอนเริ่ม
 * @param {object|null} [geo] BufferGeometry หน่วย มม. แกน Y ขึ้น (เมชที่แอดมินอัปโหลด) — null = เคสเซ็นเซอร์จากโค้ด
 * @returns {() => void} ฟังก์ชันทำลายฉาก
 */
export function buildPreviewScene(THREE, RoomEnvironment, cv, api, mat, auto, geo = null) {
  // cv = canvas ของหน้า, api = ref ที่คอมโพเนนต์ใช้สั่งเปลี่ยนวัสดุ/หมุน
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;   // ACES + 0.95 = สีวัสดุตรงกับจุดสีบนปุ่ม ไม่ซีด
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  const trash = [];
  const keep = x => (trash.push(x), x);

  // studio light: soft room reflections for the glossy edges, a big key with shadows, fill and a cool rim
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(renderer);
  scene.environment = keep(pmrem.fromScene(room, .04).texture); room.dispose?.(); pmrem.dispose();
  scene.add(new THREE.HemisphereLight('#ffffff', '#e5e7eb', .5));   // ไฟสีขาวกลางทั้งหมด — ไฟเติม/ไฟขอบสีฟ้าเดิมทำให้ชิ้นงานอมม่วง
  const key = new THREE.DirectionalLight('#ffffff', 2.1); key.position.set(3, 6, 4); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }); key.shadow.radius = 6; key.shadow.bias = -0.0003; key.shadow.normalBias = .01;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#ffffff', .45); fill.position.set(-4, 2, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight('#ffffff', .9); rim.position.set(-2, 3, -5); scene.add(rim);

  // floor: shadow catcher; the contact shadow turns with the part so it always hugs the footprint
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(10, 10)), keep(new THREE.ShadowMaterial({ opacity: .2 })));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const g = sc.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(15,23,42,.55)'); grd.addColorStop(.55, 'rgba(15,23,42,.22)'); grd.addColorStop(1, 'rgba(15,23,42,0)'); g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const contact = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: keep(new THREE.CanvasTexture(sc)), transparent: true, depthWrite: false })));
  contact.rotation.x = -Math.PI / 2; contact.position.y = .002;

  /* ---- the part: a smart sensor housing, built in mm then scaled into the scene ---- */
  const PI = Math.PI, V2 = THREE.Vector2;
  const arc = (cx, cy, r, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return new V2(cx + r * Math.cos(a), cy + r * Math.sin(a)); });
  const rrect = (hw, hd, r) => [...arc(hw - r, hd - r, r, 0, PI / 2, 8), ...arc(-hw + r, hd - r, r, PI / 2, PI, 8), ...arc(-hw + r, -hd + r, r, PI, PI * 1.5, 8), ...arc(hw - r, -hd + r, r, PI * 1.5, PI * 2, 8)];
  const circle = (x, y, r, n = 32) => arc(x, y, r, 0, PI * 2, n).slice(0, -1);
  const slot = (x, w, len) => [...arc(x, len / 2 - w / 2, w / 2, 0, PI, 8), ...arc(x, -len / 2 + w / 2, w / 2, PI, PI * 2, 8)];
  const rect = (x0, y0, x1, y1) => [new V2(x0, y0), new V2(x1, y0), new V2(x1, y1), new V2(x0, y1)];
  const shape = (pts, holes = []) => { const s = new THREE.Shape(pts); holes.forEach(h => s.holes.push(new THREE.Path(h))); return s; };
  const bosses = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sy]) => [sx * BX, sy * BY]);

  // inside wall line, bitten round by the four screw bosses that merge into the corners
  const bb = Math.sqrt(BR * BR - (IX - BX) ** 2), t1 = Math.atan2(-bb, IX - BX), t2 = Math.atan2(IY - BY, -bb) - PI * 2;
  const inner = [0, 1, 2, 3].flatMap(k => arc(bosses[k][0], bosses[k][1], BR, t1 + k * PI / 2, t2 + k * PI / 2, 10));
  // the slotted band: two C-shaped ends plus the fins left between the side vents
  const cRight = [new V2(SIDE.to, -HD), ...arc(HW - CR, -HD + CR, CR, -PI / 2, 0, 8), ...arc(HW - CR, HD - CR, CR, 0, PI / 2, 8), new V2(SIDE.to, HD),
    new V2(SIDE.to, IY), ...arc(BX, BY, BR, t2, t1, 10), ...arc(BX, -BY, BR, t2 + PI * 1.5, t1 + PI * 1.5, 10), new V2(SIDE.to, -IY)];
  const fw = (SIDE.to - SIDE.from - SIDE.n * SIDE.w) / (SIDE.n + 1);
  const fins = Array.from({ length: SIDE.n + 1 }, (_, i) => SIDE.from + i * (fw + SIDE.w))
    .flatMap(x => [rect(x, IY, x + fw, HD), rect(x, -HD, x + fw, -IY)]);

  function solid(shapes, y0, h, bevel = 0) {
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: h - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 12 });
    geo.rotateX(-PI / 2); geo.translate(0, y0 + bevel, 0);
    return keep(geo);
  }
  const chamferLid = .6, chamferBase = .8;
  const bodyGeos = [
    // base: solid tray with a chamfered foot; its top is the inside floor
    solid([shape(rrect(HW - chamferBase, HD - chamferBase, CR - chamferBase))], 0, Y.bottom, chamferBase),
    // vent band and the upper wall ring with screw holes down the bosses
    solid([shape(cRight), shape(cRight.map(p => new V2(-p.x, p.y))), ...fins.map(f => shape(f))], Y.bottom, Y.slots - Y.bottom),
    solid([shape(rrect(HW, HD, CR), [inner, ...bosses.map(([x, y]) => circle(x, y, SCREW, 20))])], Y.slots, Y.top - Y.slots),
    // inner load structure: cross ribs and the sensor mount ring
    solid([shape(rect(WIN.x + 12, -.8, IX, .8)), ...[8.75, 25.25].map(x => shape(rect(x - .8, -IY, x + .8, IY)))], Y.bottom, 14),
    solid([shape(circle(WIN.x, WIN.y, 12.5), [circle(WIN.x, WIN.y, 10.8)])], Y.bottom, Y.top - Y.bottom),
    // lid: chamfered all round, counterbores over the bosses, sensor window and vent slots
    solid([shape(rrect(HW - chamferLid, HD - chamferLid, CR - chamferLid), [
      ...bosses.map(([x, y]) => circle(x, y, 3.4 + chamferLid, 28)),
      circle(WIN.x, WIN.y, WIN.r + chamferLid, 48),
      ...VENTS.map(x => slot(x, 2.6 + chamferLid * 2, 24 + chamferLid * 2)),
    ])], Y.top, Y.lid - Y.top, chamferLid),
  ];

  // faint layer lines on printed materials (1 stripe ≈ 1 mm, exaggerated so it reads at this size)
  const lc = document.createElement('canvas'); lc.width = 2; lc.height = 16;
  const lg = lc.getContext('2d'), lgr = lg.createLinearGradient(0, 0, 0, 16);
  lgr.addColorStop(0, '#000'); lgr.addColorStop(.5, '#fff'); lgr.addColorStop(1, '#000'); lg.fillStyle = lgr; lg.fillRect(0, 0, 2, 16);
  const layers = keep(new THREE.CanvasTexture(lc)); layers.wrapS = layers.wrapT = THREE.RepeatWrapping;

  const surf = keep(new THREE.MeshPhysicalMaterial({ clearcoatRoughness: .3, vertexColors: false }));
  const edgeMat = keep(new THREE.LineBasicMaterial({ color: '#0f172a', transparent: true, opacity: .22 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: .85, roughness: .35 }));   // หัวน็อต
  const dark = keep(new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: .6, roughness: .5 }));       // ขอบเลนส์ / รูหกเหลี่ยม
  const glass = keep(new THREE.MeshPhysicalMaterial({ color: '#0f172a', roughness: .06, metalness: .1, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.4 }));
  const recess = keep(new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: .7 }));   // รูหกเหลี่ยมบนหัวน็อต (เข้มกว่าหัวน็อตให้มองเห็น)
  const led = keep(new THREE.MeshStandardMaterial({ color: '#93c5fd', emissive: '#3b82f6', emissiveIntensity: 1.6 }));

  const housing = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; housing.add(m); return m; };
  bodyGeos.forEach(geo => { add(geo, surf); housing.add(new THREE.LineSegments(keep(new THREE.EdgesGeometry(geo, 28)), edgeMat)); });
  // socket-head screws sitting just below the lid face, each with a hex key recess
  const head = keep(new THREE.CylinderGeometry(2.85, 2.85, 3, 32)), hex = keep(new THREE.CylinderGeometry(1.3, 1.3, .1, 6));
  bosses.forEach(([x, y]) => { add(head, steel, x, Y.top + 1.5, -y); add(hex, recess, x, Y.top + 3.02, -y); });
  // sensor lens set into the window, plus a small status LED
  add(keep(new THREE.CylinderGeometry(WIN.r - .05, WIN.r - .05, 1, 64)), glass, WIN.x, Y.lid - 1.7, -WIN.y);
  add(keep(new THREE.CylinderGeometry(4, 4, .3, 40)), dark, WIN.x, Y.lid - 1.15, -WIN.y);
  add(keep(new THREE.CylinderGeometry(.9, .9, .4, 20)), led, WIN.x + 8, Y.lid + .1, -(HD - 9));

  // [PROCESS] โมเดลที่แอดมินอัปโหลด: วางกลางแท่น ฐานแตะพื้น (min.y = 0) ใช้วัสดุเดียวกับตัวชิ้นงาน · ไม่มี = เคสเซ็นเซอร์ด้านบน
  let part = housing, size = new THREE.Vector3(HW * 2, Y.lid, HD * 2);
  if (geo) {
    const g = keep(geo.index ? geo.toNonIndexed() : geo.clone());
    g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3());
    g.translate(-c.x, -g.boundingBox.min.y, -c.z); g.computeVertexNormals(); g.computeBoundingBox(); g.boundingBox.getSize(size);
    part = new THREE.Mesh(g, surf); part.castShadow = part.receiveShadow = true;
  }
  const S = 2.3 / Math.max(size.x, size.z, size.y * 1.25, 1e-6), MID = size.y * S / 2;
  part.scale.setScalar(S);
  contact.scale.set(size.x * S * 1.35, size.z * S * 1.45, 1);
  const turntable = new THREE.Group(); turntable.add(part, contact); scene.add(turntable);

  const fit = () => { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe(cv);

  // orbit: yaw spins the turntable, pitch tilts the camera
  let yaw = .5, pitch = .42, vy = 0, target = null, spin = !reduce, dragging = false, lx = 0, ly = 0, raf = 0, last = 0, visible = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(cv);
  const down = e => { dragging = true; lx = e.clientX; ly = e.clientY; target = null; cv.setPointerCapture(e.pointerId); };
  const move = e => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    yaw += dx * .012; vy = dx * .012; pitch = Math.min(.9, Math.max(.05, pitch + dy * .006)); draw();
  };
  const up = () => { dragging = false; };
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  function draw() {
    turntable.rotation.y = yaw;
    const d = 6.6;
    camera.position.set(0, MID + Math.sin(pitch) * d, Math.cos(pitch) * d);
    camera.lookAt(0, MID, 0);
    renderer.render(scene, camera);
  }
  function loop(ts) {
    const dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
    if (visible && document.visibilityState === 'visible') {
      if (target !== null) { yaw += (target - yaw) * .12; if (Math.abs(target - yaw) < .002) { yaw = target; target = null; } }
      else if (!dragging) { vy *= .92; yaw += vy + (spin ? dt * .35 : 0); }
      draw();
    }
    raf = requestAnimationFrame(loop);
  }

  api.current = {
    setMat(i) {
      const mm = MATS[i];
      surf.color.set(mm.color); surf.roughness = mm.rough; surf.metalness = mm.metal;
      surf.clearcoat = mm.clear; surf.envMapIntensity = mm.env;
      surf.bumpMap = mm.layered && !geo ? layers : null;   // เมชที่อัปโหลดไม่มีพิกัด UV — ไม่ใส่ลายชั้นพิมพ์ surf.bumpScale = .22;
      edgeMat.opacity = mm.id === 'resin' ? .28 : .2;
      surf.needsUpdate = true; draw();
    },
    turn(dir) { target = (target ?? yaw) + dir * Math.PI / 4; },
    reset() { target = .5 + Math.round((yaw - .5) / (Math.PI * 2)) * Math.PI * 2; pitch = .42; },
    setAuto(on) { spin = on && !reduce; },
  };
  fit(); api.current.setMat(mat); api.current.setAuto(auto);
  if (reduce) draw(); else raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move);
    cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
    api.current = { setMat() {}, turn() {}, reset() {}, setAuto() {} };
    trash.forEach(x => x.dispose()); renderer.dispose();
  };
}
