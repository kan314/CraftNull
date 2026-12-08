/**
 * @file src/components/ArtSVG.jsx
 * @description วาดรูปผลงานด้วยโค้ด
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * ร้านส่วนใหญ่ยังไม่ได้อัปโหลดรูปถ่ายจริง เราจึง "วาด" ชิ้นงานเป็นรูป SVG จากข้อมูล (ทรง สี ความหนาชั้น)
 *   - ถ้าผลงานมี image_url (รูปที่เก็บในฐานข้อมูล) → แสดงรูปนั้นในกรอบเดียวกัน
 *   - ถ้าไม่มี → วาดทรง + เงา + เส้นชั้นพิมพ์ให้ดูเหมือนรูปถ่าย
 */
import { useId } from 'react';

/* Procedural "photo" of a printed part — placeholder until shops upload real showcase images. */

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return '#' + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

function shapePath(shape, cx, base, w, h) {
  const L = cx - w / 2, R = cx + w / 2, T = base - h;
  switch (shape) {
    case 'vase': return { d: `M${cx - w * .26} ${base} L${cx + w * .26} ${base} C${cx + w * .62} ${base - h * .38} ${cx + w * .04} ${base - h * .62} ${cx + w * .2} ${T} L${cx - w * .2} ${T} C${cx - w * .04} ${base - h * .62} ${cx - w * .62} ${base - h * .38} ${cx - w * .26} ${base} Z`, facets: [`M${cx} ${base} C${cx + w * .2} ${base - h * .4} ${cx - w * .12} ${base - h * .65} ${cx} ${T}`] };
    case 'lamp': return { d: `M${L + w * .12} ${base} L${R - w * .12} ${base} L${R - w * .02} ${base - h * .5} L${R - w * .2} ${T} L${L + w * .2} ${T} L${L + w * .02} ${base - h * .5} Z`, facets: [`M${cx - w * .12} ${base} L${cx - w * .05} ${base - h * .5} L${cx - w * .1} ${T}`, `M${cx + w * .2} ${base} L${cx + w * .25} ${base - h * .5} L${cx + w * .18} ${T}`] };
    case 'gear': {
      const r = Math.min(w, h) / 2, cy = base - r, teeth = 14; let d = '';
      for (let i = 0; i < teeth * 2; i++) {
        const a = i / (teeth * 2) * Math.PI * 2, rr = i % 2 ? r * .84 : r;
        d += `${i ? 'L' : 'M'}${cx + Math.cos(a) * rr} ${cy + Math.sin(a) * rr} `;
        const a2 = (i + .5) / (teeth * 2) * Math.PI * 2;
        d += `L${cx + Math.cos(a2) * rr} ${cy + Math.sin(a2) * rr} `;
      }
      d += `Z M${cx + r * .28} ${cy} A${r * .28} ${r * .28} 0 1 0 ${cx - r * .28} ${cy} A${r * .28} ${r * .28} 0 1 0 ${cx + r * .28} ${cy} Z`;
      return { d, facets: [`M${cx + r * .62} ${cy} A${r * .62} ${r * .62} 0 1 0 ${cx - r * .62} ${cy} A${r * .62} ${r * .62} 0 1 0 ${cx + r * .62} ${cy}`] };
    }
    case 'bracket': {
      const t = h * .28;
      return { d: `M${L} ${base} L${R} ${base} L${R} ${base - t} L${L + t} ${base - t} L${L + t} ${T} L${L} ${T} Z M${R - w * .18} ${base - t / 2} m-${t * .22} 0 a${t * .22} ${t * .22} 0 1 0 ${t * .44} 0 a${t * .22} ${t * .22} 0 1 0 -${t * .44} 0 Z M${L + t / 2} ${T + h * .2} m-${t * .22} 0 a${t * .22} ${t * .22} 0 1 0 ${t * .44} 0 a${t * .22} ${t * .22} 0 1 0 -${t * .44} 0 Z`, facets: [`M${L + t} ${base - t} L${L + t * .55} ${base - t * .55}`] };
    }
    case 'box': return { d: `M${L + 6} ${T + h * .16} L${R - 6} ${T + h * .16} Q${R} ${T + h * .16} ${R} ${T + h * .16 + 6} L${R} ${base - 6} Q${R} ${base} ${R - 6} ${base} L${L + 6} ${base} Q${L} ${base} ${L} ${base - 6} L${L} ${T + h * .16 + 6} Q${L} ${T + h * .16} ${L + 6} ${T + h * .16} Z M${L - 3} ${T} L${R + 3} ${T} L${R + 3} ${T + h * .2} L${L - 3} ${T + h * .2} Z`, facets: [`M${L + w * .15} ${base - h * .3} L${R - w * .15} ${base - h * .3}`] };
    case 'figure': { const hr = w * .22; return { d: `M${cx - w * .36} ${base} C${cx - w * .4} ${base - h * .45} ${cx - w * .18} ${base - h * .62} ${cx} ${base - h * .62} C${cx + w * .18} ${base - h * .62} ${cx + w * .4} ${base - h * .45} ${cx + w * .36} ${base} Z M${cx + hr} ${T + hr} A${hr} ${hr} 0 1 0 ${cx - hr} ${T + hr} A${hr} ${hr} 0 1 0 ${cx + hr} ${T + hr} Z`, facets: [`M${cx - w * .12} ${base} L${cx - w * .08} ${base - h * .3}`, `M${cx + w * .12} ${base} L${cx + w * .08} ${base - h * .3}`] }; }
    case 'planter': return { d: `M${L + w * .14} ${base} L${R - w * .14} ${base} L${R} ${T} L${L} ${T} Z`, facets: [`M${L} ${T} L${cx - w * .1} ${base}`, `M${cx - w * .1} ${base} L${cx + w * .05} ${T}`, `M${cx + w * .05} ${T} L${cx + w * .26} ${base}`, `M${cx + w * .26} ${base} L${R} ${T}`] };
    case 'hook': default: { const t = w * .2; return { d: `M${cx - t / 2} ${T} L${cx + t / 2} ${T} L${cx + t / 2} ${base - w * .5} A${w * .3} ${w * .3} 0 0 0 ${cx + w * .4} ${base - w * .45} L${cx + w * .4} ${base - w * .7} L${cx + w * .4 + t} ${base - w * .7} L${cx + w * .4 + t} ${base - w * .45} A${w * .3 + t} ${w * .3 + t} 0 0 1 ${cx - t / 2} ${base - w * .5} Z`, facets: [] }; }
  }
}

export default function ArtSVG({ item, label = item.title, cover = false }) {
  // cover: เต็มกรอบที่สัดส่วนต่างจากรูป (ตัดขอบส่วนเกิน ไม่เหลือช่องว่าง) — ใช้กับการ์ดที่ล็อกสัดส่วนไว้
  const fit = cover ? 'xMidYMid slice' : undefined;
  const id = 'a' + useId().replace(/:/g, '');
  const W = 200, H = Math.round(W * (Number(item.ratio) || 1)), base = H - 30;
  // a stored picture (from the database) goes in the same <svg> box, so every card style still applies
  if (item.image_url) {
    return (
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={fit} role="img" aria-label={label}>
        <rect width={W} height={H} fill={item.bg || '#E9ECF0'} />
        <image href={item.image_url} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
      </svg>
    );
  }
  const w = 100, h = Math.min(H - 70, ['gear', 'box', 'bracket'].includes(item.shape) ? w * .95 : H * .68);
  const { d, facets } = shapePath(item.shape, W / 2, base, w, h);
  const c = item.color, lineGap = Math.max(1.6, (parseFloat(item.layer_height_mm) || 0.2) * 11);   // สินค้าที่ไม่ผูกผลงานไม่มีความหนาชั้น → ใช้ 0.2 mm
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={fit} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="1"><stop offset="0" stopColor={shade(c, .28)} /><stop offset=".45" stopColor={c} /><stop offset="1" stopColor={shade(c, -.38)} /></linearGradient>
        <pattern id={`${id}p`} width="8" height={lineGap} patternUnits="userSpaceOnUse"><rect width="8" height={lineGap * .45} fill={shade(c, -.5)} opacity=".16" /></pattern>
        <radialGradient id={`${id}s`}><stop offset="0" stopColor="#0F172A" stopOpacity=".22" /><stop offset="1" stopColor="#0F172A" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={shade(item.bg, .35)} /><stop offset="1" stopColor={shade(item.bg, -.06)} /></linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}b)`} />
      <rect y={base - 4} width={W} height={H - base + 4} fill={shade(item.bg, -.08)} />
      <ellipse cx={W / 2} cy={base + 2} rx={w * .62} ry="9" fill={`url(#${id}s)`} />
      <path d={d} fill={`url(#${id}g)`} fillRule="evenodd" />
      <path d={d} fill={`url(#${id}p)`} fillRule="evenodd" />
      {facets.map((f, i) => <path key={i} d={f} fill="none" stroke={shade(c, -.45)} strokeOpacity=".35" strokeWidth="1.2" />)}
    </svg>
  );
}
// คอมโพเนนต์วาดรูปภาพโมเดลและภาพประกอบชิ้นงานด้วย SVG โดยไม่โหลดไฟล์รูปจากภายนอก
