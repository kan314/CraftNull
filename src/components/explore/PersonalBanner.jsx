/**
 * @file src/components/explore/PersonalBanner.jsx
 * @description แถบบาง ๆ เหนือฟีด "สำหรับคุณ": บอกว่าจัดจากอะไร + ปุ่มปรับความชอบ (ปิดได้ เหลือแค่ปุ่มปรับความชอบ)
 * @access Private (User — แสดงเมื่อเซิร์ฟเวอร์ส่ง personal มา)
 * @dependencies src/lib/personal.js, GET /api/explore (personal.categories, personal.province)
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { openOnboarding } from '../../lib/personal.js';
import './for-you.css';

const KEY = 'cn_foryou_tip';   // ปิดแล้วไม่แสดงอีกจนกว่าจะเปิดเบราว์เซอร์ใหม่

/**
 * แถบชวนให้บอกความชอบ — แสดงตลอดจนกว่าจะมีความชอบหรือที่อยู่ (ยังไม่ล็อกอิน → ไปเข้าสู่ระบบก่อน / บัญชีเดิม → เปิดหน้าต่างเลือกเลย)
 * @param {object|null} props.user
 * @param {string} [props.next] กลับมาหน้าไหนหลังเข้าสู่ระบบ
 */
export function InviteBanner({ user, next = '/explore' }) {
  return (
    <div className="fy-tip">
      <p>✨ บอกเราว่าคุณสนใจอะไร แล้วเราจะจัดผลงานและร้านใกล้บ้านขึ้นก่อนให้</p>
      {user ? <button type="button" className="btn btn-primary btn-sm" onClick={openOnboarding}>เลือกสิ่งที่สนใจ</button>
        : <Link className="btn btn-primary btn-sm" to={`/login?next=${encodeURIComponent(next)}`}>เข้าสู่ระบบเพื่อเลือก</Link>}
    </div>
  );
}

export default function PersonalBanner({ personal }) {
  const [hide, setHide] = useState(() => sessionStorage.getItem(KEY) === '1');
  if (hide) return <button type="button" className="fy-edit fy-mini" onClick={openOnboarding}>ปรับความชอบ</button>;
  const { categories: c, province } = personal;
  const what = [c.length && `ชิ้นงานหมวด ${c.join(', ')}`, province && `ร้านผู้ผลิตใกล้${province}`].filter(Boolean).join(' และ');
  return (
    <div className="fy-tip">
      <p>✨ คัดสรร{what} สำหรับคุณ</p>
      <button type="button" className="fy-edit" onClick={openOnboarding}>ปรับความชอบ</button>
      <button type="button" className="fy-x" aria-label="ปิดแถบนี้" onClick={() => { sessionStorage.setItem(KEY, '1'); setHide(true); }}>×</button>
    </div>
  );
}
