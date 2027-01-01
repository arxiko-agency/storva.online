import { useEffect, useRef, useState } from "react";
import { ImageIcon } from "lucide-react";
import { formatMoney } from "@/lib/order-rules";
import { discountPercent, parseAmount, stockStatus } from "@/lib/product-form-rules";
import { cn } from "@/lib/utils";

/** An image that shows a soft skeleton while it loads and a calm fallback if it can't be shown. `className` sizes the box. */
export function ProductImage({ src, alt = "", className, fallbackLabel = "Image unavailable" }: { src: string; alt?: string; className?: string; fallbackLabel?: string }) {
  const [seen, setSeen] = useState<{ src: string; ok: boolean } | null>(null);
  const el = useRef<HTMLImageElement>(null);
  // The result belongs to one address, so a new image starts at "loading" again.
  const status = seen?.src === src ? (seen.ok ? "loaded" : "error") : "loading";
  // A cached image can finish before React attaches onLoad, so look at the element once it exists.
  useEffect(() => {
    const img = el.current;
    if (img?.complete && img.naturalWidth > 0) setSeen({ src, ok: true });
  }, [src]);

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {status === "loading" && <div aria-hidden className="absolute inset-0 animate-pulse bg-muted-foreground/10 motion-reduce:animate-none" />}
      {status === "error" ? (
        <div className="grid size-full place-items-center p-2 text-center">
          <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><ImageIcon className="size-5" aria-hidden />{fallbackLabel}</span>
        </div>
      ) : (
        <img
          ref={el}
          src={src}
          alt={alt}
          onLoad={() => setSeen({ src, ok: true })}
          onError={() => setSeen({ src, ok: false })}
          className={cn("size-full object-cover transition-opacity duration-200 motion-reduce:transition-none", status === "loaded" ? "opacity-100" : "opacity-0")}
        />
      )}
    </div>
  );
}

const STOCK_STYLE = {
  in: "bg-[#E3F5EC] text-[#0D6832]",
  low: "bg-[#FEF3C7] text-[#92400E]",
  out: "bg-[#FEE2E2] text-[#991B1B]",
  unset: "bg-[#F1F2F4] text-[#616161]",
} as const;

type Props = {
  title: string;
  category: string;
  price: string;
  compareAtPrice: string;
  stock: string;
  sku?: string;
  variants?: string[];
  imageUrl: string | null;
  hasImage: boolean;
  /** The store's low-stock alert level; null when it could not be loaded. */
  lowStockThreshold: number | null;
};

/**
 * A live card built only from what is typed in the form. A field that is still empty shows a quiet "not added yet"
 * note instead of made-up text, so nothing in the preview is ever invented.
 */
export function ProductPreview({ title, category, price, compareAtPrice, stock, sku, variants, imageUrl, hasImage, lowStockThreshold }: Props) {
  const name = title.trim();
  const cat = category.trim();
  const priceValue = parseAmount(price);
  const compareValue = parseAmount(compareAtPrice);
  const showCompare = priceValue !== null && compareValue !== null && compareValue > priceValue;
  const off = discountPercent(priceValue, compareValue);
  const status = stockStatus(stock, lowStockThreshold);

  return (
    <div role="group" aria-label="Live product preview" className="overflow-hidden rounded-[10px] border border-[#E3E3E3] bg-white">
      <div className="relative">
        {hasImage && imageUrl
          ? <ProductImage src={imageUrl} className="aspect-[4/3]" />
          : (
            <div className="grid aspect-[4/3] place-items-center bg-[#F6F6F7]">
              <span className="flex flex-col items-center gap-1.5 text-xs text-[#8A8A8A]"><ImageIcon className="size-7" aria-hidden />No image added</span>
            </div>
          )}
        {off > 0 && <span className="absolute left-2.5 top-2.5 rounded-full bg-[#163832] px-2.5 py-0.5 text-[11px] font-semibold text-white">{off}% off</span>}
        {sku?.trim() && <span className="absolute right-2.5 top-2.5 rounded bg-white/90 px-2 py-0.5 font-mono text-[10px] text-[#1A1A1A] border border-[#E3E3E3]">{sku.trim()}</span>}
      </div>
      <div className="grid gap-2 p-3.5">
        <p className="truncate text-xs text-[#616161]">{cat || <span className="italic opacity-75">No category</span>}</p>
        <p className={cn("line-clamp-2 break-words text-sm font-semibold", !name ? "font-normal italic text-[#8A8A8A]" : "text-[#1A1A1A]")}>{name || "Product name not added yet"}</p>
        {variants && variants.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {variants.slice(0, 4).map((v) => (
              <span key={v} className="rounded border border-[#E3E3E3] bg-[#F6F6F7] px-1.5 py-0.5 text-[10.5px] text-[#616161]">{v}</span>
            ))}
            {variants.length > 4 && <span className="text-[10.5px] text-[#8A8A8A]">+{variants.length - 4}</span>}
          </div>
        )}
        <p className="flex items-baseline gap-2">
          {priceValue !== null
            ? <span className="text-[15px] font-semibold tabular-nums text-[#1A1A1A]">{formatMoney(priceValue)}</span>
            : <span className="text-sm italic text-[#8A8A8A]">Selling price not set</span>}
          {showCompare && compareValue !== null && <s className="text-xs tabular-nums text-[#8A8A8A]">{formatMoney(compareValue)}</s>}
        </p>
        <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", STOCK_STYLE[status.kind])}>
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          {status.label}
          {status.detail && <span className="font-normal opacity-80">· {status.detail}</span>}
        </span>
      </div>
    </div>
  );
}
