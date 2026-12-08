/**
 * @file src/lib/viewer/text.js
 * @description ตัวอักษร 3 มิติบนผิวชิ้นงาน (สไตล์ Add Text ของ Bambu Studio): ฟอนต์, ตัวอย่างตามเมาส์, วาง/ย้าย/แก้/ลบ และวางกลับจากตะกร้า
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * [RULE] ตัวนูน (Emboss) จมลงผิว 0.2 mm กันช่องว่างระหว่างตัวอักษรกับผิว / แกะสลัก (Deboss) อยู่ใต้ผิว แสดงเป็นร่องสีเข้ม
 * [PROCESS] ตำแหน่ง/ทิศเก็บเป็นพิกัดภายในชิ้นงาน (pose) → ตัวอักษรขยับ/หมุน/ย่อขยายตามชิ้นงาน และวางกลับที่เดิมได้ตอน "แก้ไขสเปก"
 */
import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import sansUrl from 'three/examples/fonts/helvetiker_bold.typeface.json?url';
import serifUrl from 'three/examples/fonts/droid/droid_serif_bold.typeface.json?url';
import monoUrl from 'three/examples/fonts/droid/droid_sans_mono_regular.typeface.json?url';

export const FONTS = { sans: ['Sans', sansUrl], serif: ['Serif', serifUrl], mono: ['Mono', monoUrl] };
const fontCache = {};
export const loadFont = key => (fontCache[key] ??= new FontLoader().loadAsync(FONTS[key][1]));
export const TEXT_DEFAULT = { text: 'CN-01', font: 'sans', size: 8, depth: 1, mode: 'emboss', color: '#FFFFFF', angle: 0 };

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {Map} o.parts id → ชิ้นงานในฉาก
 * @param {{current:object}} o.cb callback ของคอมโพเนนต์ (onTexts)
 * @param {{current:object}} o.t สถานะฉาก (onSelectText)
 * @returns {{api:object, dispose:() => void}}
 */
export function createTextTools({ scene, parts, cb, t }) {
  const texts = new Map();   // id → { obj, partId, base (quaternion ใน local ของชิ้น), opts }
  const ghostMat = new THREE.MeshStandardMaterial({ color: '#1D4ED8', transparent: true, opacity: .55, depthTest: true });
  const ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat); ghost.visible = false; ghost.renderOrder = 3; scene.add(ghost);
  const Y = new THREE.Vector3(0, 1, 0), BACK = new THREE.Vector3(0, 0, -1), ZAX = new THREE.Vector3(0, 0, 1);
  // ทิศของตัวอักษรบนผิว: แกน z = normal ของผิว, "ขึ้น" = แกนตั้งของโลก (ผิวบน/ล่าง ใช้ทิศไปด้านหลังฐานแทน)
  const surfaceQuat = n => {
    const ref = Math.abs(n.dot(Y)) > .9 ? BACK : Y;
    const up = ref.clone().sub(n.clone().multiplyScalar(ref.dot(n))).normalize();
    const x = up.clone().cross(n).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, n));
  };
  const textGeo = (o, font) => {
    const deb = o.mode === 'deboss', depth = Math.max(.2, o.depth);
    const g = new TextGeometry(o.text, { font, size: o.size, height: deb ? depth + .05 : depth + .2, curveSegments: 5, bevelEnabled: false });
    g.computeBoundingBox();
    const b = g.boundingBox;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, deb ? -depth : -.2);   // นูน: จมลงผิว 0.2 กันช่องว่าง / แกะ: อยู่ใต้ผิว
    return g;
  };
  const textMat = o => new THREE.MeshStandardMaterial({
    color: o.mode === 'deboss' ? new THREE.Color(o.color).lerp(new THREE.Color('#000'), .5) : o.color,
    roughness: .55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // วางวัตถุตัวอักษรตามจุด/ทิศบนโลก แล้วแปลงเป็นพิกัดภายในชิ้นงาน (จึงขยับ/หมุน/ย่อขยายตามชิ้นงาน)
  const attach = (obj, rec, sh) => {
    const p = parts.get(sh.id); if (!p) return;
    if (obj.parent !== p.mesh) p.mesh.add(obj);
    p.mesh.updateMatrixWorld(true);
    const world = new THREE.Matrix4().compose(sh.point, surfaceQuat(sh.normal), new THREE.Vector3(1, 1, 1));
    new THREE.Matrix4().copy(p.mesh.matrixWorld).invert().multiply(world).decompose(obj.position, obj.quaternion, obj.scale);
    rec.base = obj.quaternion.clone(); rec.partId = sh.id;
    obj.quaternion.copy(rec.base).multiply(new THREE.Quaternion().setFromAxisAngle(ZAX, THREE.MathUtils.degToRad(rec.opts.angle)));
  };
  // pose = ตำแหน่ง/ทิศในพิกัดของชิ้นงาน (เก็บลงตะกร้า แล้ววางกลับที่เดิมได้ตอน "แก้ไขสเปก")
  const report = () => cb.current.onTexts?.([...texts.values()].map(r => ({ ...r.opts, part: r.partId,
    pose: { p: r.obj.position.toArray().map(v => +v.toFixed(4)), q: r.base.toArray().map(v => +v.toFixed(6)) } })));
  const st = { textMode: false, panMode: false, opts: TEXT_DEFAULT, font: null, ghostKey: '' };
  const api = {
    texts, ghost, report,
    showGhost(sh) {
      if (!sh || !st.font || !st.opts.text.trim()) { ghost.visible = false; return; }
      const key = JSON.stringify(st.opts);
      if (key !== st.ghostKey) { ghost.geometry.dispose(); ghost.geometry = textGeo(st.opts, st.font); st.ghostKey = key; }
      const q = surfaceQuat(sh.normal).multiply(new THREE.Quaternion().setFromAxisAngle(ZAX, THREE.MathUtils.degToRad(st.opts.angle)));
      ghost.position.copy(sh.point); ghost.quaternion.copy(q); ghost.visible = true;
    },
    placeText(sh) {
      if (!st.font || !st.opts.text.trim()) return null;
      const id = 't' + Math.random().toString(36).slice(2, 8), opts = { ...st.opts };
      const obj = new THREE.Mesh(textGeo(opts, st.font), textMat(opts)); obj.userData.textId = id;
      const rec = { obj, opts, font: st.font };
      texts.set(id, rec); attach(obj, rec, sh);
      api.selectText(id); report();
      return id;
    },
    moveText(id, sh) { const r = texts.get(id); if (r) attach(r.obj, r, sh); },
    // วางตัวอักษรที่บันทึกไว้กลับลงชิ้นงาน (จากตะกร้า) — x = { ...opts, part, pose }
    restoreText(x, font) {
      const p = parts.get(x.part); if (!p || !x.pose || !String(x.text || '').trim()) return;
      const { part, pose, ...rest } = x, opts = { ...TEXT_DEFAULT, ...rest };
      const id = 't' + Math.random().toString(36).slice(2, 8);
      const obj = new THREE.Mesh(textGeo(opts, font), textMat(opts)); obj.userData.textId = id;
      const rec = { obj, opts, font, partId: part, base: new THREE.Quaternion().fromArray(pose.q) };
      p.mesh.add(obj); obj.position.fromArray(pose.p);
      obj.quaternion.copy(rec.base).multiply(new THREE.Quaternion().setFromAxisAngle(ZAX, THREE.MathUtils.degToRad(opts.angle)));
      texts.set(id, rec);
    },
    selectText(id) { t.current?.onSelectText?.(id, texts.get(id)?.opts); },
    updateText(id, opts, font) {
      const r = texts.get(id); if (!r) return;
      const geoChanged = ['text', 'font', 'size', 'depth', 'mode'].some(k => opts[k] !== r.opts[k]) || font !== r.font;
      r.opts = { ...opts }; r.font = font;
      if (geoChanged && opts.text.trim()) { r.obj.geometry.dispose(); r.obj.geometry = textGeo(opts, font); }
      r.obj.material.dispose(); r.obj.material = textMat(opts);
      r.obj.quaternion.copy(r.base).multiply(new THREE.Quaternion().setFromAxisAngle(ZAX, THREE.MathUtils.degToRad(opts.angle)));
      report();
    },
    removeText(id) {
      const r = texts.get(id); if (!r) return;
      r.obj.parent?.remove(r.obj); r.obj.geometry.dispose(); r.obj.material.dispose(); texts.delete(id); report();
    },
    dropTextsOf(partId) { [...texts.entries()].forEach(([id, r]) => { if (r.partId === partId) { r.obj.material.dispose(); texts.delete(id); } }); report(); },
    st,
  };
  const dispose = () => { ghost.geometry.dispose(); ghostMat.dispose(); texts.forEach(r => r.obj.material.dispose()); };
  return { api, dispose };
}
