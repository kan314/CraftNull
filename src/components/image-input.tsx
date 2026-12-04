"use client";

import { useEffect, useRef, useState } from "react";
import { IMAGE_MAX_MB } from "@/lib/constants";

/**
 * Image file input with an instant preview, client-side type/size check (app flow 3.3) and,
 * when `withDimensions` is set, hidden width/height fields so the masonry grid can reserve space.
 */
export function ImageInput({
  name,
  label,
  required = false,
  withDimensions = false,
  hint,
}: {
  name: string;
  label: string;
  required?: boolean;
  withDimensions?: boolean;
  hint?: string;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Clear the preview when the surrounding form is reset (e.g. after a successful upload).
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      setPreview(null);
      setDims(null);
      setError(null);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  return (
    <div>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <input
        ref={inputRef}
        id={name}
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        required={required}
        className="block w-full text-[14px] file:mr-3 file:h-9 file:rounded-[8px] file:border file:border-line-strong file:bg-white file:px-3 file:text-[14px] file:text-ink hover:file:bg-surface"
        onChange={(e) => {
          const file = e.target.files?.[0];
          setError(null);
          setDims(null);
          if (preview) URL.revokeObjectURL(preview);
          setPreview(null);
          if (!file) return;
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            setError("กรุณาใช้ไฟล์ภาพ .JPG, .PNG หรือ .WEBP เท่านั้น");
            e.target.value = "";
            return;
          }
          if (file.size > IMAGE_MAX_MB * 1024 * 1024) {
            setError(`ไฟล์ภาพต้องมีขนาดไม่เกิน ${IMAGE_MAX_MB} MB ต่อรูป`);
            e.target.value = "";
            return;
          }
          const url = URL.createObjectURL(file);
          setPreview(url);
          if (withDimensions) {
            const img = new Image();
            img.onload = () => setDims({ w: img.naturalWidth, h: img.naturalHeight });
            img.src = url;
          }
        }}
      />
      {hint && !error && <p className="text-caption mt-1">{hint}</p>}
      {error && <p className="field-error">{error}</p>}
      {withDimensions && (
        <>
          <input type="hidden" name="image_width" value={dims?.w ?? ""} />
          <input type="hidden" name="image_height" value={dims?.h ?? ""} />
        </>
      )}
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
        <img src={preview} alt="" className="mt-2 max-h-40 rounded-[8px] border border-line object-contain" />
      )}
    </div>
  );
}
