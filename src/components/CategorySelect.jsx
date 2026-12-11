/**
 * @file src/components/CategorySelect.jsx
 * @description เลือกหมวดหมู่ผลงาน + ตัวเลือกท้ายสุด "+ เพิ่มหมวดหมู่ใหม่" (เปิดช่องพิมพ์สั้น ๆ แล้วเลือกหมวดใหม่ให้อัตโนมัติ)
 *              และ useCategories() — รายชื่อหมวดจากเซิร์ฟเวอร์ (โหลดครั้งเดียว ใช้ร่วมทุกหน้า)
 * @access Public (เพิ่มหมวดต้องล็อกอิน — เซิร์ฟเวอร์ตรวจ)
 * @dependencies src/lib/api.js, src/lib/toast.jsx — API: GET/POST /api/categories (server/categories.js)
 *
 * <CategorySelect id value onChange />
 * [RULE] ชื่อซ้ำแบบไม่สนตัวพิมพ์ → เซิร์ฟเวอร์คืนหมวดเดิม แล้วเลือกตัวนั้นแทน (ไม่สร้างซ้ำ)
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import './category-select.css';

const DEFAULTS = ['Smart Home', 'อะไหล่วิศวกรรม', 'Mixed Media', 'โมเดลตั้งโชว์'];
const ADD = '__add__';
let names = DEFAULTS, loading = null;
const subs = new Set();
const emit = () => subs.forEach(f => f());
function load() {
  loading ||= api('/api/categories').then(list => { if (Array.isArray(list) && list.length) { names = list.map(c => c.name); emit(); } }).catch(() => { loading = null; });
  return loading;
}
const subscribe = f => { subs.add(f); load(); return () => subs.delete(f); };

/** รายชื่อหมวดทั้งหมด (ค่าเริ่มต้นก่อน แล้วตามลำดับที่เพิ่ม) */
export const useCategories = () => useSyncExternalStore(subscribe, () => names, () => names);

export default function CategorySelect({ id, value, onChange, className = 'input' }) {
  const toast = useToast();
  const list = useCategories();
  const [adding, setAdding] = useState(false), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (!adding) setDraft(''); }, [adding]);
  const opts = list.includes(value) || !value ? list : [...list, value];
  const add = async () => {
    const name = draft.replace(/\s+/g, ' ').trim();
    if (name.length < 2) { toast('ชื่อหมวดหมู่อย่างน้อย 2 ตัวอักษร'); return; }
    setBusy(true);
    try {
      const c = await api('/api/categories', { body: { name } });
      if (!names.includes(c.name)) { names = [...names, c.name]; emit(); }
      onChange(c.name);
      setAdding(false);
      toast(c.existed ? `มีหมวด “${c.name}” อยู่แล้ว เลือกให้แล้ว` : `เพิ่มหมวด “${c.name}” แล้ว`);
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <select id={id} className={className} value={adding ? ADD : value} onChange={e => (e.target.value === ADD ? setAdding(true) : (setAdding(false), onChange(e.target.value)))}>
        {opts.map(c => <option key={c} value={c}>{c}</option>)}
        <option value={ADD}>+ เพิ่มหมวดหมู่ใหม่</option>
      </select>
      {adding && (
        <span className="cat-add">
          <input className="input" aria-label="ชื่อหมวดหมู่ใหม่" placeholder="เช่น ของเล่นเด็ก" maxLength={40} autoFocus value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') setAdding(false); }} />
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={add}>+ เพิ่ม</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAdding(false)} aria-label="ยกเลิกการเพิ่มหมวดหมู่">ยกเลิก</button>
        </span>
      )}
    </>
  );
}
