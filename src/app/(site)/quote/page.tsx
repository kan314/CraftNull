import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "ประเมินราคา & ดูโมเดล 3 มิติ" };

export default function QuotePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-6">
      <ComingSoon title="ประเมินราคาและดูโมเดล 3 มิติ" phase="ช่วงที่ 2">
        หน้านี้จะแสดงโมเดล 3 มิติให้หมุนดู 360 องศา พร้อมขนาด กว้าง × ยาว × สูง (มม.) เลือกวัสดุ สี ความละเอียด
        และคำนวณน้ำหนัก เวลาพิมพ์ และราคาสุทธิอัตโนมัติภายใน 15 วินาที
      </ComingSoon>
    </div>
  );
}
