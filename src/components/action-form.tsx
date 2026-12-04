"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";

export type ActionResult = { ok?: string; error?: string; fieldErrors?: Record<string, string> } | undefined;
type Action = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

/**
 * Form wrapper for server actions: shows success / error messages inline and
 * optionally resets the form after success (e.g. after adding a showcase photo).
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  submitClassName = "btn-primary",
  resetOnSuccess = false,
  className = "flex flex-col gap-4",
  confirm,
}: {
  action: Action;
  children?: React.ReactNode;
  submitLabel: string;
  submitClassName?: string;
  resetOnSuccess?: boolean;
  className?: string;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      className={className}
      // Submit manually so React doesn't auto-reset the form: on a validation error the
      // user keeps what they typed. On success we reset explicitly when asked to.
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {children}
      {state?.fieldErrors && Object.keys(state.fieldErrors).length > 0 && (
        <ul role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-[14px] text-danger-ink">
          {Object.values(state.fieldErrors).map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {state?.error && (
        <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-[14px] text-danger-ink">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="rounded-[8px] bg-[#d1fae5] px-3 py-2 text-[14px] text-[#047857]">
          {state.ok}
        </p>
      )}
      <div>
        <button className={submitClassName} disabled={pending}>
          {pending ? "กำลังบันทึก…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
