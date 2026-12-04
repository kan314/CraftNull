"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

const { shops, users, showcaseItems } = schema;

function refreshAll() {
  revalidatePath("/admin");
  revalidatePath("/explore");
  revalidatePath("/");
  revalidatePath("/shop/[shop_code]", "page");
  revalidatePath("/dashboard", "layout");
}

async function ownerOf(shopId: string) {
  const [row] = await db
    .select({ email: users.email, full_name: users.full_name, shop_name: shops.shop_name })
    .from(shops)
    .innerJoin(users, eq(users.user_id, shops.owner_user_id))
    .where(eq(shops.shop_id, shopId))
    .limit(1);
  return row;
}

export async function reviewKyc(formData: FormData) {
  await requireUser(["admin"]);
  const shopId = String(formData.get("shop_id") ?? "");
  const decision = formData.get("decision");
  if (!z.uuid().safeParse(shopId).success || (decision !== "verified" && decision !== "rejected")) return;

  await db.update(shops).set({ kyc_status: decision }).where(eq(shops.shop_id, shopId));
  const owner = await ownerOf(shopId);
  if (owner) {
    await sendEmail(
      owner.email,
      decision === "verified" ? "ร้านของคุณผ่านการยืนยันตัวตนแล้ว" : "เอกสารยืนยันตัวตนยังไม่ผ่าน",
      decision === "verified"
        ? `สวัสดีคุณ ${owner.full_name}\n\nร้าน "${owner.shop_name}" ผ่านการตรวจ KYC แล้ว หน้าร้านและรูปผลงานแสดงบน CraftNull เรียบร้อย`
        : `สวัสดีคุณ ${owner.full_name}\n\nเอกสาร KYC ของร้าน "${owner.shop_name}" ยังไม่ผ่าน กรุณาตรวจสอบรูปบัตรประชาชน รูปถ่ายหน้าตรง และชื่อบัญชีรับเงิน แล้วส่งใหม่ในหน้าตั้งค่าร้าน`,
    );
  }
  refreshAll();
}

export async function setQualityTier(formData: FormData) {
  await requireUser(["admin"]);
  const shopId = String(formData.get("shop_id") ?? "");
  const tier = formData.get("tier");
  if (!z.uuid().safeParse(shopId).success || (tier !== "pro" && tier !== "amateur")) return;
  await db.update(shops).set({ quality_tier: tier }).where(eq(shops.shop_id, shopId));
  refreshAll();
}

export async function moderateShowcase(formData: FormData) {
  await requireUser(["admin"]);
  const id = String(formData.get("showcase_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  await db
    .update(showcaseItems)
    .set({ is_visible: formData.get("visible") === "true" })
    .where(eq(showcaseItems.showcase_id, id));
  refreshAll();
}
