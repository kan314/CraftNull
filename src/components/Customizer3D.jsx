/**
 * @file src/components/Customizer3D.jsx
 * @description จอพรีวิว 3 มิติของสินค้าที่ลูกค้าปรับแต่ง (หมุน/ซูมได้)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * รับ model จาก buildModel() (src/lib/customizer.js) + สีพื้น / สีตัวอักษร แล้ววาดด้วย three.js
 * พิมพ์ข้อความใหม่ → หน้าที่เรียกสร้างโมเดลใหม่ → กล่องนี้เปลี่ยนรูปทรงโดยไม่รีเซ็ตมุมกล้อง
 */
import { useEffect, useRef, useState } from 'react';

export default function Customizer3D({ model, baseColor = '#1E293B', textColor = '#FFFFFF', height = 420 }) {
  const host = useRef(null);
  const api = useRef(null);
  const [nogl, setNogl] = useState(false);

  useEffect(() => {
    let alive = true, cleanup = () => {};
    Promise.all([import('three'), import('three/addons/controls/OrbitControls.js'), import('three/addons/environments/RoomEnvironment.js')])
      .then(([THREE, { OrbitControls }, { RoomEnvironment }]) => {
        if (!alive || !host.current) return;
        try {
          const el = host.current;
          const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
          renderer.setPixelRatio(Math.min(2, devicePixelRatio));
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          el.appendChild(renderer.domElement);
          const scene = new THREE.Scene();
          const pm = new THREE.PMREMGenerator(renderer);
          scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
          scene.add(new THREE.DirectionalLight(0xffffff, 1.4).translateX(40).translateY(-60).translateZ(90));
          const cam = new THREE.PerspectiveCamera(32, 1, 1, 5000);
          cam.up.set(0, 0, 1);
          const ctl = new OrbitControls(cam, renderer.domElement);
          ctl.enableDamping = true; ctl.autoRotate = true; ctl.autoRotateSpeed = 1.2; ctl.enablePan = false;
          ctl.addEventListener('start', () => { ctl.autoRotate = false; });
          const group = new THREE.Group(); scene.add(group);
          const matB = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.55, metalness: 0.02 });
          const matT = new THREE.MeshStandardMaterial({ color: textColor, roughness: 0.45, metalness: 0.02 });
          const meshB = new THREE.Mesh(new THREE.BufferGeometry(), matB), meshT = new THREE.Mesh(new THREE.BufferGeometry(), matT);
          group.add(meshB, meshT);
          let fitted = 0;
          const size = () => {
            const w = el.clientWidth || 400, h = el.clientHeight || height;
            renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
          };
          size();
          const ro = new ResizeObserver(size); ro.observe(el);
          let raf = 0;
          const tick = () => { raf = requestAnimationFrame(tick); ctl.update(); renderer.render(scene, cam); };
          tick();
          const geo = arr => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); g.computeVertexNormals(); return g; };
          api.current = {
            setModel(m) {
              meshB.geometry.dispose(); meshT.geometry.dispose();
              meshB.geometry = geo(m.base); meshT.geometry = geo(m.text);
              group.rotation.x = m.sign ? Math.PI / 2 : 0;
              const span = Math.max(m.size.x, m.size.y, 20);
              // ตั้งกล้องใหม่เมื่อขนาดชิ้นงานเปลี่ยนมาก (พิมพ์ทีละตัวไม่กระตุก)
              if (!fitted || Math.abs(span - fitted) / fitted > 0.35) {
                fitted = span;
                const d = span * 1.55;
                cam.position.set(d * 0.12, -d * 0.9, d * 0.75); ctl.target.set(0, 0, m.sign ? m.size.y / 2 : 0); cam.near = d / 50; cam.far = d * 20; cam.updateProjectionMatrix();
              }
            },
            setColors(b, t) { matB.color.set(b); matT.color.set(t); },
          };
          cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); pm.dispose(); meshB.geometry.dispose(); meshT.geometry.dispose(); el.removeChild(renderer.domElement); api.current = null; };
          if (model) api.current.setModel(model);
        } catch (e) { console.warn('Customizer3D', e); setNogl(true); }
      });
    return () => { alive = false; cleanup(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (model) api.current?.setModel(model); }, [model]);
  useEffect(() => { api.current?.setColors(baseColor, textColor); }, [baseColor, textColor]);

  return (
    <div className="cz-view" ref={host} style={{ height }} role="img" aria-label="ตัวอย่างชิ้นงาน 3 มิติ ลากเพื่อหมุนดู">
      {nogl && <p className="muted cz-nogl">เบราว์เซอร์นี้แสดงภาพ 3 มิติไม่ได้ แต่ยังสั่งซื้อได้ตามปกติ</p>}
      <span className="cz-hint">ลากเพื่อหมุน • เลื่อนเพื่อซูม</span>
    </div>
  );
}
