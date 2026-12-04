"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { login, register, type FormState } from "@/app/actions/auth";

/** Keeps typed values after a failed submit (React otherwise resets uncontrolled forms). */
function submitWithoutReset(e: React.FormEvent<HTMLFormElement>, action: (fd: FormData) => void) {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => action(fd));
}

function FieldError({ msg, id }: { msg?: string; id: string }) {
  return msg ? (
    <p id={id} className="field-error">
      {msg}
    </p>
  ) : null;
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(login, undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={(e) => submitWithoutReset(e, action)} className="flex flex-col gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {state?.error && (
        <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-[14px] text-danger-ink">
          {state.error}
        </p>
      )}
      <div>
        <label htmlFor="email" className="label">อีเมล</label>
        <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email}
          className="input" aria-invalid={!!fe.email} aria-describedby="email-error" />
        <FieldError id="email-error" msg={fe.email} />
      </div>
      <div>
        <label htmlFor="password" className="label">รหัสผ่าน</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required
          className="input" aria-invalid={!!fe.password} aria-describedby="password-error" />
        <FieldError id="password-error" msg={fe.password} />
      </div>
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </button>
      <p className="text-center text-[14px] text-muted">
        ยังไม่มีบัญชี?{" "}
        <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"} className="font-medium text-primary hover:underline">
          สมัครสมาชิก
        </Link>
      </p>
    </form>
  );
}

const ROLES = [
  { value: "buyer", title: "ลูกค้าทั่วไป", body: "สั่งพิมพ์ชิ้นงาน หาไอเดียและร้านค้า" },
  { value: "maker", title: "เจ้าของร้านรับพิมพ์", body: "เปิดหน้าร้าน 0% GP รับออเดอร์" },
  { value: "designer", title: "นักออกแบบ", body: "อัปโหลดไฟล์แบบ 3 มิติ" },
] as const;

export function RegisterForm({ next, defaultRole }: { next?: string; defaultRole?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(register, undefined);
  const fe = state?.fieldErrors ?? {};
  const v = state?.values ?? {};
  const [role, setRole] = useState<string>(v.role || defaultRole || "buyer");

  return (
    <form onSubmit={(e) => submitWithoutReset(e, action)} className="flex flex-col gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {/* Hidden field keeps the chosen role even after React resets the form on a failed submit. */}
      <input type="hidden" name="role" value={role} />
      <fieldset>
        <legend className="label">สมัครในฐานะ</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ROLES.map((r) => (
            <label
              key={r.value}
              className={`flex cursor-pointer flex-col rounded-[8px] border p-3 transition-colors ${role === r.value ? "border-primary bg-pro-bg/50 ring-1 ring-primary" : "border-line hover:border-line-strong"}`}
            >
              <input type="radio" name="role_choice" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} className="sr-only" />
              <span className="text-[15px] font-medium">{r.title}</span>
              <span className="text-caption">{r.body}</span>
            </label>
          ))}
        </div>
        <FieldError id="role-error" msg={fe.role} />
      </fieldset>
      {role === "maker" && (
        <div>
          <label htmlFor="shop_name" className="label">ชื่อร้าน</label>
          <input id="shop_name" name="shop_name" defaultValue={v.shop_name} className="input" aria-invalid={!!fe.shop_name} aria-describedby="shop_name-error" />
          <FieldError id="shop_name-error" msg={fe.shop_name} />
        </div>
      )}
      <div>
        <label htmlFor="full_name" className="label">ชื่อ-นามสกุล</label>
        <input id="full_name" name="full_name" autoComplete="name" defaultValue={v.full_name} className="input" aria-invalid={!!fe.full_name} aria-describedby="full_name-error" />
        {role === "maker" && !fe.full_name && <p className="text-caption mt-1">ใช้ชื่อตามบัตรประชาชน (ต้องตรงกับชื่อบัญชีรับเงิน)</p>}
        <FieldError id="full_name-error" msg={fe.full_name} />
      </div>
      <div>
        <label htmlFor="email" className="label">อีเมล</label>
        <input id="email" name="email" type="email" autoComplete="email" defaultValue={v.email} className="input" aria-invalid={!!fe.email} aria-describedby="email-error" />
        <FieldError id="email-error" msg={fe.email} />
      </div>
      <div>
        <label htmlFor="password" className="label">รหัสผ่าน</label>
        <input id="password" name="password" type="password" autoComplete="new-password" className="input" aria-invalid={!!fe.password} aria-describedby="password-error" />
        {!fe.password && <p className="text-caption mt-1">อย่างน้อย 8 ตัวอักษร</p>}
        <FieldError id="password-error" msg={fe.password} />
      </div>
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "กำลังสมัคร…" : "สมัครสมาชิก"}
      </button>
      <p className="text-center text-[14px] text-muted">
        มีบัญชีแล้ว?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-medium text-primary hover:underline">
          เข้าสู่ระบบ
        </Link>
      </p>
    </form>
  );
}
