/**
 * @file src/pages/Checkout.jsx
 * @description หน้าชำระเงิน /checkout — ด่านที่ "คำสั่งซื้อเกิดขึ้นจริงในฐานข้อมูล"
 * @access Private (User — ต้องล็อกอิน)
 * @dependencies src/components/Consent.jsx, src/components/DocBits.jsx, src/components/AddressFields.jsx, src/data/catalog.js, src/lib/api.js, src/lib/files.js,
 *               src/lib/auth.jsx, src/lib/shops.js, src/lib/toast.jsx, src/lib/cart.js, src/lib/customizer.js, src/hooks/useOrderFiles.js,
 *               src/components/checkout/CheckoutItems.jsx, src/components/checkout/CheckoutSummary.jsx
 *               API: /api/profile, /api/shipping/quote, /api/cart/checkout, /api/orders
 *
 * Workflow:
 *   1. หน้า /quote เก็บรายละเอียดงาน (ไฟล์ ร้าน วัสดุ สี จำนวน ราคา) ไว้ใน sessionStorage 'cn_order'
 *   2. หน้านี้อ่านมาแสดง → ต้องเข้าสู่ระบบก่อน (ไม่งั้นไม่รู้ว่าใครเป็นคนสั่ง)
 *   3. เลือกวิธีรับสินค้า (ส่งผ่านขนส่ง / นัดรับ) + กรอกที่อยู่แบบละเอียด (เติมจากโปรไฟล์ให้) → ค่าส่งจาก GET /api/shipping/quote
 *      → กด "สร้างรายการชำระเงิน"
 *        → POST /api/orders  เซิร์ฟเวอร์ตรวจร้าน/สต็อก/ราคา แล้วสร้างคำสั่งซื้อสถานะ "รอชำระเงิน"
 *   4. กล่อง PaymentQR (src/components/PaymentQR.jsx) ทำงานต่อ:
 *        ขอ QR พร้อมเพย์ที่มียอด "บาท + เศษสตางค์ไม่ซ้ำ" (หมดอายุใน 15 นาที)
 *        → ลูกค้าโอน แล้วอัปโหลดสลิป → POST /api/orders/:code/verify-slip
 *        → เซิร์ฟเวอร์ตรวจสลิปอัตโนมัติ ผ่านแล้วสถานะเป็น "พักเงินในระบบ" ร้านเห็นงานทันที
 *   3b. (ถ้าติ๊ก "ต้องการใบเสร็จรับเงิน / ใบกำกับภาษี") ส่ง tax_doc ไปด้วย → order_tax_invoices สถานะ PENDING_PAYMENT
 *       จ่ายเงินผ่านแล้วเซิร์ฟเวอร์ออกเอกสารให้อัตโนมัติ (server/taxdocs.js)
 *   3c. อัปโหลดไฟล์ 3 มิติต้นฉบับที่ฝากไว้จากหน้า /quote → POST /api/orders/:code/files (ร้านโหลดไปสไลซ์ได้หลังชำระเงิน)
 *   5. พาไปหน้า /orders ให้เห็นคำสั่งซื้อใหม่
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EMPTY_TAX, TaxDocOptions, taxErrors } from '../components/DocBits.jsx';
import AddressFields, { addressComplete, addressOf } from '../components/AddressFields.jsx';
import { fmtTHB } from '../data/catalog.js';
import { api } from '../lib/api.js';
import { CartFiles, FileStore } from '../lib/files.js';
import { useAuth } from '../lib/auth.jsx';
import { shopOrStub, useShops } from '../lib/shops.js';
import { escrowOf } from '../lib/escrow.js';
import { useToast } from '../lib/toast.jsx';
import { printByKey, removeKeys, removePrint } from '../lib/cart.js';
import { stlFiles } from '../lib/customizer.js';
import { useOrderFiles } from '../hooks/useOrderFiles.js';
import CheckoutItems from '../components/checkout/CheckoutItems.jsx';
import CheckoutSummary from '../components/checkout/CheckoutSummary.jsx';
import Consent from '../components/Consent.jsx';
import { LEGAL_CONFIG } from '../lib/legal-config.js';
import './checkout.css';

const CHECKS = { n: v => v.trim().length > 1, p: v => /^0\d{9}$/.test(v.replace(/\D/g, '')) };

export default function Checkout() {
  const navigate = useNavigate();
  const toast = useToast();
  useShops();   // ให้ข้อมูลร้านเป็นของจริงจากฐานข้อมูล
  // o = รายละเอียดงานจากหน้า /quote; o.code = เลขคำสั่งซื้อ (มีหลังจากเซิร์ฟเวอร์สร้างแล้ว)
  // ไม่มีงานจากหน้า /quote = ไม่มีอะไรให้สั่ง (ไม่มีออเดอร์ตัวอย่างในโค้ด)
  const [o, setO] = useState(() => JSON.parse(sessionStorage.getItem('cn_order') || 'null'));
  const shop = shopOrStub(o?.shop_code);   // ระหว่างรอข้อมูลร้านจากฐานข้อมูล ใช้แค่รหัสร้านไปก่อน
  const { user, ready } = useAuth();
  const [form, setForm] = useState({ n: user?.name || '', p: /^0\d{9}$/.test(user?.contact || '') ? user.contact : '' });
  const [addr, setAddr] = useState(() => addressOf(null));   // ที่อยู่จัดส่งแบบละเอียด
  const [addrErr, setAddrErr] = useState('');
  // วิธีรับสินค้า: เลือกมาจากหน้า /quote เปลี่ยนที่นี่ได้ / ค่าส่งถามเซิร์ฟเวอร์ใหม่ตามจังหวัดที่กรอก
  const [method, setMethod] = useState(o?.delivery?.method || 'courier');
  const [opts, setOpts] = useState(null);   // { courier?, dropoff? } จาก /api/shipping/quote
  const [errors, setErrors] = useState({});
  // คำขอใบเสร็จ/ใบกำกับภาษี: เลือกรูปแบบมาจากหน้า /quote แล้ว (o.tax_doc) หรือติ๊กที่นี่ก็ได้
  const [taxDoc, setTaxDoc] = useState(() => o?.tax_doc ? { ...EMPTY_TAX, ...o.tax_doc, email: /@/.test(user?.contact || '') ? user.contact : '' } : null);
  const [taxErr, setTaxErr] = useState({});
  // ไฟล์ 3 มิติต้นฉบับจากหน้า /quote (IndexedDB) → อัปโหลดให้ร้านหลังสร้างคำสั่งซื้อ (src/hooks/useOrderFiles.js)
  const { files, up, upBusy, uploadFiles } = useOrderFiles();
  // เติมเบอร์และที่อยู่ประจำจากโปรไฟล์ในฐานข้อมูล (ไม่ทับช่องที่ผู้ใช้พิมพ์ไปแล้ว)
  useEffect(() => {
    if (!user) return;
    api('/api/profile').then(p => {
      setForm(f => ({ n: f.n || p.name, p: f.p || p.phone }));
      if (p.address) setAddr(a => (a.address_line || a.province_code ? a : addressOf(p.address)));
    }).catch(() => {});
    if (/@/.test(user.contact || '')) setTaxDoc(t => t && !t.email ? { ...t, email: user.contact } : t);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false), [agreeErr, setAgreeErr] = useState(false);   // [RULE] Clickwrap ต้องติ๊กก่อนสร้าง QR
  const cart = o?.kind === 'cart';   // มาจากตะกร้าสินค้าหน้าร้าน (ไม่ใช่งานสั่งพิมพ์จากไฟล์)
  const unlocked = Boolean(o?.code);         // สร้างคำสั่งซื้อแล้ว → เปิด QR ให้จ่ายเงิน
  const refs = { n: useRef(null), p: useRef(null) };
  // ค่าส่งตามจังหวัดปลายทาง (ยังไม่รู้จังหวัด = ใช้ราคาที่เห็นในหน้า /quote ไปก่อน)
  const prov = addr.province_code || o?.province_code || '';
  useEffect(() => {
    if (!o || o.code) return;
    let alive = true;
    api(`/api/shipping/quote?shop=${encodeURIComponent(o.shop_code)}&province=${prov}&grams=${o.grams}`)
      .then(d => { if (alive) { setOpts(d); if (!d[method]) setMethod(d.courier ? 'courier' : 'dropoff'); } }).catch(() => {});
    return () => { alive = false; };
  }, [o?.shop_code, o?.code, prov]); // eslint-disable-line react-hooks/exhaustive-deps
  const fee = o?.code ? o.delivery?.fee ?? 0 : opts?.[method]?.fee ?? (o?.delivery?.method === method ? o.delivery.fee : 0);
  // โค้ดส่วนลด (จากหน้า /quote): หักจากค่าพิมพ์ เซิร์ฟเวอร์ตรวจและคิดซ้ำตอนสร้างคำสั่งซื้อ
  const disc = !cart && o?.promo ? Number(o.promo.discount_thb) || 0 : 0;
  const grand = o?.code && o.grand ? o.grand : (o?.total || 0) - disc + fee;   // หลังสร้างคำสั่งซื้อ ใช้ยอดจากเซิร์ฟเวอร์
  const shopGets = grand + (o?.promo?.funded_by === 'platform' ? disc : 0);  // โค้ดแพลตฟอร์ม: แพลตฟอร์มออกส่วนลดให้ ร้านได้ยอดเต็ม
  // [RULE] งวดแรกตาม % ของร้าน (คำสั่งซื้อที่สร้างแล้ว = % ที่ล็อกไว้) — src/lib/escrow.js
  const pct = o?.escrow_upfront_pct || escrowOf(shop).upfrontPct;
  const h1 = Math.floor(shopGets * pct / 100);

  // ขั้นที่ 3: ตรวจฟอร์ม แล้วสร้างคำสั่งซื้อที่เซิร์ฟเวอร์
  const submit = async e => {
    e.preventDefault();
    const errs = Object.fromEntries(Object.entries(CHECKS).map(([k, fn]) => [k, !fn(form[k])]));
    setErrors(errs);
    const first = Object.keys(errs).find(k => errs[k]);
    if (first) { refs[first].current.focus(); return; }
    const aerr = method === 'courier' && !addressComplete(addr) ? 'กรอกที่อยู่ให้ครบ: บ้านเลขที่/ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด และรหัสไปรษณีย์ 5 หลัก' : '';
    setAddrErr(aerr);
    if (aerr) { document.getElementById('co-' + (['address_line', 'province_code', 'district_name', 'subdistrict_name', 'postal_code'].find(k => !addr[k] || (k === 'postal_code' && !/^[1-9]\d{4}$/.test(addr[k]))) || 'address_line'))?.focus(); return; }
    const terrs = taxErrors(taxDoc);
    setTaxErr(terrs);
    const tfirst = ['name', 'tax_id', 'address', 'email'].find(k => terrs[k]);
    if (tfirst) { document.getElementById('td-' + tfirst)?.focus(); return; }
    if (!agree) { setAgreeErr(true); document.getElementById('co-agree')?.focus(); return; }
    setBusy(true);
    try {
      const ship = { name: form.n, phone: form.p, ...(method === 'courier' ? { address_detail: addr } : {}) };
      const tax = taxDoc ? { ...taxDoc, tax_id: taxDoc.tax_id.replace(/\D/g, '') } : null;
      const created = cart
        // ตะกร้าสินค้า: เซิร์ฟเวอร์คิดราคา/สต็อก/สีใหม่จากรหัสสินค้า (server/products.js)
        ? await api('/api/cart/checkout', { body: { shop_code: o.shop_code, delivery: { method }, ship, tax_doc: tax, terms_version: LEGAL_CONFIG.version,
            items: o.items.map(i => ({ product_id: i.product_id, qty: i.qty, options: i.options, colors: i.colors, custom: i.custom })) } })
        : await api('/api/orders', { body: { ...o, delivery: { method }, ship, tax_doc: tax, terms_version: LEGAL_CONFIG.version, promo_code: o.promo?.code || undefined, cart_files: o.cart_files || undefined } });
      if (cart) {
        // สินค้าปรับแต่ง: สร้างไฟล์ STL (พื้น + ตัวอักษร) แนบให้ร้านพิมพ์ได้ทันที
        const made = [];
        for (const [k, i] of o.items.entries()) if (i.cz && i.custom) made.push(...await stlFiles(i.cz, i.custom, `item${k + 1}-${i.custom.text || 'logo'}`).catch(() => []));
        if (made.length) {
          const r = await uploadFiles(created.order_id, made);
          if (r.failed.length) toast('แนบไฟล์ 3 มิติของชิ้นงานที่ปรับแต่งไม่สำเร็จบางไฟล์ ร้านยังสร้างใหม่ได้จากข้อความที่คุณใส่');
        }
        removeKeys(o.cart_keys || []);   // สั่งแล้ว = เอาออกจากตะกร้า
      } else if (files.length) {
        const r = await uploadFiles(created.order_id);
        if (r.failed.length) toast('แนบไฟล์ 3 มิติไม่สำเร็จบางไฟล์ กด "ลองอัปโหลดอีกครั้ง" ก่อนชำระเงิน');
      }
      // งานพิมพ์ที่สั่งจากตะกร้า: เอาออกจากตะกร้า + ลบสำเนาไฟล์ที่เหลือ (ไฟล์ใน cart_files ย้ายเข้าคำสั่งซื้อแล้ว)
      if (o.cart_print_key) {
        const line = printByKey(o.cart_print_key);
        line?.files?.forEach(f => f.ref && !(o.cart_files || []).includes(f.ref.token) && CartFiles.remove(f.ref));
        removePrint(o.cart_print_key);
      }
      const next = { ...o, code: created.order_id, tax_doc: created.tax_doc, grand: created.total, delivery: created.delivery };
      sessionStorage.setItem('cn_order', JSON.stringify(next));   // รีเฟรชหน้าแล้วจะไม่สร้างซ้ำ
      setO(next);
      toast('สร้างรายการชำระเงินแล้ว สแกน QR เพื่อโอน');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };

  // ขั้นที่ 4 จบ: จ่ายเงินสำเร็จ → ล้างงานที่ค้างไว้ แล้วไปหน้าติดตามคำสั่งซื้อ
  const paid = () => {
    sessionStorage.removeItem('cn_order');
    FileStore.clearOrder().catch(() => {});
    navigate('/orders?new=' + o.code);
  };

  // เปิดหน้านี้ตรง ๆ โดยยังไม่ได้เลือกงานจากหน้า /quote
  if (!o) {
    return (
      <div className="pg-checkout">
        <main className="wrap co-gate">
          <section className="card blk">
            <h1>ยังไม่มีงานที่จะสั่งพิมพ์หรือสินค้าที่จะสั่งซื้อ</h1>
            <p className="muted">ใส่ไฟล์ 3 มิติ เลือกวัสดุและร้านในหน้าประเมินราคาก่อน แล้วกด "สั่งพิมพ์ชิ้นงานนี้"</p>
            <Link className="btn btn-primary btn-lg" to="/quote">ไปหน้าประเมินราคา</Link>
          </section>
        </main>
      </div>
    );
  }
  // โหมดทดลองบนเครื่องนักพัฒนา (เซิร์ฟเวอร์อนุญาตเฉพาะตอนยังไม่ได้ตั้งค่าบริการตรวจสลิป)
  const simulate = async () => {
    try { await api(`/api/orders/${o.code}/pay`, { body: {} }); paid(); }
    catch (err) { toast(err.message); }
  };

  // ขั้นที่ 2: ยังไม่ได้เข้าสู่ระบบ → ชวนไปล็อกอินก่อน แล้วพากลับมาหน้านี้ (ข้อมูลงานยังอยู่ใน sessionStorage)
  if (ready && !user) {
    return (
      <div className="pg-checkout">
        <main className="wrap co-gate">
          <section className="card blk">
            <h1>เข้าสู่ระบบก่อนสั่งพิมพ์</h1>
            <p className="muted">เราต้องรู้ว่าใครเป็นผู้สั่ง เพื่อแจ้งสถานะงานและคุ้มครองเงินของคุณ รายละเอียดงาน {o.file} ยังอยู่ครบ</p>
            <Link className="btn btn-primary btn-lg" to="/login?next=/checkout">เข้าสู่ระบบ / สมัครสมาชิก</Link>
          </section>
        </main>
      </div>
    );
  }

  const field = (k, label, err, input) => (
    <div className={`field${errors[k] ? ' has-error' : ''}`}>
      <label htmlFor={k}>{label}</label>{input}<span className="err">{err}</span>
    </div>
  );
  const bind = k => ({ id: k, ref: refs[k], value: form[k], onChange: e => setForm(f => ({ ...f, [k]: e.target.value })) });

  return (
    <div className="pg-checkout">
      <main className="wrap co">
        <h1 data-mod="CHECKOUT">ยืนยันคำสั่งซื้อ{o.code && <span className="mono">{o.code}</span>}</h1>
        <div>
          <CheckoutItems cart={cart} o={o} shop={shop} files={files} up={up} upBusy={upBusy} uploadFiles={uploadFiles} />
          <section className="card blk">
            <h2>การจัดส่ง</h2>
            <form className="form-grid" noValidate onSubmit={submit}>
              <div className="full co-dlv" role="radiogroup" aria-label="วิธีรับสินค้า">
                {[['courier', 'ส่งผ่านขนส่ง', opts?.courier ? `${opts.courier.zone_label} • ${opts.courier.kg} กก.${opts.courier.discount ? ` • ลด ${Math.round(opts.courier.discount_rate * 100)}%` : ''}` : 'ร้านนี้ไม่ส่งผ่านขนส่ง'],
                  ['dropoff', 'นัดรับกับร้าน', opts?.dropoff ? (opts.dropoff.instructions || 'ร้านจะแจ้งจุดนัดรับ') : 'ร้านนี้ไม่มีบริการนัดรับ']].map(([k, label, sub]) => {
                  const av = opts ? !!opts[k] : k === method;
                  return (
                    <label key={k} className={`co-dlv-opt${method === k ? ' is-on' : ''}${av ? '' : ' is-off'}`}>
                      <input type="radio" name="co-dlv" checked={method === k} disabled={!av || unlocked} onChange={() => setMethod(k)} />
                      <span><b>{label}</b><small>{sub}</small></span>
                      <b className="mono">{opts?.[k] ? (opts[k].fee ? fmtTHB(opts[k].fee) : 'ฟรี') : '–'}</b>
                    </label>
                  );
                })}
              </div>
              {field('n', 'ชื่อผู้รับ', 'กรุณากรอกชื่อผู้รับ', <input className="input" autoComplete="name" {...bind('n')} />)}
              {field('p', 'เบอร์โทรศัพท์', 'กรุณากรอกเบอร์โทร 10 หลัก', <input className="input mono" inputMode="numeric" autoComplete="tel" placeholder="08xxxxxxxx" {...bind('p')} />)}
              {method === 'courier' && <AddressFields id="co" value={addr} disabled={unlocked} onChange={v => { setAddr(v); setAddrErr(''); }} />}
              {addrErr && <p className="full co-err" role="alert">{addrErr}</p>}
              <div className="full">
                {unlocked
                  ? o.tax_doc && <p className="td-info">บันทึกคำขอ{o.tax_doc.type === 'TAX_INVOICE' ? 'ใบกำกับภาษีเต็มรูปแบบ' : 'ใบเสร็จรับเงิน'}ในนาม {o.tax_doc.buyer_name} แล้ว เอกสารจะออกให้อัตโนมัติเมื่อระบบตรวจสลิปผ่าน และดาวน์โหลดได้ในหน้าคำสั่งซื้อ</p>
                  : <TaxDocOptions value={taxDoc} shop={shop} details errors={taxErr}
                      onChange={v => setTaxDoc(v && !taxDoc && !v.email && /@/.test(user?.contact || "") ? { ...v, email: user.contact, name: v.name || form.n } : v)}
                      switchNote="(ถ้าต้องการใบกำกับภาษี ให้กลับไปหน้าคำนวณราคาแล้วเลือกร้าน Verified Pro ที่จดภาษีมูลค่าเพิ่ม)" />}
              </div>
              {!unlocked && <div className="full"><Consent id="co-agree" kind="checkout" checked={agree} error={agreeErr} onChange={v => { setAgree(v); setAgreeErr(false); }} /></div>}
              <div className="full"><button className="btn btn-primary btn-lg" disabled={unlocked || busy}>{unlocked ? 'บันทึกที่อยู่แล้ว' : busy ? 'กำลังสร้างรายการ…' : 'สร้างรายการชำระเงิน'}</button></div>
            </form>
          </section>
        </div>

        <CheckoutSummary cart={cart} o={o} setO={setO} disc={disc} method={method} fee={fee} shop={shop} grand={grand} h1={h1} pct={pct} shopGets={shopGets}
          unlocked={unlocked} paid={paid} simulate={simulate} />
      </main>
    </div>
  );
}
