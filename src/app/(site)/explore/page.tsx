import type { Metadata } from "next";
import Link from "next/link";
import { ShowcaseGrid } from "@/components/showcase-grid";
import { ShopLogo, TierBadge } from "@/components/badges";
import { IconPin, IconSearch } from "@/components/icons";
import { EXPLORE_MATERIAL_FILTERS, SHOWCASE_CATEGORIES, materialLabel } from "@/lib/constants";
import { listShops, listShowcase, listVisibleProvinces } from "@/lib/queries";

export const metadata: Metadata = {
  title: "สำรวจผลงาน & ร้านค้า",
  description: "คลังผลงานพิมพ์ 3 มิติจริงจากทุกร้านในเครือข่าย CraftNull และรายชื่อร้านรับพิมพ์ทั่วไทย",
};

const PAGE_SIZE = 30;

type Params = {
  view?: string;
  q?: string;
  category?: string;
  material?: string;
  tier?: string;
  province?: string;
  limit?: string;
};

function pick(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const sp = await searchParams;
  const p: Params = {
    view: pick(sp.view) === "shops" ? "shops" : undefined,
    q: pick(sp.q)?.slice(0, 80) || undefined,
    category: SHOWCASE_CATEGORIES.some((c) => c.value === pick(sp.category)) ? pick(sp.category) : undefined,
    material: (EXPLORE_MATERIAL_FILTERS as readonly string[]).includes(pick(sp.material) ?? "") ? pick(sp.material) : undefined,
    tier: pick(sp.tier) === "pro" || pick(sp.tier) === "amateur" ? pick(sp.tier) : undefined,
    province: pick(sp.province)?.slice(0, 60) || undefined,
    limit: pick(sp.limit),
  };
  const limit = Math.min(Math.max(Number(p.limit) || PAGE_SIZE, PAGE_SIZE), 300);
  const tier = p.tier as "pro" | "amateur" | undefined;

  /** Builds a URL that keeps the current filters but overrides some. */
  const href = (patch: Partial<Params>) => {
    const next = { ...p, limit: undefined, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    const s = qs.toString();
    return s ? `/explore?${s}` : "/explore";
  };
  const isShops = p.view === "shops";
  const hasFilters = Boolean(p.q || p.category || p.material || p.tier || p.province);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">
      <h1 className="sr-only">สำรวจผลงาน &amp; ร้านค้า</h1>

      {/* Filter & view switcher bar (design brief §5.2) */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <div className="inline-flex shrink-0 rounded-[8px] bg-surface p-1" role="tablist" aria-label="มุมมอง">
          <Link
            href={href({ view: undefined, province: undefined })}
            role="tab"
            aria-selected={!isShops}
            className={`rounded-[6px] px-4 py-2 text-[14px] font-medium ${!isShops ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            คลังผลงานรวม (Gallery)
          </Link>
          <Link
            href={href({ view: "shops", category: undefined })}
            role="tab"
            aria-selected={isShops}
            className={`rounded-[6px] px-4 py-2 text-[14px] font-medium ${isShops ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            รายชื่อร้านค้า (Shops)
          </Link>
        </div>
        <form action="/explore" className="relative flex-1 md:mx-auto md:max-w-xl">
          {isShops && <input type="hidden" name="view" value="shops" />}
          {p.category && <input type="hidden" name="category" value={p.category} />}
          {p.material && <input type="hidden" name="material" value={p.material} />}
          {p.tier && <input type="hidden" name="tier" value={p.tier} />}
          {p.province && <input type="hidden" name="province" value={p.province} />}
          <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            name="q"
            defaultValue={p.q}
            placeholder="ค้นหาจากประเภทงาน วัสดุ หรือจังหวัด"
            className="input pl-9"
            aria-label="ค้นหา"
          />
        </form>
      </div>

      <div className="mt-4 flex flex-col gap-2">
        {!isShops && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
            <Link href={href({ category: undefined })} className={`pill shrink-0 ${!p.category ? "pill-active" : ""}`}>
              ทั้งหมด
            </Link>
            {SHOWCASE_CATEGORIES.map((c) => (
              <Link key={c.value} href={href({ category: c.value })} className={`pill shrink-0 ${p.category === c.value ? "pill-active" : ""}`}>
                {c.label}
              </Link>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
          <FilterGroup label="วัสดุ">
            {EXPLORE_MATERIAL_FILTERS.map((m) => (
              <FilterChip key={m} href={href({ material: p.material === m ? undefined : m })} active={p.material === m}>
                {materialLabel(m)}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="ระดับคุณภาพ">
            <FilterChip href={href({ tier: p.tier === "pro" ? undefined : "pro" })} active={p.tier === "pro"}>
              Pro Studio
            </FilterChip>
            <FilterChip href={href({ tier: p.tier === "amateur" ? undefined : "amateur" })} active={p.tier === "amateur"}>
              Amateur
            </FilterChip>
          </FilterGroup>
          {isShops && <ProvinceFilter current={p.province} hrefFor={(prov) => href({ province: prov })} />}
          {hasFilters && (
            <Link href={href({ q: undefined, category: undefined, material: undefined, tier: undefined, province: undefined })} className="text-primary hover:underline">
              ล้างตัวกรองทั้งหมด
            </Link>
          )}
        </div>
      </div>

      <div className="mt-6">
        {isShops ? (
          <ShopsView q={p.q} province={p.province} tier={tier} material={p.material} clearHref={href({ q: undefined, material: undefined, tier: undefined, province: undefined })} />
        ) : (
          <GalleryView
            q={p.q}
            category={p.category}
            material={p.material}
            tier={tier}
            limit={limit}
            moreHref={href({ limit: String(limit + PAGE_SIZE) })}
            clearHref={href({ q: undefined, category: undefined, material: undefined, tier: undefined })}
          />
        )}
      </div>
    </div>
  );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted">{label}:</span>
      {children}
    </div>
  );
}

function FilterChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1 text-[13px] ${active ? "border-primary bg-pro-bg text-pro-ink" : "border-line bg-white text-ink hover:border-line-strong"}`}
    >
      {children}
    </Link>
  );
}

async function ProvinceFilter({ current, hrefFor }: { current?: string; hrefFor: (p?: string) => string }) {
  const provinces = await listVisibleProvinces();
  if (provinces.length === 0) return null;
  return (
    <FilterGroup label="จังหวัด">
      <FilterChip href={hrefFor(undefined)} active={!current}>
        ทุกจังหวัด
      </FilterChip>
      {provinces.map((prov) => (
        <FilterChip key={prov} href={hrefFor(prov)} active={current === prov}>
          {prov}
        </FilterChip>
      ))}
    </FilterGroup>
  );
}

function EmptyState({ clearHref }: { clearHref: string }) {
  return (
    <div className="card-surface flex flex-col items-center gap-4 px-6 py-14 text-center">
      <p className="text-section">ไม่พบผลงานที่ตรงกับตัวกรองนี้</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href={clearHref} className="btn-secondary">
          ล้างตัวกรองทั้งหมด
        </Link>
        <Link href="/#upload" className="btn-primary">
          อัปโหลดไฟล์ของคุณเพื่อประเมินราคาทันที
        </Link>
      </div>
    </div>
  );
}

async function GalleryView(props: {
  q?: string;
  category?: string;
  material?: string;
  tier?: "pro" | "amateur";
  limit: number;
  moreHref: string;
  clearHref: string;
}) {
  const { items, total } = await listShowcase({ ...props, limit: props.limit });
  if (items.length === 0) return <EmptyState clearHref={props.clearHref} />;
  return (
    <>
      <p className="text-caption mb-3">{total.toLocaleString("th-TH")} ผลงาน</p>
      <ShowcaseGrid items={items} />
      {items.length < total && (
        <div className="mt-6 flex justify-center">
          <Link href={props.moreHref} scroll={false} className="btn-secondary">
            โหลดผลงานเพิ่ม
          </Link>
        </div>
      )}
    </>
  );
}

async function ShopsView(props: { q?: string; province?: string; tier?: "pro" | "amateur"; material?: string; clearHref: string }) {
  const shops = await listShops(props);
  if (shops.length === 0) return <EmptyState clearHref={props.clearHref} />;
  return (
    <>
      <p className="text-caption mb-3">{shops.length.toLocaleString("th-TH")} ร้านค้า</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shops.map((s) => (
          <li key={s.shop_code}>
            <Link href={`/shop/${s.shop_code}`} className="card flex h-full flex-col gap-3 p-4 transition-shadow hover:shadow-md">
              <div className="flex items-center gap-3">
                <ShopLogo url={s.logo_url} name={s.shop_name} size={56} />
                <div className="min-w-0">
                  <p className="truncate font-heading text-[17px] font-semibold">{s.shop_name}</p>
                  <p className="font-mono text-[12px] text-muted">{s.shop_code}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <TierBadge tier={s.quality_tier} short />
                {s.location?.province && (
                  <span className="inline-flex items-center gap-1 text-[13px] text-muted">
                    <IconPin className="size-3.5" />
                    {s.location.province}
                  </span>
                )}
                {!s.is_accepting_orders && <span className="text-[13px] text-muted">· ปิดรับงานชั่วคราว</span>}
              </div>
              {s.bio && <p className="line-clamp-2 text-[14px] text-muted">{s.bio}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-1.5 text-[12px]">
                {s.materials.map((m) => (
                  <span key={m} className="rounded-full border border-line px-2 py-0.5 font-mono text-muted">
                    {materialLabel(m)}
                  </span>
                ))}
                <span className="ml-auto text-muted">{s.showcase_count} ผลงาน</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
