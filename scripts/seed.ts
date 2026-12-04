/**
 * Demo data for local development: an admin, a handful of shops with different tiers and
 * location-visibility settings, printers, filament colors and ~30 showcase photos
 * (generated SVG illustrations so the repo needs no binary assets).
 *
 *   npm run db:seed          # idempotent: wipes and recreates demo rows only
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/postgres-js";
import { inArray, like } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "../src/db/schema";

const url = process.env.DATABASE_URL ?? "postgres://craftnull:craftnull@localhost:5432/craftnull";
const sql = postgres(url, { max: 1 });
const db = drizzle(sql, { schema });
const STORAGE = path.resolve(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"));
const DEMO_DOMAIN = "@demo.craftnull.local";

type Shape = "gear" | "vase" | "box" | "figure" | "bracket" | "planter" | "hex";

function art(opts: { w: number; h: number; bg: [string, string]; fg: string; shape: Shape; seed: number }) {
  const { w, h, bg, fg, shape, seed } = opts;
  const cx = w / 2;
  const cy = h / 2;
  const s = Math.min(w, h) * 0.32;
  const layers = Array.from({ length: Math.floor(h / 6) }, (_, i) =>
    `<line x1="0" x2="${w}" y1="${i * 6}" y2="${i * 6}" stroke="#fff" stroke-opacity="0.05"/>`,
  ).join("");
  let body = "";
  switch (shape) {
    case "gear": {
      const teeth = 10 + (seed % 4);
      const pts: string[] = [];
      for (let i = 0; i < teeth * 2; i++) {
        const r = i % 2 === 0 ? s : s * 0.8;
        const a = (Math.PI * i) / teeth;
        pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`);
      }
      body = `<polygon points="${pts.join(" ")}" fill="${fg}"/><circle cx="${cx}" cy="${cy}" r="${s * 0.28}" fill="${bg[1]}"/>`;
      break;
    }
    case "vase":
      body = `<path d="M${cx - s * 0.45},${cy - s * 1.3} C${cx - s * 0.2},${cy - s * 0.6} ${cx - s * 1.1},${cy - s * 0.2} ${cx - s * 0.8},${cy + s * 0.9} L${cx - s * 0.6},${cy + s * 1.25} L${cx + s * 0.6},${cy + s * 1.25} L${cx + s * 0.8},${cy + s * 0.9} C${cx + s * 1.1},${cy - s * 0.2} ${cx + s * 0.2},${cy - s * 0.6} ${cx + s * 0.45},${cy - s * 1.3} Z" fill="${fg}"/>
        ${Array.from({ length: 14 }, (_, i) => `<line x1="${cx - s}" x2="${cx + s}" y1="${cy - s * 1.2 + i * s * 0.18}" y2="${cy - s * 1.2 + i * s * 0.18}" stroke="#000" stroke-opacity="0.08"/>`).join("")}`;
      break;
    case "box":
      body = `<polygon points="${cx},${cy - s} ${cx + s},${cy - s * 0.5} ${cx},${cy} ${cx - s},${cy - s * 0.5}" fill="${fg}" opacity="0.95"/>
        <polygon points="${cx - s},${cy - s * 0.5} ${cx},${cy} ${cx},${cy + s} ${cx - s},${cy + s * 0.5}" fill="${fg}" opacity="0.75"/>
        <polygon points="${cx + s},${cy - s * 0.5} ${cx},${cy} ${cx},${cy + s} ${cx + s},${cy + s * 0.5}" fill="${fg}" opacity="0.55"/>`;
      break;
    case "figure":
      body = `<circle cx="${cx}" cy="${cy - s * 0.9}" r="${s * 0.38}" fill="${fg}"/>
        <path d="M${cx - s * 0.6},${cy + s * 1.2} L${cx - s * 0.45},${cy - s * 0.35} Q${cx},${cy - s * 0.6} ${cx + s * 0.45},${cy - s * 0.35} L${cx + s * 0.6},${cy + s * 1.2} Z" fill="${fg}"/>
        <rect x="${cx - s * 0.9}" y="${cy + s * 1.2}" width="${s * 1.8}" height="${s * 0.25}" rx="4" fill="${fg}" opacity="0.7"/>`;
      break;
    case "bracket":
      body = `<path d="M${cx - s},${cy - s} h${s * 0.5} v${s * 1.5} h${s * 1.5} v${s * 0.5} h-${s * 2} Z" fill="${fg}"/>
        <circle cx="${cx - s * 0.75}" cy="${cy - s * 0.5}" r="${s * 0.1}" fill="${bg[1]}"/>
        <circle cx="${cx + s * 0.6}" cy="${cy + s * 0.75}" r="${s * 0.1}" fill="${bg[1]}"/>`;
      break;
    case "planter":
      body = `<path d="M${cx - s},${cy - s * 0.2} L${cx + s},${cy - s * 0.2} L${cx + s * 0.7},${cy + s * 1.1} L${cx - s * 0.7},${cy + s * 1.1} Z" fill="${fg}"/>
        <path d="M${cx},${cy - s * 0.2} C${cx - s * 0.2},${cy - s} ${cx - s * 0.9},${cy - s * 1.1} ${cx - s * 0.6},${cy - s * 0.5}" stroke="#16a34a" stroke-width="${s * 0.12}" fill="none"/>
        <path d="M${cx},${cy - s * 0.2} C${cx + s * 0.2},${cy - s * 1.2} ${cx + s * 0.9},${cy - s * 1.2} ${cx + s * 0.55},${cy - s * 0.6}" stroke="#22c55e" stroke-width="${s * 0.12}" fill="none"/>`;
      break;
    case "hex": {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        return `${cx + s * Math.cos(a)},${cy + s * Math.sin(a)}`;
      }).join(" ");
      body = `<polygon points="${pts}" fill="${fg}"/><polygon points="${pts}" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="${s * 0.12}" transform="scale(0.6) translate(${cx / 0.6 - cx},${cy / 0.6 - cy})"/>`;
      break;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>
  <radialGradient id="l" cx="0.3" cy="0.25" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity="0.25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>${layers}
  <ellipse cx="${cx}" cy="${cy + s * 1.35}" rx="${s * 1.1}" ry="${s * 0.16}" fill="#000" opacity="0.18"/>
  ${body}
  <rect width="${w}" height="${h}" fill="url(#l)"/>
</svg>`;
}

function logoSvg(letter: string, color: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" rx="24" fill="${color}"/><text x="80" y="104" font-family="Arial, sans-serif" font-size="72" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
}

async function writePublic(rel: string, content: string) {
  const full = path.join(STORAGE, "public", rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, content);
  return `/media/${rel}`;
}

const SHOPS = [
  {
    code: "CN-BKK04", name: "Bangkok Precision Lab", owner: "สมชาย ใจดี", letter: "B", color: "#1D4ED8",
    tier: "pro" as const, visibility: "full_address" as const, province: "กรุงเทพมหานคร", address: "88/12 ซ.สุขุมวิท 101 เขตพระโขนง",
    bio: "รับพิมพ์งานวิศวกรรมและอะไหล่ทดแทนความแม่นยำสูง ±0.1 มม. ถนัด PETG/ABS/ASA งานทนความร้อนและกลางแจ้ง",
    printers: [["Bambu Lab X1C", 256, 256, 256], ["Prusa MK4", 250, 210, 220]],
    kyc: "verified" as const, accepting: true,
  },
  {
    code: "CN-LPG01", name: "ลำปางเมคเกอร์", owner: "ศิริพร คำแสน", letter: "ล", color: "#0EA5E9",
    tier: "pro" as const, visibility: "province_only" as const, province: "ลำปาง", address: "123 ถ.บุญวาทย์ อ.เมือง",
    bio: "ร้าน Flagship ฝั่งภาคเหนือ งานโมเดลตั้งโชว์ ฟิกเกอร์ และของแต่งบ้านสไตล์มินิมอล พิมพ์ละเอียด 0.12 มม.",
    printers: [["Bambu Lab X1C", 256, 256, 256], ["Elegoo Saturn 4 Ultra (Resin)", 218, 123, 220]],
    kyc: "verified" as const, accepting: true,
  },
  {
    code: "CN-CNX7K", name: "Chiang Mai Print Studio", owner: "ธนพล อินทร์แก้ว", letter: "C", color: "#7C3AED",
    tier: "amateur" as const, visibility: "province_only" as const, province: "เชียงใหม่", address: "45 ถ.นิมมานเหมินท์ อ.เมือง",
    bio: "นักศึกษาวิศวะรับพิมพ์งานโปรเจกต์ เคสอุปกรณ์อิเล็กทรอนิกส์ ราคาเป็นกันเอง",
    printers: [["Bambu Lab A1", 256, 256, 256]],
    kyc: "verified" as const, accepting: true,
  },
  {
    code: "CN-HOME9", name: "บ้านปริ้นท์ (Home Print)", owner: "วรเชษฐ์ ทองดี", letter: "H", color: "#EA580C",
    tier: "amateur" as const, visibility: "hidden" as const, province: "นนทบุรี", address: "99/9 หมู่บ้านลับ ถ.รัตนาธิเบศร์",
    bio: "ทำที่บ้าน ไม่เปิดหน้าร้าน รับงาน Gadget ของใช้บนโต๊ะทำงาน ส่งไปรษณีย์ทั่วประเทศ",
    printers: [["Creality K1C", 220, 220, 250]],
    kyc: "verified" as const, accepting: true,
  },
  {
    code: "CN-KKC22", name: "ขอนแก่น 3D Works", owner: "อรุณี ศรีสุข", letter: "K", color: "#059669",
    tier: "amateur" as const, visibility: "province_only" as const, province: "ขอนแก่น", address: "12 ถ.มิตรภาพ อ.เมือง",
    bio: "รับพิมพ์กระถางต้นไม้ ของตกแต่ง และป้ายชื่อ (ตอนนี้ปิดรับงานชั่วคราวถึงสิ้นเดือน)",
    printers: [["Bambu Lab P1S", 256, 256, 256]],
    kyc: "verified" as const, accepting: false,
  },
  {
    code: "CN-NEW01", name: "ร้านใหม่รอตรวจ", owner: "ประเสริฐ มั่นคง", letter: "N", color: "#64748B",
    tier: "amateur" as const, visibility: "province_only" as const, province: "ชลบุรี", address: "1 ถ.สุขุมวิท อ.เมือง",
    bio: "ร้านที่เพิ่งสมัคร (ยังไม่ผ่าน KYC จึงไม่แสดงต่อสาธารณะ)",
    printers: [["Anycubic Kobra 3", 250, 250, 260]],
    kyc: "pending" as const, accepting: true,
  },
];

const MATERIALS: Record<string, [string, string, string, number][]> = {
  // type, color name, hex, price per gram
  "CN-BKK04": [["PETG", "ดำ (Black)", "#111827", 0.9], ["PETG", "ใส (Clear)", "#E0F2FE", 0.95], ["ABS", "เทาเข้ม", "#4B5563", 0.85], ["ASA", "ขาว", "#F9FAFB", 1.1]],
  "CN-LPG01": [["PLA", "ขาวด้าน (Matte White)", "#F5F5F4", 0.75], ["PLA", "ส้มอิฐ", "#C2410C", 0.75], ["PLA", "เขียวเซจ", "#84A98C", 0.8], ["RESIN", "เทา (Grey)", "#9CA3AF", 2.5]],
  "CN-CNX7K": [["PLA", "ดำ", "#111827", 0.7], ["PLA", "แดง", "#DC2626", 0.7], ["PETG", "ขาว", "#FFFFFF", 0.85]],
  "CN-HOME9": [["PLA", "ไม้ (Wood)", "#A16207", 0.95], ["PLA", "ครีม", "#FEF3C7", 0.7]],
  "CN-KKC22": [["PLA", "เทอร์ราคอตต้า", "#B45309", 0.75], ["PETG", "เขียวมะกอก", "#4D7C0F", 0.85]],
  "CN-NEW01": [["PLA", "ขาว", "#FFFFFF", 0.7]],
};

const SHOWCASE: [string, string, string, string, number, Shape, [string, string], string, number, number][] = [
  // shop, title, category, material, layer, shape, bg, fg, w, h
  ["CN-BKK04", "เฟืองทดรอบเครื่องจักร", "spare_parts", "PETG", 0.16, "gear", ["#1e293b", "#334155"], "#f8fafc", 600, 600],
  ["CN-BKK04", "เคสกล่องเซ็นเซอร์กันน้ำ IP65", "engineering", "ASA", 0.2, "box", ["#0f172a", "#1e3a8a"], "#e2e8f0", 600, 780],
  ["CN-BKK04", "ขายึดมอเตอร์ NEMA17", "spare_parts", "ABS", 0.2, "bracket", ["#374151", "#111827"], "#9ca3af", 600, 480],
  ["CN-BKK04", "ฝาครอบพัดลมอุตสาหกรรม", "engineering", "PETG", 0.2, "hex", ["#0c4a6e", "#082f49"], "#38bdf8", 600, 700],
  ["CN-BKK04", "เฟืองตัวหนอนทดแทนของแท้", "spare_parts", "PETG", 0.12, "gear", ["#e2e8f0", "#cbd5e1"], "#1e293b", 600, 840],
  ["CN-BKK04", "จิ๊กจับชิ้นงาน CNC", "engineering", "ABS", 0.28, "bracket", ["#fef3c7", "#fde68a"], "#78350f", 600, 600],
  ["CN-LPG01", "แจกันเกลียวลายคลื่น", "home_gadget", "PLA", 0.2, "vase", ["#fff7ed", "#fed7aa"], "#c2410c", 600, 900],
  ["CN-LPG01", "ฟิกเกอร์นักบินอวกาศ", "display_model", "RESIN", 0.05, "figure", ["#1e1b4b", "#312e81"], "#e0e7ff", 600, 820],
  ["CN-LPG01", "กระถางเรขาคณิตมินิมอล", "home_gadget", "PLA", 0.2, "planter", ["#ecfdf5", "#a7f3d0"], "#f5f5f4", 600, 700],
  ["CN-LPG01", "โมเดลวัดพระธาตุลำปางหลวง", "display_model", "PLA", 0.12, "figure", ["#fefce8", "#fde047"], "#a16207", 600, 760],
  ["CN-LPG01", "แจกันทรงสูงสีเขียวเซจ", "home_gadget", "PLA", 0.2, "vase", ["#f0fdf4", "#bbf7d0"], "#84a98c", 600, 980],
  ["CN-LPG01", "ฟิกเกอร์ช้างไทย", "display_model", "RESIN", 0.05, "figure", ["#f1f5f9", "#cbd5e1"], "#475569", 600, 640],
  ["CN-LPG01", "ที่วางต้นไม้ติดผนัง", "home_gadget", "PLA", 0.2, "planter", ["#fff1f2", "#fecdd3"], "#f5f5f4", 600, 560],
  ["CN-CNX7K", "เคส Raspberry Pi 5", "engineering", "PLA", 0.2, "box", ["#450a0a", "#7f1d1d"], "#fecaca", 600, 600],
  ["CN-CNX7K", "ขาตั้งมือถือปรับมุม", "home_gadget", "PLA", 0.2, "bracket", ["#18181b", "#3f3f46"], "#ef4444", 600, 760],
  ["CN-CNX7K", "เฟืองหุ่นยนต์โปรเจกต์จบ", "engineering", "PETG", 0.2, "gear", ["#f8fafc", "#e2e8f0"], "#dc2626", 600, 540],
  ["CN-CNX7K", "กล่องเก็บสายไฟหกเหลี่ยม", "home_gadget", "PLA", 0.28, "hex", ["#111827", "#1f2937"], "#f9fafb", 600, 680],
  ["CN-HOME9", "ที่ใส่ปากกาลายไม้", "home_gadget", "PLA", 0.2, "hex", ["#fef3c7", "#fcd34d"], "#a16207", 600, 820],
  ["CN-HOME9", "แท่นวางหูฟัง", "home_gadget", "PLA", 0.2, "figure", ["#fffbeb", "#fde68a"], "#92400e", 600, 900],
  ["CN-HOME9", "ตัวจัดระเบียบสายชาร์จ", "home_gadget", "PLA", 0.28, "bracket", ["#fafaf9", "#e7e5e4"], "#a16207", 600, 500],
  ["CN-HOME9", "กล่องใส่นามบัตร", "home_gadget", "PLA", 0.2, "box", ["#fef3c7", "#fef9c3"], "#d6a85c", 600, 640],
  ["CN-KKC22", "กระถางเทอร์ราคอตต้า", "home_gadget", "PLA", 0.2, "planter", ["#ffedd5", "#fdba74"], "#b45309", 600, 720],
  ["CN-KKC22", "ป้ายชื่อร้านกาแฟ", "home_gadget", "PETG", 0.2, "hex", ["#ecfccb", "#bef264"], "#4d7c0f", 600, 460],
  ["CN-KKC22", "ฐานโมเดลไดโนเสาร์", "display_model", "PLA", 0.2, "figure", ["#f7fee7", "#d9f99d"], "#3f6212", 600, 860],
  ["CN-BKK04", "ข้อต่อท่อลมนิวเมติก", "spare_parts", "PETG", 0.16, "hex", ["#1f2937", "#030712"], "#60a5fa", 600, 520],
  ["CN-LPG01", "ชุดหมากรุกสไตล์ล้านนา", "display_model", "RESIN", 0.05, "figure", ["#fafaf9", "#d6d3d1"], "#292524", 600, 700],
  ["CN-CNX7K", "ปุ่มลูกบิดเครื่องเสียง", "spare_parts", "PLA", 0.12, "gear", ["#27272a", "#09090b"], "#f87171", 600, 600],
  ["CN-NEW01", "งานทดสอบ (ไม่ควรแสดง)", "home_gadget", "PLA", 0.2, "box", ["#e2e8f0", "#94a3b8"], "#ffffff", 600, 600],
];

async function main() {
  console.log("Seeding demo data…");
  // Remove previous demo rows (cascades to shops and their children).
  await db.delete(schema.users).where(like(schema.users.email, `%${DEMO_DOMAIN}`));
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@craftnull.local").toLowerCase();
  await db.delete(schema.users).where(inArray(schema.users.email, [adminEmail]));

  const demoPassword = await bcrypt.hash("demo12345", 10);
  await db.insert(schema.users).values({
    email: adminEmail,
    password_hash: await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD ?? "admin12345", 10),
    full_name: "CraftNull Admin",
    role: "admin",
  });
  await db.insert(schema.users).values({
    email: `buyer${DEMO_DOMAIN}`,
    password_hash: demoPassword,
    full_name: "ลูกค้าทดสอบ",
    role: "buyer",
  });

  const shopIds = new Map<string, string>();
  for (const [i, s] of SHOPS.entries()) {
    const [owner] = await db
      .insert(schema.users)
      .values({
        email: `maker${i + 1}${DEMO_DOMAIN}`,
        password_hash: demoPassword,
        full_name: s.owner,
        phone_number: `08${String(10000000 + i * 1111111).slice(0, 8)}`,
        role: "maker",
      })
      .returning();
    const logo_url = await writePublic(`seed/logo-${s.code}.svg`, logoSvg(s.letter, s.color));
    const [shop] = await db
      .insert(schema.shops)
      .values({
        owner_user_id: owner.user_id,
        shop_code: s.code,
        shop_name: s.name,
        logo_url,
        bio: s.bio,
        quality_tier: s.tier,
        location_visibility: s.visibility,
        province: s.province,
        full_address: s.address,
        kyc_status: s.kyc,
        bank_name: "ธนาคารกสิกรไทย",
        bank_account_number: `12345678${String(i).padStart(2, "0")}`,
        bank_account_name: s.owner,
        is_accepting_orders: s.accepting,
      })
      .returning();
    shopIds.set(s.code, shop.shop_id);
    for (const [model, x, y, z] of s.printers) {
      await db.insert(schema.printerProfiles).values({
        shop_id: shop.shop_id,
        printer_model: String(model),
        max_build_x_mm: String(x),
        max_build_y_mm: String(y),
        max_build_z_mm: String(z),
      });
    }
    for (const [type, name, hex, price] of MATERIALS[s.code] ?? []) {
      await db.insert(schema.shopMaterials).values({
        shop_id: shop.shop_id,
        material_type: type,
        color_name: name,
        color_hex: hex,
        price_per_gram_thb: String(price),
        stock_remaining_grams: String(name.includes("ใส") ? 150 : 1000),
        is_in_stock: !name.includes("เขียวเซจ"),
      });
    }
  }

  const now = Date.now();
  for (const [i, [code, title, category, material, layer, shape, bg, fg, w, h]] of SHOWCASE.entries()) {
    const image_url = await writePublic(`seed/showcase-${i + 1}.svg`, art({ w, h, bg, fg, shape, seed: i }));
    await db.insert(schema.showcaseItems).values({
      shop_id: shopIds.get(code)!,
      image_url,
      image_width: w,
      image_height: h,
      title,
      category,
      material_used: material,
      layer_height_mm: layer.toFixed(2),
      // Interleave shops so the newest-first gallery mixes them.
      created_at: new Date(now - ((i * 11) % SHOWCASE.length) * 3_600_000),
    });
  }

  console.log(`Done. Admin: ${adminEmail}  ·  Demo makers: maker1..6${DEMO_DOMAIN} / demo12345  ·  Buyer: buyer${DEMO_DOMAIN} / demo12345`);
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
