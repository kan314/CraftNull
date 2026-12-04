import Link from "next/link";
import { and, eq, inArray, lte, sql, count } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireMakerShop } from "@/lib/auth";

export const metadata = { title: "ภาพรวมร้านค้า" };

function thb(n: number) {
  return n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
}

export default async function DashboardHome() {
  const { shop } = await requireMakerShop();
  const { orders, shopMaterials } = schema;
  const monthStart = sql`date_trunc('month', now())`;

  const [[sales], [pending2nd], [queue], [lowStock]] = await Promise.all([
    db
      .select({ total: sql<string>`coalesce(sum(${orders.total_price_thb}), 0)` })
      .from(orders)
      .where(
        and(
          eq(orders.shop_id, shop.shop_id),
          inArray(orders.order_status, ["escrow_held", "printing_paid_50", "shipped", "completed_paid_100"]),
          sql`${orders.created_at} >= ${monthStart}`,
        ),
      ),
    db
      .select({ total: sql<string>`coalesce(sum(${orders.payout_second_half_thb}), 0)` })
      .from(orders)
      .where(and(eq(orders.shop_id, shop.shop_id), inArray(orders.order_status, ["printing_paid_50", "shipped"]))),
    db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.shop_id, shop.shop_id), inArray(orders.order_status, ["escrow_held", "printing_paid_50"]))),
    db
      .select({ n: count() })
      .from(shopMaterials)
      .where(and(eq(shopMaterials.shop_id, shop.shop_id), lte(shopMaterials.stock_remaining_grams, shopMaterials.low_stock_alert_grams))),
  ]);

  const cards = [
    { label: "ยอดขายเดือนนี้", value: `${thb(Number(sales.total))} ฿` },
    { label: "รอปลดล็อก 50% หลัง", value: `${thb(Number(pending2nd.total))} ฿`, tone: "text-warning" },
    { label: "งานรอพิมพ์", value: queue.n.toLocaleString("th-TH") },
    { label: "สต็อกใกล้หมด", value: lowStock.n.toLocaleString("th-TH"), tone: lowStock.n > 0 ? "text-danger" : "" },
  ];

  const checklist = [
    { done: Boolean(shop.logo_url && shop.bio), label: "ใส่โลโก้และคำแนะนำร้าน", href: "/dashboard/settings#profile" },
    { done: Boolean(shop.kyc_id_card_url && shop.bank_account_number), label: "ส่งเอกสาร KYC และบัญชีรับเงิน", href: "/dashboard/settings#kyc" },
    { done: shop.kyc_status === "verified", label: "แอดมินตรวจ KYC ผ่าน (หน้าร้านแสดงต่อสาธารณะ)", href: "/dashboard/settings#kyc" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page-title">ภาพรวมร้านค้า</h1>

      {shop.kyc_status !== "verified" && (
        <div className="card-surface p-5">
          <h2 className="text-section">เริ่มต้นเปิดหน้าร้าน</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {checklist.map((c) => (
              <li key={c.label} className="flex items-center gap-2 text-[15px]">
                <span className={c.done ? "text-success" : "text-line-strong"}>{c.done ? "✓" : "○"}</span>
                {c.done ? (
                  <span className="text-muted line-through">{c.label}</span>
                ) : (
                  <Link href={c.href} className="text-primary hover:underline">
                    {c.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {shop.kyc_status === "rejected" && (
            <p className="mt-3 rounded-[8px] bg-danger-soft px-3 py-2 text-[14px] text-danger-ink">
              เอกสาร KYC ไม่ผ่านการตรวจ กรุณาอัปโหลดเอกสารใหม่ในหน้าตั้งค่า
            </p>
          )}
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <li key={c.label} className="card p-5">
            <p className="text-caption">{c.label}</p>
            <p className={`text-price mt-1 ${c.tone ?? ""}`}>{c.value}</p>
          </li>
        ))}
      </ul>

      <div className="card-surface p-5">
        <h2 className="text-section">สรุปจากผู้ช่วย AI</h2>
        <p className="mt-2 text-[15px] text-muted">
          ผู้ช่วย AI จะสรุปยอดขาย สต็อกเส้น และสาเหตุงานพิมพ์เสียประจำเดือนจากข้อมูลของร้านคุณ (ตัดข้อมูลส่วนตัวลูกค้าออกก่อนเสมอ)
          — เปิดใช้งานในช่วงที่ 4
        </p>
      </div>
    </div>
  );
}
