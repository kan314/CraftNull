/**
 * @file src/lib/viewer/coin.js
 * @description เหรียญ 10 บาทบนฐานพิมพ์ (เส้นผ่านศูนย์กลาง 26 mm) ไว้เทียบขนาดชิ้นงานในจอ 3 มิติ
 * @access Public
 * @dependencies three.js
 *
 * [RULE] เป็นแค่ตัวเทียบขนาด ไม่อยู่ใน s.parts → ไม่ถูกคิดราคา ลากไม่ได้ และไม่ติดไปกับไฟล์ที่สั่งพิมพ์
 */
import * as THREE from 'three';

const R = 13, H = 2, GAP = 8;

/** หน้าเหรียญวาดเอง: วงนอกสีเงิน วงในสีทอง เลข 10 */
function faceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#C9CED6'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#C79A3B'; g.beginPath(); g.arc(128, 128, 78, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(15,23,42,.35)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#4A3410'; g.font = '700 84px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('10', 128, 134);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * วางเหรียญข้างชิ้นงาน
 * @param {object} s สถานะฉาก (t.current)
 * @returns {() => void} เอาเหรียญออกและคืนหน่วยความจำ
 */
export function placeCoin(s) {
  const box = new THREE.Box3(); s.parts.forEach(p => box.expandByObject(p.mesh));
  if (box.isEmpty()) return () => {};
  const map = faceTexture(), side = new THREE.MeshStandardMaterial({ color: '#B8BEC8', roughness: .4, metalness: .5 });
  const face = new THREE.MeshStandardMaterial({ map, roughness: .45, metalness: .3 });
  const geo = new THREE.CylinderGeometry(R, R, H, 64), coin = new THREE.Mesh(geo, [side, face, face]);
  coin.rotation.y = Math.PI / 2;   // เลข 10 หันเข้าหากล้องด้านหน้า
  // ขวาของชิ้นงานก่อน / ขวาไม่พอฐาน → ซ้าย / ไม่พอทั้งคู่ → ขวา (เลยขอบฐานได้ เพราะไม่ได้พิมพ์จริง)
  const half = s.printer.x / 2, right = box.max.x + GAP + R, left = box.min.x - GAP - R;
  coin.position.set(right + R > half && left - R >= -half ? left : right, H / 2 + .05, Math.max(0, box.max.z - R));
  s.scene.add(coin);
  return () => { s.scene.remove(coin); geo.dispose(); map.dispose(); side.dispose(); face.dispose(); };
}
