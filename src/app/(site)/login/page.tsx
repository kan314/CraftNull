import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-page-title mb-1">เข้าสู่ระบบ</h1>
      <p className="text-caption mb-6">ใช้อีเมลและรหัสผ่านที่สมัครไว้</p>
      <div className="card p-6">
        <LoginForm next={typeof next === "string" ? next : undefined} />
      </div>
    </div>
  );
}
