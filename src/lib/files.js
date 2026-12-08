/**
 * @file src/lib/files.js
 * @description ส่งไฟล์โมเดลข้ามหน้า
 * @access Public
 * @dependencies API: /api/cart-files
 *
 * ลูกค้าลากไฟล์ในหน้าแรก แต่ราคาโชว์ในหน้า /quote → ต้องมีที่ฝากไฟล์ระหว่างเปลี่ยนหน้า
 * เราใช้ IndexedDB (ตู้เก็บของในเบราว์เซอร์ที่เก็บไฟล์ใหญ่ได้ และไม่หายตอนรีเฟรช)
 *   FileStore.put(file) ฝาก / FileStore.take() หยิบออก (หยิบแล้วลบทิ้ง)
 *   checkModelFile(file) ตรวจนามสกุล (.stl .3mf .obj .step) และขนาดไม่เกิน 50 MB
 *   FileStore.putOrder(files) / getOrder() / clearOrder()  ไฟล์ของงานที่กด "สั่งพิมพ์" รอหน้า /checkout อัปโหลดให้ร้าน
 * ไฟล์ขึ้นเซิร์ฟเวอร์ตอนสร้างคำสั่งซื้อที่หน้า /checkout เท่านั้น (POST /api/orders/:code/files → server/orderFiles.js)
 */

/* Hands an uploaded model file from one page to the quote page (IndexedDB keeps the File object across navigation and reloads). */
export const FileStore = {
  db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('craftnull', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('f');
      r.onsuccess = () => res(r.result);
      r.onerror = rej;
    });
  },
  async put(file) {
    const db = await this.db();
    return new Promise(res => { const tx = db.transaction('f', 'readwrite'); tx.objectStore('f').put(file, 'model'); tx.oncomplete = res; });
  },
  async get() {
    const db = await this.db();
    return new Promise(res => { const r = db.transaction('f').objectStore('f').get('model'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
  },
  async putOrder(files) {
    const db = await this.db();
    return new Promise(res => { const tx = db.transaction('f', 'readwrite'); tx.objectStore('f').put(files, 'order'); tx.oncomplete = res; tx.onerror = res; });
  },
  async getOrder() {
    const db = await this.db();
    return new Promise(res => { const r = db.transaction('f').objectStore('f').get('order'); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); });
  },
  async clearOrder() {
    const db = await this.db();
    return new Promise(res => { const tx = db.transaction('f', 'readwrite'); tx.objectStore('f').delete('order'); tx.oncomplete = res; tx.onerror = res; });
  },
};

/* ไฟล์ของงานพิมพ์ใน "ตะกร้า" (กด ใส่ตะกร้าไว้ก่อน ที่หน้า /quote)
     ล็อกอินแล้ว → อัปโหลดขึ้นเซิร์ฟเวอร์ทันที (server/cartFiles.js) ref = { where: 'server', token } ไม่สำเร็จ = แจ้งข้อผิดพลาด
     ยังไม่ล็อกอิน → เก็บใน IndexedDB เครื่องนี้ ref = { where: 'browser', id } (ล็อกอินเมื่อไรถูกลบทิ้งพร้อมตะกร้าผู้เยี่ยมชม)
   file_url ในตะกร้า: /api/cart-files/<token> หรือ idb:cart/<id> */
const idb = async (mode, fn) => {
  const db = await FileStore.db();
  return new Promise((res, rej) => {
    const tx = db.transaction('f', mode), r = fn(tx.objectStore('f'));
    tx.oncomplete = () => res(r?.result); tx.onerror = () => rej(tx.error);
  });
};
export const CartFiles = {
  url: ref => (ref.where === 'server' ? `/api/cart-files/${ref.token}` : `idb:cart/${ref.id}`),
  async save(file, loggedIn) {
    const ext = file.name.split('.').pop().toLowerCase().replace('stp', 'step');
    if (loggedIn) {
      // ล็อกอินแล้ว: ตะกร้าอยู่ในบัญชีเท่านั้น อัปโหลดไม่สำเร็จ = แจ้งลูกค้า (ไม่แอบเก็บไว้ในเครื่อง)
      const r = await fetch(`/api/cart-files?name=${encodeURIComponent(file.name)}&format=${ext}`,
        { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
        .catch(() => { throw new Error('อัปโหลดไฟล์ไม่สำเร็จ ตรวจการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่'); });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error || 'อัปโหลดไฟล์ไม่สำเร็จ');
      return { where: 'server', token: d.token, name: file.name, size: file.size };
    }
    const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    await idb('readwrite', s => s.put(file, 'cart:' + id));
    return { where: 'browser', id, name: file.name, size: file.size };
  },
  async load(ref) {
    if (ref.where === 'server') {
      const r = await fetch(`/api/cart-files/${ref.token}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error(r.status === 401 ? 'เข้าสู่ระบบบัญชีที่ใส่ตะกร้าไว้ก่อน จึงเปิดไฟล์นี้ได้' : 'ไม่พบไฟล์นี้แล้ว');
      return new File([await r.blob()], ref.name);
    }
    const f = await idb('readonly', s => s.get('cart:' + ref.id));
    if (!f) throw new Error('ไม่พบไฟล์ในเบราว์เซอร์นี้แล้ว');
    return f instanceof File ? f : new File([f], ref.name);
  },
  /* ล็อกอินแล้ว → ลบไฟล์ตะกร้าของผู้เยี่ยมชมที่ค้างในเบราว์เซอร์นี้ทั้งหมด */
  async clearBrowser() {
    const db = await FileStore.db();
    await new Promise(res => {
      const tx = db.transaction('f', 'readwrite'), st = tx.objectStore('f');
      const r = st.openCursor();
      r.onsuccess = () => { const c = r.result; if (!c) return; if (String(c.key).startsWith('cart:')) c.delete(); c.continue(); };
      tx.oncomplete = res; tx.onerror = res;
    });
  },
  async remove(ref) {
    if (ref.where === 'server') await fetch(`/api/cart-files/${ref.token}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }).catch(() => {});
    else await idb('readwrite', s => s.delete('cart:' + ref.id)).catch(() => {});
  },
};

export const ACCEPT = ['stl', '3mf', 'obj', 'step', 'stp'];
export const ACCEPT_ATTR = '.stl,.3mf,.obj,.step,.stp';
export const MAX_MB = 50;

export function checkModelFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ACCEPT.includes(ext)) return 'ไม่รองรับไฟล์ประเภทนี้ กรุณาอัปโหลดไฟล์ .STL, .3MF, .OBJ หรือ .STEP เท่านั้น';
  if (file.size > MAX_MB * 1024 * 1024) return `ขนาดไฟล์เกิน ${MAX_MB} MB กรุณาลดความละเอียดโมเดลแล้วลองใหม่อีกครั้ง`;
  return null;
}
// เครื่องมือจัดการไฟล์โมเดล: ตรวจประเภทไฟล์ ตรวจขนาด และเก็บไฟล์ชั่วคราวใน IndexedDB
