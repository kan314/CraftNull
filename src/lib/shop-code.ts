import "server-only";
import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import type { db as Db } from "@/db";

// No 0/O/1/I to keep codes readable (design brief §3: JetBrains Mono for shop codes).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Shop codes look like `CN-7KQ4M`. [assumption] The docs show `PRO-BKK04` as an example; we keep a
 * tier-neutral prefix so the public URL /shop/[shop_code] never changes when a shop is promoted to Pro.
 */
export async function generateShopCode(tx: Pick<typeof Db, "select">): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    let code = "CN-";
    for (let i = 0; i < 5; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    const [hit] = await tx
      .select({ id: schema.shops.shop_id })
      .from(schema.shops)
      .where(eq(schema.shops.shop_code, code))
      .limit(1);
    if (!hit) return code;
  }
  throw new Error("could not allocate a unique shop code");
}
