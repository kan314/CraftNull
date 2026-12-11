/**
 * @file src/pages/Product.jsx
 * @description หน้ารายละเอียดสินค้า /shop/:code/p/:id
 * @access Public
 * @dependencies src/lib/shops.js, src/data/catalog.js, src/lib/toast.jsx, src/lib/api.js, src/lib/customizer.js,
 *               src/components/product/ProductOptions.jsx, src/lib/cart.js, src/components/ShopBits.jsx, src/components/ProductBits.jsx
 *               API: /api/products
 *
 * ซ้าย:  สินค้าทั่วไป = แกลเลอรีรูป (ชี้เพื่อซูม กดเพื่อดูเต็มจอ) + หมุนดูโมเดล 3 มิติของผลงาน (ถ้ามี)
 *        สินค้าปรับแต่งได้ = จอพรีวิว 3 มิติสด + แผงปรับแต่ง (ข้อความ ฟอนต์ ขนาด ความนูน สไตล์ รูปโลโก้ สีพื้น/สีตัวอักษร)
 * ขวา:  ชื่อ ราคาสุทธิ ร้าน + ระดับร้าน ระยะเวลาเตรียมส่ง ตัวเลือก จำนวน รายละเอียด
 *        ปุ่ม "เพิ่มลงตะกร้า" (src/lib/cart.js) และ "ซื้อเลยตอนนี้" (ไปหน้า /checkout ทันที)
 * สีให้เลือก = เส้นพลาสติกวัสดุเดียวกันที่ร้านมีในสต็อกจริง
 */
import { Link, useNavigate, useParams } from 'react-router-dom';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useShops } from '../lib/shops.js';
import { fmtTHB, shopBy } from '../data/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { api } from '../lib/api.js';
import { buildModel, DEFAULT_CUSTOM, FONT_OPTS, fontsReady, prepareImage, STYLE_OPTS } from '../lib/customizer.js';
import { Gallery, lum, Pills, Range, Swatches } from '../components/product/ProductOptions.jsx';
import { addToCart, checkoutPayload, openCart } from '../lib/cart.js';
import { TierBadge } from '../components/ShopBits.jsx';
import { escrowOf } from '../lib/escrow.js';
import { BagIcon, HeartButton } from '../components/ProductBits.jsx';
import './product.css';

const Customizer3D = lazy(() => import('../components/Customizer3D.jsx'));
const TEMPLATE_NAME = { keychain: 'พวงกุญแจ', nameplate: 'ป้ายชื่อ', sign: 'ป้ายตั้งโต๊ะ' };

export default function Product() {
  const { code, id } = useParams();
  useShops();
  const shop = shopBy(code);
  const navigate = useNavigate(), toast = useToast();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [opts, setOpts] = useState({});
  const [qty, setQty] = useState(1);
  const [cz, setCz] = useState(null);           // ค่าที่ลูกค้าปรับแต่ง
  const [model, setModel] = useState(null);
  const [warn, setWarn] = useState('');
  const [base, setBase] = useState('');
  const [ink, setInk] = useState('');
  const [imgErr, setImgErr] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    setP(null); setErr('');
    api(`/api/products/${encodeURIComponent(id)}`).then(d => {
      if (d.shop_code !== code) throw new Error('ไม่พบสินค้านี้ในร้านนี้');
      setP(d); document.title = `${d.title} — CraftNull`;
      setOpts(Object.fromEntries(d.variants.map(g => [g.name, g.options[0].label])));
      if (d.customizer) setCz({ ...DEFAULT_CUSTOM, text: d.customizer.allow_text ? d.customizer.default_text : '' });
    }).catch(e => setErr(e.message));
  }, [code, id]);

  // สีจากสต็อกจริงของร้าน (วัสดุเดียวกับสินค้า)
  const colors = useMemo(() => (shop?.materials || []).filter(m => p && m.material_type === p.material && m.is_in_stock), [shop, p]);
  useEffect(() => {
    if (!colors.length) return;
    const dark = [...colors].sort((a, b) => lum(a.color_hex) - lum(b.color_hex));
    setBase(b => (colors.some(c => c.color_hex === b) ? b : dark[0].color_hex));
    setInk(t => (colors.some(c => c.color_hex === t) ? t : dark[dark.length - 1].color_hex));
  }, [colors]);

  // ตัวเลือกที่มีขนาดเป็น mm (เช่น "L 90 mm") = ความกว้างชิ้นงาน → ย่อ/ขยายแผ่นตามสัดส่วน (ไฟล์ STL ที่ส่งร้านก็ใช้ขนาดนี้)
  const cfgEff = useMemo(() => {
    const c = p?.customizer;
    if (!c) return null;
    const mm = Object.values(opts).map(v => Number((String(v).match(/(\d+(?:\.\d+)?)\s*mm/i) || [])[1])).find(n => n >= 20 && n <= 200);
    return mm ? { ...c, width_mm: mm, height_mm: Math.round(c.height_mm * mm / c.width_mm * 10) / 10 } : c;
  }, [p, opts]);

  // สร้างโมเดลใหม่ทุกครั้งที่ค่าปรับแต่งเปลี่ยน (หน่วงนิดหน่อยระหว่างพิมพ์)
  useEffect(() => {
    if (!cfgEff || !cz) return;
    let alive = true;
    const t = setTimeout(async () => {
      await fontsReady(cz.font);
      const m = await buildModel(cfgEff, cz).catch(e => { setWarn(e.message); return null; });
      if (alive && m) { setModel(m); setWarn(m.warn); }
    }, 140);
    return () => { alive = false; clearTimeout(t); };
  }, [cfgEff, cz]);

  if (err) return <main className="wrap pd-gate"><h1>ไม่พบสินค้า</h1><p className="muted">{err}</p><Link className="btn btn-secondary" to={`/shop/${code}`}>กลับหน้าร้าน</Link></main>;
  if (!p) return <main className="wrap pd-gate"><p className="muted">กำลังโหลดสินค้า…</p></main>;

  const cfg = cfgEff, dual = cfg?.dual_color;
  const add = p.variants.reduce((s, g) => s + (g.options.find(o => o.label === opts[g.name])?.add || 0), 0);
  const unit = p.price + add + (cfg?.fee_thb || 0);
  const soldOut = p.stock_mode === 'IN_STOCK' && p.stock_qty < 1;
  const maxQty = p.stock_mode === 'IN_STOCK' ? Math.max(1, p.stock_qty) : 500;
  const needColor = !!cfg || p.color_from_stock;
  const colorOf = hex => { const c = colors.find(x => x.color_hex === hex); return c ? { name: c.color_name, hex: c.color_hex } : null; };
  const set = patch => setCz(c => ({ ...c, ...patch }));
  const hasDesign = cz && ((cz.text || '').trim() || cz.image);
  const blocked = soldOut || (needColor && !colors.length) || (cfg && !hasDesign) || !shop?.accepting;
  const why = !shop?.accepting ? 'ร้านปิดรับงานชั่วคราว' : soldOut ? 'สินค้าหมด' : needColor && !colors.length ? `ร้านไม่มีเส้น ${p.material} ในสต็อกตอนนี้` : cfg && !hasDesign ? 'ใส่ข้อความหรือรูปก่อน' : '';

  const line = () => ({
    product_id: p.id, shop_code: p.shop_code, title: p.title, image: p.images[0] || null, unit_price: unit, qty, options: opts,
    colors: needColor ? { base: colorOf(base), ...(dual ? { text: colorOf(ink) } : {}) } : {},
    custom: cfg ? { ...cz, text: (cz.text || '').trim() } : null, cz: cfg || null, material: p.material, grams: p.grams, stock_mode: p.stock_mode,
  });
  const toCart = () => { addToCart(line()); toast('เพิ่มลงตะกร้าแล้ว'); openCart('cart'); };
  const buyNow = () => {
    const l = { ...line(), key: `now-${Date.now()}` };
    sessionStorage.setItem('cn_order', JSON.stringify({ ...checkoutPayload([l]), cart_keys: [] }));
    navigate('/checkout');
  };
  const pickImage = async f => {
    setImgErr('');
    if (!f) return;
    try { set({ image: await prepareImage(f) }); } catch (e) { setImgErr(e.message); }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="pg-product">
      <main className="wrap">
        <nav className="pd-crumb" aria-label="ตำแหน่งหน้า"><Link to={`/shop/${code}`}>{shop?.shop_name || code}</Link><span>/</span><span>สินค้า</span></nav>
        <div className="pd">
          <section className="pd-left">
            {cfg ? (
              <div className="cz">
                <Suspense fallback={<div className="cz-view" style={{ height: 420 }} />}>
                  <Customizer3D model={model} baseColor={base || '#1E293B'} textColor={dual ? ink || '#FFFFFF' : base || '#1E293B'} />
                </Suspense>
                {model && <p className="cz-size mono">{model.size.x} × {model.size.y} × {model.size.z} mm{warn && <span className="cz-warn"> • {warn}</span>}</p>}
                <div className="cz-panel">
                  <h2>ปรับแต่ง{TEMPLATE_NAME[cfg.template]}ของคุณ</h2>
                  {cfg.allow_text && (
                    <div className="cz-text">
                      <label htmlFor="cz-t">ข้อความบนชิ้นงาน <span className="muted mono">{(cz.text || '').length}/{cfg.max_chars}</span></label>
                      <input id="cz-t" className="input" value={cz.text} maxLength={cfg.max_chars} placeholder="เช่น SOMCHAI หรือ ชื่อร้าน" onChange={e => set({ text: e.target.value })} />
                    </div>
                  )}
                  {cfg.allow_text && <Pills label="ฟอนต์" items={FONT_OPTS.map(([k, t]) => [k, t])} value={cz.font} onPick={v => set({ font: v })} />}
                  <Pills label="สไตล์" items={STYLE_OPTS} value={cz.style} onPick={v => set({ style: v })} />
                  <div className="cz-ranges">
                    {cfg.allow_text && <Range id="cz-s" label="ขนาดตัวอักษร" unit=" mm" min={4} max={Math.min(30, cfg.height_mm)} step={0.5} value={cz.size_mm} onChange={v => set({ size_mm: v })} />}
                    <Range id="cz-d" label={cz.style === 'engrave' ? 'ความลึกร่อง' : 'ความนูน'} unit=" mm" min={0.4} max={Math.min(3, cfg.thickness_mm - (cz.style === 'engrave' ? 0.6 : 0))} step={0.2} value={cz.depth_mm} onChange={v => set({ depth_mm: v })} />
                  </div>
                  {cfg.allow_image && (
                    <div className="cz-img">
                      <span className="pd-l">รูปภาพ / โลโก้ (.png หรือ .svg ลายเส้นขาวดำได้ผลดีที่สุด)</span>
                      <div className="cz-img-row">
                        {cz.image && <img loading="lazy" decoding="async" src={cz.image} alt="โลโก้ที่อัปโหลด" />}
                        <label className="btn btn-secondary btn-sm">{cz.image ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}<input ref={fileRef} type="file" accept=".png,.svg,image/png,image/svg+xml" hidden onChange={e => pickImage(e.target.files[0])} /></label>
                        {cz.image && <button type="button" className="btn btn-sm cz-x" onClick={() => set({ image: null })}>เอารูปออก</button>}
                      </div>
                      {imgErr && <p className="cz-err" role="alert">{imgErr}</p>}
                      {cz.image && <>
                        <Pills label="แปลงรูปเป็นความนูน" items={[['line', 'ลายเส้น (ขาว-ดำ)'], ['gray', 'ไล่ระดับความเข้ม']]} value={cz.image_mode} onPick={v => set({ image_mode: v })} />
                        <Range id="cz-is" label="ขนาดรูป" unit="%" min={20} max={100} step={5} value={Math.round(cz.image_scale * 100)} onChange={v => set({ image_scale: v / 100 })} />
                      </>}
                    </div>
                  )}
                  {colors.length ? (
                    <div className="cz-colors">
                      <Swatches label={dual ? 'สีพื้น' : 'สีชิ้นงาน'} colors={colors} value={base} onPick={setBase} />
                      {dual && <Swatches label="สีตัวอักษร" colors={colors} value={ink} onPick={setInk} />}
                      <p className="muted cz-note">สีจากเส้น {p.material} ที่ร้านมีในสต็อกตอนนี้{dual ? ' • พิมพ์ 2 สีด้วยระบบเปลี่ยนเส้นอัตโนมัติ (AMS)' : ''}</p>
                    </div>
                  ) : <p className="cz-err">ร้านยังไม่มีเส้น {p.material} ในสต็อก จึงยังสั่งไม่ได้</p>}
                </div>
              </div>
            ) : <Gallery p={p} />}
          </section>

          <aside className="pd-right">
            <div className="pd-tags">
              {cfg && <span className="pc-badge is-custom">สลักชื่อ/ใส่ข้อความได้</span>}
              {p.in_stock && <span className="pc-badge is-ready">พร้อมส่ง</span>}
              {soldOut && <span className="pc-badge is-out">สินค้าหมด</span>}
            </div>
            <h1>{p.title}</h1>
            <div className="pd-meta">{p.sold ? <span>ขายแล้ว <b className="mono">{p.sold.toLocaleString('th-TH')}</b> ชิ้น</span> : <span>สินค้าใหม่</span>}
              {shop?.rating_count ? <span>คะแนนร้าน <b className="mono">{shop.rating_avg.toFixed(1)}</b>/5 ({shop.rating_count} รีวิว)</span> : null}</div>
            <div className="pd-price"><b className="mono">{fmtTHB(unit)}</b>{cfg?.fee_thb ? <span className="muted">รวมค่าปรับแต่ง {fmtTHB(cfg.fee_thb)}</span> : null}</div>
            <Link className="pd-shop" to={`/shop/${code}`}>
              <span className="pd-shop-n">{shop?.shop_name || code}</span><TierBadge tier={shop?.quality_tier} />
            </Link>
            <p className="pd-lead">{p.stock_mode === 'IN_STOCK' ? (soldOut ? 'สินค้าหมด รอร้านเติมสต็อก' : `พร้อมส่ง เหลือ ${p.stock_qty} ชิ้น • ร้านส่งภายใน ${Math.max(1, p.lead_days)} วัน`) : `ผลิตตามสั่ง • เตรียมจัดส่งภายใน ${p.lead_days} วัน`}</p>

            {p.variants.map(g => <Pills key={g.name} label={g.name} items={g.options.map(o => [o.label, o.label, o.add ? `+${fmtTHB(o.add)}` : ''])} value={opts[g.name]} onPick={v => setOpts(o => ({ ...o, [g.name]: v }))} />)}
            {!cfg && p.color_from_stock && (colors.length ? <Swatches label="สี" colors={colors} value={base} onPick={setBase} /> : <p className="cz-err">ร้านยังไม่มีเส้น {p.material} ในสต็อก</p>)}

            <div className="pd-opt">
              <span className="pd-l">จำนวน</span>
              <div className="pd-qty">
                <button type="button" aria-label="ลดจำนวน" disabled={qty <= 1} onClick={() => setQty(q => Math.max(1, q - 1))}>−</button>
                <input className="mono" aria-label="จำนวนชิ้น" inputMode="numeric" value={qty} onChange={e => setQty(Math.max(1, Math.min(maxQty, Number(e.target.value.replace(/\D/g, '')) || 1)))} />
                <button type="button" aria-label="เพิ่มจำนวน" disabled={qty >= maxQty} onClick={() => setQty(q => Math.min(maxQty, q + 1))}>+</button>
              </div>
            </div>

            <div className="pd-cta">
              <button type="button" className="btn btn-lg pd-add" disabled={blocked} onClick={toCart}><BagIcon /> เพิ่มลงตะกร้า</button>
              <button type="button" className="btn btn-primary btn-lg" disabled={blocked} onClick={buyNow}>ซื้อเลยตอนนี้</button>
              <HeartButton className="pd-heart" entry={{ kind: 'product', id: p.id, shop_code: p.shop_code, title: p.title, image: p.images[0] || null, price: p.price_min }} />
            </div>
            {why && <p className="pd-why">{why}</p>}
            <p className="pd-safe">จ่ายเข้าระบบพักเงินกลาง CraftNull ร้านได้เงิน {escrowOf(shop).upfrontPct}% เมื่อเริ่มผลิต และอีก {escrowOf(shop).holdPct}% เมื่อคุณกดยืนยันรับของ</p>

            <dl className="pd-spec">
              {(p.size_text || model) && <><dt>ขนาดจริง</dt><dd className="mono">{model && cfg ? `${model.size.x} × ${model.size.y} × ${model.size.z} mm` : p.size_text}</dd></>}
              <dt>วัสดุ</dt><dd>{p.material}</dd>
              {p.care_text && <><dt>วิธีดูแลรักษา</dt><dd>{p.care_text}</dd></>}
            </dl>
            {p.description && <div className="pd-desc"><h2>รายละเอียดสินค้า</h2><p>{p.description}</p></div>}
          </aside>
        </div>
      </main>
    </div>
  );
}

