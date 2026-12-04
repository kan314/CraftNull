import Link from "next/link";

/** Placeholder for pages scheduled in later phases of docs/06-implementation-plan.md. */
export function ComingSoon({ title, phase, children }: { title: string; phase: string; children?: React.ReactNode }) {
  return (
    <div className="card-surface flex flex-col items-start gap-3 p-6 md:p-8">
      <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-[12px] font-medium text-[#b45309]">กำลังพัฒนา · {phase}</span>
      <h1 className="text-page-title">{title}</h1>
      {children && <div className="max-w-2xl text-[15px] text-muted">{children}</div>}
      <Link href="/explore" className="btn-secondary mt-2">
        ระหว่างนี้ ลองสำรวจผลงาน &amp; ร้านค้า
      </Link>
    </div>
  );
}
