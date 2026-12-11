/**
 * @file src/components/CartDrawer.jsx
 * @description ปุ่มตะกร้าบน Navbar + ลิ้นชักตะกร้า (เลื่อนออกจากขวา)
 * @access Public (Guest + User)
 * @dependencies src/data/catalog.js, src/lib/api.js, src/lib/cart.js, src/lib/files.js, src/components/Icons.jsx, src/lib/shops.js,
 *               src/lib/toast.jsx, src/components/ProductBits.jsx, src/components/CustomizerThumb.jsx
 *               API: /api/products
 *
 * แท็บ "ตะกร้าสินค้า": แยกกลุ่มตามร้าน (ร้านเดียวกันรวมเป็น 1 คำสั่งซื้อ ค่าส่งรอบเดียว)
 *   ปุ่ม "ดำเนินการสั่งซื้อ" ต่อร้าน → /checkout (ชำระผ่านระบบพักเงินกลาง เหมือนงานสั่งพิมพ์)
 * งานพิมพ์จากไฟล์ 3D (หน้า /quote "ใส่ตะกร้าไว้ก่อน"): 1 งาน = 1 คำสั่งซื้อ
 *   "แก้ไขสเปก" → /quote?cart=KEY เปิดไฟล์และค่าทั้งหมดกลับมา / "สั่งพิมพ์" → /checkout (เซิร์ฟเวอร์คิดราคาใหม่)
 * แท็บ "รายการที่บันทึกไว้": สินค้า/ผลงานที่กดหัวใจไว้ → "ย้ายลงตะกร้า" ในคลิกเดียว
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fmtTHB, fmtTHB2, shopBy } from '../data/catalog.js';
import { api } from '../lib/api.js';
import { addToCart, badgeCount, cartCount, checkoutPayload, closeCart, lineSummary, openCartSmart, printSummary, removeFromCart, removePrint, saveForLater, setCartTab, unsave, updateQty, useCart } from '../lib/cart.js';
import { CartFiles, FileStore } from '../lib/files.js';
import { CubeIcon } from './Icons.jsx';
import { useShops } from '../lib/shops.js';
import { useToast } from '../lib/toast.jsx';
import { BagIcon, HeartIcon, quickLine } from './ProductBits.jsx';
import CustomizerThumb from './CustomizerThumb.jsx';
import './cart.css';

export function CartButton() {
  const s = useCart(), n = badgeCount(s), c = cartCount(s);
  return (
    <button type="button" className="cart-btn" onClick={() => openCartSmart(s)} aria-label={n ? `ตะกร้าสินค้า ${c} ชิ้น รายการที่บันทึกไว้ ${s.saved.length} รายการ` : 'ตะกร้าสินค้า'} title="ตะกร้าและรายการที่บันทึกไว้">
      <BagIcon size={20} />{n > 0 && <span className="cart-n mono">{n > 99 ? '99+' : n}</span>}
    </button>
  );
}

function Thumb({ i }) {
  if (i.image) return <img loading="lazy" decoding="async" src={i.image} alt="" />;
  if (i.cz) return <CustomizerThumb cfg={i.cz} base={i.colors?.base?.hex} ink={i.colors?.text?.hex || i.colors?.base?.hex} text={i.custom?.text} />;
  return <span className="cd-noimg" />;
}

export default function CartDrawer() {
  useShops();
  const s = useCart(), toast = useToast(), navigate = useNavigate(), { pathname } = useLocation();
  const panel = useRef(null), last = useRef(null);
  const [moving, setMoving] = useState(null);
  const [busyPrint, setBusyPrint] = useState(null);
  useEffect(() => { closeCart(); }, [pathname]);
  useEffect(() => {
    if (!s.open) return;
    last.current = document.activeElement;
    panel.current?.focus();
    const esc = e => { if (e.key === 'Escape') closeCart(); };
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; last.current?.focus?.(); };
  }, [s.open]);

  const groups = Object.values(s.cart.reduce((g, i) => ((g[i.shop_code] ||= { code: i.shop_code, lines: [] }).lines.push(i), g), {}));
  const checkout = lines => {
    sessionStorage.setItem('cn_order', JSON.stringify(checkoutPayload(lines)));
    closeCart(); navigate('/checkout');
  };
  // งานพิมพ์ 3D: เปิดสเปกกลับไปแก้ที่หน้า /quote
  const editPrint = p => {
    const src = p.source?.portfolio_id ? `&portfolioId=${p.source.portfolio_id}${p.source.lock_shop ? `&lockShopId=${p.source.lock_shop}` : ''}` : '';
    closeCart(); navigate(`/quote?cart=${p.key}${src}`, { state: { reload: Date.now() } });
  };
  // สั่งพิมพ์จากตะกร้า: ไฟล์บนเซิร์ฟเวอร์ส่ง token ไปย้ายเข้าคำสั่งซื้อ / ไฟล์ในเบราว์เซอร์ฝากให้หน้า /checkout อัปโหลด
  const orderPrint = async p => {
    setBusyPrint(p.key);
    try {
      const local = [];
      for (const f of p.files || []) if (f.ref?.where === 'browser') local.push(await CartFiles.load(f.ref));
      await FileStore.putOrder(local);
      const cartFiles = (p.files || []).filter(f => f.ref?.where === 'server').map(f => f.ref.token);
      sessionStorage.setItem('cn_order', JSON.stringify({ ...p.order, cart_print_key: p.key, cart_files: cartFiles.length ? cartFiles : undefined }));
      closeCart(); navigate('/checkout');
    } catch (e) { toast(`${e.message} กด "แก้ไขสเปก" เพื่อใส่ไฟล์ใหม่`); }
    finally { setBusyPrint(null); }
  };
  const dropPrint = p => { (p.files || []).forEach(f => f.ref && CartFiles.remove(f.ref)); removePrint(p.key); toast('ลบงานพิมพ์ออกจากตะกร้าแล้ว'); };

  // ย้ายจากที่บันทึกไว้ลงตะกร้า: ดึงข้อมูลสินค้าล่าสุดก่อน (ราคา/สต็อก) — สินค้าปรับแต่งได้ต้องไปใส่ข้อความที่หน้าสินค้า
  const moveToCart = async x => {
    setMoving(x.id);
    try {
      const p = await api(`/api/products/${x.id}`);
      if (p.customizer) { unsave('product', x.id); navigate(`/shop/${p.shop_code}/p/${p.id}`); toast('ใส่ข้อความหรือรูปที่ต้องการ แล้วกดเพิ่มลงตะกร้า'); return; }
      if (p.stock_mode === 'IN_STOCK' && p.stock_qty < 1) { toast('สินค้านี้หมดแล้ว'); return; }
      addToCart(quickLine(p, shopBy(p.shop_code)));
      unsave('product', x.id); setCartTab('cart'); toast('ย้ายลงตะกร้าแล้ว');
    } catch (e) { toast(e.status === 404 ? 'ร้านปิดการขายสินค้านี้แล้ว' : e.message); }
    finally { setMoving(null); }
  };

  if (!s.open) return null;
  return (
    <div className="cd-wrap" onPointerDown={e => { if (e.target === e.currentTarget) closeCart(); }}>
      <aside className="cd" role="dialog" aria-modal="true" aria-label="ตะกร้าสินค้า" tabIndex={-1} ref={panel}>
        <header className="cd-head">
          <h2>ตะกร้าของฉัน</h2>
          <button type="button" className="cd-x" onClick={closeCart} aria-label="ปิดตะกร้า">×</button>
        </header>
        <div className="cd-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={s.tab === 'cart'} onClick={() => setCartTab('cart')}>ตะกร้าสินค้า <span className="mono">{cartCount(s)}</span></button>
          <button type="button" role="tab" aria-selected={s.tab === 'saved'} onClick={() => setCartTab('saved')}>รายการที่บันทึกไว้ <span className="mono">{s.saved.length}</span></button>
        </div>

        {!s.ready ? <div className="cd-body"><p className="muted cd-loading">กำลังโหลดตะกร้า…</p></div>
        : s.tab === 'cart' ? (
          <div className="cd-body">
            {s.mode === 'guest' && (groups.length > 0 || s.prints.length > 0) && <p className="cd-guest">ตะกร้านี้เก็บไว้ในเบราว์เซอร์นี้ 7 วัน เมื่อเข้าสู่ระบบ ตะกร้าของผู้เยี่ยมชมจะถูกล้าง และแสดงตะกร้าในบัญชีของคุณแทน (ไม่ย้ายของเข้าบัญชี)</p>}
            {!groups.length && !s.prints.length && <div className="cd-empty"><BagIcon size={36} /><p>ตะกร้ายังว่าง</p><span className="muted">เลือกสินค้าจากหน้าร้านพิมพ์ที่คุณชอบ หรืออัปโหลดไฟล์ 3D เพื่อสั่งพิมพ์งานของคุณเอง</span><Link className="btn btn-secondary btn-sm" to="/explore">ดูร้านและผลงาน</Link></div>}
            {s.prints.length > 0 && (
              <section className="cd-shop cd-prints">
                <header><b>งานพิมพ์จากไฟล์ 3D</b><span className="muted">1 งาน = 1 คำสั่งซื้อ</span></header>
                <ul>
                  {s.prints.map(p => {
                    const shop = shopBy(p.shop_id);
                    return (
                      <li key={p.key} className="cd-line">
                        <span className="cd-img cd-model" aria-hidden="true"><CubeIcon size={30} width={1.6} />{p.filament_color_hex && <i style={{ background: p.filament_color_hex }} />}</span>
                        <div className="cd-info">
                          <button type="button" className="cd-t cd-tbtn" onClick={() => editPrint(p)}>{p.file_name}</button>
                          <p className="cd-sum">{printSummary(p)}</p>
                          {p.incomplete && <p className="cd-warn">ข้อมูลสำหรับสั่งพิมพ์หายจากเบราว์เซอร์แล้ว กด "แก้ไขสเปก" เพื่อคิดราคาใหม่</p>}
                          <p className="cd-sum">ร้าน {shop?.shop_name || p.shop_name} • {p.quantity} ชิ้น{p.applied_promo_code ? ` • โค้ด ${p.applied_promo_code}` : ''}</p>
                          <div className="cd-row">
                            <span className="muted cd-note">{p.files?.some(f => f.ref?.where === 'browser') ? 'ไฟล์เก็บในเบราว์เซอร์นี้' : p.files?.some(f => f.ref) ? 'ไฟล์เก็บในบัญชีของคุณ' : 'โมเดลจากผลงานของร้าน'}</span>
                            <b className="mono">{p.promo_discount_thb ? fmtTHB2(p.total_price_thb - p.promo_discount_thb) : fmtTHB(p.total_price_thb)}</b>
                          </div>
                          <div className="cd-acts">
                            <button type="button" className="is-main" disabled={busyPrint === p.key || (shop && !shop.accepting) || !p.order} onClick={() => orderPrint(p)}>
                              {busyPrint === p.key ? 'กำลังเตรียม…' : shop && !shop.accepting ? 'ร้านปิดรับงานชั่วคราว' : 'สั่งพิมพ์'}</button>
                            <button type="button" onClick={() => editPrint(p)}>แก้ไขสเปก</button>
                            <button type="button" onClick={() => dropPrint(p)}>ลบ</button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <footer><p className="muted cd-note">ราคาเป็นราคา ณ ตอนใส่ตะกร้า ไม่รวมค่าส่ง ระบบคิดราคาและตรวจโค้ดส่วนลดใหม่ตอนสั่งซื้อ</p></footer>
              </section>
            )}
            {groups.map(g => {
              const shop = shopBy(g.code), sub = g.lines.reduce((t, i) => t + i.unit_price * i.qty, 0);
              return (
                <section key={g.code} className="cd-shop">
                  <header><Link to={`/shop/${g.code}`}>{shop?.shop_name || g.code}</Link><span className="muted">สั่งร้านเดียวกัน ค่าส่งรอบเดียว</span></header>
                  <ul>
                    {g.lines.map(i => (
                      <li key={i.key} className="cd-line">
                        <Link className="cd-img" to={`/shop/${i.shop_code}/p/${i.product_id}`}><Thumb i={i} /></Link>
                        <div className="cd-info">
                          <Link className="cd-t" to={`/shop/${i.shop_code}/p/${i.product_id}`}>{i.title}</Link>
                          {lineSummary(i) && <p className="cd-sum">{lineSummary(i)}</p>}
                          {i.incomplete && <p className="cd-warn">รูปหรือค่าปรับแต่งของรายการนี้หายจากเบราว์เซอร์แล้ว ลบแล้วใส่สินค้านี้ใหม่</p>}
                          <div className="cd-row">
                            <div className="cd-qty">
                              <button type="button" aria-label="ลดจำนวน" disabled={i.qty <= 1} onClick={() => updateQty(i.key, i.qty - 1)}>−</button>
                              <span className="mono" aria-live="polite">{i.qty}</span>
                              <button type="button" aria-label="เพิ่มจำนวน" onClick={() => updateQty(i.key, i.qty + 1)}>+</button>
                            </div>
                            <b className="mono">{fmtTHB(i.unit_price * i.qty)}</b>
                          </div>
                          <div className="cd-acts">
                            <button type="button" onClick={() => { saveForLater(i.key); toast('ย้ายไปรายการที่บันทึกไว้แล้ว'); }}>บันทึกไว้ซื้อทีหลัง</button>
                            <button type="button" onClick={() => removeFromCart(i.key)}>ลบ</button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <footer>
                    <div className="cd-sub"><span>ค่าสินค้า {g.lines.reduce((n, i) => n + i.qty, 0)} ชิ้น</span><b className="mono">{fmtTHB(sub)}</b></div>
                    <p className="muted cd-note">ค่าส่งคิดในขั้นถัดไปตามที่อยู่ของคุณ</p>
                    <button type="button" className="btn btn-primary btn-block" disabled={(shop && !shop.accepting) || g.lines.some(i => i.incomplete)} onClick={() => checkout(g.lines)}>
                      {shop && !shop.accepting ? 'ร้านปิดรับงานชั่วคราว' : 'ดำเนินการสั่งซื้อ (Checkout)'}
                    </button>
                  </footer>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="cd-body">
            {!s.saved.length && <div className="cd-empty"><HeartIcon size={34} /><p>ยังไม่มีรายการที่บันทึกไว้</p><span className="muted">กดรูปหัวใจบนสินค้าหรือผลงานที่ชอบ เพื่อเก็บไว้ดูภายหลัง</span></div>}
            <ul>
              {s.saved.map(x => (
                <li key={`${x.kind}-${x.id}`} className="cd-line">
                  <Link className="cd-img" to={x.kind === 'product' ? `/shop/${x.shop_code}/p/${x.id}` : `/explore#item-${x.id}`}>{x.image ? <img loading="lazy" decoding="async" src={x.image} alt="" /> : <span className="cd-noimg" />}</Link>
                  <div className="cd-info">
                    <Link className="cd-t" to={x.kind === 'product' ? `/shop/${x.shop_code}/p/${x.id}` : `/explore#item-${x.id}`}>{x.title}</Link>
                    <p className="cd-sum">{x.kind === 'product' ? `${shopBy(x.shop_code)?.shop_name || x.shop_code}${x.price ? ` • เริ่ม ${fmtTHB(x.price)}` : ''}` : `ผลงานของร้าน ${shopBy(x.shop_code)?.shop_name || x.shop_code}`}</p>
                    <div className="cd-acts">
                      {x.kind === 'product'
                        ? <button type="button" className="is-main" disabled={moving === x.id} onClick={() => moveToCart(x)}>{moving === x.id ? 'กำลังย้าย…' : 'ย้ายลงตะกร้า'}</button>
                        : <Link className="is-main" to={`/quote?shop=${x.shop_code}`}>สั่งพิมพ์กับร้านนี้</Link>}
                      <button type="button" onClick={() => unsave(x.kind, x.id)}>ลบ</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
