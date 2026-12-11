/**
 * @file src/components/explore/ExploreFinder.jsx
 * @description แถบค้นหาติดหัวของหน้า /explore: ช่องค้นหา, แผงตัวกรอง (หมวด/วัสดุ/ระดับร้าน) และเม็ดยาประเภทรายการ
 * @access Public
 * @dependencies src/lib/explore-filter.js (MATS, TIERS, KINDS), src/data/catalog.js (CATEGORIES)
 */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { SearchIcon } from '../Icons.jsx';
import { CATEGORY_HINT } from '../../data/catalog.js';
import { useCategories } from '../CategorySelect.jsx';   // หมวดค่าเริ่มต้น + หมวดที่ร้านเพิ่มเอง
import { KINDS, MATS, TIERS } from '../../lib/explore-filter.js';
import { useTyped } from '../../hooks/useExploreFeed.js';
import { EASE } from './ExploreCards.jsx';

/** แถวปุ่มเม็ดยา 1 กลุ่ม — ปุ่มแรกล้างกลุ่มนั้น / กดปุ่มที่เลือกอยู่ซ้ำ = ยกเลิก */
function Pills({ label, all, opts, value, onChange }) {
  return (
    <div className="pills" role="group" aria-label={label}>
      <span className="pills-k">{label}</span>
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)}>{all}</button>
      {opts.map(([v, l, hint]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(value === v ? null : v)}>
          {l}{hint && <small>{hint}</small>}
        </button>
      ))}
    </div>
  );
}

/**
 * @param {object} props
 * @param {object} props.f ค่าตัวกรอง { q, cat, mat, tier, kind } และตัวตั้งค่า { setQ, setCat, setMat, setTier, setKind }
 * @param {number} props.count จำนวนรายการที่ตรงเงื่อนไข (ปุ่ม "ดู N รายการ")
 * @param {boolean} props.active มีตัวกรองใดทำงานอยู่
 * @param {() => void} props.clearAll ล้างตัวกรองทั้งหมด
 * @param {() => void} props.onForYou กดแท็บ "สำหรับคุณ" (ยังไม่ล็อกอิน → พาไปเข้าสู่ระบบ)
 */
export default function ExploreFinder({ f, count, active, clearAll, onForYou }) {
  const categories = useCategories();
  const { q, setQ, cat, setCat, mat, setMat, tier, setTier, kind, setKind } = f;
  const [panel, setPanel] = useState(false);
  const finderRef = useRef(null);
  const reduce = useReducedMotion();
  const typed = useTyped(reduce || panel || !!q);
  const nActive = [cat, mat, tier].filter(Boolean).length;

  // [PROCESS] แผงตัวกรองปิดเองเมื่อคลิกที่ใดก็ได้นอกกล่องค้นหา
  useEffect(() => {
    if (!panel) return;
    const off = e => { if (!finderRef.current?.contains(e.target)) setPanel(false); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [panel]);

  return (
    <div className="bar">
      <div className="wrap">
        <div className={`finder${panel ? ' is-open' : ''}`} ref={finderRef} onKeyDown={e => { if (e.key === 'Escape') { setPanel(false); e.currentTarget.querySelector('input').blur(); } }}>
          <label className="search">
            <SearchIcon />
            <input type="search" placeholder={typed ? `ลองค้น “${typed}”` : 'ค้นหาชื่องาน วัสดุ ร้าน หรือจังหวัด'} aria-label="ค้นหาผลงาน" value={q}
              aria-expanded={panel} aria-controls="exPanel"
              onFocus={() => setPanel(true)} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { setPanel(false); e.currentTarget.blur(); } }} />
            <button type="button" className={`f-toggle${nActive ? ' on' : ''}`} aria-expanded={panel} aria-controls="exPanel" onClick={() => setPanel(o => !o)}>
              ตัวกรอง{nActive > 0 && <b className="mono">{nActive}</b>}
            </button>
          </label>
          <AnimatePresence>
            {panel && (
              <motion.div id="exPanel" className="f-panel" role="region" aria-label="ตัวกรองผลงาน"
                initial={reduce ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: EASE }}>
                <Pills label="หมวดหมู่" all="ทั้งหมด" opts={categories.map(c => [c, c, CATEGORY_HINT[c]])} value={cat} onChange={setCat} />
                <Pills label="วัสดุ" all="ทุกวัสดุ" opts={MATS.map(([k]) => [k, k])} value={mat} onChange={setMat} />
                <Pills label="ระดับร้าน" all="ทั้งหมด" opts={TIERS} value={tier} onChange={setTier} />
                <div className="f-foot">
                  {active && <button className="clear-btn" type="button" onClick={clearAll}>ล้างทั้งหมด</button>}
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => setPanel(false)}>ดู <span className="mono">{count}</span> รายการ</button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="pills kind-pills" role="group" aria-label="ประเภทรายการ">
          <button type="button" aria-pressed={kind === 'foryou'} onClick={onForYou}>สำหรับคุณ (AI แนะนำ)</button>
          <button type="button" aria-pressed={!kind} onClick={() => setKind(null)}>ทั้งหมด</button>
          {KINDS.map(([v, l]) => <button key={v} type="button" aria-pressed={kind === v} onClick={() => setKind(kind === v ? null : v)}>{l}</button>)}
        </div>
      </div>
    </div>
  );
}
