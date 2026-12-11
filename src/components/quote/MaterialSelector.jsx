/**
 * @file src/components/quote/MaterialSelector.jsx
 * @description ขั้นเลือกวัสดุในหน้า /quote: การ์ดวัสดุ FDM 3 ตัวแรกที่มีร้าน + ปุ่ม "ดูวัสดุอื่น" (แท็บ FDM / SLA / SLS / CNC และคุณสมบัติวัสดุ)
 *              และ MaterialGuide คุณสมบัติวัสดุแบบพับเก็บ
 * @access Public
 * @dependencies materials_catalog (ผ่าน src/data/catalog.js — MATERIAL_INFO / MATERIAL_LIST / TECHS)
 */
import { useState } from 'react';
import CncTab from '../cnc/CncTab.jsx';
import { MATERIAL_INFO, MATERIAL_LIST, techOf, TECHS } from '../../data/catalog.js';

/** แสดงวัสดุที่มีร้านพร้อมพิมพ์กี่ตัวก่อนกด "ดูวัสดุเพิ่มเติม" */
const SHOW_FIRST = 3;
const RATES = [['strength', 'ความแข็งแรง'], ['heat', 'ทนความร้อน'], ['uv', 'ทนแดด UV'], ['flex', 'ความยืดหยุ่น']];

/**
 * [RULE] เรียง "วัสดุที่มีร้านพร้อมพิมพ์" ขึ้นก่อน (ร้านมากก่อน) แสดงแค่ 3 ตัวแรกที่มีร้าน ที่เหลือซ่อนในปุ่ม "+ ดูวัสดุอื่น"
 * [RULE] วัสดุที่ยังไม่มีร้านรับยังกดเลือกดูสเปกและราคาประเมินได้ — สั่งซื้อไม่ได้จนกว่าจะมีร้านเปิดให้บริการ
 * @param {object} props
 * @param {string} props.value รหัสวัสดุที่เลือก เช่น PLA
 * @param {Record<string, {n:number, shops:string[], colors:string[]}>} props.avail จาก materialAvailability()
 * @param {(code:string) => void} props.onPick
 */
export default function MaterialSelector({ value, avail, onPick }) {
  const tech = techOf(value);
  const [more, setMore] = useState(false);
  const byShops = t => { const order = MATERIAL_LIST.filter(c => techOf(c) === t); return [...order].sort((a, b) => (avail[b]?.n || 0) - (avail[a]?.n || 0) || order.indexOf(a) - order.indexOf(b)); };
  // [PROCESS] แถวหลัก = FDM ที่มีร้าน 3 ตัว (ยังไม่มีร้านเลย = 3 ตัวแรก) / เลือกวัสดุอื่นไว้แล้วพับ → แสดงตัวนั้นต่อท้าย
  const fdm = byShops('FDM'), live = fdm.filter(c => avail[c]?.n);
  const top = (live.length ? live : fdm).slice(0, SHOW_FIRST);
  const main = more || top.includes(value) ? top : [...top, value];
  const rest = byShops(tech).filter(c => !top.includes(c));
  const techShops = t => new Set(MATERIAL_LIST.filter(c => techOf(c) === t).flatMap(c => avail[c]?.shops || [])).size;
  // เปลี่ยนเทคโนโลยี → เลือกวัสดุตัวแรกที่มีร้านให้อัตโนมัติ
  const pickTech = t => {
    if (t === tech) return;
    const opts = MATERIAL_LIST.filter(c => techOf(c) === t);
    onPick(opts.find(c => avail[c]?.n) || opts[0]);
  };
  const card = c => {
    const info = MATERIAL_INFO[c], a = avail[c] || { n: 0, colors: [] };
    return (
      <button key={c} type="button" role="radio" aria-checked={c === value} className={`mopt${a.n ? '' : ' is-none'}`} onClick={() => onPick(c)}>
        <span className="mo-top"><b>{info.name}</b>
          {a.colors.length > 0 && <span className="mo-dots" aria-hidden="true">{a.colors.slice(0, 4).map(h => <i key={h} style={{ background: h }} />)}</span>}
        </span>
        <span className="mo-tags">{info.tags.slice(0, 2).map(t => <span key={t}>{t}</span>)}</span>
        <span className={`mo-av${a.n ? ' on' : ''}`}>{a.n ? `${a.n} ร้านพิมพ์ได้` : 'ยังไม่มีร้านให้บริการ'}</span>
      </button>
    );
  };
  return (
    <div>
      <div className="mgrid is-top" role="radiogroup" aria-label="วัสดุยอดนิยม">{main.map(card)}</div>
      <button type="button" className="m-more" aria-expanded={more} onClick={() => setMore(m => !m)}>
        {more ? 'ซ่อนวัสดุอื่น' : '+ ดูวัสดุอื่น'} <span aria-hidden="true">{more ? '▴' : '▾'}</span></button>
      {more && <div className="m-other">
        <div className="tech-tabs" role="tablist" aria-label="เทคโนโลยีการพิมพ์">
          {Object.entries(TECHS).map(([k, label]) => {
            const n = techShops(k);
            return (
              <button key={k} type="button" role="tab" aria-selected={k === tech} onClick={() => pickTech(k)}>
                <b>{label}</b><small>{n ? `${n} ร้านให้บริการ` : 'ยังไม่มีร้าน'}</small>
              </button>
            );
          })}
        </div>
        <CncTab />
        {rest.length > 0 && <div className="mgrid" role="radiogroup" aria-label={`วัสดุอื่น ${TECHS[tech]}`}>{rest.map(card)}</div>}
        <MaterialGuide code={value} />
      </div>}
    </div>
  );
}

/** คุณสมบัติวัสดุแบบพับเก็บ: กางเมื่อกดเท่านั้น (คะแนน 1–5 ดาว, ทนความร้อน, ผนังบางสุด, เครื่องที่ร้านต้องมี) */
export function MaterialGuide({ code }) {
  const [open, setOpen] = useState(false);
  const info = MATERIAL_INFO[code];
  if (!info) return null;
  const needs = [info.needsEnclosure && 'เครื่องตู้ปิด', info.needsHardened && 'หัวฉีดเหล็กแข็ง', info.minNozzleC && `หัวพิมพ์ร้อน ${info.minNozzleC}°C ขึ้นไป`].filter(Boolean);
  return (
    <div className="mguide">
      <p className="mg-desc"><b>{info.name}</b> {info.full && <span className="muted">({info.full})</span>} {info.desc}</p>
      <button type="button" className="mg-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        ดูคุณสมบัติวัสดุ & การใช้งาน <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="mc-detail">
          <dl className="mc-rates">
            {RATES.map(([k, l]) => (
              <div key={k}><dt>{l}</dt><dd><span className="bars" aria-label={`${info.rate[k]} จาก 5`}>{[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= info.rate[k] ? 'f' : ''} />)}</span></dd></div>
            ))}
          </dl>
          <dl className="mc-spec">
            {info.heatC != null && <div><dt>ทนความร้อนถึง</dt><dd className="mono">~{info.heatC}°C</dd></div>}
            {info.minWall != null && <div><dt>ผนังบางสุด</dt><dd className="mono">{info.minWall} mm</dd></div>}
            <div><dt>ผิวงาน</dt><dd>{info.finish}</dd></div>
            {needs.length > 0 && <div><dt>ร้านต้องมี</dt><dd>{needs.join(', ')}</dd></div>}
          </dl>
          {info.guide && <p className="mg-use"><b>คำแนะนำการใช้งาน</b> {info.guide}</p>}
        </div>
      )}
    </div>
  );
}
