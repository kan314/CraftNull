import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "คำสั่งซื้อของฉัน" };

export default async function MyOrdersPage() {
  await requireUser(undefined, "/my-orders");
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-6">
      <ComingSoon title="คำสั่งซื้อและติดตามสถานะ" phase="ช่วงที่ 3">
        ติดตามสถานะ 4 ขั้นตอน (พักเงินในระบบ → กำลังพิมพ์ → จัดส่งแล้ว → ยืนยันได้รับสินค้า) ดูรูปชิ้นงานจริงจากร้าน
        และกดยืนยันรับสินค้าเพื่อปลดล็อกเงินงวดที่ 2 ให้ร้านค้า
      </ComingSoon>
    </div>
  );
}
