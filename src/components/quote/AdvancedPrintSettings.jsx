/**
 * @file src/components/quote/AdvancedPrintSettings.jsx
 * @description "ตั้งค่าขั้นสูง (Advanced)" ในหน้า /quote (เฉพาะ FDM): หัวฉีด, ความสูงชั้น, Infill, ลายไส้ใน, ผนัง, Support
 * @access Public
 * @dependencies shop_machine_nozzles (หัวฉีดที่ร้านมีจริง ผ่าน shopNozzles), ตารางค่าใน src/lib/pricing.js
 */
import { INFILL_PATTERNS, INFILL_STEPS, layersFor, nKey, NOZZLE_SIZES, NOZZLE_USE, WALL_OPTS } from '../../lib/pricing.js';

/** ปุ่มตัวเลือกเล็ก: ตัวที่ใช้ไม่ได้เป็นสีเทา + คำอธิบายเมื่อชี้ */
function Pills({ items, value, onPick, label }) {
  return (
    <div className="pills" role="radiogroup" aria-label={label}>
      {items.map(it => (
        <button key={it.key} type="button" role="radio" aria-checked={it.key === value} aria-disabled={it.off || undefined}
          className={it.off ? 'is-off' : ''} title={it.tip || undefined} onClick={() => !it.off && onPick(it.key)}>
          {it.label}{it.sub && <small>{it.sub}</small>}
        </button>
      ))}
    </div>
  );
}

/**
 * [RULE] หัวฉีดอิงจากหัวที่ร้านที่เลือกมีจริง (shop_machine_nozzles) — หัวที่ร้านไม่มีกดไม่ได้
 *        หัว 1.0 mm แสดงเฉพาะเมื่อร้านมี / ไม่มีร้าน (haveNz = null) = เลือกได้ทุกขนาดเพื่อดูราคาประเมิน
 * [RULE] ความสูงชั้นที่เลือกได้เปลี่ยนตามหัวฉีด (layersFor) / เปลี่ยนหัวแล้วชั้นเดิมใช้ไม่ได้ → กลับไปตามปุ่มความละเอียด
 * [RULE] Infill 100% = ทึบตัน ไม่มีลายไส้ใน
 * @param {object} props
 * @param {object} props.S สเปกปัจจุบัน
 * @param {(patch:object) => void} props.set
 * @param {Record<string, boolean>|null} props.haveNz หัวฉีดที่ร้านมี (key = '0.4')
 * @param {string} props.lh ความสูงชั้นที่ใช้จริง เช่น '0.20'
 * @param {string} props.shopName
 */
export default function AdvancedPrintSettings({ S, set, haveNz, lh, shopName }) {
  const pickNozzle = d => set({ nozzle: d, layer: S.layer && layersFor(d).includes(S.layer) ? S.layer : null });
  return (
    <details className="adv"><summary>ตั้งค่าขั้นสูง (Advanced)</summary><div className="adv-in">
      <div className="adv-row"><span className="adv-l">ขนาดหัวฉีด (Nozzle) <small>{haveNz ? `ตามหัวที่ ${shopName} มี` : 'ยังไม่มีร้าน แสดงทุกขนาด'}</small></span>
        <Pills label="ขนาดหัวฉีด" value={nKey(S.nozzle)} onPick={k => pickNozzle(Number(k))}
          items={NOZZLE_SIZES.filter(d => d < 1 || haveNz?.['1.0']).map(d => ({ key: nKey(d), label: `${nKey(d)} mm`, sub: NOZZLE_USE[nKey(d)],
            off: haveNz ? !haveNz[nKey(d)] : false, tip: haveNz && !haveNz[nKey(d)] ? 'ร้านนี้ไม่มีหัวฉีดขนาดนี้' : '' }))} /></div>
      <div className="adv-row"><span className="adv-l">ความสูงชั้น (Layer height) <small>หัว {nKey(S.nozzle)} mm พิมพ์ได้ {layersFor(S.nozzle)[0]}–{layersFor(S.nozzle).at(-1)} mm</small></span>
        <Pills label="ความสูงชั้น" value={lh} onPick={v => set({ layer: v })}
          items={layersFor(S.nozzle).map(v => ({ key: v, label: v }))} /></div>
      <div className="adv-row"><span className="adv-l">ความหนาแน่นไส้ใน (Infill)</span>
        <Pills label="ความหนาแน่นไส้ใน" value={S.infill} onPick={v => set({ infill: v })}
          items={(INFILL_STEPS.includes(S.infill) ? INFILL_STEPS : [...INFILL_STEPS, S.infill].sort((a, b) => a - b)).map(v => ({ key: v, label: `${v}%`, sub: v === 100 ? 'ทึบตัน' : '' }))} />
        <Pills label="ลายไส้ใน" value={S.pattern} onPick={v => set({ pattern: v })}
          items={Object.entries(INFILL_PATTERNS).map(([k, v]) => ({ key: k, label: v.label, off: S.infill === 100, tip: S.infill === 100 ? 'ไส้ในทึบตัน ไม่มีลาย' : '' }))} /></div>
      <div className="adv-row"><span className="adv-l">ความหนาผนังรอบนอก (Wall loops)</span>
        <Pills label="จำนวนผนัง" value={Math.min(4, S.walls)} onPick={v => set({ walls: v })}
          items={WALL_OPTS.map(([v, l, sub]) => ({ key: v, label: l, sub }))} /></div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={S.supports} onChange={e => set({ supports: e.target.checked })} /> เผื่อซัพพอร์ต (Support) อัตโนมัติ</label>
    </div></details>
  );
}
