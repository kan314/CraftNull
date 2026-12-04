import path from "node:path";
import { CONTENT_TYPES, readStored } from "@/lib/storage";

/** Public zone (logos, showcase photos). A CDN/R2 bucket replaces this route in production. */
export async function GET(_req: Request, ctx: RouteContext<"/media/[...path]">) {
  const { path: parts } = await ctx.params;
  const key = parts.join("/");
  const type = CONTENT_TYPES[path.extname(key).toLowerCase()];
  if (!type || type === "application/pdf") return new Response("Not found", { status: 404 });
  const data = await readStored("public", key);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ...(type === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } : {}),
    },
  });
}
