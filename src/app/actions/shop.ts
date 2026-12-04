"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireMakerShop } from "@/lib/auth";
import { putFile, readImageUpload, removeStored } from "@/lib/storage";
import { MATERIAL_TYPES, SHOWCASE_CATEGORIES, THAI_PROVINCES } from "@/lib/constants";
import { namesMatch } from "@/lib/names";
import type { ActionResult } from "@/components/action-form";

const { shops, showcaseItems, printerProfiles, shopMaterials } = schema;

function zodErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) out[String(issue.path[0])] ??= issue.message;
  return out;
}

function refresh(shopCode: string) {
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/shop/${shopCode}`);
  revalidatePath("/explore");
  revalidatePath("/");
}

/* ---------- profile & location visibility ---------- */

const profileSchema = z.object({
  shop_name: z.string().trim().min(2, "กรุณากรอกชื่อร้าน").max(80),
  bio: z.string().trim().max(600, "คำแนะนำร้านยาวเกิน 600 ตัวอักษร"),
  province: z.union([z.enum(THAI_PROVINCES), z.literal("")]),
  full_address: z.string().trim().max(300),
  location_visibility: z.enum(["hidden", "province_only", "full_address"]),
  is_accepting_orders: z.boolean(),
});

export async function updateProfile(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { shop } = await requireMakerShop();
  const parsed = profileSchema.safeParse({
    shop_name: formData.get("shop_name"),
    bio: formData.get("bio") ?? "",
    province: formData.get("province") ?? "",
    full_address: formData.get("full_address") ?? "",
    location_visibility: formData.get("location_visibility"),
    is_accepting_orders: formData.get("is_accepting_orders") === "on",
  });
  if (!parsed.success) return { fieldErrors: zodErrors(parsed.error) };
  const v = parsed.data;
  if (v.location_visibility === "province_only" && !v.province) {
    return { error: "เลือกจังหวัดก่อน หรือเปลี่ยนเป็น “ซ่อนที่ตั้ง”" };
  }
  if (v.location_visibility === "full_address" && !v.full_address) {
    return { error: "กรอกที่อยู่ก่อน หรือเลือกแสดงเฉพาะจังหวัด" };
  }

  const logo = await readImageUpload(formData.get("logo"), false);
  if (logo && !logo.ok) return { error: logo.error };
  let logo_url: string | undefined;
  if (logo?.ok) {
    logo_url = await putFile("public", "logos", logo.ext, logo.data);
    await removeStored(shop.logo_url);
  }

  await db
    .update(shops)
    .set({
      shop_name: v.shop_name,
      bio: v.bio || null,
      province: v.province || null,
      full_address: v.full_address || null,
      location_visibility: v.location_visibility,
      is_accepting_orders: v.is_accepting_orders,
      ...(logo_url ? { logo_url } : {}),
    })
    .where(eq(shops.shop_id, shop.shop_id));
  refresh(shop.shop_code);
  return { ok: "บันทึกโปรไฟล์ร้านแล้ว" };
}

/* ---------- KYC & payout bank account ---------- */

const kycSchema = z.object({
  bank_name: z.string().trim().min(2, "กรุณาเลือกธนาคาร").max(60),
  bank_account_number: z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^\d{10,15}$/, "เลขบัญชี/PromptPay ต้องเป็นตัวเลข 10–15 หลัก")),
  bank_account_name: z.string().trim().min(2, "กรุณากรอกชื่อบัญชี").max(120),
});

export async function submitKyc(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { user, shop } = await requireMakerShop();
  if (shop.kyc_status === "verified") {
    return { error: "ร้านนี้ยืนยันตัวตนแล้ว หากต้องการเปลี่ยนบัญชีรับเงิน กรุณาติดต่อแอดมิน" };
  }
  const parsed = kycSchema.safeParse({
    bank_name: formData.get("bank_name"),
    bank_account_number: formData.get("bank_account_number"),
    bank_account_name: formData.get("bank_account_name"),
  });
  if (!parsed.success) return { fieldErrors: zodErrors(parsed.error) };
  const v = parsed.data;

  // App flow error 3.2: payout account name must match the ID-card name given at sign-up.
  if (!namesMatch(v.bank_account_name, user.full_name)) {
    return { error: "ชื่อบัญชีรับเงินต้องตรงกับชื่อในบัตรประชาชนเพื่อความปลอดภัยของผู้ซื้อ" };
  }

  const idCard = await readImageUpload(formData.get("kyc_id_card"), !shop.kyc_id_card_url);
  if (idCard && !idCard.ok) return { error: `รูปบัตรประชาชน: ${idCard.error}` };
  const selfie = await readImageUpload(formData.get("kyc_selfie"), !shop.kyc_selfie_url);
  if (selfie && !selfie.ok) return { error: `รูปถ่ายหน้าตรงคู่บัตร: ${selfie.error}` };

  const update: Partial<typeof shops.$inferInsert> = { ...v, kyc_status: "pending" };
  if (idCard?.ok) {
    update.kyc_id_card_url = await putFile("private", "kyc", idCard.ext, idCard.data);
    await removeStored(shop.kyc_id_card_url);
  }
  if (selfie?.ok) {
    update.kyc_selfie_url = await putFile("private", "kyc", selfie.ext, selfie.data);
    await removeStored(shop.kyc_selfie_url);
  }
  await db.update(shops).set(update).where(eq(shops.shop_id, shop.shop_id));
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin");
  return { ok: "ส่งเอกสารยืนยันตัวตนแล้ว รอแอดมินตรวจสอบ" };
}

/* ---------- printers (spec shown on the public profile) ---------- */

const mm = (label: string) =>
  z.coerce.number({ message: `${label} ต้องเป็นตัวเลข` }).positive(`${label} ต้องมากกว่า 0`).max(5000, `${label} ใหญ่เกินไป`);

const printerSchema = z.object({
  printer_model: z.string().trim().min(2, "กรุณากรอกรุ่นเครื่องพิมพ์").max(80),
  max_build_x_mm: mm("ความกว้าง X"),
  max_build_y_mm: mm("ความยาว Y"),
  max_build_z_mm: mm("ความสูง Z"),
});

export async function addPrinter(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { shop } = await requireMakerShop();
  const parsed = printerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: zodErrors(parsed.error) };
  const v = parsed.data;
  await db.insert(printerProfiles).values({
    shop_id: shop.shop_id,
    printer_model: v.printer_model,
    max_build_x_mm: String(v.max_build_x_mm),
    max_build_y_mm: String(v.max_build_y_mm),
    max_build_z_mm: String(v.max_build_z_mm),
  });
  refresh(shop.shop_code);
  return { ok: "เพิ่มเครื่องพิมพ์แล้ว" };
}

export async function deletePrinter(formData: FormData) {
  const { shop } = await requireMakerShop();
  const id = String(formData.get("printer_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  await db.delete(printerProfiles).where(and(eq(printerProfiles.printer_id, id), eq(printerProfiles.shop_id, shop.shop_id)));
  refresh(shop.shop_code);
}

/* ---------- showcase gallery ---------- */

const showcaseSchema = z.object({
  title: z.string().trim().min(2, "กรุณาตั้งชื่อผลงาน").max(80),
  category: z.enum(SHOWCASE_CATEGORIES.map((c) => c.value) as [string, ...string[]], { message: "กรุณาเลือกหมวดหมู่" }),
  material_used: z.enum(MATERIAL_TYPES, { message: "กรุณาเลือกวัสดุ" }),
  layer_height_mm: z.union([z.literal(""), z.coerce.number().min(0.01).max(1)]),
});

export async function addShowcase(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { shop } = await requireMakerShop();
  const parsed = showcaseSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    material_used: formData.get("material_used"),
    layer_height_mm: formData.get("layer_height_mm") ?? "",
  });
  if (!parsed.success) return { fieldErrors: zodErrors(parsed.error) };
  const img = await readImageUpload(formData.get("image"));
  if (!img || !img.ok) return { error: img?.error ?? "กรุณาเลือกไฟล์รูปภาพ" };

  const width = Number(formData.get("image_width")) || null;
  const height = Number(formData.get("image_height")) || null;
  const v = parsed.data;
  const image_url = await putFile("public", "showcase", img.ext, img.data);
  await db.insert(showcaseItems).values({
    shop_id: shop.shop_id,
    image_url,
    image_width: width && width < 20000 ? Math.round(width) : null,
    image_height: height && height < 20000 ? Math.round(height) : null,
    title: v.title,
    category: v.category,
    material_used: v.material_used,
    layer_height_mm: v.layer_height_mm === "" ? null : v.layer_height_mm.toFixed(2),
  });
  refresh(shop.shop_code);
  return { ok: "เพิ่มรูปผลงานแล้ว" };
}

export async function toggleShowcase(formData: FormData) {
  const { shop } = await requireMakerShop();
  const id = String(formData.get("showcase_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  const visible = formData.get("visible") === "true";
  await db
    .update(showcaseItems)
    .set({ is_visible: visible })
    .where(and(eq(showcaseItems.showcase_id, id), eq(showcaseItems.shop_id, shop.shop_id)));
  refresh(shop.shop_code);
}

export async function deleteShowcase(formData: FormData) {
  const { shop } = await requireMakerShop();
  const id = String(formData.get("showcase_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  const [row] = await db
    .delete(showcaseItems)
    .where(and(eq(showcaseItems.showcase_id, id), eq(showcaseItems.shop_id, shop.shop_id)))
    .returning({ image_url: showcaseItems.image_url });
  if (row) await removeStored(row.image_url);
  refresh(shop.shop_code);
}

/* ---------- filament materials (colors shown on profile; full stock control in phase 4) ---------- */

const materialSchema = z.object({
  material_type: z.enum(MATERIAL_TYPES, { message: "กรุณาเลือกชนิดพลาสติก" }),
  color_name: z.string().trim().min(1, "กรุณากรอกชื่อสี").max(60),
  color_hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "รหัสสีไม่ถูกต้อง"),
  price_per_gram_thb: z.coerce.number({ message: "ราคาต่อกรัมต้องเป็นตัวเลข" }).positive("ราคาต่อกรัมต้องมากกว่า 0").max(100),
  stock_remaining_grams: z.coerce.number({ message: "น้ำหนักคงเหลือต้องเป็นตัวเลข" }).min(0).max(1_000_000),
  low_stock_alert_grams: z.coerce.number().min(0).max(1_000_000).default(200),
});

export async function addMaterial(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { shop } = await requireMakerShop();
  const parsed = materialSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: zodErrors(parsed.error) };
  const v = parsed.data;
  await db.insert(shopMaterials).values({
    shop_id: shop.shop_id,
    material_type: v.material_type,
    color_name: v.color_name,
    color_hex: v.color_hex.toUpperCase(),
    price_per_gram_thb: String(v.price_per_gram_thb),
    stock_remaining_grams: String(v.stock_remaining_grams),
    low_stock_alert_grams: String(v.low_stock_alert_grams),
    is_in_stock: v.stock_remaining_grams > 0,
  });
  refresh(shop.shop_code);
  return { ok: "เพิ่มเส้นพลาสติกแล้ว" };
}

export async function toggleMaterialStock(formData: FormData) {
  const { shop } = await requireMakerShop();
  const id = String(formData.get("material_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  await db
    .update(shopMaterials)
    .set({ is_in_stock: formData.get("in_stock") === "true" })
    .where(and(eq(shopMaterials.material_id, id), eq(shopMaterials.shop_id, shop.shop_id)));
  refresh(shop.shop_code);
}

export async function deleteMaterial(formData: FormData) {
  const { shop } = await requireMakerShop();
  const id = String(formData.get("material_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  await db.delete(shopMaterials).where(and(eq(shopMaterials.material_id, id), eq(shopMaterials.shop_id, shop.shop_id)));
  refresh(shop.shop_code);
}
