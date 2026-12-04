import Link from "next/link";
import { Wordmark } from "./badges";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 md:flex-row md:items-center md:justify-between md:px-6">
        <div>
          <Wordmark />
          <p className="text-caption mt-1">From Null to Craft · เครือข่ายการผลิต 3 มิติ 0% GP</p>
        </div>
        <nav className="flex flex-wrap gap-4 text-[14px] text-muted">
          <Link href="/explore" className="hover:text-ink">สำรวจผลงาน</Link>
          <Link href="/for-makers" className="hover:text-ink">สำหรับร้านรับพิมพ์</Link>
          <Link href="/register" className="hover:text-ink">สมัครสมาชิก</Link>
        </nav>
      </div>
    </footer>
  );
}
