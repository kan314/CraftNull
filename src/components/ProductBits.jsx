/**
 * @file src/components/ProductBits.jsx
 * @description ชิ้นส่วนร่วมของสินค้าหน้าร้าน
 * @access Public
 * @dependencies src/data/catalog.js, src/lib/cart.js, src/lib/toast.jsx, src/components/CustomizerThumb.jsx
 *
 *   BagIcon / HeartIcon / CartPlusIcon   ไอคอนเส้น (ShoppingBag, Heart, เพิ่มลงตะกร้า)
 *   priceText(p)                          ฿129 หรือ ฿129 – ฿250
 *   ProductCard                           การ์ดสินค้าหน้าร้าน: กดการ์ด = เปิดรายละเอียด / ปุ่มตะกร้ามุมขวาล่าง = ใส่ตะกร้าทันที
 *   HeartButton                           บันทึกไว้ดูภายหลัง (สินค้าหรือผลงาน)
 *   quickLine(p, shop)                    บรรทัดตะกร้าแบบตัวเลือกแรกทุกกลุ่ม (ใช้กับปุ่มเพิ่มลงตะกร้าทันที)
 */
import { Link, useNavigate } from 'react-router-dom';
import { fmtTHB } from '../data/catalog.js';
import { addToCart, isSaved, openCart, toggleSaved, useCart } from '../lib/cart.js';
import { useToast } from '../lib/toast.jsx';
import Customizer3DThumb from './CustomizerThumb.jsx';

const svg = (d, size = 18) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const BagIcon = ({ size }) => svg(<><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z" /><path d="M9 10V6.5a3 3 0 0 1 6 0V10" /></>, size);
export const HeartIcon = ({ size, filled }) => (
  <svg viewBox="0 0 24 24" width={size || 18} height={size || 18} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20Z" />
  </svg>
);
export const CartPlusIcon = ({ size }) => svg(<><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z" /><path d="M12 11.5v5M9.5 14h5" /></>, size);
export const PenIcon = ({ size }) => svg(<><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" /><path d="m14 7 3 3" /></>, size);

export const priceText = p => (p.price_max > p.price_min ? `${fmtTHB(p.price_min)} – ${fmtTHB(p.price_max)}` : fmtTHB(p.price_min));
export const productUrl = p => `/shop/${p.shop_code}/p/${p.id}`;

/* สินค้าปกติ: ใส่ตะกร้าด้วยตัวเลือกแรกของทุกกลุ่ม + สีแรกที่มีในสต็อก (ถ้าให้เลือกสี) */
export function quickLine(p, shop) {
  const options = Object.fromEntries((p.variants || []).map(g => [g.name, g.options[0].label]));
  const add = (p.variants || []).reduce((s, g) => s + (g.options[0].add || 0), 0);
  const col = p.color_from_stock ? (shop?.materials || []).find(m => m.material_type === p.material && m.is_in_stock) : null;
  return {
    product_id: p.id, shop_code: p.shop_code, title: p.title, image: p.images[0] || null, unit_price: p.price + add, qty: 1, options,
    colors: col ? { base: { name: col.color_name, hex: col.color_hex } } : {}, custom: null, material: p.material, grams: p.grams, stock_mode: p.stock_mode,
  };
}

export function HeartButton({ entry, className = 'pc-heart' }) {
  const s = useCart(), on = isSaved(s, entry.kind, entry.id), toast = useToast();
  return (
    <button type="button" className={`${className}${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={on ? 'เอาออกจากรายการที่บันทึกไว้' : 'บันทึกไว้ดูภายหลัง'}
      title={on ? 'บันทึกไว้แล้ว' : 'บันทึกไว้ดูภายหลัง'}
      onClick={e => { e.preventDefault(); e.stopPropagation(); toast(toggleSaved(entry) ? 'บันทึกไว้ในรายการที่บันทึกแล้ว' : 'เอาออกจากรายการที่บันทึกแล้ว'); }}>
      <HeartIcon filled={on} />
    </button>
  );
}

export function ProductCard({ p, shop }) {
  const navigate = useNavigate(), toast = useToast();
  const custom = !!p.customizer, soldOut = p.stock_mode === 'IN_STOCK' && p.stock_qty < 1;
  const quick = e => {
    e.preventDefault(); e.stopPropagation();
    if (custom) { navigate(productUrl(p)); return; }   // ต้องพิมพ์ข้อความก่อน → เปิดหน้ารายละเอียด
    addToCart(quickLine(p, shop));
    toast(`เพิ่ม "${p.title}" ลงตะกร้าแล้ว`);
    openCart('cart');
  };
  return (
    <Link className="pcard" to={productUrl(p)}>
      <div className="pc-img">
        {p.images[0] ? <img decoding="async" src={p.images[0]} alt="" loading="lazy" /> : custom ? <Customizer3DThumb cfg={p.customizer} /> : <span className="pc-noimg" />}
        <div className="pc-badges">
          {custom && <span className="pc-badge is-custom">สลักชื่อ/ใส่ข้อความได้</span>}
          {p.in_stock && <span className="pc-badge is-ready">พร้อมส่ง</span>}
          {soldOut && <span className="pc-badge is-out">สินค้าหมด</span>}
        </div>
        <HeartButton entry={{ kind: 'product', id: p.id, shop_code: p.shop_code, title: p.title, image: p.images[0] || null, price: p.price_min }} />
      </div>
      <div className="pc-body">
        <h3>{p.title}</h3>
        <div className="pc-foot">
          <div><b className="mono pc-price">{priceText(p)}</b><span className="pc-meta">{p.sold ? `ขายแล้ว ${p.sold.toLocaleString('th-TH')} ชิ้น` : p.stock_mode === 'IN_STOCK' ? `เหลือ ${p.stock_qty} ชิ้น` : `ส่งภายใน ${p.lead_days} วัน`}</span></div>
          <button type="button" className="pc-cart" disabled={soldOut} onClick={quick} aria-label={custom ? `ปรับแต่ง ${p.title}` : `เพิ่ม ${p.title} ลงตะกร้า`} title={custom ? 'ปรับแต่งก่อนใส่ตะกร้า' : 'เพิ่มลงตะกร้า'}>
            {custom ? <PenIcon /> : <CartPlusIcon />}
          </button>
        </div>
      </div>
    </Link>
  );
}
