/**
 * @file server/site-hero.js
 * @description โมเดล 3D ที่หมุนอยู่ในการ์ดหน้าแรก (Hero 3D Showcase) — แอดมินเปลี่ยนเป็นโมเดลตามเทศกาลได้ ค่าเก็บถาวรในฐานข้อมูล
 * @access Public GET /api/hero-3d, GET /api/hero-3d/mesh
 *         Private (SUPER_ADMIN + Sudo ทุกครั้ง) PUT /api/admin/hero-3d, DELETE /api/admin/hero-3d (รีเซ็ตกลับโมเดลเริ่มต้น)
 * @dependencies server/http.js, server/admin-guard.js, server/storage.js, src/lib/hero-3d.js
 *               ตาราง: site_hero_config (แถวเดียว id = 1), admin_audit_logs
 *
 * [RULE] เก็บแค่ "เมชแสดงผล" CNM1 ที่หน้าแอดมินแปลงจากไฟล์ .glb/.stl/.3mf แล้ว (src/lib/geometry.js encodeMesh)
 *        ไม่เก็บไฟล์ต้นฉบับ — ไฟล์เมชผ่าน server/storage.js (driver db/local/s3/remote เหมือนไฟล์อื่น)
 * [RULE] ไม่มีแถว / model_url = null → หน้าแรกวาดเคสเซ็นเซอร์ smart_sensor_housing_v3.step จากโค้ดตามเดิม
 * [RULE] ขนาด X × Y × Z (มม.) วัดจากเมชในหน้าแอดมิน แอดมินแก้ทับได้ — เซิร์ฟเวอร์ตรวจแค่ช่วงตัวเลข
 */
import { HttpError, json, readJson, text } from './http.js';
import { audit, requireSudo, requireSuper } from './admin-guard.js';
import { deleteBlob, putBlob, readBlob } from './storage.js';
import { HERO_DEFAULT, HERO_MATERIALS } from '../src/lib/hero-3d.js';
const MAX_MESH = 8 * 1024 * 1024;   // เมชแสดงผลไม่ควรเกิน 8 MB (≈ 600k สามเหลี่ยม)

/* ค่าที่หน้าเว็บใช้ — model_url ติดเวอร์ชันเพื่อให้เบราว์เซอร์เก็บแคชได้นานโดยไม่ค้างของเก่า */
function heroOut(r) {
  if (!r) return { ...HERO_DEFAULT };
  const has = Boolean(r.mesh_key || r.mesh_bytes || r.has_mesh);
  return {
    model_url: has ? `/api/hero-3d/mesh?v=${new Date(r.updated_at).getTime()}` : null,
    display_file_name: r.display_file_name, default_material: r.default_material,
    dim_x_mm: Number(r.dim_x_mm), dim_y_mm: Number(r.dim_y_mm), dim_z_mm: Number(r.dim_z_mm), updated_at: r.updated_at,
  };
}
export async function loadHero(db) {
  const { rows: [r] } = await db.query(
    `SELECT display_file_name, dim_x_mm, dim_y_mm, dim_z_mm, default_material, updated_at, mesh_key,
            (mesh_bytes IS NOT NULL) AS has_mesh FROM site_hero_config WHERE id = 1`);
  return heroOut(r);
}

/* [RULE] ตรวจโครงไฟล์ CNM1 ก่อนเก็บ: หัวไฟล์ ความยาว และดัชนีไม่ชี้ออกนอกจำนวนจุด */
export function checkMesh(buf) {
  if (buf.length < 36 || buf.length > MAX_MESH || buf.toString('latin1', 0, 4) !== 'CNM1') throw new HttpError(400, 'ไฟล์เมชไม่ถูกต้อง');
  const nv = buf.readUInt32LE(4), ni = buf.readUInt32LE(8), posBytes = nv * 6, pad = (4 - (posBytes % 4)) % 4;
  if (!nv || !ni || ni % 3 || buf.length !== 36 + posBytes + pad + ni * 4) throw new HttpError(400, 'ไฟล์เมชไม่ถูกต้อง');
  const idx = new Uint32Array(buf.buffer.slice(buf.byteOffset + 36 + posBytes + pad, buf.byteOffset + buf.length));
  for (let i = 0; i < idx.length; i++) if (idx[i] >= nv) throw new HttpError(400, 'ไฟล์เมชไม่ถูกต้อง');
  return buf;
}

/* ตรวจค่าที่แอดมินส่งมา */
function readConfig(body) {
  const name = text(body?.display_file_name, 120);
  if (!name || /[\\/<>\u0000-\u001f]/.test(name)) throw new HttpError(400, 'ใส่ชื่อไฟล์ที่จะแสดง (ไม่เกิน 120 ตัวอักษร ห้ามมี / \\ < >)');
  const dims = ['dim_x_mm', 'dim_y_mm', 'dim_z_mm'].map(k => Number(body?.[k]));
  if (dims.some(n => !Number.isFinite(n) || n < 0.1 || n > 5000)) throw new HttpError(400, 'ขนาด X / Y / Z ต้องอยู่ระหว่าง 0.1 – 5,000 มม.');
  const mat = String(body?.default_material || '');
  if (!HERO_MATERIALS.includes(mat)) throw new HttpError(400, `วัสดุเริ่มต้นต้องเป็น ${HERO_MATERIALS.join(' / ')}`);
  return { name, dims: dims.map(n => Math.round(n * 100) / 100), mat };
}

/* [PROCESS] บันทึก: (ถ้ามีเมชใหม่) เขียนไฟล์ก่อน → Sudo + upsert + audit ในธุรกรรมเดียว → สำเร็จแล้วค่อยลบเมชเก่า / พังกลางทางลบเมชใหม่ */
async function saveHero(db, req, user, body) {
  const c = readConfig(body);
  const mesh = body?.mesh_b64 ? checkMesh(Buffer.from(String(body.mesh_b64), 'base64')) : null;
  const blob = mesh ? await putBlob('meshes', mesh, 'cnm') : null;
  try {
    const old = await db.transaction(async tx => {
      await requireSudo(tx, req, user, { write: true });
      const { rows: [prev] } = await tx.query('SELECT display_file_name, dim_x_mm, dim_y_mm, dim_z_mm, default_material, mesh_key, (mesh_bytes IS NOT NULL) AS has_mesh FROM site_hero_config WHERE id = 1 FOR UPDATE');
      if (!mesh && !prev?.mesh_key && !prev?.has_mesh) throw new HttpError(400, 'อัปโหลดไฟล์โมเดลก่อน (.glb / .stl / .3mf)');
      // [RULE] ไม่มีเมชใหม่ = แก้ชื่อ/ขนาด/วัสดุของแถวเดิม (CHECK ของ INSERT ตรวจก่อน ON CONFLICT จึงแยกเป็น UPDATE)
      if (!mesh) {
        await tx.query(
          `UPDATE site_hero_config SET display_file_name = $1, dim_x_mm = $2, dim_y_mm = $3, dim_z_mm = $4, default_material = $5,
                  updated_at = now(), updated_by = $6 WHERE id = 1`, [c.name, ...c.dims, c.mat, user.id]);
      } else {
        await tx.query(
          `INSERT INTO site_hero_config (id, display_file_name, dim_x_mm, dim_y_mm, dim_z_mm, default_material, mesh_bytes, mesh_key, updated_at, updated_by)
           VALUES (1, $1, $2, $3, $4, $5, $6, $7, now(), $8)
           ON CONFLICT (id) DO UPDATE SET display_file_name = $1, dim_x_mm = $2, dim_y_mm = $3, dim_z_mm = $4, default_material = $5,
             mesh_bytes = $6, mesh_key = $7, updated_at = now(), updated_by = $8`,
          [c.name, ...c.dims, c.mat, blob.bytes ?? null, blob.key ?? null, user.id]);
      }
      await audit(tx, req, user.id, 'HERO_3D_UPDATE', 'site_hero_config', 1,
        prev ? { display_file_name: prev.display_file_name, dims: [prev.dim_x_mm, prev.dim_y_mm, prev.dim_z_mm].map(Number), default_material: prev.default_material } : null,
        { display_file_name: c.name, dims: c.dims, default_material: c.mat, new_mesh_bytes: mesh?.length || 0 });
      return prev;
    });
    if (mesh && old?.mesh_key) await deleteBlob(old.mesh_key).catch(() => {});
  } catch (e) {
    if (blob?.key) await deleteBlob(blob.key).catch(() => {});
    throw e;
  }
}

/* [PROCESS] รีเซ็ต: ลบแถว (หน้าแรกกลับไปวาดเคสเซ็นเซอร์จากโค้ด) + ลบเมชในคลังไฟล์ */
async function resetHero(db, req, user) {
  const key = await db.transaction(async tx => {
    await requireSudo(tx, req, user, { write: true });
    const { rows: [prev] } = await tx.query('DELETE FROM site_hero_config WHERE id = 1 RETURNING display_file_name, mesh_key');
    await audit(tx, req, user.id, 'HERO_3D_RESET', 'site_hero_config', 1, prev ? { display_file_name: prev.display_file_name } : null, { display_file_name: HERO_DEFAULT.display_file_name });
    return prev?.mesh_key;
  });
  if (key) await deleteBlob(key).catch(() => {});
}

export async function handleSiteHero(db, req, res, parts) {
  if (parts[0] === 'hero-3d' && req.method === 'GET') {
    if (parts.length === 1) { res.setHeader('Cache-Control', 'no-cache'); return json(res, 200, await loadHero(db)), true; }
    if (parts.length !== 2 || parts[1] !== 'mesh') return false;
    const { rows: [r] } = await db.query('SELECT mesh_bytes, mesh_key FROM site_hero_config WHERE id = 1');
    if (!r || (!r.mesh_bytes && !r.mesh_key)) return json(res, 404, { error: 'ยังไม่มีโมเดลหน้าแรกที่อัปโหลด' }), true;
    const buf = await readBlob(r.mesh_bytes, r.mesh_key);
    res.setHeader('Content-Type', 'application/x-craftnull-mesh');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');   // URL มี ?v=<เวลาแก้ล่าสุด> เปลี่ยนโมเดลแล้ว URL เปลี่ยน
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
    return true;
  }
  if (parts[0] !== 'admin' || parts[1] !== 'hero-3d' || parts.length !== 2) return false;
  const user = await requireSuper(db, req);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'PUT') await saveHero(db, req, user, await readJson(req, 12 * 1024 * 1024));
  else if (req.method === 'DELETE') await resetHero(db, req, user);
  else return false;
  return json(res, 200, { ok: true, ...(await loadHero(db)) }), true;
}
