/**
 * @file src/pages/Quote.jsx (เส้นทาง /quote)
 * @description หน้าประเมินราคา — หัวใจของเว็บ: ใส่ไฟล์ 3 มิติ (หลายไฟล์ใน 1 ฐาน) → เลือกวัสดุ/สี/คุณภาพ/ความแข็งแรง
 *              → คิดราคาจากทุกร้านพร้อมกัน → จับคู่ร้านแนะนำ → ใส่ตะกร้า หรือ สั่งพิมพ์ (ไป /checkout)
 * @access Public (ไม่ต้องล็อกอินก็ประเมินราคา/ใส่ตะกร้าได้ — สั่งซื้อจริงต้องล็อกอินที่ /checkout)
 * @dependencies GET /api/health (แถบแจ้งระบบหลังบ้านล่ม), POST /api/shops/:code/boost-click (ร้าน Boost), GET /api/shops/available (shops, shop_materials, printer_catalog, shop_machine_nozzles), GET /api/queues,
 *               POST /api/shops/recommend, POST /api/promos/check, GET /api/showcase/:id, /api/transfer-requests,
 *               ตะกร้า (cookie craftnull_guest_cart หรือ cart_items)
 *
 * [PROCESS] Workflow ของลูกค้า
 *   1. ได้ไฟล์โมเดลจาก 3 ทาง (useQuoteBoot): อัปโหลดเอง / ส่งต่อจากหน้าแรก / "สั่งพิมพ์ชิ้นงานนี้" จากผลงาน
 *   2. ใส่ได้หลายไฟล์ใน 1 ฐาน ย่อ/ขยาย/ลากย้ายได้ (usePlateParts) → รวมเป็นงาน 1 ฐาน (plateModel)
 *   3. การ์ดหลัก 2 ใบ: วัสดุ+สี / คุณภาพ 3 แบบ+จำนวน (ค่าเริ่มต้นสั่งได้เลย) — ที่เหลือพับอยู่ใน "ปรับแต่งเพิ่มเติม"
 *   4. usePrintQuote คิดราคาจากทุกร้าน → จัดอันดับ (คะแนนแนะนำจากเซิร์ฟเวอร์ ไม่ใช่ราคาถูกสุด กันการตัดราคา)
 *   5. "ใส่ตะกร้า" (Snapshot ครบ) หรือ "สั่งพิมพ์เลย" → sessionStorage 'cn_order' → /checkout สร้างคำสั่งซื้อจริง
 * [RULE] Single-Shop Lock: ผลงานมีไฟล์ 3 มิติ + ร้านยังไม่อนุญาตให้ร้านอื่นพิมพ์ = สั่งได้เฉพาะร้านเจ้าของแบบ
 *        ลูกค้าขออนุญาตได้ (TransferModal) — เซิร์ฟเวอร์ตรวจสิทธิ์ซ้ำตอนสร้างคำสั่งซื้อ
 */
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import TransferModal from '../components/TransferModal.jsx';
import { MaterialCard, PresetCard } from '../components/quote/EssentialChoices.jsx';
import AdvancedOptions from '../components/quote/AdvancedOptions.jsx';
import ShopDrawer from '../components/quote/ShopDrawer.jsx';
import ShopBar from '../components/quote/ShopBar.jsx';
import AiMaterialAssistant from '../components/quote/AiMaterialAssistant.jsx';
import AdminTestBar from '../components/quote/AdminTestBar.jsx';
import ServiceStatusBanner from '../components/quote/ServiceStatusBanner.jsx';
import { boostClick } from '../lib/boost-click.js';
import ModelStage from '../components/quote/ModelStage.jsx';
import PriceSummaryCard from '../components/quote/PriceSummaryCard.jsx';
import { usePlateParts } from '../hooks/usePlateParts.js';
import { useQuoteBoot } from '../hooks/useQuoteBoot.js';
import { useTransferRequests } from '../hooks/useTransferRequests.js';
import { usePromoCode } from '../hooks/usePromoCode.js';
import { useCustomerPlace, useShopRecommend } from '../hooks/useShopRecommend.js';
import { usePrintQuote } from '../hooks/usePrintQuote.js';
import { useQuoteCheckout } from '../hooks/useQuoteCheckout.js';
import { useAuth } from '../lib/auth.jsx';
import { useQueues } from '../lib/queues.js';
import { techOf } from '../data/catalog.js';
import { useMaterials } from '../lib/materials.js';
import { fmtTime, INFILL_PATTERNS, qualityText, STRENGTH } from '../lib/pricing.js';
import { useAvailableShops, useShops } from '../lib/shops.js';
import { useTheme } from '../lib/theme.jsx';
import { useToast } from '../lib/toast.jsx';
import { fmtDims, plateModel } from '../lib/plate.js';
import './quote.css';
import './quote-express.css';

export default function Quote() {
  const shopsVer = useShops();   // ร้าน + สต็อกจริงจากฐานข้อมูล (src/lib/shops.js)
  const mats = useMaterials();   // วัสดุทั้งระบบจาก materials_catalog (src/lib/materials.js)
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { theme } = useTheme();
  const { user } = useAuth();

  // ---------- สเปกที่ลูกค้าเลือก ----------
  const [S, setS] = useState(() => ({
    mat: 'PLA', colorHex: null, quality: 'standard', strength: 'display', qty: 1, infill: 20, walls: 2, supports: true,
    nozzle: 0.4, layer: null, pattern: 'grid',   // ตั้งค่าขั้นสูง: หัวฉีด / ความสูงชั้นแบบละเอียด (null = ตามปุ่มความละเอียด) / ลายไส้ใน
    shop: params.get('shop') || params.get('lockShopId') || null,   // null = ใช้ร้านที่ระบบแนะนำอันดับ 1
  }));
  const set = patch => setS(s => ({ ...s, ...patch }));
  const setQty = n => set({ qty: Math.max(1, Math.min(500, n)) });   // [RULE] 1–500 ชิ้น

  // ---------- ชิ้นงานบนฐาน ----------
  const plateRef = useRef({ x: 256, y: 256 });   // ขนาดฐานของร้านที่เลือก (ไว้จัดเรียงชิ้นงาน)
  const [alert, setAlert] = useState(null);      // { text, info } แถบแจ้งเตือนบนพรีวิว
  const plate = usePlateParts({ plateRef, setAlert, toast });
  const { parts, sel } = plate;
  const [texts, setTexts] = useState([]);        // ตัวอักษร 3 มิติที่วางบนผิวชิ้นงาน (จาก ModelViewer)
  const [restore, setRestore] = useState(null);  // { texts, key } ตัวอักษรที่ต้องวางกลับเมื่อแก้ไขสเปกจากตะกร้า
  const model = useMemo(() => plateModel(parts), [parts]);
  const selPart = parts.find(p => p.id === sel) || parts[0];

  // ---------- หน้าต่าง / ลิ้นชัก ----------
  const [aiOpen, setAiOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [tool, setTool] = useState(null);          // แผงบนจอ 3 มิติ: 'scale' | 'text'
  const [coinOn, setCoinOn] = useState(false);     // เหรียญ 10 บาทเทียบขนาด
  const view = { tool, setTool, coinOn, setCoinOn };
  const [taxDoc, setTaxDoc] = useState(null);      // คำขอใบเสร็จ/ใบกำกับภาษี (กรอกรายละเอียดต่อที่ /checkout)

  // ---------- ร้าน / ที่อยู่ / การจัดส่ง ----------
  const { byShop } = useQueues();
  const { list: avail, status: availStatus } = useAvailableShops();   // ร้านที่เปิดรับงานทุกร้าน
  const { prov, setProv, place } = useCustomerPlace(user);
  const [deliv, setDeliv] = useState('courier');   // courier = ส่งผ่านขนส่ง / dropoff = นัดรับกับร้าน

  // ---------- ร้านที่ถูกล็อก ----------
  // มาจากผลงาน (?portfolioId=&lockShopId=) — ลิงก์เก่า ?item=&shop= ยังใช้ได้
  const portfolioId = +(params.get('portfolioId') || params.get('item')) || null;
  const lockShopParam = params.get('lockShopId') || (portfolioId ? params.get('shop') : null);
  const cartKey = params.get('cart');   // แก้ไขสเปกจากตะกร้า (/quote?cart=KEY)
  const [srcItem, setSrcItem] = useState(null);     // ผลงานต้นทาง (มีไฟล์ 3 มิติ = ลิขสิทธิ์ของร้านต้นทาง)
  const [xfers, setXfers] = useTransferRequests(user, srcItem, toast);
  const [xferOpen, setXferOpen] = useState(false);
  const [xferPick, setXferPick] = useState(null);   // ร้านปลายทางที่ได้รับอนุญาตแล้ว และลูกค้าสลับไปใช้
  // [RULE] ระหว่างโหลดผลงาน ล็อกร้านเจ้าของแบบไว้ก่อน (ปลอดภัยไว้ก่อน)
  const ipLock = !!portfolioId && !!lockShopParam && (srcItem ? !!srcItem.has_model && !srcItem.allow_external_print : true);
  const srcCode = srcItem?.shop_code || lockShopParam;
  const approvedCodes = xfers.filter(r => r.status === 'APPROVED').map(r => r.target.shop_code);
  // [RULE] เข้ามาจากหน้าร้าน / ลิงก์ส่วนตัวของร้าน (White-Label ?wl=1) → ล็อกร้านนั้น ไม่ชวนไปดูร้านอื่น
  const shopParam = portfolioId ? null : params.get('shop');
  const locked = !!shopParam || params.get('wl') === '1' || ipLock;
  const lockCode = ipLock ? (xferPick && approvedCodes.includes(xferPick) ? xferPick : srcCode) : shopParam;
  const isSrc = lockCode === srcCode;

  // ---------- คิดราคา ----------
  const recBy = useShopRecommend({ S, model, place, deliv, avail });
  const priced = usePrintQuote({ S, set, parts, model, alert, avail, availStatus, byShop, recBy, prov, place, deliv, lockCode, shopsVer, mats });
  const promoState = usePromoCode({ ok: priced.ok, shopCode: priced.shopCode, total: priced.q.total, toast });
  // [RULE] โค้ดส่วนลดหักจากค่าพิมพ์ (หลังส่วนลดสั่งหลายชิ้นแล้ว) ไม่หักค่าส่ง และไม่เกินค่าพิมพ์
  const disc = priced.ok && promoState.promo ? Math.min(Number(promoState.promo.discount_thb) || 0, priced.q.total) : 0;
  const quote = { ...priced, disc, net: Math.round((priced.grand - disc) * 100) / 100 };
  const { shop, shopCode, ok, eff, q, valid, noShops, noShopMat } = quote;
  plateRef.current = shop.printer;
  const isFdm = techOf(S.mat) === 'FDM';
  const strengthText = isFdm ? `${STRENGTH[S.strength].label} • infill ${S.infill}%${S.pattern !== 'grid' ? ` ${INFILL_PATTERNS[S.pattern].label}` : ''} • ผนัง ${S.walls}` : 'ชิ้นงานทึบ';
  const dims = model ? fmtDims(model.dims) : '–';

  useQuoteBoot({ cartKey, fromUpload: params.get('from') === 'upload', portfolioId, lockShopParam, set, setDeliv, setTaxDoc,
    pendingPromo: promoState.pendingPromo, addPart: plate.addPart, loadFile: plate.loadFile, setAlert, setSrcItem, setRestore, toast });

  const checkout = useQuoteCheckout({ parts, texts, S, quote, model, dims, strengthText, isFdm, promo: promoState.promo, srcItem, lockShopParam,
    taxDoc, deliv, place, user, cartKey, patchPart: plate.patchPart, toast, navigate });

  // ร้านใกล้ที่สุดที่ออกใบกำกับภาษีได้ (Verified Pro + จด VAT) และพิมพ์สเปกนี้ได้
  const vatAlt = !locked && valid.filter(r => r.s.is_vat_registered && r.s.quality_tier === 'pro').sort((a, b) => (a.km ?? 9999) - (b.km ?? 9999))[0];
  const quoteSpec = ok ? { file: checkout.fileLabel(), material: S.mat, color: q.mat.color_name, quality: qualityText(eff),
    strength: strengthText, dims, grams: Math.round(q.grams * S.qty), time: fmtTime(q.hours * S.qty), qty: S.qty } : null;
  // [RULE] ผู้ช่วย AI แนะนำวัสดุ FDM ที่ไม่ใช่ PLA = งานใช้งานจริง → ตั้งความแข็งแรงเป็น functional (infill 40%, ผนัง 4)
  const useMat = m => { set(m !== 'PLA' && techOf(m) === 'FDM' ? { mat: m, strength: 'functional', infill: 40, walls: 4 } : { mat: m }); toast(`เปลี่ยนเป็น ${m} แล้ว`); };

  // [RULE] ลูกค้าเลือกร้านที่ Boost อยู่ = หักเครดิตร้านนั้น (server/boost.js)
  const pickShop = code => { set({ shop: code }); if (quote.all.find(m => m.s.shop_code === code)?.sc?.boosted) boostClick(code, 'quote'); };
  return (
    <div className="pg-quote">
      <ServiceStatusBanner />
      <main className="qt">
        <ModelStage plate={plate} selPart={selPart} shop={shop} model={model} alert={quote.shownAlert} fits={quote.fits}
          palette={quote.shopMats.filter(m => m.is_in_stock).map(m => m.color_hex)} colorHex={quote.colorHex} cyber={theme === 'cyber'}
          restore={restore} onTexts={setTexts} view={view} />

        <section className="panel">
          <div className="panel-in">
            <h1 data-mod="INSTANT_QUOTE">เลือกวัสดุและสเปกงานพิมพ์</h1>
            <MaterialCard S={S} set={set} quote={quote} user={user} model={model} isFdm={isFdm} onAi={() => setAiOpen(true)} />
            <PresetCard S={S} set={set} quote={quote} isFdm={isFdm} setQty={setQty} multi={parts.length > 1} plan={shop.saas_plan} />
            <ShopBar ipLock={ipLock} shop={shop} byShop={byShop} isSrc={isSrc} xfers={xfers} srcName={srcItem?.shop?.shop_name || shop.shop_name}
              onAsk={() => setXferOpen(true)} onUse={code => { setXferPick(code); toast(code ? 'เปลี่ยนไปสั่งกับร้านที่ได้รับอนุญาตแล้ว' : 'กลับไปสั่งกับร้านเจ้าของแบบแล้ว'); }}
              noShops={noShops} match={quote.match} model={model} locked={locked} recM={quote.recM} availStatus={availStatus} lockedWhy={quote.lockedWhy} noShopMat={noShopMat} />
            <AdvancedOptions S={S} set={set} quote={quote} isFdm={isFdm} plate={plate} selPart={selPart} dims={dims} view={view} locked={locked}
              availCount={avail.length} onShops={() => setPickOpen(true)} promoState={promoState} setDeliv={setDeliv} place={place} prov={prov} />
            {/* กล่องทดสอบ Admin อยู่ท้ายส่วนที่เลื่อนได้ ไม่อยู่ในแถบสรุปราคาที่ติดขอบล่าง (เดิมทำให้แถบล่างสูงจนบังเนื้อหาด้านบน) */}
            {user?.role === 'SUPER_ADMIN' && model && <AdminTestBar currentShop={shop.shop_code} files={parts.filter(p => p.file).map(p => p.file)}
              job={quote.phys ? { file: checkout.fileLabel(), shape: 'box', material: S.mat, color_hex: quote.colorHex, quality: qualityText(eff),
                strength: strengthText, qty: S.qty, grams: Math.round(quote.phys.grams * S.qty), time: fmtTime(quote.phys.hours * S.qty), dims } : null} />}
          </div>

          <PriceSummaryCard S={S} quote={quote} promo={promoState.promo} checkout={checkout} quoteSpec={quoteSpec}
            showDocs={!!model && !noShops}
            taxDocProps={model && !noShops ? { value: taxDoc, onChange: setTaxDoc,
              onSwitch: vatAlt ? () => { set({ shop: vatAlt.s.shop_code }); setTaxDoc(v => ({ ...v, type: 'TAX_INVOICE' })); toast(`สลับไปร้าน ${vatAlt.s.shop_name} แล้ว`); } : null,
              switchNote: locked ? '(สั่งกับร้านนี้ได้เฉพาะใบเสร็จรับเงิน)' : 'ยังไม่มีร้านที่จดภาษีมูลค่าเพิ่มรับสเปกนี้' } : null} />
        </section>
      </main>
      <AiMaterialAssistant open={aiOpen} onClose={() => setAiOpen(false)} onUse={useMat} />
      <TransferModal open={xferOpen} onClose={() => setXferOpen(false)} item={srcItem} source={srcItem?.shop} shops={avail} prov={prov} setProv={setProv}
        onSent={r => { setXfers(l => [r, ...l]); setXferOpen(false); toast(`ส่งคำขอถึงร้าน ${r.source.shop_name} แล้ว รอร้านตอบ`); }} />
      <ShopDrawer open={pickOpen} onClose={() => setPickOpen(false)} list={quote.all} cards={quote.cards} current={shopCode} prov={prov} setProv={setProv}
        onPick={code => { pickShop(code); setPickOpen(false); toast('เปลี่ยนร้านพิมพ์แล้ว'); }} />
    </div>
  );
}
