/**
 * @file src/lib/viewer/scene.js
 * @description สร้างฉาก 3 มิติแบบ Slicer: renderer, กล้อง, OrbitControls (เมาส์แบบ SolidWorks), แสง, วัสดุชิ้นงาน (เส้นชั้นพิมพ์ + สีส่วนยื่น)
 * @access Public
 * @dependencies src/lib/viewer/plate.js, src/lib/viewer/dimensions.js, src/lib/viewer/pointer.js, src/lib/viewer/text.js
 *
 * [RULE] เส้นชั้นพิมพ์วาดทุก 0.2 mm และระบายสีแดงบนผิวที่คว่ำเกิน 45° (overhang) = จุดที่ต้องใช้ซัพพอร์ต
 * [PROCESS] logarithmicDepthBuffer กันผิวฐานกะพริบเป็นจุดดำ (z-fighting) ตอนซูมออกไกล/เอียงต่ำ
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { contactTexture, LAYER } from './plate.js';
import { createDimensions } from './dimensions.js';
import { attachPointer } from './pointer.js';
import { createTextTools } from './text.js';

/**
 * @param {HTMLElement} host กล่องที่ใส่ canvas
 * @param {{current:object}} t ref เก็บสถานะฉาก (คอมโพเนนต์อ่าน/สั่งงานผ่าน t.current)
 * @param {{current:object}} cb ref ของ callback ล่าสุด (onSelect, onMove, onTexts, onMeasure)
 * @returns {() => void} ฟังก์ชันทำลายฉาก
 */
export function initViewer(host, t, cb) {
  // logarithmicDepthBuffer: กันผิวฐานพิมพ์กะพริบเป็นจุดดำ (z-fighting) ตอนซูมออกไกล/เอียงต่ำ
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const dom = renderer.domElement;
  dom.addEventListener('contextmenu', e => e.preventDefault());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 1, 5000);
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .495;
  // แบบ SolidWorks: ซ้าย = หมุน / กลาง = เลื่อน / Shift หรือ Ctrl + ซ้าย = เลื่อน (OrbitControls ทำให้เอง) / ล้อ = ซูมตามเคอร์เซอร์
  controls.enablePan = true; controls.screenSpacePanning = true; controls.zoomToCursor = true;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(-1, 1.4, 1).multiplyScalar(300); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdbeafe, .55); fill.position.set(300, 150, -200); scene.add(fill);

  const plateGroup = new THREE.Group(); scene.add(plateGroup);
  const shadowMat = new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, opacity: .55 });

  const uniforms = { uLayer: { value: LAYER }, uOver: { value: 0 } };
  const meshMat = new THREE.MeshStandardMaterial({ color: '#F4F4F1', roughness: .5, metalness: 0, flatShading: true });
  meshMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLayer;\nuniform float uOver;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lz = vWPos.y / uLayer;
        float aa = clamp(1.0 - fwidth(lz) * 1.5, 0.0, 1.0);
        float ridge = smoothstep(0.55, 1.0, abs(fract(lz) - 0.5) * 2.0);
        diffuseColor.rgb *= 1.0 - 0.1 * ridge * aa;
        float down = step(vWNorm.y, -0.7071) * step(0.4, vWPos.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.27, 0.27), down * uOver * 0.85);`);
  };
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: .45 });
  const { labels, drawDims, dispose: disposeDims } = createDimensions(scene, host);

  const resize = () => {
    const r = host.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false); labels.setSize(r.width, r.height);
    camera.aspect = r.width / Math.max(1, r.height);
    // แผงด้านขวาเปิดอยู่ → เลื่อนภาพไปทางซ้าย ชิ้นงานจึงไม่ถูกแผงบัง
    const sh = Math.min(t.current?.shift || 0, r.width * .3);
    if (sh) camera.setViewOffset(r.width, r.height, sh, 0, r.width, r.height); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const reshift = () => resize();
  const parts = new Map();   // id → { group, mesh, shadow, geometry }
  let raf;
  const tick = () => {
    controls.update();
    drawDims(parts.get(t.current?.selected));
    renderer.render(scene, camera); labels.render(scene, camera); raf = requestAnimationFrame(tick);
  };

  const leave = attachPointer({ dom, camera, controls, parts, t, cb });
  tick();

  const { api, dispose: disposeTexts } = createTextTools({ scene, parts, cb, t });
  const st = api.st;

  t.current = { scene, camera, controls, plateGroup, meshMat, edgeMat, uniforms, shadowMat, parts, renderer, selected: null, framed: false, shift: 0, reshift, ...api };
  Object.defineProperties(t.current, { textMode: { get: () => st.textMode }, panMode: { get: () => st.panMode } });
  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); dom.removeEventListener('pointerleave', leave);
    disposeTexts();
    scene.traverse(o => { if (o.isLineSegments) o.geometry?.dispose?.(); o.material?.map?.dispose?.(); });
    disposeDims();
    renderer.dispose(); dom.remove();
    t.current = null;
  };
}
