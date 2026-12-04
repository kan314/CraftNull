import path from "node:path";
import { getCurrentUser } from "@/lib/auth";
import { CONTENT_TYPES, readStored } from "@/lib/storage";

/**
 * Private zone. Phase 1 only stores KYC documents here, and the access table in
 * docs/05-backend-schema.md §3 allows only platform admins to see them (owners see status only).
 * Later phases extend this check for payment slips and paid-order 3D files.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/private/[...path]">) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return new Response("Forbidden", { status: 403 });
  const { path: parts } = await ctx.params;
  const key = parts.join("/");
  if (!key.startsWith("kyc/")) return new Response("Not found", { status: 404 });
  const type = CONTENT_TYPES[path.extname(key).toLowerCase()];
  const data = type ? await readStored("private", key) : null;
  if (!data || !type) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
