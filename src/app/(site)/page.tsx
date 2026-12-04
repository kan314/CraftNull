import Link from "next/link";
import { UploadDropZone } from "@/components/upload-drop-zone";
import { ShowcaseGrid } from "@/components/showcase-grid";
import { IconCalc, IconLayers, IconLock } from "@/components/icons";
import { listShowcase } from "@/lib/queries";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: IconCalc,
    title: "คำนวณราคาแม่นยำ",
    body: "ระบบผ่าชิ้นงานคำนวณน้ำหนักพลาสติกและเวลาพิมพ์จริง รวมค่าไฟ ค่าเสื่อมเครื่อง และความเสี่ยงพิมพ์เสีย",
  },
  {
    icon: IconLock,
    title: "0% GP + พักเงินคุ้มครอง 50/50",
    body: "เงินของคุณพักไว้ที่บัญชีกลาง CraftNull แบ่งจ่ายร้าน 50% เมื่อเริ่มผลิต และ 50% เมื่อคุณได้รับของ ไม่หักค่าคอมมิชชัน",
  },
  {
    icon: IconLayers,
    title: "คัดกรองคุณภาพ 2 ระดับ",
    body: "เลือกได้ทั้งร้าน Amateur ราคาประหยัด และร้าน Verified Pro Studio ที่ผ่านการทดสอบมาตรฐานพร้อมการันตีแก้งาน",
  },
];

export default async function HomePage() {
  const { items } = await listShowcase({ limit: 8 });

  return (
    <>
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:px-6 md:py-20">
          <div>
            <p className="mb-3 inline-flex rounded-full bg-pro-bg px-3 py-1 text-[13px] font-medium text-pro-ink">
              From Null to Craft · 0% GP
            </p>
            <h1 className="text-hero">
              สั่งพิมพ์งาน 3 มิติกับร้านทั่วไทย
              <br />
              <span className="text-primary">รู้ราคาทันที ปลอดภัยด้วยระบบพักเงิน 50/50</span>
            </h1>
            <p className="mt-4 max-w-xl text-muted">
              อัปโหลดไฟล์ 3D แล้วเลือกร้านที่ใช่ หรือเดินดูผลงานจริงจากร้านรับพิมพ์ทั่วประเทศเพื่อหาไอเดีย
              ร้านค้าได้รับเงินเต็มจำนวน ไม่โดนหักเปอร์เซ็นต์ยอดขาย
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/explore" className="btn-secondary">
                สำรวจผลงาน &amp; ร้านค้า
              </Link>
              <Link href="/for-makers" className="btn text-primary hover:bg-surface">
                เปิดร้านรับพิมพ์ฟรี →
              </Link>
            </div>
          </div>
          <div id="upload" className="scroll-mt-24">
            <UploadDropZone />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 md:px-6">
        <ul className="grid gap-4 md:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="card-surface p-5">
              <span className="mb-3 inline-flex size-11 items-center justify-center rounded-[8px] bg-white text-primary shadow-sm">
                <Icon />
              </span>
              <h2 className="text-section">{title}</h2>
              <p className="mt-1 text-[15px] text-muted">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-7xl px-4 md:px-6">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-page-title">ผลงานจริงจากร้านในเครือข่าย</h2>
            <p className="text-caption mt-1">ภาพถ่ายชิ้นงานที่พิมพ์เสร็จจริง จากร้านที่ยืนยันตัวตนแล้ว</p>
          </div>
          <Link href="/explore" className="hidden shrink-0 text-[15px] font-medium text-primary hover:underline md:inline">
            ดูผลงานทั้งหมดสไตล์ Pinterest →
          </Link>
        </div>
        {items.length > 0 ? (
          <ShowcaseGrid items={items} columns="row" />
        ) : (
          <p className="card-surface p-8 text-center text-muted">ยังไม่มีผลงานในระบบ</p>
        )}
        <Link href="/explore" className="btn-secondary mt-4 w-full md:hidden">
          ดูผลงานทั้งหมดสไตล์ Pinterest →
        </Link>
      </section>
    </>
  );
}
