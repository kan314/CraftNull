/**
 * @file src/components/storefront/StyleDrawer.jsx
 * @description แถบตกแต่งหน้าร้าน: ธีมสี คำแนะนำร้าน ข้อมูล "เกี่ยวกับเรา" เปิด/ปิดส่วนต่าง ๆ ของหน้าร้าน เห็นผลทันทีบนหน้า แล้วกดบันทึกหรือยกเลิก
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/components/Storefront.jsx, src/components/storefront/AboutFields.jsx
 */
import { useEffect, useRef } from 'react';
import { THEMES, TOGGLES } from '../Storefront.jsx';
import { AboutFields } from './AboutFields.jsx';

/* ---------- แถบตกแต่งหน้าร้าน (เห็นผลทันทีบนหน้า) ---------- */
export function StyleDrawer({ open, draft, setDraft, ownerLocation, dirty, onCancel, onSave, busy }) {
  const panel = useRef(null);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const k = e => { if (e.key === 'Escape') onCancel(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [open, onCancel]);
  if (!open) return null;
  const v = draft.visibility;
  return (
    <div className="sf-drawer-wrap" onPointerDown={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <aside className="sf-drawer" role="dialog" aria-modal="true" aria-labelledby="sf-dr-h" tabIndex={-1} ref={panel}>
        <header>
          <h2 id="sf-dr-h">ตกแต่งหน้าร้าน</h2>
          <button type="button" className="sf-x" onClick={onCancel} aria-label="ปิด">×</button>
        </header>
        <div className="sf-dr-body">
          <section>
            <h3>สีธีมหน้าร้าน</h3>
            <p className="muted">ใช้กับปุ่มกด แถบปก และหัวข้อ</p>
            <div className="sf-themes" role="radiogroup" aria-label="สีธีมหน้าร้าน">
              {THEMES.map(([hex, name]) => (
                <button key={hex} type="button" role="radio" aria-checked={draft.theme_color === hex} className={draft.theme_color === hex ? 'on' : ''}
                  onClick={() => setDraft(d => ({ ...d, theme_color: hex }))}>
                  <span className="sf-sw" style={{ background: hex }} /><span>{name}</span><span className="mono">{hex}</span>
                </button>
              ))}
            </div>
          </section>
          <section>
            <h3><label htmlFor="sf-bio">คำแนะนำร้าน</label></h3>
            <textarea id="sf-bio" className="input" rows={3} maxLength={200} value={draft.bio_edit} placeholder={draft.default_bio}
              onChange={e => setDraft(d => ({ ...d, bio_edit: e.target.value }))} aria-describedby="sf-bio-h" />
            <small id="sf-bio-h" className="muted">{draft.bio_edit.trim() ? `${draft.bio_edit.length}/200 ตัวอักษร` : 'ว่างไว้ = ใช้ข้อความเริ่มต้นของระบบ'}</small>
          </section>
          {draft.about && <AboutFields about={draft.about} onChange={setDraft} />}
          <section>
            <h3>สิ่งที่ลูกค้าเห็น</h3>
            <ul className="sf-toggles">
              {TOGGLES.map(([k, label, hint]) => (
                <li key={k}>
                  <div><span id={`sf-t-${k}`}>{label}</span><small>{k === 'show_location' && !ownerLocation ? 'ร้านเลือกไม่เปิดเผยที่ตั้งไว้ในหน้าตั้งค่าร้าน' : hint}</small></div>
                  <button type="button" role="switch" aria-checked={v[k]} aria-labelledby={`sf-t-${k}`} className={`sf-switch${v[k] ? ' on' : ''}`}
                    onClick={() => setDraft(d => ({ ...d, visibility: { ...d.visibility, [k]: !d.visibility[k] } }))}><i /></button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" disabled={!dirty || busy} onClick={onSave}>{busy ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่าหน้าร้าน'}</button>
        </footer>
      </aside>
    </div>
  );
}
