import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getShopProfile, suggestSimilarShops } from "@/lib/queries";
import { ShopLogo, TierBadge } from "@/components/badges";
import { IconPin } from "@/components/icons";
import { ShowcaseGrid } from "@/components/showcase-grid";
import { UploadDropZone } from "@/components/upload-drop-zone";
import { materialLabel } from "@/lib/constants";

export async function generateMetadata({ params }: PageProps<"/shop/[shop_code]">): Promise<Metadata> {
  const { shop_code } = await params;
  const profile = await getShopProfile(shop_code);
  if (!profile) return { title: "ไม่พบร้านค้า" };
  return {
    title: `${profile.shop.shop_name} (${profile.shop.shop_code})`,
    description: profile.shop.bio ?? `ร้านรับพิมพ์ 3 มิติบน CraftNull`,
  };
}

export default async function ShopProfilePage({ params }: PageProps<"/shop/[shop_code]">) {
  const { shop_code } = await params;
  const viewer = await getCurrentUser();
  const profile = await getShopProfile(shop_code, { userId: viewer?.user_id, isAdmin: viewer?.role === "admin" });
  if (!profile) notFound();
  const { shop, showcase, printers, materials, stats, isPreview } = profile;
  const closed = !shop.is_accepting_orders;
  const similar = closed ? await suggestSimilarShops(shop.shop_code) : [];

  // Group colors by material type for the capability card.
  const byType = new Map<string, typeof materials>();
  for (const m of materials) byType.set(m.material_type, [...(byType.get(m.material_type) ?? []), m]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">
      {isPreview && (
        <p className="mb-4 rounded-[8px] border border-warning/40 bg-[#fef3c7] px-4 py-3 text-[14px] text-[#92400e]">
          โหมดพรีวิว: หน้าร้านนี้ยังไม่แสดงต่อสาธารณะจนกว่าเอกสาร KYC จะผ่านการตรวจจากแอดมิน
        </p>
      )}

      {/* Shop header: logo, name/code + tier, optional location, main CTA */}
      <header className="flex flex-col gap-5 border-b border-line pb-6 md:flex-row md:items-center">
        <ShopLogo url={shop.logo_url} name={shop.shop_name} size={80} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-page-title">{shop.shop_name}</h1>
            <TierBadge tier={shop.quality_tier} />
          </div>
          <p className="mt-1 font-mono text-[13px] text-muted">{shop.shop_code}</p>
          {shop.location && (
            <p className="mt-2 inline-flex items-start gap-1.5 text-[14px] text-muted">
              <IconPin className="mt-0.5 size-4" />
              <span>
                {shop.location.full_address ? `${shop.location.full_address}${shop.location.province ? ` จ.${shop.location.province}` : ""}` : shop.location.province}
              </span>
            </p>
          )}
        </div>
        {closed ? (
          <span className="btn cursor-not-allowed bg-line text-muted" aria-disabled>
            ร้านนี้ปิดรับงานชั่วคราว
          </span>
        ) : (
          <a href="#quote" className="btn-primary">
            อัปโหลดไฟล์ประเมินราคากับร้านนี้
          </a>
        )}
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[65fr_35fr]">
        {/* Left 65%: showcase portfolio */}
        <section aria-labelledby="portfolio">
          <h2 id="portfolio" className="text-section mb-3">
            แกลเลอรีผลงานจริง <span className="text-caption">({showcase.length})</span>
          </h2>
          {showcase.length > 0 ? (
            <ShowcaseGrid items={showcase} columns="profile" showShop={false} />
          ) : (
            <p className="card-surface p-8 text-center text-muted">ร้านนี้ยังไม่ได้ลงรูปผลงาน</p>
          )}
        </section>

        {/* Right 35%: info & capabilities */}
        <aside className="flex flex-col gap-4">
          <div className="card-surface p-5">
            <h2 className="text-section">เกี่ยวกับร้าน</h2>
            <p className="mt-2 whitespace-pre-line text-[15px] text-muted">{shop.bio || "ร้านยังไม่ได้เขียนคำแนะนำ"}</p>
          </div>

          <div className="card-surface p-5">
            <h2 className="text-section">เครื่องพิมพ์และวัสดุ</h2>
            {printers.length > 0 ? (
              <table className="mt-3 w-full text-[14px]">
                <thead>
                  <tr className="text-left text-caption">
                    <th className="pb-1 font-normal">รุ่นเครื่อง</th>
                    <th className="pb-1 text-right font-normal">พื้นที่พิมพ์สูงสุด (ก×ย×ส มม.)</th>
                  </tr>
                </thead>
                <tbody>
                  {printers.map((p, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="py-2">{p.printer_model}</td>
                      <td className="py-2 text-right font-mono text-[13px]">
                        {Number(p.max_build_x_mm)}×{Number(p.max_build_y_mm)}×{Number(p.max_build_z_mm)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt-2 text-[14px] text-muted">ยังไม่ได้ระบุเครื่องพิมพ์</p>
            )}
            {byType.size > 0 && (
              <div className="mt-4 flex flex-col gap-2">
                {[...byType.entries()].map(([type, colors]) => (
                  <div key={type} className="flex flex-wrap items-center gap-2">
                    <span className="w-14 font-mono text-[13px]">{materialLabel(type)}</span>
                    {colors.map((c) => (
                      <span
                        key={c.color_name}
                        title={c.is_in_stock ? c.color_name : `${c.color_name} (หมดชั่วคราว)`}
                        className={`size-5 rounded-full border border-line-strong ${c.is_in_stock ? "" : "opacity-30"}`}
                        style={{ backgroundColor: c.color_hex }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-5">
            <h2 className="text-section">สถิติความน่าเชื่อถือ</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-[8px] bg-white p-3">
                <dt className="text-caption">ออเดอร์ที่สำเร็จ</dt>
                <dd className="mt-1 font-heading text-[22px] font-bold">{stats.completed_orders.toLocaleString("th-TH")}</dd>
              </div>
              <div className="rounded-[8px] bg-white p-3">
                <dt className="text-caption">จัดส่งตรงเวลา</dt>
                <dd className="mt-1 font-heading text-[22px] font-bold"><span className="text-[15px] font-medium text-muted">ยังไม่มีข้อมูล</span></dd>
              </div>
            </dl>
            <p className="text-caption mt-3">ช่องทางติดต่อร้านจะแสดงหลังชำระเงินเข้าบัญชีพักเงินกลาง CraftNull</p>
          </div>

          <div id="quote" className="scroll-mt-24">
            <h2 className="text-section mb-2">ประเมินราคากับร้านนี้</h2>
            <UploadDropZone shopCode={shop.shop_code} disabled={closed} compact />
          </div>
        </aside>
      </div>

      {closed && similar.length > 0 && (
        <section className="mt-10 border-t border-line pt-6">
          <h2 className="text-section mb-3">ร้านอื่นที่เปิดรับงานอยู่</h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {similar.map((s) => (
              <li key={s.shop_code}>
                <Link href={`/shop/${s.shop_code}`} className="card flex items-center gap-3 p-3 hover:shadow-md">
                  <ShopLogo url={s.logo_url} name={s.shop_name} size={44} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{s.shop_name}</p>
                    <TierBadge tier={s.quality_tier} short />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
