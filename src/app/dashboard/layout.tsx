import Link from "next/link";
import { requireMakerShop } from "@/lib/auth";
import { logout } from "@/app/actions/auth";
import { ShopLogo, StatusBadge, Wordmark } from "@/components/badges";
import { DashboardNav } from "@/components/dashboard-nav";
import { KYC_STATUS_LABELS, PLAN_LABELS } from "@/lib/constants";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { shop } = await requireMakerShop();
  const kycTone = shop.kyc_status === "verified" ? "success" : shop.kyc_status === "rejected" ? "danger" : "warning";

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex flex-col gap-4 p-4">
          <Link href="/" aria-label="CraftNull หน้าแรก">
            <Wordmark className="text-[18px]" />
          </Link>
          <div className="flex items-center gap-3">
            <ShopLogo url={shop.logo_url} name={shop.shop_name} size={44} />
            <div className="min-w-0">
              <p className="truncate font-medium">{shop.shop_name}</p>
              <p className="font-mono text-[12px] text-muted">{shop.shop_code}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium ring-1 ring-line">
              แพ็กเกจ {PLAN_LABELS[shop.saas_plan]}
            </span>
            <StatusBadge tone={kycTone}>KYC: {KYC_STATUS_LABELS[shop.kyc_status]}</StatusBadge>
          </div>
          {shop.saas_plan === "free" && (
            <Link href="/for-makers" className="btn-secondary btn-sm w-full">
              อัปเกรดแพ็กเกจ
            </Link>
          )}
          <DashboardNav />
          <div className="hidden border-t border-line pt-3 md:block">
            <Link href={`/shop/${shop.shop_code}`} className="block py-1 text-[14px] text-primary hover:underline">
              ดูหน้าร้านของฉัน →
            </Link>
            <form action={logout}>
              <button className="py-1 text-[14px] text-muted hover:text-ink">ออกจากระบบ</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
