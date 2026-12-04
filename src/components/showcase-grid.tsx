"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ShopLogo, TierBadge } from "./badges";
import { IconPin, IconX } from "./icons";
import { categoryLabel, materialLabel } from "@/lib/constants";
import type { PublicShop } from "@/lib/public-shop";

export type GridItem = {
  showcase_id: string;
  image_url: string;
  image_width: number | null;
  image_height: number | null;
  title: string;
  category: string;
  material_used: string;
  layer_height_mm: string | null;
  shop?: PublicShop;
};

/**
 * Pinterest-style masonry grid (design brief §5.2): 2 columns on mobile, 4–5 on desktop,
 * 12px rounded photos, shop logo + tier + material + province on a bottom strip.
 * Clicking opens a modal with the large photo, specs and the "visit shop" button.
 */
export function ShowcaseGrid({
  items,
  columns = "explore",
  showShop = true,
}: {
  items: GridItem[];
  columns?: "explore" | "profile" | "row";
  showShop?: boolean;
}) {
  const [open, setOpen] = useState<GridItem | null>(null);

  const colClass =
    columns === "profile"
      ? "columns-2 gap-3 lg:columns-3"
      : columns === "row"
        ? "columns-2 gap-3 md:columns-4"
        : "columns-2 gap-3 md:columns-3 lg:columns-4 xl:columns-5";

  return (
    <>
      <ul className={colClass}>
        {items.map((item) => (
          <li key={item.showcase_id} className="mb-3 break-inside-avoid">
            <button
              type="button"
              onClick={() => setOpen(item)}
              className="group block w-full overflow-hidden rounded-[12px] bg-surface text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="relative block">
                {/* eslint-disable-next-line @next/next/no-img-element -- user uploads served from storage/CDN */}
                <img
                  src={item.image_url}
                  alt={item.title}
                  loading="lazy"
                  width={item.image_width ?? undefined}
                  height={item.image_height ?? undefined}
                  className="block h-auto w-full transition-transform duration-300 group-hover:scale-[1.02]"
                />
                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-3 pt-8 pb-2 text-[13px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  {item.title}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5 px-2.5 py-2">
                {showShop && item.shop && <ShopLogo url={item.shop.logo_url} name={item.shop.shop_name} size={22} />}
                {showShop && item.shop && <TierBadge tier={item.shop.quality_tier} short />}
                <span className="rounded-full border border-line bg-white px-2 py-0.5 font-mono text-[11px] text-muted">
                  {materialLabel(item.material_used)}
                </span>
                {showShop && item.shop?.location?.province && (
                  <span className="inline-flex items-center gap-0.5 text-[12px] text-muted">
                    <IconPin className="size-3" />
                    {item.shop.location.province}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <ShowcaseModal item={open} onClose={() => setOpen(null)} showShop={showShop} />}
    </>
  );
}

function ShowcaseModal({ item, onClose, showShop }: { item: GridItem; onClose: () => void; showShop: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(960px,94vw)] max-h-[92vh] overflow-hidden rounded-[12px] p-0 backdrop:bg-ink/60"
      aria-label={item.title}
    >
      <div className="grid max-h-[92vh] md:grid-cols-[1.4fr_1fr]">
        <div className="flex items-center justify-center bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element -- user uploads served from storage/CDN */}
          <img src={item.image_url} alt={item.title} className="max-h-[60vh] w-full object-contain md:max-h-[92vh]" />
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-section">{item.title}</h2>
            <button type="button" onClick={onClose} className="rounded-full p-1 text-muted hover:bg-surface" aria-label="ปิด">
              <IconX />
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[14px]">
            <dt className="text-muted">หมวดหมู่</dt>
            <dd>{categoryLabel(item.category)}</dd>
            <dt className="text-muted">วัสดุ</dt>
            <dd className="font-mono">{materialLabel(item.material_used)}</dd>
            {item.layer_height_mm && (
              <>
                <dt className="text-muted">ความละเอียดชั้น</dt>
                <dd className="font-mono">{Number(item.layer_height_mm).toFixed(2)} มม.</dd>
              </>
            )}
          </dl>
          {showShop && item.shop && (
            <div className="card-surface flex items-center gap-3 p-3">
              <ShopLogo url={item.shop.logo_url} name={item.shop.shop_name} size={44} />
              <div className="min-w-0">
                <p className="truncate font-medium">{item.shop.shop_name}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <TierBadge tier={item.shop.quality_tier} short />
                  {item.shop.location?.province && (
                    <span className="inline-flex items-center gap-0.5 text-[12px] text-muted">
                      <IconPin className="size-3" />
                      {item.shop.location.province}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
          {showShop && item.shop && (
            <Link href={`/shop/${item.shop.shop_code}`} className="btn-primary mt-auto w-full">
              เข้าชมโปรไฟล์ร้าน &amp; ประเมินราคา
            </Link>
          )}
        </div>
      </div>
    </dialog>
  );
}
