/**
 * @file src/components/ModelMini.jsx
 * @description กล่องหมุนดูโมเดล 3 มิติขนาดเล็ก
 * @access Public
 * @dependencies src/lib/geometry.js
 *
 * ใช้ 2 ที่:
 *   - ฟอร์มเพิ่มผลงานในหลังบ้าน: ร้านหมุนตรวจชิ้นงานก่อนโพสต์ และจับภาพหน้าจอเป็นรูปปกได้ (capturable)
 *   - ลิ้นชัก/ป๊อปอัปผลงาน: ลูกค้าหมุนดูรอบทิศทาง (โหลดเมชแสดงผลจาก /api/showcase/:id/mesh)
 * ไม่มีปุ่มดาวน์โหลด และไม่ได้ถือไฟล์ต้นฉบับ — ได้แค่รูปทรงที่ถอดจากเมชแสดงผล
 * ref.current.capture() → Promise<Blob PNG> (เฉพาะเมื่อ capturable)
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { loadShowcaseMesh } from '../lib/geometry.js';
import './model-mini.css';

const ModelMini = forwardRef(function ModelMini({ geometry, meshId, color = '#94A3B8', height = 240, capturable = false, label = 'โมเดล 3 มิติ หมุนดูได้' }, ref) {
  const host = useRef(null);
  const api = useRef({ setGeom() {}, setColor() {}, capture: () => Promise.reject(new Error('not ready')) });
  const [state, setState] = useState(meshId ? 'loading' : 'ready');
  const want = useRef(null);   // รูปทรงล่าสุดที่อยากแสดง (ฉากอาจยังโหลดไม่เสร็จ)

  useImperativeHandle(ref, () => ({ capture: () => api.current.capture() }), []);

  useEffect(() => {
    let alive = true, cleanup = () => {};
    Promise.all([import('three'), import('three/addons/controls/OrbitControls.js'), import('three/addons/environments/RoomEnvironment.js')])
      .then(([THREE, { OrbitControls }, { RoomEnvironment }]) => {
        if (!alive || !host.current) return;
        try { cleanup = build(THREE, OrbitControls, RoomEnvironment); } catch (e) { console.warn('ModelMini', e); setState('nogl'); }
      });
    return () => { alive = false; cleanup(); };

    function build(THREE, OrbitControls, RoomEnvironment) {
      const el = host.current;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: capturable });
      renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      el.appendChild(renderer.domElement);
      renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
      scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, .5));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 2, 1.4); scene.add(sun);
      const cam = new THREE.PerspectiveCamera(32, 1, 1, 20000);
      const controls = new OrbitControls(cam, renderer.domElement);
      controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1.6; controls.enablePan = false;
      controls.addEventListener('start', () => { controls.autoRotate = false; });
      const mat = new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .05 });
      let mesh = null;
      const setGeom = g => {
        if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
        if (!g) { mesh = null; return; }
        const geo = g.clone(); geo.computeVertexNormals(); geo.computeBoundingBox();
        const c = new THREE.Vector3(); geo.boundingBox.getCenter(c); geo.translate(-c.x, -c.y, -c.z);
        geo.computeBoundingSphere();
        mesh = new THREE.Mesh(geo, mat); scene.add(mesh);
        const r = geo.boundingSphere.radius || 50, d = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.25;
        cam.position.set(d * .62, d * .5, d * .62); cam.near = d / 100; cam.far = d * 10; cam.updateProjectionMatrix();
        controls.target.set(0, 0, 0); controls.update();
      };
      const resize = () => { const w = el.clientWidth || 300, h = el.clientHeight || height; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
      const ro = new ResizeObserver(resize); ro.observe(el); resize();
      let raf = 0, visible = true;
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(el);
      const loop = () => { raf = requestAnimationFrame(loop); if (!visible) return; controls.update(); renderer.render(scene, cam); };
      loop();
      api.current = {
        setGeom, setColor: c => mat.color.set(c),
        capture: () => new Promise((res, rej) => {
          if (!mesh) return rej(new Error('ยังไม่มีโมเดล'));
          // ภาพปก: มุมเฉียงมาตรฐาน พื้นหลังสีอ่อน
          const prev = scene.background; scene.background = new THREE.Color('#EEF2F6');
          renderer.render(scene, cam);
          renderer.domElement.toBlob(b => { scene.background = prev; b ? res(b) : rej(new Error('จับภาพไม่สำเร็จ')); }, 'image/png');
        }),
      };
      if (want.current) setGeom(want.current);
      return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose(); mat.dispose(); mesh?.geometry.dispose(); pmrem.dispose(); renderer.dispose(); renderer.domElement.remove(); };
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (geometry) { want.current = geometry; api.current.setGeom(geometry); setState('ready'); }
  }, [geometry]);
  useEffect(() => {
    if (!meshId) return;
    let alive = true;
    setState('loading');
    loadShowcaseMesh(meshId).then(g => { if (!alive) return; want.current = g; api.current.setGeom(g); setState('ready'); })
      .catch(() => alive && setState('error'));
    return () => { alive = false; };
  }, [meshId]);
  useEffect(() => { api.current.setColor(color); }, [color, state]);

  return (
    <div className="model-mini" style={{ height }} role="img" aria-label={label}>
      <div className="mm-canvas" ref={host} />
      {state === 'loading' && <span className="mm-note">กำลังโหลดโมเดล…</span>}
      {state === 'error' && <span className="mm-note">โหลดโมเดลไม่สำเร็จ</span>}
      {state === 'nogl' && <span className="mm-note">เบราว์เซอร์นี้แสดงภาพ 3 มิติไม่ได้</span>}
      {state === 'ready' && <span className="mm-hint">ลากเพื่อหมุน • ล้อเมาส์เพื่อซูม</span>}
    </div>
  );
});
export default ModelMini;
