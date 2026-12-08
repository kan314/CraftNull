/**
 * @file src/lib/viewer/dimensions.js
 * @description เส้นบอกขนาดรอบชิ้นงานที่เลือก: กรอบเส้นประสีน้ำเงิน + ป้ายตัวเลข X / Y / Z (mm) ด้วย CSS2DRenderer
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 */
import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

/** @returns {{labels:CSS2DRenderer, drawDims:(sel:object|undefined) => void, dispose:() => void}} */
export function createDimensions(scene, host) {
  const dimMat = new THREE.LineDashedMaterial({ color: 0x1D4ED8, dashSize: 2.4, gapSize: 1.6, transparent: true, opacity: .85, depthTest: false });
  const dimBox = new THREE.LineSegments(new THREE.BufferGeometry(), dimMat); dimBox.renderOrder = 5; dimBox.visible = false; scene.add(dimBox);
  const labels = new CSS2DRenderer(); labels.domElement.className = 'v-dimlayer'; host.appendChild(labels.domElement);
  const mkLabel = ax => { const el = document.createElement('span'); el.className = `v-dim v-dim-${ax}`; const o = new CSS2DObject(el); o.visible = false; scene.add(o); return o; };
  const dimLbl = { x: mkLabel('x'), y: mkLabel('y'), z: mkLabel('z') };
  const dimBB = new THREE.Box3(), dimSz = new THREE.Vector3(); let dimKey = '';
  const drawDims = sel => {
    const show = !!sel;
    dimBox.visible = show; Object.values(dimLbl).forEach(o => { o.visible = show; });
    if (!show) { dimKey = ''; return; }
    dimBB.setFromObject(sel.mesh); dimBB.getSize(dimSz);
    const key = [dimBB.min.x, dimBB.min.y, dimBB.min.z, dimBB.max.x, dimBB.max.y, dimBB.max.z].map(v => v.toFixed(2)).join();
    if (key === dimKey) return;
    dimKey = key;
    const { min: a, max: b } = dimBB, c = [[a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, a.y, b.z], [a.x, a.y, b.z], [a.x, b.y, a.z], [b.x, b.y, a.z], [b.x, b.y, b.z], [a.x, b.y, b.z]];
    const pts = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].flatMap(([i, j]) => [...c[i], ...c[j]]);
    dimBox.geometry.dispose();
    dimBox.geometry = new THREE.BufferGeometry(); dimBox.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const d = Math.max(dimSz.x, dimSz.y, dimSz.z); dimMat.dashSize = Math.max(.15, d / 40); dimMat.gapSize = dimMat.dashSize * .65;
    dimBox.computeLineDistances();
    const off = Math.max(1, d * .06), mm = v => `${v >= 100 ? v.toFixed(1) : v.toFixed(1)} mm`;
    dimLbl.x.position.set((a.x + b.x) / 2, a.y, b.z + off); dimLbl.x.element.textContent = `X ${mm(dimSz.x)}`;
    dimLbl.y.position.set(b.x + off, a.y, (a.z + b.z) / 2); dimLbl.y.element.textContent = `Y ${mm(dimSz.z)}`;
    dimLbl.z.position.set(b.x + off * .7, (a.y + b.y) / 2, b.z + off * .7); dimLbl.z.element.textContent = `Z ${mm(dimSz.y)}`;
  };
  const dispose = () => { dimBox.geometry.dispose(); dimMat.dispose(); labels.domElement.remove(); };
  return { labels, drawDims, dispose };
}
