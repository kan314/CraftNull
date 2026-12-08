/**
 * @file src/components/ModelPreview.jsx
 * @description โมเดลเคสเซ็นเซอร์หมุนได้ในหน้าแรก
 * @access Public
 * @dependencies src/lib/preview-scene.js
 *
 * วาดด้วย three.js: ไฟสตูดิโอ + แสงสะท้อนห้อง พื้นรับเงา และเคสเซ็นเซอร์ 84 × 62 × 38 มม.
 * (ฐาน + ฝา ลบมุม, รูน็อตเคาเตอร์บอร์พร้อมหัวน็อต, ร่องระบายอากาศด้านข้างและบนฝา,
 * ซี่โครงรับแรงข้างใน, ช่องเลนส์เซ็นเซอร์) สร้างจากโค้ดทั้งหมด ไม่โหลดไฟล์
 * ลากเพื่อหมุนดู เลือกวัสดุแล้วสี ความเงา และราคาตัวอย่างเปลี่ยนตาม (เป็นตัวอย่าง ไม่ได้คิดจากร้านจริง)
 * หยุดวาดเมื่อเลื่อนพ้นจอ เพื่อประหยัดแบตเตอรี่
 */
import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';

/* Hero: a 3D model preview under studio light, the way the quote page shows an uploaded file.
   Drag or use the buttons to turn it; the material chips change the surface, layer lines and estimate. */
import { buildPreviewScene, MATS } from '../lib/preview-scene.js';

function Price({ to }) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(to);
  const from = useRef(to);
  useEffect(() => {
    if (reduce) { setV(to); from.current = to; return; }
    const c = animate(from.current, to, { duration: 0.6, ease: [0.16, 1, 0.3, 1], onUpdate: n => { from.current = n; setV(n); } });
    return () => c.stop();
  }, [to, reduce]);
  return <>฿{v.toFixed(2)}</>;
}

export default function ModelPreview() {
  const cvRef = useRef(null);
  const api = useRef({ setMat() {}, turn() {}, reset() {}, setAuto() {} });
  const [mat, setMat] = useState(1);
  const [auto, setAuto] = useState(true);
  const m = MATS[mat];

  useEffect(() => { api.current.setMat(mat); }, [mat]);
  useEffect(() => { api.current.setAuto(auto); }, [auto]);

  useEffect(() => {
    let alive = true, cleanup = () => {};
    Promise.all([import('three'), import('three/addons/environments/RoomEnvironment.js')]).then(([THREE, { RoomEnvironment }]) => {
      if (!alive) return;
      try { cleanup = buildPreviewScene(THREE, RoomEnvironment, cvRef.current, api, mat, auto); } catch (e) { console.warn('ModelPreview', e); /* no WebGL: the studio backdrop stays */ }
    });
    return () => { alive = false; cleanup(); };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mp">
      <div className="mp-top">
        <span className="mp-file"><b>smart_sensor_housing_v3.step</b><span className="mono">84 × 62 × 38 มม.</span></span>
        <span className="mp-live"><i aria-hidden="true" />ตัวอย่างโมเดล 3D</span>
      </div>
      <div className="mp-view">
        <canvas ref={cvRef} aria-label="โมเดลเคสเซ็นเซอร์ตัวอย่าง ลากเพื่อหมุนดูรอบด้าน" role="img" />
        <span className="mp-badge mp-b1"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 8.2 2.6 2.6L12 5.4" /></svg>ตรวจคุณภาพก่อนส่งทุกชิ้น</span>
        <span className="mp-badge mp-b2"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 4.5h8v6h-8zM9.5 7h3l2 2v1.5h-5" /><circle cx="4.5" cy="11.5" r="1.3" /><circle cx="12" cy="11.5" r="1.3" /></svg>พร้อมส่งใน 2–3 วัน</span>
        <div className="mp-ctrl" role="group" aria-label="หมุนมุมมอง">
          <button type="button" onClick={() => api.current.turn(-1)} aria-label="หมุนซ้าย 45 องศา"><svg viewBox="0 0 16 16"><path d="M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.6h2.6" /></svg></button>
          <button type="button" onClick={() => setAuto(a => !a)} aria-pressed={auto} className={auto ? 'on' : ''}>{auto ? 'หยุดหมุน' : 'หมุน 360°'}</button>
          <button type="button" onClick={() => api.current.turn(1)} aria-label="หมุนขวา 45 องศา"><svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v2.6h-2.6" /></svg></button>
          <button type="button" onClick={() => api.current.reset()} aria-label="กลับมุมเริ่มต้น"><svg viewBox="0 0 16 16"><path d="M8 2.5v3M8 10.5v3M2.5 8h3M10.5 8h3" /><circle cx="8" cy="8" r="2" /></svg></button>
        </div>
      </div>
      <div className="mp-foot">
        <div className="mp-mats" role="radiogroup" aria-label="เลือกวัสดุ">
          {MATS.map((x, i) => (
            <button key={x.id} type="button" role="radio" aria-checked={i === mat} className={i === mat ? 'on' : ''} onClick={() => setMat(i)}>
              <i style={{ background: x.color }} aria-hidden="true" />{x.name}
            </button>
          ))}
        </div>
        <p className="mp-note">{m.note}</p>
        <dl className="mp-spec">
          <div><dt>ความละเอียดชั้น</dt><dd className="mono">{m.layer} มม.</dd></div>
          <div><dt>เวลาพิมพ์</dt><dd>{m.time}</dd></div>
          <div><dt>ราคาประเมิน</dt><dd className="mono mp-price"><Price to={m.price} /></dd></div>
        </dl>
      </div>
    </div>
  );
}
// แสดงโมเดลตัวอย่าง 3 มิติและภาพเคลื่อนไหวแบบรีแล็กซ์บนหน้าแรก
