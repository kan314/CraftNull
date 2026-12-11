/**
 * @file src/components/ModelPreview.jsx
 * @description โมเดล 3D หมุนได้ในหน้าแรก — เคสเซ็นเซอร์จากโค้ด หรือโมเดลตามเทศกาลที่แอดมินตั้งไว้ (GET /api/hero-3d)
 * @access Public
 * @dependencies src/lib/preview-scene.js, src/lib/hero-3d.js, src/lib/geometry.js (decodeMesh — โหลดเฉพาะเมื่อมีโมเดลอัปโหลด)
 *
 * <ModelPreview />                        หน้าแรก: อ่านค่าจากเซิร์ฟเวอร์เอง
 * <ModelPreview config={c} geometry={g} /> หน้าแอดมิน: พรีวิวค่าที่ยังไม่บันทึก (g = BufferGeometry หน่วย มม. แกน Y ขึ้น)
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
import { fmtDims, HERO_DEFAULT } from '../lib/hero-3d.js';

const matIndex = name => Math.max(0, MATS.findIndex(x => x.name === name));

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

/* เบราว์เซอร์ว่างแล้ว หรือไม่เกิน 1 วินาที (Safari ไม่มี requestIdleCallback) */
const afterPaint = () => new Promise(ok => (window.requestIdleCallback ? window.requestIdleCallback(ok, { timeout: 1000 }) : setTimeout(ok, 200)));

export default function ModelPreview({ config: cfgProp = null, geometry: geoProp = null }) {
  const cvRef = useRef(null);
  const api = useRef({ setMat() {}, turn() {}, reset() {}, setAuto() {} });
  const [cfg, setCfg] = useState(cfgProp);
  const [geo, setGeo] = useState({ ready: false, g: null });
  const [mat, setMat] = useState(matIndex((cfgProp || HERO_DEFAULT).default_material));
  const [auto, setAuto] = useState(true);
  const m = MATS[mat];
  const c = cfg || HERO_DEFAULT;

  // [PROCESS] หน้าแรก: ดึงค่าโมเดลที่แอดมินตั้งไว้ — ดึงไม่ได้ = ใช้เคสเซ็นเซอร์เดิม
  useEffect(() => {
    if (cfgProp) { setCfg(cfgProp); return undefined; }
    let alive = true;
    fetch('/api/hero-3d', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : HERO_DEFAULT)).catch(() => HERO_DEFAULT)
      .then(x => { if (alive) setCfg(x); });
    return () => { alive = false; };
  }, [cfgProp]);
  useEffect(() => { if (cfg) setMat(matIndex(cfg.default_material)); }, [cfg?.default_material]);   // eslint-disable-line react-hooks/exhaustive-deps

  // [PROCESS] รูปทรง: แอดมินส่งมาตรง ๆ / โหลดเมช CNM1 จาก model_url / ไม่มี = null (วาดเคสเซ็นเซอร์)
  useEffect(() => {
    if (geoProp) { setGeo({ ready: true, g: geoProp }); return undefined; }
    if (!cfg) return undefined;
    if (!cfg.model_url) { setGeo({ ready: true, g: null }); return undefined; }
    let alive = true;
    Promise.all([fetch(cfg.model_url).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))), import('../lib/geometry.js')])
      .then(([buf, { decodeMesh }]) => decodeMesh(buf))
      .then(g => { if (alive) setGeo({ ready: true, g }); },
        e => { console.warn('hero mesh', e); if (alive) { setCfg({ ...HERO_DEFAULT }); setGeo({ ready: true, g: null }); } });
    return () => { alive = false; };
  }, [cfg?.model_url, geoProp]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { api.current.setMat(mat); }, [mat]);
  useEffect(() => { api.current.setAuto(auto); }, [auto]);

  useEffect(() => {
    if (!geo.ready) return undefined;
    let alive = true, cleanup = () => {};
    // [PROCESS] รอให้ข้อความและเลย์เอาต์ขึ้นก่อน แล้วค่อยโหลด three.js
    afterPaint().then(() => Promise.all([import('three'), import('three/addons/environments/RoomEnvironment.js')])).then(([THREE, { RoomEnvironment }]) => {
      if (!alive) return;
      try { cleanup = buildPreviewScene(THREE, RoomEnvironment, cvRef.current, api, mat, auto, geo.g); } catch (e) { console.warn('ModelPreview', e); /* no WebGL: the studio backdrop stays */ }
    });
    return () => { alive = false; cleanup(); };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo]);

  return (
    <div className="mp">
      <div className="mp-top">
        <span className="mp-file"><b title={c.display_file_name}>{c.display_file_name}</b><span className="mono">{fmtDims(c)}</span></span>
        <span className="mp-live"><i aria-hidden="true" />ตัวอย่างโมเดล 3D</span>
      </div>
      <div className="mp-view">
        <canvas ref={cvRef} aria-label={`โมเดลตัวอย่าง ${c.display_file_name} ลากเพื่อหมุนดูรอบด้าน`} role="img" />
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
