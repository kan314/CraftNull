import type { Metadata } from "next";
import Link from "next/link";
import { PLAN_PRICES_THB } from "@/lib/constants";

export const metadata: Metadata = { title: "สำหรับร้านรับพิมพ์ (0% GP)" };

const PLANS = [
  {
    key: "free",
    name: "Free",
    points: ["หน้าโปรไฟล์ร้านบน CraftNull", "ลงรูปผลงานในคลัง /explore", "สูตรคำนวณราคามาตรฐาน (ล็อกราคาขั้นต่ำกันขาดทุน)", "ระบบพักเงินคุ้มครอง 50/50"],
  },
  {
    key: "starter",
    name: "Starter",
    points: ["ทุกอย่างใน Free", "ลิงก์ส่วนตัว ชื่อร้าน.craftnull.com (ไม่มีแถบค้นหาร้านอื่น)", "ตั้งสูตรต้นทุนและกำไรได้อิสระ", "ใบปะหน้าพัสดุเรทส่ง"],
  },
  {
    key: "pro_studio",
    name: "Pro Studio",
    points: ["ทุกอย่างใน Starter", "เชื่อมโดเมนของร้านเอง", "ออกใบเสนอราคา ใบวางบิล ใบกำกับภาษี PDF", "ผู้ช่วย AI สรุปยอดขาย สต็อก และงานเสีย"],
  },
] as const;

export default function ForMakersPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 md:px-6">
      <div className="max-w-2xl">
        <h1 className="text-hero">เปิดร้านรับพิมพ์ 3 มิติ ไม่หักเปอร์เซ็นต์ยอดขาย</h1>
        <p className="mt-3 text-muted">
          CraftNull เก็บแค่ค่าสมาชิกระบบหลังบ้าน (SaaS) ส่วนยอดขายของร้านคุณได้รับเต็มจำนวน 0% GP
          ผ่านระบบพักเงินกลาง: รับ 50% แรกทันทีที่เริ่มพิมพ์ และอีก 50% เมื่อลูกค้ายืนยันรับของ
        </p>
        <Link href="/register?role=maker" className="btn-primary mt-6">
          สมัครเปิดร้านฟรี
        </Link>
      </div>
      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <li key={p.key} className={`card flex flex-col p-6 ${p.key === "starter" ? "ring-2 ring-primary" : ""}`}>
            <h2 className="text-section">{p.name}</h2>
            <p className="text-price mt-2">
              {PLAN_PRICES_THB[p.key].toLocaleString("th-TH")} <span className="text-caption font-normal">บาท/เดือน</span>
            </p>
            <ul className="mt-4 flex flex-col gap-2 text-[15px]">
              {p.points.map((pt) => (
                <li key={pt} className="flex gap-2">
                  <span className="text-success">✓</span>
                  {pt}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="text-caption mt-4">แพ็กเกจ Starter / Pro Studio จะเปิดให้อัปเกรดในช่วงที่ 4 ของแผนพัฒนา</p>
    </div>
  );
}
