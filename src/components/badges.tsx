import { IconShieldCheck } from "./icons";
import { TIER_LABELS } from "@/lib/constants";

/** Quality tier badge — design brief §4. `short` uses "Pro Studio" / "Amateur" for small cards. */
export function TierBadge({ tier, short = false }: { tier: "pro" | "amateur"; short?: boolean }) {
  if (tier === "pro") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-pro-bg px-2.5 py-0.5 text-[12px] font-medium text-pro-ink">
        <IconShieldCheck className="size-3.5" />
        {short ? "Pro Studio" : TIER_LABELS.pro}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-amateur-bg px-2.5 py-0.5 text-[12px] font-medium text-muted">
      {short ? "Amateur" : TIER_LABELS.amateur}
    </span>
  );
}

const STATUS_STYLES = {
  success: "bg-[#d1fae5] text-[#047857]",
  warning: "bg-[#fef3c7] text-[#b45309]",
  danger: "bg-danger-soft text-danger-ink",
  neutral: "bg-amateur-bg text-muted",
} as const;

export function StatusBadge({ tone, children }: { tone: keyof typeof STATUS_STYLES; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium ${STATUS_STYLES[tone]}`}>
      {children}
    </span>
  );
}

export function ShopLogo({ url, name, size = 80 }: { url: string | null; name: string; size?: number }) {
  const style = { width: size, height: size };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- user uploads served from storage/CDN
    return <img src={url} alt={`โลโก้ร้าน ${name}`} style={style} className="shrink-0 rounded-[12px] border border-line bg-white object-cover" />;
  }
  return (
    <span
      style={{ ...style, fontSize: Math.max(12, size * 0.38) }}
      className="inline-flex shrink-0 items-center justify-center rounded-[12px] bg-primary font-bold text-on-primary"
      aria-hidden
    >
      {name.trim().charAt(0) || "C"}
    </span>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-heading text-[20px] font-bold tracking-tight ${className}`}>
      <span className="text-ink">Craft</span>
      <span className="text-primary">Null</span>
    </span>
  );
}
