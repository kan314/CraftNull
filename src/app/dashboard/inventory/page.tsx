import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireMakerShop } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/badges";
import { MATERIAL_TYPES, materialLabel } from "@/lib/constants";
import { addMaterial, deleteMaterial, toggleMaterialStock } from "@/app/actions/shop";

export const metadata = { title: "สต็อกเส้นพลาสติก" };

export default async function InventoryPage() {
  const { shop } = await requireMakerShop();
  const materials = await db
    .select()
    .from(schema.shopMaterials)
    .where(eq(schema.shopMaterials.shop_id, shop.shop_id))
    .orderBy(asc(schema.shopMaterials.material_type), asc(schema.shopMaterials.color_name));

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-page-title">สต็อกเส้นพลาสติก</h1>
        <p className="text-caption mt-1">
          สีที่มีในสต็อกจะแสดงเป็นจุดสีบนหน้าร้าน ระบบตัดสต็อกอัตโนมัติเมื่อกดเริ่มพิมพ์จะเปิดใช้ในช่วงที่ 3–4
        </p>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-[15px]">
          <thead className="bg-surface text-left text-caption">
            <tr>
              <th className="px-4 py-2 font-normal">วัสดุ / สี</th>
              <th className="px-4 py-2 text-right font-normal">ราคา/กรัม (บาท)</th>
              <th className="px-4 py-2 text-right font-normal">คงเหลือ (กรัม)</th>
              <th className="px-4 py-2 font-normal">สถานะ</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {materials.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  ยังไม่มีรายการเส้นพลาสติก
                </td>
              </tr>
            )}
            {materials.map((m) => {
              const low = Number(m.stock_remaining_grams) <= Number(m.low_stock_alert_grams);
              return (
                <tr key={m.material_id} className="border-t border-line">
                  <td className="px-4 py-2">
                    <span className="inline-flex items-center gap-2">
                      <span className="size-4 rounded-full border border-line-strong" style={{ backgroundColor: m.color_hex }} />
                      <span className="font-mono text-[13px]">{materialLabel(m.material_type)}</span>
                      {m.color_name}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-[14px]">{Number(m.price_per_gram_thb).toFixed(2)}</td>
                  <td className={`px-4 py-2 text-right font-mono text-[14px] ${low ? "text-warning" : ""}`}>
                    {Number(m.stock_remaining_grams).toLocaleString("th-TH")}
                  </td>
                  <td className="px-4 py-2">
                    {!m.is_in_stock ? (
                      <StatusBadge tone="neutral">หมดชั่วคราว</StatusBadge>
                    ) : low ? (
                      <StatusBadge tone="warning">ใกล้หมด</StatusBadge>
                    ) : (
                      <StatusBadge tone="success">พร้อมใช้</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-1.5">
                      <form action={toggleMaterialStock}>
                        <input type="hidden" name="material_id" value={m.material_id} />
                        <input type="hidden" name="in_stock" value={String(!m.is_in_stock)} />
                        <button className="btn-secondary btn-sm">{m.is_in_stock ? "ตั้งเป็นหมด" : "มีของแล้ว"}</button>
                      </form>
                      <form action={deleteMaterial}>
                        <input type="hidden" name="material_id" value={m.material_id} />
                        <button className="btn-danger btn-sm">ลบ</button>
                      </form>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="card p-5">
        <h2 className="text-section mb-4">เพิ่มเส้นพลาสติก</h2>
        <ActionForm action={addMaterial} submitLabel="เพิ่มรายการ" resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="material_type" className="label">ชนิด</label>
              <select id="material_type" name="material_type" className="input" defaultValue="PLA">
                {MATERIAL_TYPES.map((m) => (
                  <option key={m} value={m}>{materialLabel(m)}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="color_name" className="label">ชื่อสี</label>
              <input id="color_name" name="color_name" placeholder="ขาวด้าน (Matte White)" className="input" />
            </div>
            <div>
              <label htmlFor="color_hex" className="label">สี</label>
              <input id="color_hex" name="color_hex" type="color" defaultValue="#FFFFFF" className="input h-11 p-1" />
            </div>
            <div>
              <label htmlFor="price_per_gram_thb" className="label">ราคาต่อกรัม (บาท)</label>
              <input id="price_per_gram_thb" name="price_per_gram_thb" inputMode="decimal" placeholder="0.80" className="input font-mono" />
            </div>
            <div>
              <label htmlFor="stock_remaining_grams" className="label">คงเหลือ (กรัม)</label>
              <input id="stock_remaining_grams" name="stock_remaining_grams" inputMode="numeric" placeholder="1000" className="input font-mono" />
            </div>
            <div>
              <label htmlFor="low_stock_alert_grams" className="label">แจ้งเตือนเมื่อเหลือ (กรัม)</label>
              <input id="low_stock_alert_grams" name="low_stock_alert_grams" inputMode="numeric" defaultValue="200" className="input font-mono" />
            </div>
          </div>
        </ActionForm>
      </section>
    </div>
  );
}
