/**
 * Public projection of a shop — the ONLY shape that leaves the server for anonymous viewers.
 * Location is filtered by location_visibility (TRD §3.2, schema §3): hidden → no province and
 * no address; province_only → province only; full_address → both. Contact details, bank
 * details and KYC documents are never included (Blind Contact).
 */
export type ShopRowForPublic = {
  shop_code: string;
  shop_name: string;
  logo_url: string | null;
  banner_url: string | null;
  bio: string | null;
  quality_tier: "amateur" | "pro";
  location_visibility: "hidden" | "province_only" | "full_address";
  province: string | null;
  full_address: string | null;
  kyc_status: "pending" | "verified" | "rejected";
  brand_primary_color: string | null;
  is_accepting_orders: boolean;
};

export type PublicShop = {
  shop_code: string;
  shop_name: string;
  logo_url: string | null;
  banner_url: string | null;
  bio: string | null;
  quality_tier: "amateur" | "pro";
  kyc_verified: boolean;
  is_accepting_orders: boolean;
  brand_primary_color: string | null;
  location: { province: string | null; full_address: string | null } | null;
};

export function publicLocation(
  row: Pick<ShopRowForPublic, "location_visibility" | "province" | "full_address">,
): PublicShop["location"] {
  switch (row.location_visibility) {
    case "full_address":
      return row.province || row.full_address
        ? { province: row.province ?? null, full_address: row.full_address ?? null }
        : null;
    case "province_only":
      return row.province ? { province: row.province, full_address: null } : null;
    default:
      return null;
  }
}

export function toPublicShop(row: ShopRowForPublic): PublicShop {
  return {
    shop_code: row.shop_code,
    shop_name: row.shop_name,
    logo_url: row.logo_url,
    banner_url: row.banner_url,
    bio: row.bio,
    quality_tier: row.quality_tier,
    kyc_verified: row.kyc_status === "verified",
    is_accepting_orders: row.is_accepting_orders,
    brand_primary_color: row.brand_primary_color,
    location: publicLocation(row),
  };
}
