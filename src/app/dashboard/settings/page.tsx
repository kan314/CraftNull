import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireMakerShop } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { ImageInput } from "@/components/image-input";
import { ShopLogo, StatusBadge } from "@/components/badges";
import {
  KYC_STATUS_LABELS,
  LOCATION_VISIBILITY_LABELS,
  MATERIAL_TYPES,
  PLAN_LABELS,
  SHOWCASE_CATEGORIES,
  THAI_PROVINCES,
  categoryLabel,
  materialLabel,
} from "@/lib/constants";
import {
  addPrinter,
  addShowcase,
  deletePrinter,
  deleteShowcase,
  submitKyc,
  toggleShowcase,
  updateProfile,
} from "@/app/actions/shop";

export const metadata = { title: "ตั้งค่าโปรไฟล์ร้าน" };

const BANKS = [
  "PromptPay",
  "ธนาคารกสิกรไทย",
  "ธนาคารไทยพาณิชย์",
  "ธนาคารกรุงเทพ",
  "ธนาคารกรุงไทย",
  "ธนาคารกรุงศรีอยุธยา",
  "ธนาคารทหารไทยธนชาต",
  "ธนาคารออมสิน",
  "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร",
];

function Section({ id, title, desc, children }: { id: string; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-6 p-5 md:p-6">
      <h2 className="text-section">{title}</h2>
      {desc && <p className="text-caption mt-1">{desc}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const { user, shop } = await requireMakerShop();
  const { welcome } = await searchParams;
  const [printers, showcase] = await Promise.all([
    db.select().from(schema.printerProfiles).where(eq(schema.printerProfiles.shop_id, shop.shop_id)),
    db
      .select()
      .from(schema.showcaseItems)
      .where(eq(schema.showcaseItems.shop_id, shop.shop_id))
      .orderBy(desc(schema.showcaseItems.created_at)),
  ]);
  const kycTone = shop.kyc_status === "verified" ? "success" : shop.kyc_status === "rejected" ? "danger" : "warning";
  const kycSubmitted = Boolean(shop.kyc_id_card_url && shop.kyc_selfie_url && shop.bank_account_number);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-page-title">ตั้งค่าโปรไฟล์ร้าน</h1>
        <p className="text-caption mt-1">
          หน้าร้านสาธารณะ:{" "}
          <Link href={`/shop/${shop.shop_code}`} className="font-mono text-primary hover:underline">
            /shop/{shop.shop_code}
          </Link>
        </p>
      </div>

      {welcome && (
        <p className="rounded-[8px] bg-pro-bg px-4 py-3 text-[15px] text-pro-ink">
          สร้างร้านเรียบร้อย! ใส่โลโก้ ข้อมูลร้าน และส่งเอกสาร KYC ด้านล่าง เมื่อแอดมินตรวจผ่าน หน้าร้านและรูปผลงานจะแสดงบน
          /explore ทันที
        </p>
      )}

      {/* 1. Profile, logo & location visibility */}
      <Section id="profile" title="ข้อมูลร้านและที่ตั้ง" desc="ที่ตั้งร้านจะแสดงบนหน้าสาธารณะตามที่คุณเลือกเท่านั้น เปลี่ยนได้ตลอดเวลา">
        <ActionForm action={updateProfile} submitLabel="บันทึกข้อมูลร้าน">
          <div className="flex items-center gap-4">
            <ShopLogo url={shop.logo_url} name={shop.shop_name} size={64} />
            <div className="flex-1">
              <ImageInput name="logo" label="โลโก้ร้าน" hint="JPG / PNG / WEBP ไม่เกิน 10 MB แนะนำภาพสี่เหลี่ยมจัตุรัส" />
            </div>
          </div>
          <div>
            <label htmlFor="shop_name" className="label">ชื่อร้าน</label>
            <input id="shop_name" name="shop_name" defaultValue={shop.shop_name} className="input" required />
          </div>
          <div>
            <label htmlFor="bio" className="label">คำแนะนำร้าน / งานที่ถนัด</label>
            <textarea id="bio" name="bio" rows={3} defaultValue={shop.bio ?? ""} className="input" maxLength={600} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="province" className="label">จังหวัด</label>
              <select id="province" name="province" defaultValue={shop.province ?? ""} className="input">
                <option value="">— เลือกจังหวัด —</option>
                {THAI_PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="full_address" className="label">ที่อยู่ร้าน (ไม่รวมจังหวัด)</label>
              <input id="full_address" name="full_address" defaultValue={shop.full_address ?? ""} className="input" />
            </div>
          </div>
          <fieldset>
            <legend className="label">การแสดงที่ตั้งบนหน้าร้าน</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(LOCATION_VISIBILITY_LABELS) as (keyof typeof LOCATION_VISIBILITY_LABELS)[]).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-line px-3 py-2.5 has-checked:border-primary has-checked:bg-pro-bg/50">
                  <input type="radio" name="location_visibility" value={k} defaultChecked={shop.location_visibility === k} className="accent-primary" />
                  <span className="text-[15px]">{LOCATION_VISIBILITY_LABELS[k]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-[15px]">
            <input type="checkbox" name="is_accepting_orders" defaultChecked={shop.is_accepting_orders} className="size-4 accent-primary" />
            เปิดรับงาน (ยกเลิกเพื่อปิดรับงานชั่วคราว)
          </label>
        </ActionForm>
      </Section>

      {/* 2. Printers */}
      <Section id="printers" title="เครื่องพิมพ์" desc="แสดงในตารางสเปกหน้าร้าน และใช้ตรวจขนาดชิ้นงานตอนประเมินราคา">
        {printers.length > 0 && (
          <ul className="mb-4 divide-y divide-line rounded-[8px] border border-line">
            {printers.map((p) => (
              <li key={p.printer_id} className="flex items-center justify-between gap-3 px-3 py-2 text-[15px]">
                <span>
                  {p.printer_model}{" "}
                  <span className="font-mono text-[13px] text-muted">
                    {Number(p.max_build_x_mm)}×{Number(p.max_build_y_mm)}×{Number(p.max_build_z_mm)} มม.
                  </span>
                </span>
                <form action={deletePrinter}>
                  <input type="hidden" name="printer_id" value={p.printer_id} />
                  <button className="btn-danger btn-sm">ลบ</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addPrinter} submitLabel="เพิ่มเครื่องพิมพ์" submitClassName="btn-secondary" resetOnSuccess>
          <div>
            <label htmlFor="printer_model" className="label">รุ่นเครื่องพิมพ์</label>
            <input id="printer_model" name="printer_model" placeholder="เช่น Bambu Lab X1C" className="input" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {(["x", "y", "z"] as const).map((axis) => (
              <div key={axis}>
                <label htmlFor={`max_build_${axis}_mm`} className="label">
                  {axis === "x" ? "กว้าง X" : axis === "y" ? "ยาว Y" : "สูง Z"} (มม.)
                </label>
                <input id={`max_build_${axis}_mm`} name={`max_build_${axis}_mm`} inputMode="decimal" placeholder="256" className="input font-mono" />
              </div>
            ))}
          </div>
        </ActionForm>
      </Section>

      {/* 3. Showcase gallery */}
      <Section id="showcase" title="แกลเลอรีผลงานจริง" desc="รูปจะแสดงทั้งในหน้าโปรไฟล์ร้านและหน้าคลังผลงานรวม /explore">
        <ActionForm action={addShowcase} submitLabel="อัปโหลดรูปผลงาน" resetOnSuccess>
          <ImageInput name="image" label="รูปถ่ายชิ้นงานจริง" required withDimensions hint="JPG / PNG / WEBP ไม่เกิน 10 MB" />
          <div>
            <label htmlFor="title" className="label">ชื่อผลงาน</label>
            <input id="title" name="title" placeholder="เช่น เคสกล่องเซ็นเซอร์กันน้ำ" className="input" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="category" className="label">หมวดหมู่</label>
              <select id="category" name="category" className="input" defaultValue="">
                <option value="" disabled>— เลือก —</option>
                {SHOWCASE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="material_used" className="label">วัสดุ</label>
              <select id="material_used" name="material_used" className="input" defaultValue="">
                <option value="" disabled>— เลือก —</option>
                {MATERIAL_TYPES.map((m) => (
                  <option key={m} value={m}>{materialLabel(m)}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="layer_height_mm" className="label">ความละเอียดชั้น (มม.)</label>
              <input id="layer_height_mm" name="layer_height_mm" inputMode="decimal" placeholder="0.20" className="input font-mono" />
            </div>
          </div>
        </ActionForm>

        {showcase.length > 0 && (
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {showcase.map((s) => (
              <li key={s.showcase_id} className={`overflow-hidden rounded-[12px] border border-line ${s.is_visible ? "" : "opacity-60"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- user uploads */}
                <img src={s.image_url} alt={s.title} className="aspect-square w-full object-cover" />
                <div className="p-2">
                  <p className="truncate text-[14px] font-medium">{s.title}</p>
                  <p className="text-caption truncate">
                    {categoryLabel(s.category)} · {materialLabel(s.material_used)}
                  </p>
                  {!s.is_visible && <p className="text-caption">ซ่อนอยู่</p>}
                  <div className="mt-2 flex gap-1.5">
                    <form action={toggleShowcase}>
                      <input type="hidden" name="showcase_id" value={s.showcase_id} />
                      <input type="hidden" name="visible" value={String(!s.is_visible)} />
                      <button className="btn-secondary btn-sm">{s.is_visible ? "ซ่อน" : "แสดง"}</button>
                    </form>
                    <form action={deleteShowcase}>
                      <input type="hidden" name="showcase_id" value={s.showcase_id} />
                      <button className="btn-danger btn-sm">ลบ</button>
                    </form>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* 4. KYC & payout account */}
      <Section
        id="kyc"
        title="ยืนยันตัวตน (KYC) และบัญชีรับเงิน"
        desc="เอกสารเก็บในพื้นที่ความลับ เห็นได้เฉพาะแอดมินผู้ตรวจ ใช้รับเงินโอนจากระบบพักเงินกลาง 0% GP"
      >
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[15px]">
          สถานะ: <StatusBadge tone={kycTone}>{KYC_STATUS_LABELS[shop.kyc_status]}</StatusBadge>
          {shop.kyc_status === "pending" && (
            <span className="text-caption">{kycSubmitted ? "ส่งเอกสารแล้ว รอแอดมินตรวจ" : "ยังไม่ได้ส่งเอกสาร"}</span>
          )}
        </div>
        {shop.kyc_status === "verified" ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
            <dt className="text-muted">ธนาคาร</dt>
            <dd>{shop.bank_name}</dd>
            <dt className="text-muted">เลขบัญชี</dt>
            <dd className="font-mono">{shop.bank_account_number}</dd>
            <dt className="text-muted">ชื่อบัญชี</dt>
            <dd>{shop.bank_account_name}</dd>
            <dd className="text-caption col-span-2 mt-2">ต้องการเปลี่ยนบัญชีรับเงิน? ติดต่อแอดมินเพื่อตรวจสอบบัญชีใหม่</dd>
          </dl>
        ) : (
          <ActionForm action={submitKyc} submitLabel={kycSubmitted ? "ส่งเอกสารใหม่" : "ส่งตรวจสอบ"}>
            <p className="text-caption">
              ชื่อบัญชีต้องตรงกับชื่อในบัตรประชาชน: <span className="font-medium text-ink">{user.full_name}</span>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="bank_name" className="label">ธนาคาร / PromptPay</label>
                <select id="bank_name" name="bank_name" defaultValue={shop.bank_name ?? ""} className="input">
                  <option value="" disabled>— เลือก —</option>
                  {BANKS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="bank_account_number" className="label">เลขบัญชี / เบอร์ PromptPay</label>
                <input id="bank_account_number" name="bank_account_number" inputMode="numeric" defaultValue={shop.bank_account_number ?? ""} className="input font-mono" />
              </div>
            </div>
            <div>
              <label htmlFor="bank_account_name" className="label">ชื่อบัญชี</label>
              <input id="bank_account_name" name="bank_account_name" defaultValue={shop.bank_account_name ?? ""} className="input" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <ImageInput name="kyc_id_card" label={`รูปบัตรประชาชน${shop.kyc_id_card_url ? " (อัปโหลดแล้ว)" : ""}`} required={!shop.kyc_id_card_url} />
              <ImageInput name="kyc_selfie" label={`รูปถ่ายหน้าตรงคู่บัตร${shop.kyc_selfie_url ? " (อัปโหลดแล้ว)" : ""}`} required={!shop.kyc_selfie_url} />
            </div>
          </ActionForm>
        )}
      </Section>

      {/* 5. Plan */}
      <Section id="plan" title="แพ็กเกจและ White-Label">
        <p className="text-[15px]">
          แพ็กเกจปัจจุบัน: <span className="font-medium">{PLAN_LABELS[shop.saas_plan]}</span>
        </p>
        <p className="text-caption mt-1">
          การอัปเกรด Starter (299 บ./เดือน) / Pro Studio (590 บ./เดือน), ลิงก์ส่วนตัว ชื่อร้าน.craftnull.com, สีประจำร้าน,
          โดเมนส่วนตัว และ Export Excel/CSV จะเปิดใช้งานในช่วงที่ 4
        </p>
      </Section>
    </div>
  );
}
