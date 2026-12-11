/**
 * @file server/seo.js
 * @description SEO ฝั่งเซิร์ฟเวอร์ (แทน generateMetadata / sitemap.ts ของ Next.js): ใส่ <title> meta OpenGraph JSON-LD
 *              และเนื้อหา HTML ให้ Google อ่านได้โดยไม่ต้องรัน JavaScript + /sitemap.xml + /robots.txt
 * @access Public
 * @dependencies server/seo-pages.js, src/lib/seo-slugs.js, src/data/catalog.js
 *
 *   /shops/province/:slug   ร้านรับพิมพ์ 3D ตามจังหวัด   (LocalBusiness ItemList + Breadcrumb)
 *   /shops/material/:slug   ร้านรับพิมพ์ 3D ตามวัสดุ     (LocalBusiness ItemList + Breadcrumb)
 *   /shop/:code             หน้าร้าน                     (LocalBusiness + Product ของสินค้าพร้อมขาย)
 * [PROCESS] เซิร์ฟเวอร์อ่าน index.html → แทน <title> เพิ่ม meta → ใส่ HTML รายชื่อร้านไว้ใน <div id="root"> → React มาแทนที่ตอนโหลดเสร็จ
 * [RULE] ทุกข้อความจากร้าน escape ก่อนใส่ HTML / JSON-LD ปิด </script> ด้วย \u003c เสมอ
 * [RULE] ไม่มีหน้า (slug ผิด / ยังไม่มีร้าน) = ตอบ 404 + noindex (React ยังแสดงหน้า "ไม่พบ" ได้)
 */
import { materialPage, provincePage, shopSeo, sitemapEntries } from './seo-pages.js';
import { materialUrl, provinceUrl } from '../src/lib/seo-slugs.js';
import { fmtTHB, MATERIAL_INFO } from '../src/data/catalog.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const originOf = req => (process.env.APP_URL || `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host || 'localhost'}`).replace(/\/+$/, '');
const queueText = s => (!s.accepting ? 'ปิดรับงานชั่วคราว' : s.queue_free ? 'คิวว่าง พร้อมพิมพ์ทันที' : `รอคิวประมาณ ${Math.ceil(s.wait_h)} ชม.`);

/* ร้าน 1 ร้านในรายการ → JSON-LD LocalBusiness */
const bizLd = (s, origin) => ({
  '@type': 'LocalBusiness', name: s.shop_name, url: `${origin}/shop/${encodeURIComponent(s.shop_code)}`,
  ...(s.logo_url ? { image: s.logo_url.startsWith('http') ? s.logo_url : origin + s.logo_url } : {}),
  ...(s.province ? { address: { '@type': 'PostalAddress', addressRegion: s.province, ...(s.district ? { addressLocality: s.district } : {}), addressCountry: 'TH' } } : {}),
  ...(s.rating_count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(s.rating_avg).toFixed(1), reviewCount: s.rating_count } } : {}),
});
const crumbs = (origin, list) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: list.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: origin + path })) });

/* HTML รายชื่อร้าน (ให้ Google อ่าน — React แทนที่ภายหลัง) */
const shopList = list => `<ul>${list.map(s => `<li><a href="/shop/${encodeURIComponent(s.shop_code)}"><strong>${esc(s.shop_name)}</strong></a>
  ${s.province ? ` — ${esc(s.district ? `${s.district} ` : '')}${esc(s.province)}` : ''}${s.km != null ? ` (ห่าง ~${s.km} กม.)` : ''}
  • ${esc(queueText(s))}${s.is_new ? ' • ร้านใหม่' : ''}${s.rating_count ? ` • ★ ${Number(s.rating_avg).toFixed(1)} (${s.rating_count} รีวิว)` : ''}
  ${s.materials.length ? `<br>พิมพ์ได้: ${s.materials.map(m => esc(MATERIAL_INFO[m]?.name || m)).join(', ')}` : ''}</li>`).join('')}</ul>`;
const links = (list, href) => list.map(o => `<a href="${href(o)}">${esc(o.name)}${o.n ? ` (${o.n})` : ''}</a>`).join(' • ');

function directorySeo(page, origin, path) {
  const isProv = page.kind === 'province';
  const body = `<main class="wrap seo-pre"><nav><a href="/">CraftNull</a> › <a href="/explore">ร้านพิมพ์ 3D</a> › ${esc(page.name)}</nav>
<h1>${esc(page.h1)}</h1><p>${esc(page.description)}</p>${page.intro ? `<p>${esc(page.intro)}</p>` : ''}
${shopList(page.shops)}
${isProv && page.nearby.length ? `<h2>ร้านใกล้เคียงที่ส่งถึง${esc(page.name)}</h2>${shopList(page.nearby)}` : ''}
${isProv && page.materials.length ? `<h2>วัสดุที่ร้านใน${esc(page.name)}พิมพ์ได้</h2><p>${links(page.materials, o => `/shops/material/${o.slug}`)}</p>` : ''}
${!isProv && page.provinces.length ? `<h2>ร้านพิมพ์ ${esc(page.name)} แยกตามจังหวัด</h2><p>${links(page.provinces, o => `/shops/province/${o.slug}`)}</p>` : ''}
${isProv && page.others.length ? `<h2>ร้านรับพิมพ์ 3D จังหวัดอื่น</h2><p>${links(page.others, o => `/shops/province/${o.slug}`)}</p>` : ''}
<p><a href="/quote">อัปโหลดไฟล์ 3 มิติเพื่อประเมินราคา</a></p></main>`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'ItemList', name: page.h1,
      itemListElement: page.shops.map((s, i) => ({ '@type': 'ListItem', position: i + 1, item: bizLd(s, origin) })) },
    crumbs(origin, [['CraftNull', '/'], ['ร้านพิมพ์ 3D', '/explore'], [page.name, path]]),
  ];
  return { title: page.title, description: page.description, path, body, jsonld };
}

function shopPageSeo({ shop: s, works, products, materials }, origin, path) {
  const where = s.province ? ` ${s.province}` : '';
  const matNames = materials.map(m => MATERIAL_INFO[m]?.name || m);
  const title = `${s.shop_name} — รับพิมพ์ 3D${where} | CraftNull`;
  const about = s.storefront?.about?.story || s.bio || '';
  const description = `${s.shop_name} ร้านรับพิมพ์ 3 มิติ${where}${matNames.length ? ` พิมพ์ได้ ${matNames.slice(0, 6).join(' ')}` : ''}${s.rating_count ? ` ★ ${Number(s.rating_avg).toFixed(1)} จาก ${s.rating_count} รีวิว` : ''}. ${about}`.slice(0, 300);
  const url = origin + path;
  // ภาพปกที่เป็นค่าตั้งต้น (preset:...) ไม่ใช่ไฟล์รูป → ใช้โลโก้แทน
  const image = [s.storefront?.banner_url, s.logo_url].find(u => /^(https?:|\/)/.test(u || '')) || null;
  const biz = { '@context': 'https://schema.org', ...bizLd({ ...s, materials }, origin), description: description.slice(0, 300),
    ...(matNames.length ? { makesOffer: matNames.map(n => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: `รับพิมพ์ 3D ${n}` } })) } : {}) };
  const prods = products.map(p => ({ '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: String(p.description || p.title).slice(0, 200),
    ...(p.images?.[0] ? { image: origin + p.images[0] } : {}), ...(p.material ? { material: p.material } : {}),
    brand: { '@type': 'Brand', name: s.shop_name },
    offers: { '@type': 'Offer', priceCurrency: 'THB', price: p.price_min, url: `${origin}/shop/${encodeURIComponent(s.shop_code)}/p/${p.id}`,
      availability: p.in_stock || p.stock_mode !== 'IN_STOCK' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } }));
  const body = `<main class="wrap seo-pre"><h1>${esc(s.shop_name)}</h1><p>${esc(description)}</p>
${s.province && provinceUrl(s.province_code) ? `<p>ที่ตั้ง: <a href="${provinceUrl(s.province_code)}">${esc(s.province)}</a></p>` : ''}
${materials.length ? `<p>วัสดุ: ${materials.map(m => `<a href="${materialUrl(m)}">${esc(MATERIAL_INFO[m]?.name || m)}</a>`).join(' • ')}</p>` : ''}
${products.length ? `<h2>สินค้าพร้อมสั่งทำ</h2><ul>${products.map(p => `<li>${esc(p.title)} — ${esc(fmtTHB(p.price_min))}</li>`).join('')}</ul>` : ''}
${works.length ? `<h2>ผลงานจริงของร้าน</h2><ul>${works.map(w => `<li>${esc(w.title)}${w.material_used ? ` (${esc(w.material_used)})` : ''}</li>`).join('')}</ul>` : ''}
<p><a href="/quote?shop=${encodeURIComponent(s.shop_code)}">ประเมินราคากับร้านนี้</a></p></main>`;
  return { title, description, path, body, image, type: 'profile', jsonld: [biz, ...prods,
    crumbs(origin, [['CraftNull', '/'], ...(s.province && provinceUrl(s.province_code) ? [[s.province, provinceUrl(s.province_code)]] : []), [s.shop_name, path]])] };
}

/* ใส่ข้อมูล SEO ลงใน index.html */
export function injectSeo(html, seo, origin) {
  const url = origin + seo.path;
  const head = [
    `<title>${esc(seo.title)}</title>`,
    `<meta name="description" content="${esc(seo.description)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    ...(seo.noindex ? ['<meta name="robots" content="noindex">'] : []),
    `<meta property="og:type" content="${seo.type || 'website'}">`, '<meta property="og:site_name" content="CraftNull">', '<meta property="og:locale" content="th_TH">',
    `<meta property="og:title" content="${esc(seo.title)}">`, `<meta property="og:description" content="${esc(seo.description)}">`, `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(/^http/.test(seo.image || '') ? seo.image : origin + (seo.image || '/images/craftnull-logo.png'))}">`,   // ไม่มีรูปของหน้า = โลโก้ CraftNull
    `<meta name="twitter:card" content="${seo.image ? 'summary_large_image' : 'summary'}">`,
    ...(seo.jsonld || []).map(ld),
  ].join('\n');
  return html.replace(/<!-- og:default[\s\S]*?<!-- \/og:default -->\s*/, '').replace(/<title>[\s\S]*?<\/title>/, () => head).replace('<div id="root"></div>', `<div id="root">${seo.body || ''}</div>`);
}

const MATCH = /^\/(?:shops\/(province|material)\/([a-z0-9-]{1,40})|shop\/([^/]{1,40}))\/?$/;
/** หน้านี้ต้องใส่ SEO ไหม */
export const isSeoPath = p => MATCH.test(p) || p === '/sitemap.xml' || p === '/robots.txt';

/**
 * ตอบคำขอ SEO (true = ตอบแล้ว)
 * @param {() => Promise<string>} getHtml index.html (โหมดพัฒนา = ผ่าน Vite / โหมดจริง = dist/index.html)
 */
export async function handleSeo(db, req, res, getHtml) {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://local').pathname); } catch { return false; }
  if (req.method !== 'GET' || !isSeoPath(path)) return false;
  const origin = originOf(req);
  if (path === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dashboard\nDisallow: /admin\nDisallow: /checkout\nSitemap: ${origin}/sitemap.xml\n`), true;
  }
  if (path === '/sitemap.xml') {
    const urls = (await sitemapEntries(db)).map(u => `<url><loc>${esc(origin + u.loc)}</loc><changefreq>daily</changefreq><priority>${u.priority}</priority></url>`);
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`), true;
  }
  const [, kind, slug, code] = path.match(MATCH);
  let seo;
  if (code) { const d = await shopSeo(db, code); seo = d && shopPageSeo(d, origin, `/shop/${encodeURIComponent(code)}`); }
  else { const page = kind === 'province' ? await provincePage(db, slug) : await materialPage(db, slug); seo = page && directorySeo(page, origin, path); }
  const html = await getHtml();
  res.writeHead(seo ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(injectSeo(html, seo || { title: 'ไม่พบหน้านี้ | CraftNull', description: 'ไม่พบร้านหรือหน้าที่ค้นหา', path, noindex: true }, origin));
  return true;
}
