/** Shared labels and option lists used across pages (Thai UI copy from the design brief). */

export const SHOWCASE_CATEGORIES = [
  { value: "spare_parts", label: "ชิ้นส่วนอะไหล่" },
  { value: "display_model", label: "โมเดลตั้งโชว์" },
  { value: "home_gadget", label: "ของแต่งบ้าน-Gadget" },
  { value: "engineering", label: "งานวิศวกรรม" },
] as const;
export type ShowcaseCategory = (typeof SHOWCASE_CATEGORIES)[number]["value"];

export const MATERIAL_TYPES = ["PLA", "PETG", "ABS", "ASA", "TPU", "RESIN"] as const;
export type MaterialType = (typeof MATERIAL_TYPES)[number];
/** Materials offered as quick filters on /explore (design brief §5.2). */
export const EXPLORE_MATERIAL_FILTERS = ["PLA", "PETG", "ABS", "RESIN"] as const;

export function categoryLabel(value: string): string {
  return SHOWCASE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}
export function materialLabel(value: string): string {
  return value === "RESIN" ? "Resin" : value;
}

export const TIER_LABELS = {
  pro: "Verified Pro Studio",
  amateur: "Amateur / Community Maker",
} as const;

export const PLAN_LABELS = {
  free: "Free",
  starter: "Starter",
  pro_studio: "Pro Studio",
} as const;
export const PLAN_PRICES_THB = { free: 0, starter: 299, pro_studio: 590 } as const;

export const ROLE_LABELS = {
  buyer: "ลูกค้าทั่วไป",
  maker: "เจ้าของร้านรับพิมพ์",
  designer: "นักออกแบบ",
  admin: "แอดมิน",
} as const;

export const LOCATION_VISIBILITY_LABELS = {
  hidden: "ซ่อนที่ตั้ง",
  province_only: "แสดงเฉพาะจังหวัด",
  full_address: "แสดงที่ตั้งเต็ม",
} as const;

export const KYC_STATUS_LABELS = {
  pending: "รอตรวจ",
  verified: "ผ่านแล้ว",
  rejected: "ไม่ผ่าน",
} as const;

/** 3D files accepted by the quote uploader (app flow, error 2.1). */
export const QUOTE_FILE_EXTENSIONS = [".stl", ".3mf", ".obj", ".step", ".stp"] as const;
/** [assumption — ask owner] max 3D upload size (app flow, error 2.2). */
export const QUOTE_MAX_FILE_MB = 50;

/** Image uploads (app flow, error 3.3). */
export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const IMAGE_MAX_MB = 10;

export const THAI_PROVINCES = [
  "กรุงเทพมหานคร", "กระบี่", "กาญจนบุรี", "กาฬสินธุ์", "กำแพงเพชร", "ขอนแก่น", "จันทบุรี", "ฉะเชิงเทรา",
  "ชลบุรี", "ชัยนาท", "ชัยภูมิ", "ชุมพร", "เชียงราย", "เชียงใหม่", "ตรัง", "ตราด", "ตาก", "นครนายก",
  "นครปฐม", "นครพนม", "นครราชสีมา", "นครศรีธรรมราช", "นครสวรรค์", "นนทบุรี", "นราธิวาส", "น่าน",
  "บึงกาฬ", "บุรีรัมย์", "ปทุมธานี", "ประจวบคีรีขันธ์", "ปราจีนบุรี", "ปัตตานี", "พระนครศรีอยุธยา",
  "พะเยา", "พังงา", "พัทลุง", "พิจิตร", "พิษณุโลก", "เพชรบุรี", "เพชรบูรณ์", "แพร่", "ภูเก็ต",
  "มหาสารคาม", "มุกดาหาร", "แม่ฮ่องสอน", "ยโสธร", "ยะลา", "ร้อยเอ็ด", "ระนอง", "ระยอง", "ราชบุรี",
  "ลพบุรี", "ลำปาง", "ลำพูน", "เลย", "ศรีสะเกษ", "สกลนคร", "สงขลา", "สตูล", "สมุทรปราการ",
  "สมุทรสงคราม", "สมุทรสาคร", "สระแก้ว", "สระบุรี", "สิงห์บุรี", "สุโขทัย", "สุพรรณบุรี", "สุราษฎร์ธานี",
  "สุรินทร์", "หนองคาย", "หนองบัวลำภู", "อ่างทอง", "อำนาจเจริญ", "อุดรธานี", "อุตรดิตถ์", "อุทัยธานี",
  "อุบลราชธานี",
] as const;
