import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { SHOWCASE_CATEGORIES } from "./constants";
import { toPublicShop, type PublicShop } from "./public-shop";

const { shops, showcaseItems, printerProfiles, shopMaterials, orders } = schema;

/** Columns needed to build a PublicShop. Never select bank/KYC/contact columns for public use. */
const publicShopColumns = {
  shop_id: shops.shop_id,
  shop_code: shops.shop_code,
  shop_name: shops.shop_name,
  logo_url: shops.logo_url,
  banner_url: shops.banner_url,
  bio: shops.bio,
  quality_tier: shops.quality_tier,
  location_visibility: shops.location_visibility,
  province: shops.province,
  full_address: shops.full_address,
  kyc_status: shops.kyc_status,
  brand_primary_color: shops.brand_primary_color,
  is_accepting_orders: shops.is_accepting_orders,
};

/** Only KYC-verified shops are listed publicly. */
const isPublicShop = eq(shops.kyc_status, "verified");

export type PublicShowcase = {
  showcase_id: string;
  image_url: string;
  image_width: number | null;
  image_height: number | null;
  title: string;
  category: string;
  material_used: string;
  layer_height_mm: string | null;
  shop: PublicShop;
};

export type ShowcaseFilters = {
  q?: string;
  category?: string;
  material?: string;
  tier?: "pro" | "amateur";
  limit?: number;
  offset?: number;
};

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => "\\" + c);
}

/** Province text is only searchable when the shop chose to reveal it. */
const provinceIsVisible = ne(shops.location_visibility, "hidden");

export async function listShowcase(filters: ShowcaseFilters = {}): Promise<{ items: PublicShowcase[]; total: number }> {
  const where: SQL[] = [eq(showcaseItems.is_visible, true), isPublicShop];
  if (filters.category) where.push(eq(showcaseItems.category, filters.category));
  if (filters.material) where.push(eq(showcaseItems.material_used, filters.material));
  if (filters.tier) where.push(eq(shops.quality_tier, filters.tier));
  const q = filters.q?.trim();
  if (q) {
    const like = `%${escapeLike(q)}%`;
    const catMatches = SHOWCASE_CATEGORIES.filter((c) => c.label.includes(q)).map((c) => c.value);
    const conds: SQL[] = [
      ilike(showcaseItems.title, like),
      ilike(showcaseItems.material_used, like),
      ilike(shops.shop_name, like),
      and(provinceIsVisible, ilike(shops.province, like))!,
    ];
    if (catMatches.length) conds.push(inArray(showcaseItems.category, catMatches));
    where.push(or(...conds)!);
  }

  const cond = and(...where);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        showcase_id: showcaseItems.showcase_id,
        image_url: showcaseItems.image_url,
        image_width: showcaseItems.image_width,
        image_height: showcaseItems.image_height,
        title: showcaseItems.title,
        category: showcaseItems.category,
        material_used: showcaseItems.material_used,
        layer_height_mm: showcaseItems.layer_height_mm,
        shop: publicShopColumns,
      })
      .from(showcaseItems)
      .innerJoin(shops, eq(showcaseItems.shop_id, shops.shop_id))
      .where(cond)
      .orderBy(desc(showcaseItems.created_at))
      .limit(filters.limit ?? 30)
      .offset(filters.offset ?? 0),
    db
      .select({ total: count() })
      .from(showcaseItems)
      .innerJoin(shops, eq(showcaseItems.shop_id, shops.shop_id))
      .where(cond),
  ]);

  return {
    total,
    items: rows.map((r) => ({ ...r, shop: toPublicShop(r.shop) })),
  };
}

export type ShopFilters = {
  q?: string;
  province?: string;
  tier?: "pro" | "amateur";
  material?: string;
};

export type ShopListItem = PublicShop & { showcase_count: number; materials: string[] };

export async function listShops(filters: ShopFilters = {}): Promise<ShopListItem[]> {
  const where: SQL[] = [isPublicShop];
  if (filters.tier) where.push(eq(shops.quality_tier, filters.tier));
  if (filters.province) where.push(and(provinceIsVisible, eq(shops.province, filters.province))!);
  if (filters.material) {
    where.push(
      sql`exists (select 1 from ${shopMaterials} m where m.shop_id = ${shops.shop_id} and m.material_type = ${filters.material})`,
    );
  }
  const q = filters.q?.trim();
  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push(
      or(ilike(shops.shop_name, like), ilike(shops.shop_code, like), ilike(shops.bio, like), and(provinceIsVisible, ilike(shops.province, like)))!,
    );
  }
  const rows = await db
    .select({
      ...publicShopColumns,
      showcase_count: sql<number>`(select count(*)::int from ${showcaseItems} s where s.shop_id = ${shops.shop_id} and s.is_visible)`,
      materials: sql<string[]>`coalesce((select array_agg(distinct m.material_type order by m.material_type) from ${shopMaterials} m where m.shop_id = ${shops.shop_id}), '{}')`,
    })
    .from(shops)
    .where(and(...where))
    .orderBy(desc(sql`${shops.quality_tier} = 'pro'`), asc(shops.shop_name));
  return rows.map((r) => ({ ...toPublicShop(r), showcase_count: r.showcase_count, materials: r.materials }));
}

/** Provinces that at least one public shop has chosen to reveal (for the shop directory filter). */
export async function listVisibleProvinces(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ province: shops.province })
    .from(shops)
    .where(and(isPublicShop, provinceIsVisible, sql`${shops.province} is not null`))
    .orderBy(asc(shops.province));
  return rows.map((r) => r.province!).filter(Boolean);
}

export type ShopProfile = {
  shop: PublicShop;
  showcase: Omit<PublicShowcase, "shop">[];
  printers: { printer_model: string; max_build_x_mm: string; max_build_y_mm: string; max_build_z_mm: string }[];
  materials: { material_type: string; color_name: string; color_hex: string; is_in_stock: boolean }[];
  stats: { completed_orders: number };
  /** true when the shop exists but isn't public yet (only shown to its owner / admin). */
  isPreview: boolean;
};

/**
 * Loads a shop profile. Non-verified shops are only returned when `viewerUserId` is the owner
 * or `viewerIsAdmin` is true (preview), otherwise null → 404.
 */
export async function getShopProfile(
  shopCode: string,
  viewer?: { userId?: string; isAdmin?: boolean },
): Promise<ShopProfile | null> {
  const [row] = await db
    .select({ ...publicShopColumns, owner_user_id: shops.owner_user_id })
    .from(shops)
    .where(eq(shops.shop_code, shopCode.toUpperCase()))
    .limit(1);
  if (!row) return null;
  const isPublic = row.kyc_status === "verified";
  const canPreview = viewer?.isAdmin || (viewer?.userId && viewer.userId === row.owner_user_id);
  if (!isPublic && !canPreview) return null;

  const [showcase, printers, materials, [{ completed }]] = await Promise.all([
    db
      .select({
        showcase_id: showcaseItems.showcase_id,
        image_url: showcaseItems.image_url,
        image_width: showcaseItems.image_width,
        image_height: showcaseItems.image_height,
        title: showcaseItems.title,
        category: showcaseItems.category,
        material_used: showcaseItems.material_used,
        layer_height_mm: showcaseItems.layer_height_mm,
      })
      .from(showcaseItems)
      .where(and(eq(showcaseItems.shop_id, row.shop_id), eq(showcaseItems.is_visible, true)))
      .orderBy(desc(showcaseItems.created_at)),
    db
      .select({
        printer_model: printerProfiles.printer_model,
        max_build_x_mm: printerProfiles.max_build_x_mm,
        max_build_y_mm: printerProfiles.max_build_y_mm,
        max_build_z_mm: printerProfiles.max_build_z_mm,
      })
      .from(printerProfiles)
      .where(eq(printerProfiles.shop_id, row.shop_id)),
    db
      .select({
        material_type: shopMaterials.material_type,
        color_name: shopMaterials.color_name,
        color_hex: shopMaterials.color_hex,
        is_in_stock: shopMaterials.is_in_stock,
      })
      .from(shopMaterials)
      .where(eq(shopMaterials.shop_id, row.shop_id))
      .orderBy(asc(shopMaterials.material_type), asc(shopMaterials.color_name)),
    db
      .select({ completed: count() })
      .from(orders)
      .where(and(eq(orders.shop_id, row.shop_id), eq(orders.order_status, "completed_paid_100"))),
  ]);

  return {
    shop: toPublicShop(row),
    showcase,
    printers,
    materials,
    stats: { completed_orders: completed },
    isPreview: !isPublic,
  };
}

/** Other public shops in the same categories — suggested when a shop is closed (app flow 1A.2). */
export async function suggestSimilarShops(shopCode: string, limit = 3): Promise<PublicShop[]> {
  const rows = await db
    .select(publicShopColumns)
    .from(shops)
    .where(and(isPublicShop, eq(shops.is_accepting_orders, true), ne(shops.shop_code, shopCode)))
    .orderBy(desc(sql`${shops.quality_tier} = 'pro'`), sql`random()`)
    .limit(limit);
  return rows.map(toPublicShop);
}
