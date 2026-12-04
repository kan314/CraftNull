import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth-forms";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "สมัครสมาชิก" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { next, role } = await searchParams;
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-page-title mb-1">สมัครสมาชิก CraftNull</h1>
      <p className="text-caption mb-6">เลือกบทบาทของคุณ ร้านค้าเปิดหน้าร้านได้ฟรี ไม่หักเปอร์เซ็นต์ยอดขาย</p>
      <div className="card p-6">
        <RegisterForm next={typeof next === "string" ? next : undefined} defaultRole={typeof role === "string" ? role : undefined} />
      </div>
    </div>
  );
}
