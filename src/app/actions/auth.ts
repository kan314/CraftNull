"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, deleteSession } from "@/lib/auth";
import { generateShopCode } from "@/lib/shop-code";
import { sendEmail } from "@/lib/email";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
} | undefined;

/** Only allow same-site relative redirects after login. */
function safeNext(next: FormDataEntryValue | null): string | null {
  if (typeof next !== "string") return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

function homeFor(role: string) {
  if (role === "admin") return "/admin";
  if (role === "maker") return "/dashboard";
  return "/";
}

const registerSchema = z
  .object({
    role: z.enum(["buyer", "maker", "designer"], { message: "กรุณาเลือกบทบาท" }),
    full_name: z.string().trim().min(2, "กรุณากรอกชื่อ-นามสกุล").max(120),
    email: z.string().trim().toLowerCase().email("รูปแบบอีเมลไม่ถูกต้อง"),
    password: z.string().min(8, "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร").max(200),
    shop_name: z.string().trim().max(80).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.role === "maker" && (!v.shop_name || v.shop_name.length < 2)) {
      ctx.addIssue({ code: "custom", path: ["shop_name"], message: "กรุณากรอกชื่อร้าน" });
    }
  });

export async function register(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(
    ["role", "full_name", "email", "password", "shop_name"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const values = { ...raw, password: "" };
  const parsed = registerSchema.safeParse({ ...raw, shop_name: raw.shop_name || undefined });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }
  const v = parsed.data;

  const [existing] = await db
    .select({ id: schema.users.user_id })
    .from(schema.users)
    .where(eq(schema.users.email, v.email))
    .limit(1);
  if (existing) return { fieldErrors: { email: "อีเมลนี้ถูกใช้งานแล้ว" }, values };

  const password_hash = await bcrypt.hash(v.password, 12);
  const userId = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(schema.users)
      .values({ email: v.email, password_hash, full_name: v.full_name, role: v.role, oauth_provider: "email" })
      .returning({ user_id: schema.users.user_id });
    if (v.role === "maker") {
      await tx.insert(schema.shops).values({
        owner_user_id: user.user_id,
        shop_name: v.shop_name!,
        shop_code: await generateShopCode(tx),
      });
    }
    return user.user_id;
  });

  await sendEmail(
    v.email,
    "ยินดีต้อนรับสู่ CraftNull",
    v.role === "maker"
      ? `สวัสดีคุณ ${v.full_name}\n\nร้าน "${v.shop_name}" ถูกสร้างแล้ว ขั้นตอนถัดไป: อัปโหลดเอกสารยืนยันตัวตน (KYC) ในหน้าตั้งค่าร้าน เพื่อเปิดหน้าร้านสู่สาธารณะ`
      : `สวัสดีคุณ ${v.full_name}\n\nขอบคุณที่สมัครสมาชิก CraftNull`,
  );

  await createSession(userId, v.role);
  redirect(v.role === "maker" ? "/dashboard/settings?welcome=1" : safeNext(formData.get("next")) ?? "/");
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("รูปแบบอีเมลไม่ถูกต้อง"),
  password: z.string().min(1, "กรุณากรอกรหัสผ่าน"),
});

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, parsed.data.email))
    .limit(1);
  const ok = user?.password_hash ? await bcrypt.compare(parsed.data.password, user.password_hash) : false;
  if (!user || !ok) return { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง", values };

  await createSession(user.user_id, user.role);
  redirect(safeNext(formData.get("next")) ?? homeFor(user.role));
}

export async function logout() {
  await deleteSession();
  redirect("/");
}
