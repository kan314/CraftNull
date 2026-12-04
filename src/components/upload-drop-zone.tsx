"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { IconUpload } from "./icons";
import { QUOTE_FILE_EXTENSIONS, QUOTE_MAX_FILE_MB } from "@/lib/constants";

type Props = {
  shopCode?: string;
  disabled?: boolean;
  compact?: boolean;
};

/**
 * Large dashed drag & drop zone for 3D files (design brief §5.1).
 * Validates extension (app flow 2.1) and size (2.2) in the browser before anything is sent.
 * Phase 2 will upload the file to /quote for the 3D viewer + slicer; until then it confirms the
 * file is accepted and explains that instant quoting is coming.
 */
export function UploadDropZone({ shopCode, disabled = false, compact = false }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<File | null>(null);

  function check(file: File | undefined) {
    setAccepted(null);
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!QUOTE_FILE_EXTENSIONS.some((ext) => name.endsWith(ext))) {
      setError("ไม่รองรับไฟล์ประเภทนี้ กรุณาอัปโหลดไฟล์ .STL, .3MF, .OBJ หรือ .STEP เท่านั้น");
      return;
    }
    if (file.size > QUOTE_MAX_FILE_MB * 1024 * 1024) {
      setError(`ขนาดไฟล์เกิน ${QUOTE_MAX_FILE_MB} MB กรุณาลดความละเอียดโมเดลแล้วลองใหม่อีกครั้ง`);
      return;
    }
    setError(null);
    setAccepted(file);
  }

  const quoteHref = shopCode ? `/quote?shop=${encodeURIComponent(shopCode)}` : "/quote";

  return (
    <div>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) check(e.dataTransfer.files?.[0]);
        }}
        className={[
          "flex flex-col items-center justify-center rounded-[12px] border-2 border-dashed text-center transition-colors",
          compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-12 md:py-16",
          disabled
            ? "cursor-not-allowed border-line bg-surface text-muted"
            : dragging
              ? "cursor-copy border-primary bg-pro-bg/60"
              : "cursor-pointer border-line-strong bg-surface hover:border-primary",
        ].join(" ")}
      >
        <span className={`flex items-center justify-center rounded-full ${disabled ? "bg-line" : "bg-primary text-on-primary"} ${compact ? "size-10" : "size-14"}`}>
          <IconUpload className={compact ? "size-5" : "size-7"} />
        </span>
        {disabled ? (
          <p className="font-medium">ร้านนี้ปิดรับงานชั่วคราว</p>
        ) : (
          <>
            <p className={compact ? "font-medium" : "text-section"}>ลากไฟล์ 3D มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์</p>
            <p className="text-caption">
              รองรับ <span className="font-mono">.STL .3MF .OBJ .STEP</span> · ไม่เกิน {QUOTE_MAX_FILE_MB} MB
            </p>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={QUOTE_FILE_EXTENSIONS.join(",")}
          disabled={disabled}
          onChange={(e) => check(e.target.files?.[0])}
        />
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded-[8px] bg-danger-soft px-3 py-2 text-[14px] text-danger-ink">
          {error}
        </p>
      )}
      {accepted && (
        <div role="status" className="mt-2 rounded-[8px] border border-line bg-white px-3 py-2 text-[14px]">
          <p>
            รับไฟล์ <span className="font-mono">{accepted.name}</span> (
            {(accepted.size / 1024 / 1024).toFixed(1)} MB) แล้ว
          </p>
          <p className="text-caption mt-0.5">
            ระบบหมุนดูโมเดล 3 มิติและคำนวณราคาอัตโนมัติกำลังพัฒนา (ช่วงที่ 2){" "}
            <Link href={quoteHref} className="text-primary underline">
              ดูรายละเอียด
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
