/**
 * @file src/lib/customizer.js
 * @description สร้างโมเดล 3 มิติของสินค้าที่ลูกค้าปรับแต่งเอง (ป้ายชื่อ / พวงกุญแจ / ป้ายตั้งโต๊ะ)
 * @access Public
 * @dependencies ไม่มี (ใช้แค่ไลบรารีภายนอก)
 *
 * วิธีทำ (ไม่ต้องแปลงฟอนต์เป็นไฟล์ 3D จึงพิมพ์ภาษาไทยได้ทุกตัว):
 *   1. วาดข้อความ/รูปโลโก้ลงผืนผ้าใบ 2D ความละเอียด RES จุดต่อมิลลิเมตร
 *   2. จุดที่มีหมึก = ความนูน (หรือร่องจม) / รูปไล่ระดับ = ความสูง 4 ระดับตามความเข้มของสี
 *   3. รวมจุดติดกันเป็นกล่องสี่เหลี่ยม → สามเหลี่ยม (หน่วย mm) แยก 2 ชิ้น: base (สีพื้น) และ text (สีตัวอักษร)
 * ผลลัพธ์ใช้ทั้งแสดงผล three.js และไฟล์ STL ที่แนบให้ร้าน (2 ไฟล์ = พิมพ์ 2 สีด้วย AMS ได้)
 */
export const RES = 4;   // 0.25 mm ต่อจุด
export const FONT_OPTS = [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono'], ['bold', 'Bold']];
export const STYLE_OPTS = [['raised', 'ตัวอักษรนูนติดฐาน'], ['engrave', 'แกะสลักจม'], ['cutout', 'ตัดเป็นพวงกุญแจอัตโนมัติ']];
export const TEMPLATE_OPTS = [['keychain', 'พวงกุญแจ (มีรูคล้อง)'], ['nameplate', 'ป้ายชื่อแผ่นเรียบ'], ['sign', 'ป้ายตั้งโต๊ะ (มีขาตั้งด้านหลัง)']];
const FONT_CSS = {
  sans: px => `600 ${px}px "IBM Plex Sans Thai", "Inter", sans-serif`,
  serif: px => `600 ${px}px "Noto Serif Thai", "Times New Roman", serif`,
  mono: px => `500 ${px}px "JetBrains Mono", "IBM Plex Sans Thai", monospace`,
  bold: px => `700 ${px}px "IBM Plex Sans Thai", "Inter", sans-serif`,
};
export const DEFAULT_CUSTOM = { text: '', font: 'sans', size_mm: 9, depth_mm: 1.2, style: 'raised', image: null, image_mode: 'line', image_scale: 0.8 };

export async function fontsReady(font = 'sans') {
  try { await document.fonts.load(FONT_CSS[font](40), 'กขABC'); } catch { /* ใช้ฟอนต์สำรอง */ }
}

/* โหลดรูปจาก data URL */
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('เปิดรูปนี้ไม่ได้')); i.src = src; });

/* ไฟล์ PNG/SVG ของลูกค้า → PNG ขาวดำ ย่อเหลือด้านยาว 220 px (เก็บในตะกร้าและส่งให้ร้านได้) */
export async function prepareImage(file) {
  if (!/^image\/(png|svg\+xml)$/.test(file.type)) throw new Error('รองรับไฟล์ .png หรือ .svg เท่านั้น');
  if (file.size > 4 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 4 MB');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    const w0 = img.naturalWidth || 300, h0 = img.naturalHeight || 300, k = 220 / Math.max(w0, h0);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // พื้นโปร่งใส = ขาว (ไม่นูน)
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) { const l = Math.round(d.data[i] * 0.299 + d.data[i + 1] * 0.587 + d.data[i + 2] * 0.114); d.data[i] = d.data[i + 1] = d.data[i + 2] = l; }
    g.putImageData(d, 0, 0);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- สร้างโมเดล ---------- */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }

/* ระยะห่าง (จุด) จากหมึกที่ใกล้สุด — chamfer 2 รอบ ใช้ขยายขอบพวงกุญแจ */
function distance(mask, W, H) {
  const INF = 1e9, d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? INF : d[y * W + x]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
  }
  return d;
}

/* ตาราง "ความสูงต่อจุด" (mm) → กล่องสี่เหลี่ยม: รวมแนวนอนเป็นแถบ แล้วรวมแถบที่ซ้อนกันแนวตั้ง */
function boxes(grid, W, H, z0, out) {
  let open = new Map();
  const emit = r => out.push([r.x0, r.y0, r.x1, r.y1, z0, z0 + r.h]);
  for (let y = 0; y <= H; y++) {
    const next = new Map();
    if (y < H) {
      let x = 0;
      while (x < W) {
        const h = grid[y * W + x];
        if (h <= 0) { x++; continue; }
        let e = x + 1;
        while (e < W && grid[y * W + e] === h) e++;
        const k = `${x},${e},${h}`, prev = open.get(k);
        if (prev) { prev.y1 = y + 1; next.set(k, prev); open.delete(k); }
        else next.set(k, { x0: x, x1: e, y0: y, y1: y + 1, h });
        x = e;
      }
    }
    open.forEach(emit);
    open = next;
  }
}

/* กล่อง → สามเหลี่ยม (x,y,z mm) ทิศหน้าตัดออกด้านนอก */
function tris(list, W, H, out) {
  const s = 1 / RES;
  for (const [x0, y0, x1, y1, za, zb] of list) {
    const X0 = x0 * s, X1 = x1 * s, Y0 = (H - y1) * s, Y1 = (H - y0) * s;   // ผ้าใบ y ลง → โมเดล y ขึ้น
    const v = [[X0, Y0, za], [X1, Y0, za], [X1, Y1, za], [X0, Y1, za], [X0, Y0, zb], [X1, Y0, zb], [X1, Y1, zb], [X0, Y1, zb]];
    for (const [a, b, c, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])
      out.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
  }
}

/* โมเดลจากค่าที่ร้านตั้ง (cfg) + ค่าที่ลูกค้าเลือก (c) → { base, text: Float32Array, size: {x,y,z} mm, warn } */
export async function buildModel(cfg, c) {
  const style = c.style || 'raised', T = cfg.thickness_mm || 3, depth = c.depth_mm || 1;
  const text = (c.text || '').trim(), img = c.image ? await loadImg(c.image) : null;
  const font = FONT_CSS[c.font] || FONT_CSS.sans;
  let px = Math.round((c.size_mm || 9) * RES);
  const [, mg] = canvas(4, 4);
  const measure = () => { mg.font = font(px); const m = mg.measureText(text || ' '); return { w: Math.ceil(m.width), a: Math.ceil(m.actualBoundingBoxAscent || px * 0.8), d: Math.ceil(m.actualBoundingBoxDescent || px * 0.2) }; };

  const cut = style === 'cutout';
  const margin = 2 * RES, hole = cfg.template === 'keychain' || cut;
  const holeR = 2.2 * RES, ringR = 4.6 * RES;
  let W, H, areaX, areaW, warn = '';
  let tm = measure();
  const imgH = img ? Math.round((cut ? Math.max(tm.a + tm.d, 12 * RES) : cfg.height_mm * RES - 2 * margin) * (c.image_scale || 0.8)) : 0;
  const imgW = img ? Math.round(imgH * img.naturalWidth / img.naturalHeight) : 0;
  if (cut) {
    // พวงกุญแจตัดตามตัวอักษร: ขนาดแผ่นตามข้อความ + ห่วงคล้องด้านซ้าย
    W = Math.round(ringR * 2 + imgW + (text ? tm.w : 0) + margin * 4); H = Math.round(Math.max(tm.a + tm.d, imgH, ringR * 2) + margin * 4);
    areaX = Math.round(ringR * 2 + margin); areaW = W - areaX - margin;
  } else {
    W = Math.round(cfg.width_mm * RES); H = Math.round(cfg.height_mm * RES);
    areaX = margin + (hole ? Math.round(ringR * 2) : 0); areaW = W - areaX - margin;
    // ข้อความยาวเกินแผ่น → ย่อขนาดตัวอักษรให้พอดี
    const room = areaW - (img ? imgW + margin : 0);
    if (text && tm.w > room) { px = Math.max(8, Math.floor(px * room / tm.w)); tm = measure(); warn = 'ข้อความยาวเกินป้าย ระบบย่อตัวอักษรให้พอดีแล้ว'; }
    if (text && tm.a + tm.d > H - 2 * margin) { px = Math.max(8, Math.floor(px * (H - 2 * margin) / (tm.a + tm.d))); tm = measure(); warn = 'ตัวอักษรสูงเกินป้าย ระบบย่อให้พอดีแล้ว'; }
  }

  // ---- ลวดลาย (ความสูงต่อจุด เป็นจำนวนเต็ม 1–4 ระดับ) ----
  const [cv, g] = canvas(W, H);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const contentW = (img ? imgW : 0) + (text ? tm.w : 0) + (img && text ? margin : 0);
  let x = areaX + Math.max(0, Math.round((areaW - contentW) / 2));
  if (img) { g.drawImage(img, x, Math.round((H - imgH) / 2), imgW, imgH); x += imgW + margin; }
  const lvl = new Uint8Array(W * H);
  if (img) {
    const d = g.getImageData(0, 0, W, H).data;
    for (let i = 0; i < lvl.length; i++) {
      const dark = 1 - d[i * 4] / 255;
      lvl[i] = c.image_mode === 'gray' ? Math.round(dark * 4) : dark > 0.5 ? 4 : 0;
    }
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  }
  if (text) {
    g.fillStyle = '#000'; g.font = font(px); g.textBaseline = 'alphabetic';
    g.fillText(text, x, Math.round((H + tm.a - tm.d) / 2));
    const d = g.getImageData(0, 0, W, H).data;
    for (let i = 0; i < lvl.length; i++) if (d[i * 4] < 128) lvl[i] = 4;
  }
  void cv;

  // ---- รูปทรงแผ่น ----
  const outline = new Uint8Array(W * H);
  const cy = H / 2, hx = ringR + margin * (cut ? 1 : 0.5);
  const inHole = (x, y) => hole && (x + 0.5 - hx) ** 2 + (y + 0.5 - cy) ** 2 < holeR ** 2;
  if (cut) {
    const d = distance(lvl, W, H), grow = 2 * RES;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      outline[i] = (d[i] <= grow || (x + 0.5 - hx) ** 2 + (y + 0.5 - cy) ** 2 <= ringR ** 2) && !inHole(x, y) ? 1 : 0;
    }
    // ห่วงต้องต่อกับตัวอักษร: เติมสะพานแนวนอนจากห่วงถึงหมึกแรก
    let first = W;
    for (let i = 0; i < lvl.length; i++) if (lvl[i]) first = Math.min(first, i % W);
    for (let y = Math.round(cy - 1.5 * RES); y < Math.round(cy + 1.5 * RES); y++) for (let x = Math.round(hx); x < Math.min(W, first + 1); x++) if (!inHole(x, y)) outline[y * W + x] = 1;
  } else {
    const r = Math.min(H / 2, (cfg.template === 'keychain' ? H / 2 : 3 * RES));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const qx = Math.max(r - x - 0.5, 0, x + 0.5 - (W - r)), qy = Math.max(r - y - 0.5, 0, y + 0.5 - (H - r));
      outline[y * W + x] = qx * qx + qy * qy <= r * r && !inHole(x, y) ? 1 : 0;
    }
  }
  if (!lvl.some(Boolean)) warn = warn || 'ใส่ข้อความหรือรูปเพื่อดูลายบนชิ้นงาน';

  // ---- แยกชิ้น: base (สีพื้น) / text (สีตัวอักษร) ----
  const step = depth / 4, base = [], top = [], baseGrid = new Float32Array(W * H), textGrid = new Float32Array(W * H);
  for (let i = 0; i < lvl.length; i++) {
    if (!outline[i]) continue;
    const l = lvl[i];
    if (style === 'engrave') {
      baseGrid[i] = l ? +(T - l * step).toFixed(3) : T;                  // ร่องจมตามความเข้ม
      if (l) textGrid[i] = +(l * step / 2).toFixed(3);                    // เติมสีตัวอักษรครึ่งร่อง (ยังเห็นเป็นร่อง)
    } else {
      baseGrid[i] = T;
      if (l) textGrid[i] = +(l * step).toFixed(3);
    }
  }
  boxes(baseGrid, W, H, 0, base);
  if (style === 'engrave') {
    const tz = [];
    // ชิ้นสีตัวอักษรเริ่มที่ก้นร่องของแต่ละจุด: จัดกลุ่มตามระดับก้นร่อง
    for (let l = 1; l <= 4; l++) {
      const gL = new Float32Array(W * H);
      for (let i = 0; i < lvl.length; i++) if (outline[i] && lvl[i] === l) gL[i] = textGrid[i];
      const part = []; boxes(gL, W, H, +(T - l * step).toFixed(3), part); tz.push(...part);
    }
    top.push(...tz);
  } else boxes(textGrid, W, H, T, top);
  if (cfg.template === 'sign' && !cut) base.push([0, H - Math.round(3 * RES), W, H, -12, 0]);   // ขาตั้งด้านหลังป้าย

  const b = [], t = [];
  tris(base, W, H, b); tris(top, W, H, t);
  // จัดกึ่งกลางที่จุด 0
  const ox = W / RES / 2, oy = H / RES / 2;
  for (const arr of [b, t]) for (let i = 0; i < arr.length; i += 3) { arr[i] -= ox; arr[i + 1] -= oy; }
  const zMax = style === 'engrave' ? T : T + depth;
  return { base: new Float32Array(b), text: new Float32Array(t), size: { x: +(W / RES).toFixed(1), y: +(H / RES).toFixed(1), z: +zMax.toFixed(1) }, warn, sign: cfg.template === 'sign' && !cut };
}

/* สามเหลี่ยม → ไฟล์ STL แบบไบนารี */
export function toSTL(pos, name = 'craftnull') {
  const n = pos.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  for (let i = 0; i < Math.min(80, name.length); i++) dv.setUint8(i, name.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const p = i => pos[t * 9 + i];
    const ux = p(3) - p(0), uy = p(4) - p(1), uz = p(5) - p(2), vx = p(6) - p(0), vy = p(7) - p(1), vz = p(8) - p(2);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const v of [nx, ny, nz]) { dv.setFloat32(o, v, true); o += 4; }
    for (let i = 0; i < 9; i++) { dv.setFloat32(o, p(i), true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Blob([buf], { type: 'model/stl' });
}

/* รวมไฟล์ที่จะแนบให้ร้าน: base + text (สองสี) หรือรวมเป็นไฟล์เดียว */
export async function stlFiles(cfg, custom, baseName) {
  const m = await buildModel(cfg, custom);
  const safe = baseName.replace(/[^\w-]+/g, '-').replace(/-+/g, '-').slice(0, 40) || 'custom';
  const out = [new File([toSTL(m.base, safe + '-base')], `${safe}-base.stl`, { type: 'model/stl' })];
  if (m.text.length) out.push(new File([toSTL(m.text, safe + '-text')], `${safe}-text.stl`, { type: 'model/stl' }));
  return out;
}
