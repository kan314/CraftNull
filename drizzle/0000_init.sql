CREATE TYPE "public"."doc_type" AS ENUM('quotation', 'billing_note', 'tax_invoice');--> statement-breakpoint
CREATE TYPE "public"."kyc_status" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."location_visibility" AS ENUM('hidden', 'province_only', 'full_address');--> statement-breakpoint
CREATE TYPE "public"."oauth_provider" AS ENUM('email', 'google', 'line');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending_payment', 'escrow_held', 'printing_paid_50', 'shipped', 'completed_paid_100', 'disputed_reassigned', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."quality_preset" AS ENUM('fast', 'standard', 'fine');--> statement-breakpoint
CREATE TYPE "public"."quality_tier" AS ENUM('amateur', 'pro');--> statement-breakpoint
CREATE TYPE "public"."saas_plan" AS ENUM('free', 'starter', 'pro_studio');--> statement-breakpoint
CREATE TYPE "public"."saas_transaction_type" AS ENUM('saas_upgrade', 'wallet_topup', 'shipping_deduct');--> statement-breakpoint
CREATE TYPE "public"."strength_preset" AS ENUM('display', 'functional');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('buyer', 'maker', 'designer', 'admin');--> statement-breakpoint
CREATE TABLE "business_documents" (
	"doc_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"order_id" varchar(32),
	"doc_type" "doc_type" NOT NULL,
	"doc_number" varchar(40) NOT NULL,
	"customer_tax_name" text,
	"customer_tax_id" varchar(20),
	"customer_tax_address" text,
	"pdf_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "failure_logs" (
	"log_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"order_id" varchar(32),
	"material_id" uuid,
	"wasted_grams" numeric(10, 1) NOT NULL,
	"failure_reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"order_id" varchar(32) PRIMARY KEY NOT NULL,
	"quote_id" uuid,
	"buyer_user_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"total_price_thb" numeric(12, 2) NOT NULL,
	"payout_first_half_thb" numeric(12, 2) NOT NULL,
	"payout_second_half_thb" numeric(12, 2) NOT NULL,
	"shipping_recipient_name" text,
	"shipping_phone" varchar(20),
	"shipping_address" text,
	"buyer_payment_slip_url" text,
	"buyer_slip_verified" boolean DEFAULT false NOT NULL,
	"payout_1_slip_url" text,
	"payout_2_slip_url" text,
	"finished_photo_url" text,
	"order_status" "order_status" DEFAULT 'pending_payment' NOT NULL,
	"tracking_number" varchar(60),
	"shipping_label_pdf_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "printer_profiles" (
	"printer_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"printer_model" text NOT NULL,
	"max_build_x_mm" numeric(7, 1) NOT NULL,
	"max_build_y_mm" numeric(7, 1) NOT NULL,
	"max_build_z_mm" numeric(7, 1) NOT NULL,
	"hourly_depreciation_thb" numeric(10, 2) DEFAULT '5' NOT NULL,
	"electricity_cost_per_hour_thb" numeric(10, 2) DEFAULT '1.5' NOT NULL,
	"nozzle_wear_per_hour_thb" numeric(10, 2) DEFAULT '0.5' NOT NULL,
	"base_failure_rate_percent" numeric(5, 2) DEFAULT '10' NOT NULL,
	"profit_margin_percent" numeric(6, 2) DEFAULT '30' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quote_files" (
	"quote_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"buyer_user_id" uuid,
	"shop_id" uuid,
	"original_file_url" text NOT NULL,
	"preview_lowpoly_url" text,
	"dimension_x_mm" numeric(8, 2),
	"dimension_y_mm" numeric(8, 2),
	"dimension_z_mm" numeric(8, 2),
	"estimated_weight_grams" numeric(10, 2),
	"estimated_time_minutes" integer,
	"selected_material_id" uuid,
	"quality_preset" "quality_preset" DEFAULT 'standard' NOT NULL,
	"strength_preset" "strength_preset" DEFAULT 'display' NOT NULL,
	"calculated_price_thb" numeric(12, 2),
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saas_payments_and_wallets" (
	"transaction_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"transaction_type" "saas_transaction_type" NOT NULL,
	"amount_thb" numeric(12, 2) NOT NULL,
	"slip_url" text,
	"is_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop_materials" (
	"material_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"material_type" varchar(20) NOT NULL,
	"color_name" text NOT NULL,
	"color_hex" varchar(7) NOT NULL,
	"price_per_gram_thb" numeric(8, 3) NOT NULL,
	"stock_remaining_grams" numeric(10, 1) DEFAULT '0' NOT NULL,
	"low_stock_alert_grams" numeric(10, 1) DEFAULT '200' NOT NULL,
	"is_in_stock" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shops" (
	"shop_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"shop_code" varchar(20) NOT NULL,
	"shop_name" text NOT NULL,
	"logo_url" text,
	"banner_url" text,
	"bio" text,
	"quality_tier" "quality_tier" DEFAULT 'amateur' NOT NULL,
	"saas_plan" "saas_plan" DEFAULT 'free' NOT NULL,
	"plan_expires_at" timestamp with time zone,
	"location_visibility" "location_visibility" DEFAULT 'province_only' NOT NULL,
	"province" text,
	"full_address" text,
	"kyc_status" "kyc_status" DEFAULT 'pending' NOT NULL,
	"kyc_id_card_url" text,
	"kyc_selfie_url" text,
	"bank_name" text,
	"bank_account_number" varchar(40),
	"bank_account_name" text,
	"subdomain" varchar(63),
	"custom_domain" varchar(253),
	"brand_primary_color" varchar(7),
	"shipping_wallet_thb" numeric(12, 2) DEFAULT '0' NOT NULL,
	"is_accepting_orders" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shops_shop_code_unique" UNIQUE("shop_code"),
	CONSTRAINT "shops_subdomain_unique" UNIQUE("subdomain"),
	CONSTRAINT "shops_custom_domain_unique" UNIQUE("custom_domain")
);
--> statement-breakpoint
CREATE TABLE "showcase_items" (
	"showcase_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"image_url" text NOT NULL,
	"image_width" integer,
	"image_height" integer,
	"title" text NOT NULL,
	"category" varchar(40) NOT NULL,
	"material_used" varchar(20) NOT NULL,
	"layer_height_mm" numeric(4, 2),
	"is_visible" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"user_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(320) NOT NULL,
	"password_hash" text,
	"full_name" text NOT NULL,
	"phone_number" varchar(20),
	"role" "user_role" DEFAULT 'buyer' NOT NULL,
	"oauth_provider" "oauth_provider" DEFAULT 'email' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "business_documents" ADD CONSTRAINT "business_documents_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_documents" ADD CONSTRAINT "business_documents_order_id_orders_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("order_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failure_logs" ADD CONSTRAINT "failure_logs_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failure_logs" ADD CONSTRAINT "failure_logs_order_id_orders_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("order_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failure_logs" ADD CONSTRAINT "failure_logs_material_id_shop_materials_material_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."shop_materials"("material_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_quote_id_quote_files_quote_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quote_files"("quote_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_user_id_users_user_id_fk" FOREIGN KEY ("buyer_user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "printer_profiles" ADD CONSTRAINT "printer_profiles_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_files" ADD CONSTRAINT "quote_files_buyer_user_id_users_user_id_fk" FOREIGN KEY ("buyer_user_id") REFERENCES "public"."users"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_files" ADD CONSTRAINT "quote_files_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_files" ADD CONSTRAINT "quote_files_selected_material_id_shop_materials_material_id_fk" FOREIGN KEY ("selected_material_id") REFERENCES "public"."shop_materials"("material_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_payments_and_wallets" ADD CONSTRAINT "saas_payments_and_wallets_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_materials" ADD CONSTRAINT "shop_materials_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shops" ADD CONSTRAINT "shops_owner_user_id_users_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "showcase_items" ADD CONSTRAINT "showcase_items_shop_id_shops_shop_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "docs_shop_number_uq" ON "business_documents" USING btree ("shop_id","doc_number");--> statement-breakpoint
CREATE INDEX "failure_shop_idx" ON "failure_logs" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "orders_shop_idx" ON "orders" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "orders_buyer_idx" ON "orders" USING btree ("buyer_user_id");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("order_status");--> statement-breakpoint
CREATE INDEX "printer_shop_idx" ON "printer_profiles" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "quote_expires_idx" ON "quote_files" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "saas_shop_idx" ON "saas_payments_and_wallets" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "materials_shop_idx" ON "shop_materials" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "shops_owner_idx" ON "shops" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "shops_province_idx" ON "shops" USING btree ("province");--> statement-breakpoint
CREATE INDEX "showcase_shop_idx" ON "showcase_items" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "showcase_created_idx" ON "showcase_items" USING btree ("created_at");