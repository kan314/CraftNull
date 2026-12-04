import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { logout } from "@/app/actions/auth";
import { ROLE_LABELS } from "@/lib/constants";
import { Wordmark } from "./badges";

/** Platform navbar — design brief §5.1. Hidden on white-label pages. */
export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 md:px-6">
        <Link href="/" className="shrink-0" aria-label="CraftNull หน้าแรก">
          <Wordmark />
        </Link>
        <nav className="hidden flex-1 items-center justify-center gap-1 md:flex">
          <Link href="/explore" className="rounded-[8px] px-3 py-2 text-[15px] text-ink hover:bg-surface">
            สำรวจผลงาน &amp; ร้านค้า
          </Link>
          <Link href="/for-makers" className="rounded-[8px] px-3 py-2 text-[15px] text-ink hover:bg-surface">
            สำหรับร้านรับพิมพ์ (0% GP)
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Link href="/explore" className="btn-secondary btn-sm md:hidden">
            สำรวจ
          </Link>
          {user ? (
            <>
              {user.role === "maker" && (
                <Link href="/dashboard" className="btn-secondary btn-sm">
                  หลังบ้านร้าน
                </Link>
              )}
              {user.role === "admin" && (
                <Link href="/admin" className="btn-secondary btn-sm">
                  แอดมิน
                </Link>
              )}
              {(user.role === "buyer" || user.role === "designer") && (
                <Link href="/my-orders" className="btn-secondary btn-sm">
                  คำสั่งซื้อของฉัน
                </Link>
              )}
              <span className="hidden text-caption lg:inline" title={ROLE_LABELS[user.role]}>
                {user.full_name}
              </span>
              <form action={logout}>
                <button className="btn-sm btn text-muted hover:bg-surface">ออกจากระบบ</button>
              </form>
            </>
          ) : (
            <Link href="/login" className="btn-primary btn-sm">
              เข้าสู่ระบบ / สมัครสมาชิก
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
