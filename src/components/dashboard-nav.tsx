"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/dashboard", label: "ภาพรวม" },
  { href: "/dashboard/orders", label: "คิวงาน" },
  { href: "/dashboard/pricing-settings", label: "ตั้งค่าราคา" },
  { href: "/dashboard/inventory", label: "สต็อกเส้น" },
  { href: "/dashboard/shipping", label: "การจัดส่ง" },
  { href: "/dashboard/settings", label: "ตั้งค่าโปรไฟล์และเอกสาร" },
];

export function DashboardNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="เมนูหลังบ้าน">
      {ITEMS.map((item) => {
        const active = item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-[8px] px-3 py-2 text-[15px] ${active ? "bg-primary font-medium text-on-primary" : "text-ink hover:bg-white"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
