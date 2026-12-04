/** Picks white or near-black text for a given background hex (design brief §2.4 white-label rule). */
export function readableTextOn(hex: string): "#FFFFFF" | "#0F172A" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  // Contrast ratio against white vs against #0F172A (L≈0.0089)
  const vsWhite = 1.05 / (L + 0.05);
  const vsDark = (L + 0.05) / (0.0089 + 0.05);
  return vsWhite >= vsDark ? "#FFFFFF" : "#0F172A";
}

export function isHexColor(v: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(v);
}

/** Slightly darker shade for hover states. */
export function darken(hex: string, amount = 0.12): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const f = (c: number) => Math.max(0, Math.round(c * (1 - amount)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
}
