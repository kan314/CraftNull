/**
 * @file src/components/dashboard/CollabQueue.jsx
 * @description งานลูกค้าที่อนุญาตให้โชว์ผลงาน (พร้อมเผยแพร่) — ร้านกด "เผยแพร่เป็นผลงานร้าน" 1 คลิก
 * @access Private (Seller — เจ้าของร้าน) · ใช้ใน src/components/dashboard/WorksPanel.jsx
 * @dependencies src/lib/api.js, src/lib/toast.jsx, src/components/ArtSVG.jsx
 *               API: GET /api/seller/works/collab · POST /api/seller/works/collab/:code (server/collab.js)
 *
 * [RULE] ใช้รูป QC ของออเดอร์ (ไม่มีรูป = ทรงจำลอง) · ไม่แนบไฟล์ 3 มิติของลูกค้า (Zero Raw File Access)
 * [RULE] ไม่มีงานรอ = ไม่แสดงส่วนนี้เลย (ไม่รกหน้า)
 * [RULE] ก่อนเผยแพร่: ไม่มีปุ่มเปลี่ยนรูป/อัปโหลด — ทำได้หลังเผยแพร่ในรายการ "ผลงานของร้าน" (โชว์ได้ 7 วัน)
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import ArtSVG from '../ArtSVG.jsx';
import CategorySelect from '../CategorySelect.jsx';

/* [RULE] ร้านต้องกดรับภายใน 7 วันหลังลูกค้าอนุญาต (server/collab.js) — "กดรับภายใน: 6 วัน 23 ชม." */
function leftText(iso) {
  const ms = Math.max(0, new Date(iso) - Date.now()), d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.ceil(ms % 36e5 / 6e4);
  return `กดรับภายใน: ${d ? `${d} วัน ${h} ชม.` : h ? `${h} ชม. ${m} นาที` : `${m} นาที`}`;
}

export default function CollabQueue({ onPublished }) {
  const toast = useToast();
  const [list, setList] = useState(null), [busy, setBusy] = useState(''), [cat, setCat] = useState({});
  const load = useCallback(() => api('/api/seller/works/collab').then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  if (!list?.length) return null;
  const publish = async c => {
    setBusy(c.order_id);
    try {
      await api(`/api/seller/works/collab/${encodeURIComponent(c.order_id)}`, { body: { category: cat[c.order_id] || 'Mixed Media' } });
      setList(l => l.filter(x => x.order_id !== c.order_id));
      toast(`เผยแพร่ผลงาน Collab กับ ${c.credit} แล้ว — แสดงถาวร เปลี่ยนรูปได้ในรายการผลงานของร้าน`);
      onPublished?.();
    } catch (e) { toast(e.message); load(); }
    finally { setBusy(''); }
  };
  return (
    <div className="collab-q" aria-labelledby="collab-q-h">
      <h3 id="collab-q-h">งานลูกค้าที่อนุญาตให้โชว์ผลงาน (พร้อมเผยแพร่) <span className="mono">{list.length}</span></h3>
      <ul>
        {list.map(c => (
          <li key={c.order_id}>
            <div className="works-art">
              {c.photo_url ? <img decoding="async" src={c.photo_url} alt={`รูปชิ้นงานจริงก่อนส่ง ${c.file}`} loading="lazy" />
                : <ArtSVG item={{ shape: c.shape, color: c.color_hex, bg: '#E9ECF0', title: c.file }} label="" />}
            </div>
            <div className="works-meta">
              <strong className="collab-q-title" title={c.file}>{c.file}</strong>
              <span className="muted">{c.material} · <span className="mono">{c.layer}</span> มม. · <span className="collab-q-dot" style={{ background: c.color_hex }} aria-hidden="true" />{c.color}</span>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><span className="collab-pill">Collab กับ {c.credit}</span>
                {c.pending_expires_at && <span className="badge mono collab-left">{leftText(c.pending_expires_at)}</span>}</span>
            </div>
            <div className="works-act">
              <label className="sr-only" htmlFor={`cq-${c.order_id}`}>หมวดหมู่ผลงาน</label>
              <CategorySelect id={`cq-${c.order_id}`} className="input collab-q-cat" value={cat[c.order_id] || 'Mixed Media'} onChange={v => setCat(x => ({ ...x, [c.order_id]: v }))} />
              <button type="button" className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => publish(c)}>
                {busy === c.order_id ? 'กำลังเผยแพร่…' : 'เผยแพร่เป็นผลงานร้าน'}
              </button>
              <span className="mono muted collab-q-code">{c.order_id}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
