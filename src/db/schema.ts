/**
 * CraftNull database schema — the 10 core tables from docs/05-backend-schema.md.
 *
 * Conventions (from the schema doc):
 *  - snake_case table and column names
 *  - numeric columns always carry their unit suffix (_mm, _grams, _minutes, _thb, _percent)
 *  - every shop-scoped table carries shop_id for multi-tenant isolation
 *
 * Money and measurements use NUMERIC so the clearing ledger never drifts
 * (drizzle returns NUMERIC values as strings; convert with Number() at the edge).
 */
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  varchar,
  numeric,
  integer,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ---------- enums ---------- */

export const userRole = pgEnum("user_role", ["buyer", "maker", "designer", "admin"]);
export const oauthProvider = pgEnum("oauth_provider", ["email", "google", "line"]);
export const qualityTier = pgEnum("quality_tier", ["amateur", "pro"]);
export const saasPlan = pgEnum("saas_plan", ["free", "starter", "pro_studio"]);
export const locationVisibility = pgEnum("location_visibility", [
  "hidden",
  "province_only",
  "full_address",
]);
export const kycStatus = pgEnum("kyc_status", ["pending", "verified", "rejected"]);
export const qualityPreset = pgEnum("quality_preset", ["fast", "standard", "fine"]);
export const strengthPreset = pgEnum("strength_preset", ["display", "functional"]);
export const orderStatus = pgEnum("order_status", [
  "pending_payment",
  "escrow_held",
  "printing_paid_50",
  "shipped",
  "completed_paid_100",
  "disputed_reassigned",
  "cancelled",
]);
export const saasTransactionType = pgEnum("saas_transaction_type", [
  "saas_upgrade",
  "wallet_topup",
  "shipping_deduct",
]);
export const docType = pgEnum("doc_type", ["quotation", "billing_note", "tax_invoice"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/* ---------- 1. users ---------- */

export const users = pgTable("users", {
  user_id: uuid("user_id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 320 }).notNull().unique(), // PII
  password_hash: text("password_hash"), // secret; null for OAuth-only accounts
  full_name: text("full_name").notNull(), // PII
  phone_number: varchar("phone_number", { length: 20 }), // PII
  role: userRole("role").notNull().default("buyer"),
  oauth_provider: oauthProvider("oauth_provider").notNull().default("email"),
  created_at: createdAt(),
});

/* ---------- 2. shops ---------- */

export const shops = pgTable(
  "shops",
  {
    shop_id: uuid("shop_id").primaryKey().defaultRandom(),
    owner_user_id: uuid("owner_user_id")
      .notNull()
      .references(() => users.user_id, { onDelete: "cascade" }),
    shop_code: varchar("shop_code", { length: 20 }).notNull().unique(),
    shop_name: text("shop_name").notNull(),
    logo_url: text("logo_url"),
    banner_url: text("banner_url"),
    bio: text("bio"),
    quality_tier: qualityTier("quality_tier").notNull().default("amateur"),
    saas_plan: saasPlan("saas_plan").notNull().default("free"),
    plan_expires_at: timestamp("plan_expires_at", { withTimezone: true }),
    // Default per PRD feature 3 assumption: show province only.
    location_visibility: locationVisibility("location_visibility").notNull().default("province_only"),
    province: text("province"), // semi-private
    full_address: text("full_address"), // PII
    kyc_status: kycStatus("kyc_status").notNull().default("pending"),
    kyc_id_card_url: text("kyc_id_card_url"), // sensitive, private zone
    kyc_selfie_url: text("kyc_selfie_url"), // sensitive, private zone
    bank_name: text("bank_name"), // financial
    bank_account_number: varchar("bank_account_number", { length: 40 }), // financial
    bank_account_name: text("bank_account_name"), // financial
    subdomain: varchar("subdomain", { length: 63 }).unique(),
    custom_domain: varchar("custom_domain", { length: 253 }).unique(),
    brand_primary_color: varchar("brand_primary_color", { length: 7 }),
    shipping_wallet_thb: numeric("shipping_wallet_thb", { precision: 12, scale: 2 }).notNull().default("0"),
    is_accepting_orders: boolean("is_accepting_orders").notNull().default(true),
    created_at: createdAt(),
  },
  (t) => [index("shops_owner_idx").on(t.owner_user_id), index("shops_province_idx").on(t.province)],
);

/* ---------- 3. showcase_items ---------- */

export const showcaseItems = pgTable(
  "showcase_items",
  {
    showcase_id: uuid("showcase_id").primaryKey().defaultRandom(),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id, { onDelete: "cascade" }),
    image_url: text("image_url").notNull(),
    image_width: integer("image_width"), // lets the masonry grid reserve space
    image_height: integer("image_height"),
    title: text("title").notNull(),
    category: varchar("category", { length: 40 }).notNull(),
    material_used: varchar("material_used", { length: 20 }).notNull(),
    layer_height_mm: numeric("layer_height_mm", { precision: 4, scale: 2 }),
    is_visible: boolean("is_visible").notNull().default(true),
    created_at: createdAt(),
  },
  (t) => [index("showcase_shop_idx").on(t.shop_id), index("showcase_created_idx").on(t.created_at)],
);

/* ---------- 4. printer_profiles ---------- */

export const printerProfiles = pgTable(
  "printer_profiles",
  {
    printer_id: uuid("printer_id").primaryKey().defaultRandom(),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id, { onDelete: "cascade" }),
    printer_model: text("printer_model").notNull(),
    max_build_x_mm: numeric("max_build_x_mm", { precision: 7, scale: 1 }).notNull(),
    max_build_y_mm: numeric("max_build_y_mm", { precision: 7, scale: 1 }).notNull(),
    max_build_z_mm: numeric("max_build_z_mm", { precision: 7, scale: 1 }).notNull(),
    hourly_depreciation_thb: numeric("hourly_depreciation_thb", { precision: 10, scale: 2 }).notNull().default("5"),
    electricity_cost_per_hour_thb: numeric("electricity_cost_per_hour_thb", { precision: 10, scale: 2 }).notNull().default("1.5"),
    nozzle_wear_per_hour_thb: numeric("nozzle_wear_per_hour_thb", { precision: 10, scale: 2 }).notNull().default("0.5"),
    base_failure_rate_percent: numeric("base_failure_rate_percent", { precision: 5, scale: 2 }).notNull().default("10"),
    profit_margin_percent: numeric("profit_margin_percent", { precision: 6, scale: 2 }).notNull().default("30"),
  },
  (t) => [index("printer_shop_idx").on(t.shop_id)],
);

/* ---------- 5. shop_materials ---------- */

export const shopMaterials = pgTable(
  "shop_materials",
  {
    material_id: uuid("material_id").primaryKey().defaultRandom(),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id, { onDelete: "cascade" }),
    material_type: varchar("material_type", { length: 20 }).notNull(),
    color_name: text("color_name").notNull(),
    color_hex: varchar("color_hex", { length: 7 }).notNull(),
    price_per_gram_thb: numeric("price_per_gram_thb", { precision: 8, scale: 3 }).notNull(),
    stock_remaining_grams: numeric("stock_remaining_grams", { precision: 10, scale: 1 }).notNull().default("0"),
    low_stock_alert_grams: numeric("low_stock_alert_grams", { precision: 10, scale: 1 }).notNull().default("200"),
    is_in_stock: boolean("is_in_stock").notNull().default(true),
  },
  (t) => [index("materials_shop_idx").on(t.shop_id)],
);

/* ---------- 6. quote_files ---------- */

export const quoteFiles = pgTable(
  "quote_files",
  {
    quote_id: uuid("quote_id").primaryKey().defaultRandom(),
    buyer_user_id: uuid("buyer_user_id").references(() => users.user_id, { onDelete: "set null" }),
    shop_id: uuid("shop_id").references(() => shops.shop_id, { onDelete: "set null" }),
    original_file_url: text("original_file_url").notNull(), // IP, private zone
    preview_lowpoly_url: text("preview_lowpoly_url"),
    dimension_x_mm: numeric("dimension_x_mm", { precision: 8, scale: 2 }),
    dimension_y_mm: numeric("dimension_y_mm", { precision: 8, scale: 2 }),
    dimension_z_mm: numeric("dimension_z_mm", { precision: 8, scale: 2 }),
    estimated_weight_grams: numeric("estimated_weight_grams", { precision: 10, scale: 2 }),
    estimated_time_minutes: integer("estimated_time_minutes"),
    selected_material_id: uuid("selected_material_id").references(() => shopMaterials.material_id, {
      onDelete: "set null",
    }),
    quality_preset: qualityPreset("quality_preset").notNull().default("standard"),
    strength_preset: strengthPreset("strength_preset").notNull().default("display"),
    calculated_price_thb: numeric("calculated_price_thb", { precision: 12, scale: 2 }),
    expires_at: timestamp("expires_at", { withTimezone: true }),
    created_at: createdAt(),
  },
  (t) => [index("quote_expires_idx").on(t.expires_at)],
);

/* ---------- 7. orders ---------- */

export const orders = pgTable(
  "orders",
  {
    order_id: varchar("order_id", { length: 32 }).primaryKey(), // e.g. ORD-202612-0042
    quote_id: uuid("quote_id").references(() => quoteFiles.quote_id, { onDelete: "set null" }),
    buyer_user_id: uuid("buyer_user_id")
      .notNull()
      .references(() => users.user_id),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id),
    quantity: integer("quantity").notNull().default(1),
    total_price_thb: numeric("total_price_thb", { precision: 12, scale: 2 }).notNull(),
    payout_first_half_thb: numeric("payout_first_half_thb", { precision: 12, scale: 2 }).notNull(),
    payout_second_half_thb: numeric("payout_second_half_thb", { precision: 12, scale: 2 }).notNull(),
    shipping_recipient_name: text("shipping_recipient_name"), // PII — strip before AI
    shipping_phone: varchar("shipping_phone", { length: 20 }), // PII — strip before AI
    shipping_address: text("shipping_address"), // PII — strip before AI
    buyer_payment_slip_url: text("buyer_payment_slip_url"),
    buyer_slip_verified: boolean("buyer_slip_verified").notNull().default(false),
    payout_1_slip_url: text("payout_1_slip_url"),
    payout_2_slip_url: text("payout_2_slip_url"),
    finished_photo_url: text("finished_photo_url"),
    order_status: orderStatus("order_status").notNull().default("pending_payment"),
    tracking_number: varchar("tracking_number", { length: 60 }),
    shipping_label_pdf_url: text("shipping_label_pdf_url"),
    created_at: createdAt(),
  },
  (t) => [
    index("orders_shop_idx").on(t.shop_id),
    index("orders_buyer_idx").on(t.buyer_user_id),
    index("orders_status_idx").on(t.order_status),
  ],
);

/* ---------- 8. failure_logs ---------- */

export const failureLogs = pgTable(
  "failure_logs",
  {
    log_id: uuid("log_id").primaryKey().defaultRandom(),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id, { onDelete: "cascade" }),
    order_id: varchar("order_id", { length: 32 }).references(() => orders.order_id, { onDelete: "set null" }),
    material_id: uuid("material_id").references(() => shopMaterials.material_id, { onDelete: "set null" }),
    wasted_grams: numeric("wasted_grams", { precision: 10, scale: 1 }).notNull(),
    failure_reason: text("failure_reason").notNull(),
    created_at: createdAt(),
  },
  (t) => [index("failure_shop_idx").on(t.shop_id)],
);

/* ---------- 9. saas_payments_and_wallets ---------- */
// Company revenue ledger — kept strictly separate from the clearing (escrow) money in `orders`.

export const saasPaymentsAndWallets = pgTable(
  "saas_payments_and_wallets",
  {
    transaction_id: uuid("transaction_id").primaryKey().defaultRandom(),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id, { onDelete: "cascade" }),
    transaction_type: saasTransactionType("transaction_type").notNull(),
    amount_thb: numeric("amount_thb", { precision: 12, scale: 2 }).notNull(),
    slip_url: text("slip_url"),
    is_verified: boolean("is_verified").notNull().default(false),
    created_at: createdAt(),
  },
  (t) => [index("saas_shop_idx").on(t.shop_id)],
);

/* ---------- 10. business_documents ---------- */

export const businessDocuments = pgTable(
  "business_documents",
  {
    doc_id: uuid("doc_id").primaryKey().defaultRandom(),
    shop_id: uuid("shop_id")
      .notNull()
      .references(() => shops.shop_id, { onDelete: "cascade" }),
    order_id: varchar("order_id", { length: 32 }).references(() => orders.order_id, { onDelete: "set null" }),
    doc_type: docType("doc_type").notNull(),
    doc_number: varchar("doc_number", { length: 40 }).notNull(),
    customer_tax_name: text("customer_tax_name"), // PII
    customer_tax_id: varchar("customer_tax_id", { length: 20 }), // PII
    customer_tax_address: text("customer_tax_address"), // PII
    pdf_url: text("pdf_url"),
    created_at: createdAt(),
  },
  (t) => [uniqueIndex("docs_shop_number_uq").on(t.shop_id, t.doc_number)],
);

export type User = typeof users.$inferSelect;
export type Shop = typeof shops.$inferSelect;
export type ShowcaseItem = typeof showcaseItems.$inferSelect;
export type PrinterProfile = typeof printerProfiles.$inferSelect;
export type ShopMaterial = typeof shopMaterials.$inferSelect;
