import Link from "next/link";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ShopLogo, StatusBadge, TierBadge } from "@/components/badges";
import { KYC_STATUS_LABELS, PLAN_LABELS, categoryLabel, materialLabel } from "@/lib/constants";
import { moderateShowcase, reviewKyc, setQualityTier } from "@/app/actions/admin";

export const metadata = { title: "แอดมิน" };

const TABS = [
  { key: "kyc", label: "ตรวจ KYC" },
  { key: "shops", label: "ร้านค้า & ป้าย Pro" },
  { key: "showcase", label: "ดูแลคลังผลงาน" },
  { key: "ledger", label: "บัญชีพักเงินกลาง" },
] as const;

/** Private-zone file → admin-only route. */
function privateHref(url: string | null) {
  return url?.startsWith("private:") ? `/api/private/${url.slice("private:".length)}` : null;
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await requireUser(["admin"], "/admin");
  const { tab: rawTab } = await searchParams;
  const tab = TABS.some((t) => t.key === rawTab) ? (rawTab as (typeof TABS)[number]["key"]) : "kyc";

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-6">
      <h1 className="text-page-title">แอดมินส่วนกลาง</h1>
      <nav className="mt-4 flex gap-1 overflow-x-auto border-b border-line" aria-label="แท็บแอดมิน">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-[15px] ${tab === t.key ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="mt-6">
        {tab === "kyc" && <KycQueue />}
        {tab === "shops" && <ShopsTable />}
        {tab === "showcase" && <ShowcaseModeration />}
        {tab === "ledger" && (
          <div className="card-surface p-6">
            <StatusBadge tone="warning">กำลังพัฒนา · ช่วงที่ 3</StatusBadge>
            <p className="mt-3 text-[15px] text-muted">
              หน้าสรุปรายการรอโอนจ่าย (Payout Ledger) แยกงวด 50% แรกและ 50% หลัง พร้อมแนบสลิปโอนจ่ายคู่กับสลิปขาเข้า
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

async function KycQueue() {
  const { shops, users } = schema;
  const rows = await db
    .select({
      shop_id: shops.shop_id,
      shop_code: shops.shop_code,
      shop_name: shops.shop_name,
      logo_url: shops.logo_url,
      province: shops.province,
      full_address: shops.full_address,
      bank_name: shops.bank_name,
      bank_account_number: shops.bank_account_number,
      bank_account_name: shops.bank_account_name,
      kyc_id_card_url: shops.kyc_id_card_url,
      kyc_selfie_url: shops.kyc_selfie_url,
      owner_name: users.full_name,
      owner_email: users.email,
    })
    .from(shops)
    .innerJoin(users, eq(users.user_id, shops.owner_user_id))
    .where(and(eq(shops.kyc_status, "pending"), isNotNull(shops.kyc_id_card_url)))
    .orderBy(desc(shops.created_at));

  if (rows.length === 0) return <p className="card-surface p-8 text-center text-muted">ไม่มีเอกสาร KYC รอตรวจ</p>;

  return (
    <ul className="flex flex-col gap-4">
      {rows.map((r) => (
        <li key={r.shop_id} className="card grid gap-4 p-5 lg:grid-cols-[1fr_auto]">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <ShopLogo url={r.logo_url} name={r.shop_name} size={44} />
              <div>
                <p className="font-medium">
                  {r.shop_name} <span className="font-mono text-[13px] text-muted">{r.shop_code}</span>
                </p>
                <p className="text-caption">
                  {r.owner_name} · {r.owner_email}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
              <dt className="text-muted">ชื่อในระบบ</dt>
              <dd>{r.owner_name}</dd>
              <dt className="text-muted">บัญชีรับเงิน</dt>
              <dd>
                {r.bank_name} · <span className="font-mono">{r.bank_account_number}</span> · {r.bank_account_name}
              </dd>
              <dt className="text-muted">ที่อยู่</dt>
              <dd>{[r.full_address, r.province].filter(Boolean).join(" จ.") || "—"}</dd>
            </dl>
            <div className="flex flex-wrap gap-3">
              {[
                { url: privateHref(r.kyc_id_card_url), label: "บัตรประชาชน" },
                { url: privateHref(r.kyc_selfie_url), label: "หน้าตรงคู่บัตร" },
              ].map((d) =>
                d.url ? (
                  <a key={d.label} href={d.url} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element -- admin-only private file */}
                    <img src={d.url} alt={d.label} className="h-36 w-56 rounded-[8px] border border-line bg-surface object-contain" />
                    <span className="text-caption">{d.label}</span>
                  </a>
                ) : (
                  <span key={d.label} className="flex h-36 w-56 items-center justify-center rounded-[8px] border border-dashed border-line text-caption">
                    ไม่มี{d.label}
                  </span>
                ),
              )}
            </div>
          </div>
          <div className="flex gap-2 lg:flex-col">
            <form action={reviewKyc}>
              <input type="hidden" name="shop_id" value={r.shop_id} />
              <input type="hidden" name="decision" value="verified" />
              <button className="btn-primary w-full">อนุมัติ</button>
            </form>
            <form action={reviewKyc}>
              <input type="hidden" name="shop_id" value={r.shop_id} />
              <input type="hidden" name="decision" value="rejected" />
              <button className="btn-danger w-full">ไม่อนุมัติ</button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}

async function ShopsTable() {
  const { shops } = schema;
  const rows = await db.select().from(shops).orderBy(desc(shops.created_at));
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[760px] text-[14px]">
        <thead className="bg-surface text-left text-caption">
          <tr>
            <th className="px-4 py-2 font-normal">ร้าน</th>
            <th className="px-4 py-2 font-normal">KYC</th>
            <th className="px-4 py-2 font-normal">แพ็กเกจ</th>
            <th className="px-4 py-2 font-normal">ระดับคุณภาพ</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.shop_id} className="border-t border-line">
              <td className="px-4 py-2">
                <Link href={`/shop/${s.shop_code}`} className="hover:underline">
                  {s.shop_name}
                </Link>{" "}
                <span className="font-mono text-[12px] text-muted">{s.shop_code}</span>
              </td>
              <td className="px-4 py-2">
                <StatusBadge tone={s.kyc_status === "verified" ? "success" : s.kyc_status === "rejected" ? "danger" : "warning"}>
                  {KYC_STATUS_LABELS[s.kyc_status]}
                </StatusBadge>
              </td>
              <td className="px-4 py-2">{PLAN_LABELS[s.saas_plan]}</td>
              <td className="px-4 py-2">
                <TierBadge tier={s.quality_tier} short />
              </td>
              <td className="px-4 py-2 text-right">
                <form action={setQualityTier}>
                  <input type="hidden" name="shop_id" value={s.shop_id} />
                  <input type="hidden" name="tier" value={s.quality_tier === "pro" ? "amateur" : "pro"} />
                  <button className="btn-secondary btn-sm">{s.quality_tier === "pro" ? "ปรับเป็น Amateur" : "อนุมัติป้าย Pro Studio"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function ShowcaseModeration() {
  const { showcaseItems, shops } = schema;
  const rows = await db
    .select({
      showcase_id: showcaseItems.showcase_id,
      image_url: showcaseItems.image_url,
      title: showcaseItems.title,
      category: showcaseItems.category,
      material_used: showcaseItems.material_used,
      is_visible: showcaseItems.is_visible,
      shop_name: shops.shop_name,
      shop_code: shops.shop_code,
    })
    .from(showcaseItems)
    .innerJoin(shops, eq(shops.shop_id, showcaseItems.shop_id))
    .orderBy(desc(showcaseItems.created_at))
    .limit(200);
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {rows.map((r) => (
        <li key={r.showcase_id} className={`overflow-hidden rounded-[12px] border border-line ${r.is_visible ? "" : "opacity-50"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- user uploads */}
          <img src={r.image_url} alt={r.title} className="aspect-square w-full object-cover" />
          <div className="p-2">
            <p className="truncate text-[14px] font-medium">{r.title}</p>
            <p className="text-caption truncate">
              {r.shop_name} · {categoryLabel(r.category)} · {materialLabel(r.material_used)}
            </p>
            <form action={moderateShowcase} className="mt-2">
              <input type="hidden" name="showcase_id" value={r.showcase_id} />
              <input type="hidden" name="visible" value={String(!r.is_visible)} />
              <button className={r.is_visible ? "btn-danger btn-sm" : "btn-secondary btn-sm"}>{r.is_visible ? "ซ่อน (ผิดกฎ)" : "แสดงอีกครั้ง"}</button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}
