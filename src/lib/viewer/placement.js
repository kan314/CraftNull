/**
 * @file src/lib/viewer/placement.js
 * @description จัดวางชิ้นงานบนฐาน: วางให้แตะฐานพอดี + วัดขนาด, จัดกล้องให้พอดีตา, วางราบอัตโนมัติ (หน้าสัมผัสมากสุด) และหมุน 90°
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * [RULE] จุดต่ำสุดของชิ้นงานต้องแตะฐานพอดี (Z = 0) ไม่ลอย ไม่จม — ขนาดที่รายงานกลับไปใช้คิดราคา
 */
import * as THREE from 'three';

/** วางชิ้นงานให้แตะฐานพอดี แล้วรายงานขนาดที่ 100% ตามแนววางปัจจุบัน (onMeasure) */
export const seat = (p, onMeasure) => {
  const k = p.scaler; k.position.set(0, 0, 0); p.group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(p.group.matrixWorld).invert();
  const b = new THREE.Box3().setFromObject(p.mesh, true).applyMatrix4(inv), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
  k.position.set(-c.x, -b.min.y, -c.z);
  p.shadow.scale.set(sz.x * 1.35 + 6, sz.z * 1.35 + 6, 1);
  const sc = k.scale;
  onMeasure?.(p.id, { x: sz.x / sc.x, y: sz.z / sc.z, z: sz.y / sc.y });
};
/** จัดกล้องให้เห็นชิ้นงานทั้งหมดเต็มกรอบพอดีตา (ยังไม่มีชิ้นงาน = เห็นทั้งฐาน) / iso = มุมมอง Isometric */
export const frameCamera = (s, iso = false) => {
  if (!s) return;
  const box = new THREE.Box3(); s.parts.forEach(p => box.union(new THREE.Box3().setFromObject(p.mesh)));
  const pr = s.printer || { x: 256, y: 256 };
  const center = new THREE.Vector3(), sphere = new THREE.Sphere();
  let rad;
  if (box.isEmpty()) { rad = Math.hypot(pr.x, pr.y) / 2 * .82; center.set(0, 0, 0); }
  else { box.getBoundingSphere(sphere); center.copy(sphere.center); rad = Math.max(sphere.radius * 1.75, 24); }
  const vf = THREE.MathUtils.degToRad(s.camera.fov) / 2, hf = Math.atan(Math.tan(vf) * s.camera.aspect);
  const dist = rad / Math.sin(Math.min(vf, hf)), dir = (iso === true ? new THREE.Vector3(1, .82, 1) : new THREE.Vector3(.35, .62, 1)).normalize();
  s.camera.position.copy(center).add(dir.multiplyScalar(dist));
  s.camera.near = Math.max(.05, dist / 200); s.camera.far = Math.max(5000, dist * 20); s.camera.updateProjectionMatrix();
  s.controls.target.copy(center); s.controls.update();
};
/** วางราบอัตโนมัติ: ลอง 6 ด้าน เลือกด้านที่พื้นที่สัมผัสฐานมากที่สุด (พิมพ์ติดฐานดี ใช้ซัพพอร์ตน้อย) */
export const layFlat = p => {
  const g = p.mesh.geometry, pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion();
  const contact = (rx, rz) => {
    q.setFromEuler(e.set(rx, p.mesh.rotation.y, rz));
    let min = Infinity; for (let i = 0; i < pos.count; i++) min = Math.min(min, A.fromBufferAttribute(pos, i).applyQuaternion(q).y);
    let area = 0;
    for (let i = 0; i < n; i += 3) {
      const [i0, i1, i2] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
      A.fromBufferAttribute(pos, i0).applyQuaternion(q); B.fromBufferAttribute(pos, i1).applyQuaternion(q); C.fromBufferAttribute(pos, i2).applyQuaternion(q);
      if (Math.max(A.y, B.y, C.y) - min > .3) continue;
      area += B.sub(A).cross(C.sub(A)).length() / 2;
    }
    return area;
};
  const tries = [[0, 0], [Math.PI / 2, 0], [-Math.PI / 2, 0], [Math.PI, 0], [0, Math.PI / 2], [0, -Math.PI / 2]];
  let best = null;
  tries.forEach(([rx, rz]) => { const a = contact(rx, rz); if (!best || a > best.a + .5) best = { rx, rz, a }; });
  p.mesh.rotation.set(best.rx, p.mesh.rotation.y, best.rz);
};
export const rotate90 = p => { p.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)); };
