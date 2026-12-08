/**
 * @file src/components/SocialIcon.jsx
 * @description ไอคอนช่องทางติดต่อ
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * วาดไอคอน LINE / Facebook / อีเมล ฯลฯ เป็น SVG ไว้ใช้ในส่วนท้ายเว็บและหน้าติดต่อ
 */

/* Simple glyphs for each contact channel, drawn white on the channel colour */
const G = {
  line: <><path d="M12 4.5c-4.7 0-8.5 3-8.5 6.8 0 3.4 3 6.2 7.1 6.7.3.1.6.3.4.9l-.3 1.6c0 .4.3.6.6.4 3.7-2 8.2-5.3 8.9-8.4.2-.4.3-.8.3-1.2 0-3.8-3.8-6.8-8.5-6.8Z" fill="#fff" /><text x="12" y="13.2" textAnchor="middle" fontSize="4.2" fontWeight="800" fill="currentColor" fontFamily="Inter, sans-serif">LINE</text></>,
  facebook: <path d="M13.5 20v-6.5h2.2l.4-2.7h-2.6V9.1c0-.8.3-1.3 1.4-1.3h1.3V5.4c-.3 0-1-.1-2-.1-2.1 0-3.4 1.2-3.4 3.5v2h-2.2v2.7h2.2V20h2.7Z" fill="#fff" />,
  youtube: <><rect x="3.5" y="6.5" width="17" height="11" rx="3.2" fill="#fff" /><path d="m10.3 9.4 4.6 2.6-4.6 2.6V9.4Z" fill="currentColor" /></>,
  tiktok: <><path d="M14.3 4h-2.6v10.6a2.2 2.2 0 1 1-2.2-2.2c.2 0 .4 0 .6.1V9.8l-.6-.1a4.9 4.9 0 1 0 4.8 4.9V9.3a6 6 0 0 0 3.5 1.1V7.8A3.6 3.6 0 0 1 14.3 4Z" fill="#25F4EE" transform="translate(-.5 -.4)" /><path d="M14.3 4h-2.6v10.6a2.2 2.2 0 1 1-2.2-2.2c.2 0 .4 0 .6.1V9.8l-.6-.1a4.9 4.9 0 1 0 4.8 4.9V9.3a6 6 0 0 0 3.5 1.1V7.8A3.6 3.6 0 0 1 14.3 4Z" fill="#FE2C55" transform="translate(.5 .4)" /><path d="M14.3 4h-2.6v10.6a2.2 2.2 0 1 1-2.2-2.2c.2 0 .4 0 .6.1V9.8l-.6-.1a4.9 4.9 0 1 0 4.8 4.9V9.3a6 6 0 0 0 3.5 1.1V7.8A3.6 3.6 0 0 1 14.3 4Z" fill="#fff" /></>,
  instagram: <><rect x="5" y="5" width="14" height="14" rx="4.2" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="12" cy="12" r="3.2" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="16" cy="8" r="1.1" fill="#fff" /></>,
  email: <><rect x="4" y="6.5" width="16" height="11" rx="2" fill="none" stroke="#fff" strokeWidth="1.8" /><path d="m4.8 7.5 7.2 5.3 7.2-5.3" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" /></>,
};

/* mono: one flat colour taken from CSS `color`, for small footer icons */
export default function SocialIcon({ id, color, size = 48, mono = false }) {
  if (mono) color = 'currentColor';
  const bg = id === 'instagram' && !mono ? 'url(#ig-grad)' : color;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ color, flex: 'none' }}>
      {id === 'instagram' && !mono && <defs><linearGradient id="ig-grad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#FEDA75" /><stop offset=".35" stopColor="#FA7E1E" /><stop offset=".65" stopColor="#D62976" /><stop offset="1" stopColor="#4F5BD5" /></linearGradient></defs>}
      <rect width="24" height="24" rx="6" fill={bg} />
      {mono && id === 'tiktok' ? G.tiktok.props.children[2] : G[id]}
    </svg>
  );
}
// ป้ายไอคอนสังคมออนไลน์สำหรับลิงก์ที่จำกัดจำนวนหรือแสดงสไตล์เครือข่ายสังคม
