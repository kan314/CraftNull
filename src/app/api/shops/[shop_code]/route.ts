import { getShopProfile } from "@/lib/queries";

/**
 * Public shop API. Uses the same filtered projection as the profile page, so a shop that
 * hides its location never has province/address in this response (implementation plan, phase 1 AC).
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/shops/[shop_code]">) {
  const { shop_code } = await ctx.params;
  const profile = await getShopProfile(shop_code);
  if (!profile) return Response.json({ error: "not_found" }, { status: 404 });
  const { shop, showcase, printers, materials, stats } = profile;
  return Response.json(
    { shop, showcase, printers, materials, stats },
    { headers: { "Cache-Control": "no-store" } },
  );
}
