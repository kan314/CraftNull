/**
 * @file src/lib/viewer/pointer.js
 * @description เมาส์/นิ้วบนจอ 3 มิติ: กดบนชิ้นงาน = เลือก + ลากย้ายบนฐาน / โหมดตัวอักษร = ตัวอย่างแนบผิว คลิกวาง ลากย้าย
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * [RULE] ลากชิ้นงานได้เฉพาะในขอบฐานของเครื่อง (ชิ้นใหญ่กว่าฐาน = ล็อกไว้กลางฐาน)
 * [RULE] Shift / Ctrl / โหมดมือ → ปล่อยให้กล้องเลื่อน (Pan) แทนการลากชิ้นงาน
 */
import * as THREE from 'three';

/** @returns {() => void} ตัวจัดการ pointerleave (ไว้ถอดตอนทำลายฉาก) */
export function attachPointer({ dom, camera, controls, parts, t, cb }) {
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  let drag = null;
  const aim = e => { const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); };
  const meshes = () => [...parts.values()].map(p => p.mesh);
  const surfaceHit = () => {
    const h = ray.intersectObjects(meshes(), false)[0];
    if (!h || !h.face) return null;
    return { id: h.object.userData.id, point: h.point.clone(), normal: h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() };
  };
  const down = e => {
    const s = t.current;
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || s.panMode) return;   // ให้กล้องเลื่อน (Pan) ทำงาน
    aim(e);
    if (s.textMode) {
      const th = ray.intersectObjects([...s.texts.values()].map(x => x.obj), false)[0];
      if (th) {
        s.selectText(th.object.userData.textId);
        drag = { text: th.object.userData.textId };
      } else {
        const sh = surfaceHit();
        if (!sh) return;   // ที่ว่าง = หมุนกล้อง
        const id = s.placeText(sh);
        if (id) drag = { text: id };
      }
      if (drag) { controls.enabled = false; dom.setPointerCapture(e.pointerId); s.ghost.visible = false; }
      return;
    }
    const h = ray.intersectObjects(meshes(), false)[0];
    if (!h) return;
    const id = h.object.userData.id, p = parts.get(id);
    cb.current.onSelect?.(id);
    s.selected = id;
    ray.ray.intersectPlane(floor, hit);
    const bb = new THREE.Box3().setFromObject(p.mesh);
    drag = { id, p, dx: p.group.position.x - hit.x, dz: p.group.position.z - hit.z, hx: (bb.max.x - bb.min.x) / 2, hz: (bb.max.z - bb.min.z) / 2, moved: false };
    controls.enabled = false; dom.setPointerCapture(e.pointerId); dom.style.cursor = 'grabbing';
  };
  const move = e => {
    const s = t.current;
    aim(e);
    if (drag?.text) { const sh = surfaceHit(); if (sh) s.moveText(drag.text, sh); return; }
    if (!drag) {
      if (s.textMode) {
        const sh = !s.panMode && surfaceHit();
        s.showGhost(sh);
        dom.style.cursor = sh ? 'crosshair' : '';
        return;
      }
      dom.style.cursor = !s.panMode && ray.intersectObjects(meshes(), false).length ? 'grab' : '';
      return;
    }
    if (!ray.ray.intersectPlane(floor, hit)) return;
    const pr = s.printer || { x: 256, y: 256 };
    // ทั้งชิ้นต้องอยู่บนฐาน (ชิ้นใหญ่กว่าฐาน = ล็อกไว้กลางฐาน)
    const lx = Math.max(0, pr.x / 2 - drag.hx), lz = Math.max(0, pr.y / 2 - drag.hz);
    drag.p.group.position.x = THREE.MathUtils.clamp(hit.x + drag.dx, -lx, lx);
    drag.p.group.position.z = THREE.MathUtils.clamp(hit.z + drag.dz, -lz, lz);
    drag.moved = true;
  };
  const up = () => {
    if (!drag) return;
    const d = drag; drag = null;
    controls.enabled = true; dom.style.cursor = '';
    if (d.text) { t.current.report(); return; }
    if (d.moved) cb.current.onMove?.(d.id, Math.round(d.p.group.position.x * 10) / 10, Math.round(d.p.group.position.z * 10) / 10);
  };
  const leave = () => { if (!drag) t.current?.showGhost(null); };
  dom.addEventListener('pointerleave', leave);
  dom.addEventListener('pointerdown', down);
  dom.addEventListener('pointermove', move);
  dom.addEventListener('pointerup', up);
  dom.addEventListener('pointercancel', up);
  return leave;
}
