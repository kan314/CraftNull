/**
 * @file src/components/quote/EssentialChoices.jsx
 * @description การ์ดหลัก 2 ใบของหน้า /quote (ขั้นที่ 2): "วัสดุและสี" และ "คุณภาพงานพิมพ์ + จำนวน"
 * @access Public
 * @dependencies src/lib/quote-presets.js, src/components/quote/MaterialSelector.jsx, SpecOptions.jsx, NoShopNotice.jsx
 */
import MaterialSelector from './MaterialSelector.jsx';
import NoShopNotice from './NoShopNotice.jsx';
import { ColorOptions, QtyInput, TechNote } from './SpecOptions.jsx';
import { presetLayer } from '../../lib/pricing.js';
import { PRINT_PRESETS, presetOf, presetPatch } from '../../lib/quote-presets.js';

/** การ์ด A: วัสดุยอดนิยม 3 ตัว + สี (วัสดุอื่นกางดูได้) */
export function MaterialCard({ S, set, quote, user, model, isFdm, onAi }) {
  return (
    <section className="ex-card" aria-labelledby="ex-mat">
      <header><h2 id="ex-mat">วัสดุและสี</h2><button type="button" className="ex-link" onClick={onAi}>ให้ AI ช่วยเลือก</button></header>
      <MaterialSelector value={S.mat} avail={quote.matAvail} onPick={code => set({ mat: code })} />
      {quote.noShopMat && <NoShopNotice code={S.mat} user={user}
        spec={model ? { x: model.dims.x, y: model.dims.y, z: model.dims.z, volume: model.volume, qty: S.qty, nozzle: isFdm ? S.nozzle : undefined } : {}} />}
      {!quote.noShopMat && <ColorOptions shopMats={quote.shopMats} colorHex={quote.colorHex} onPick={hex => set({ colorHex: hex })} />}
    </section>
  );
}

/**
 * การ์ด B: ปุ่มคุณภาพ 3 แบบ + จำนวนชิ้น
 * [RULE] ตัวเลขชั้นพิมพ์บนปุ่มตามหัวฉีดที่เลือก (หัว 0.4 = 0.20 / 0.12 / 0.20) / SLA และ SLS ไม่มีให้เลือก
 */
export function PresetCard({ S, set, quote, isFdm, setQty, multi, plan }) {
  const on = presetOf(S, quote.qualityOn);
  return (
    <section className="ex-card" aria-labelledby="ex-pre">
      <header><h2 id="ex-pre">คุณภาพงานพิมพ์</h2>{isFdm && !on && <span className="ex-custom">ตั้งเอง: ชั้น {quote.lh} mm, infill {S.infill}%</span>}</header>
      {isFdm ? (
        <div className="ex-presets" role="radiogroup" aria-labelledby="ex-pre">
          {Object.entries(PRINT_PRESETS).map(([k, p]) => (
            <button key={k} type="button" role="radio" aria-checked={on === k} onClick={() => set(presetPatch(k))}>
              <b>{p.label}{p.tag && ` (${p.tag})`}</b>
              <small><span className="mono">{presetLayer(S.nozzle, p.quality)}</span> mm, infill <span className="mono">{p.infill}%</span>{p.walls > 2 && ', ผนังหนา'}</small>
            </button>
          ))}
        </div>
      ) : <TechNote mat={S.mat} />}
      <QtyInput qty={S.qty} setQty={setQty} multi={multi} plan={plan} />
    </section>
  );
}
