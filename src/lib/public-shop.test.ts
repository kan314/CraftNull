import { test } from "node:test";
import assert from "node:assert/strict";
import { toPublicShop, type ShopRowForPublic } from "./public-shop";

const base: ShopRowForPublic & Record<string, unknown> = {
  shop_code: "CN-TEST1",
  shop_name: "ร้านทดสอบ",
  logo_url: null,
  banner_url: null,
  bio: null,
  quality_tier: "amateur",
  location_visibility: "province_only",
  province: "ลำปาง",
  full_address: "99/1 ถ.ทดสอบ อ.เมือง",
  kyc_status: "verified",
  brand_primary_color: null,
  is_accepting_orders: true,
  // fields that must never leak
  bank_account_number: "1234567890",
  kyc_id_card_url: "private:kyc/x.jpg",
  phone_number: "0812345678",
};

test("hidden location removes province and address", () => {
  const out = toPublicShop({ ...base, location_visibility: "hidden" });
  assert.equal(out.location, null);
  assert.ok(!JSON.stringify(out).includes("ลำปาง"));
  assert.ok(!JSON.stringify(out).includes("ถ.ทดสอบ"));
});

test("province_only shows province, never the address", () => {
  const out = toPublicShop(base);
  assert.deepEqual(out.location, { province: "ลำปาง", full_address: null });
  assert.ok(!JSON.stringify(out).includes("ถ.ทดสอบ"));
});

test("full_address shows both", () => {
  const out = toPublicShop({ ...base, location_visibility: "full_address" });
  assert.deepEqual(out.location, { province: "ลำปาง", full_address: "99/1 ถ.ทดสอบ อ.เมือง" });
});

test("private fields never appear in the public shape", () => {
  const json = JSON.stringify(toPublicShop({ ...base, location_visibility: "full_address" }));
  for (const secret of ["1234567890", "private:kyc", "0812345678"]) {
    assert.ok(!json.includes(secret), `leaked ${secret}`);
  }
});
