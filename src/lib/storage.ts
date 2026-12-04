import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { IMAGE_MAX_MB } from "./constants";

/**
 * Two storage zones (TRD §2.5):
 *  - public : logos, banners, showcase photos — served to anyone via /media/...
 *  - private: KYC documents, payment slips, original 3D files — served only through
 *             /api/private/... after an authorization check.
 *
 * The local driver writes to ./storage/{public,private}. A Cloudflare R2 / Supabase driver
 * can implement the same three functions later (STORAGE_DRIVER env var).
 */
export type Zone = "public" | "private";

const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "storage"));

function zoneDir(zone: Zone) {
  return path.join(/*turbopackIgnore: true*/ ROOT, zone);
}

/** Resolves a key inside a zone, refusing any path that escapes it. */
export function resolveKey(zone: Zone, key: string): string | null {
  const base = zoneDir(zone);
  const full = path.resolve(/*turbopackIgnore: true*/ base, key);
  if (!full.startsWith(base + path.sep)) return null;
  return full;
}

export async function putFile(zone: Zone, folder: string, ext: string, data: Buffer): Promise<string> {
  const key = `${folder}/${randomUUID()}${ext}`;
  const full = resolveKey(zone, key);
  if (!full) throw new Error("invalid storage key");
  await mkdir(/*turbopackIgnore: true*/ path.dirname(full), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ full, data);
  // Stored URL form: public files get a servable path, private files a zone-prefixed key.
  return zone === "public" ? `/media/${key}` : `private:${key}`;
}

export async function readStored(zone: Zone, key: string): Promise<Buffer | null> {
  const full = resolveKey(zone, key);
  if (!full) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ full);
  } catch {
    return null;
  }
}

export async function removeStored(url: string | null | undefined) {
  if (!url) return;
  const [zone, key] = url.startsWith("/media/")
    ? (["public", url.slice("/media/".length)] as const)
    : url.startsWith("private:")
      ? (["private", url.slice("private:".length)] as const)
      : [null, null];
  if (!zone || !key) return;
  const full = resolveKey(zone, key);
  if (full) await unlink(/*turbopackIgnore: true*/ full).catch(() => {});
}

export const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};

/** Sniffs the real image type from magic bytes so a renamed file can't slip through. */
function sniffImage(buf: Buffer): ".jpg" | ".png" | ".webp" | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return ".png";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return ".webp";
  return null;
}

export type ImageCheck = { ok: true; data: Buffer; ext: string } | { ok: false; error: string };

/** Validates an uploaded image (app flow error 3.3: JPG/PNG/WEBP, max 10 MB). */
export async function readImageUpload(file: FormDataEntryValue | null, required = true): Promise<ImageCheck | null> {
  if (!(file instanceof File) || file.size === 0) {
    return required ? { ok: false, error: "กรุณาเลือกไฟล์รูปภาพ" } : null;
  }
  if (file.size > IMAGE_MAX_MB * 1024 * 1024) {
    return { ok: false, error: `ไฟล์ภาพต้องมีขนาดไม่เกิน ${IMAGE_MAX_MB} MB ต่อรูป` };
  }
  const data = Buffer.from(await file.arrayBuffer());
  const ext = sniffImage(data);
  if (!ext) return { ok: false, error: "กรุณาใช้ไฟล์ภาพ .JPG, .PNG หรือ .WEBP เท่านั้น" };
  return { ok: true, data, ext };
}
