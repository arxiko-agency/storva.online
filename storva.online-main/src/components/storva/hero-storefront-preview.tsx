/*
 * Upper-hero animated storefront preview:
 * Demonstrates a real customer smoothly scrolling vertically through a live
 * STORVA-powered online store inside a crisp browser frame.
 */
import { Check, Lock, Search, ShoppingBag, Sparkles, Star, Store, Truck, User } from "lucide-react";

import heroProductCandle from "@/assets/hero-product-candle.webp";
import heroProductLinen from "@/assets/hero-product-linen.webp";
import heroProductVase from "@/assets/hero-product-vase.webp";
import heroStoreBanner from "@/assets/hero-store-banner.webp";
import { cn } from "@/lib/utils";

type PreviewProduct = {
  id: string;
  name: string;
  category: string;
  price: string;
  compareAt?: string;
  badge?: string;
  img: string;
  imgPosition?: string;
};

const STORE_PRODUCTS: PreviewProduct[] = [
  {
    id: "candle",
    name: "Amber Soy Wax Candle",
    category: "Home Fragrance",
    price: "₹650",
    compareAt: "₹820",
    badge: "Bestseller",
    img: heroProductCandle,
  },
  {
    id: "vase",
    name: "Sage Stoneware Vase",
    category: "Ceramics",
    price: "₹1,180",
    badge: "New",
    img: heroProductVase,
  },
  {
    id: "linen",
    name: "Handloom Linen Throw",
    category: "Home Linen",
    price: "₹1,490",
    compareAt: "₹1,750",
    badge: "15% OFF",
    img: heroProductLinen,
  },
  {
    id: "collection",
    name: "Botanical Living Set",
    category: "Curated Bundles",
    price: "₹2,290",
    compareAt: "₹2,650",
    badge: "Bundle",
    img: heroStoreBanner,
    imgPosition: "object-right",
  },
];

const CATEGORIES = ["All", "Candles", "Ceramics", "Linen", "Gifts"];

function StorefrontScrollPage({ storeTitle }: { storeTitle: string }) {
  return (
    <div className="bg-white text-[#051F20]">
      {/* Announcement Strip */}
      <div className="bg-[#163832] px-3 py-1.5 text-center text-[10px] font-medium tracking-wide text-[#DAF1DE] sm:text-[11px]">
        Free delivery above ₹999 · UPI &amp; Cash on Delivery available
      </div>

      {/* Storefront Hero Banner */}
      <div className="relative overflow-hidden bg-[#F4FAF5]">
        <div className="grid items-center gap-3 p-3.5 sm:grid-cols-[1.05fr_0.95fr] sm:gap-4 sm:p-5">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#DAF1DE] px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#163832] sm:text-[10px]">
              <Sparkles className="size-2.5" /> New arrivals
            </span>
            <h3 className="mt-2 font-display text-base font-extrabold leading-[1.12] tracking-tight text-[#051F20] sm:text-xl">
              Crafted pieces for calm everyday living.
            </h3>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#235347] sm:text-[11.5px]">
              Small-batch ceramics, botanical soy candles, and natural textiles from {storeTitle}.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#163832] px-3.5 py-1.5 text-[10.5px] font-semibold text-white shadow-sm">
                Shop collection
              </span>
              <span className="inline-flex items-center rounded-full border border-[#163832]/20 bg-white px-3 py-1.5 text-[10.5px] font-semibold text-[#163832]">
                Track order
              </span>
            </div>
          </div>

          <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-[#163832]/10 bg-[#EAF7ED] shadow-sm sm:aspect-[4/3]">
            <img
              src={heroStoreBanner}
              alt="Curated homeware storefront banner"
              className="h-full w-full object-cover object-right"
              draggable={false}
            />
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="border-y border-[#163832]/10 bg-white px-3.5 py-2.5 sm:px-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat, idx) => (
              <span
                key={cat}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[10px] font-semibold",
                  idx === 0
                    ? "bg-[#051F20] text-white"
                    : "border border-[#163832]/12 bg-[#F7FCF8] text-[#235347]",
                )}
              >
                {cat}
              </span>
            ))}
          </div>
          <span className="hidden text-[10px] font-medium text-[#235347] sm:inline">4 featured items</span>
        </div>
      </div>

      {/* Product Catalog Grid */}
      <div className="px-3.5 py-4 sm:px-5 sm:py-5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold tracking-tight text-[#051F20] sm:text-sm">Featured products</p>
          <span className="text-[10px] font-semibold text-[#235347]">In stock · Ready to ship</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3.5">
          {STORE_PRODUCTS.map((product) => (
            <div
              key={product.id}
              className="overflow-hidden rounded-xl border border-[#163832]/12 bg-white shadow-[0_6px_18px_-12px_rgba(5,31,32,0.18)]"
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-[#EAF7ED]">
                <img
                  src={product.img}
                  alt={product.name}
                  className={cn("h-full w-full object-cover", product.imgPosition)}
                  draggable={false}
                />
                {product.badge && (
                  <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[9px] font-bold text-[#163832] shadow-xs">
                    {product.badge}
                  </span>
                )}
              </div>
              <div className="p-2.5 sm:p-3">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-[#235347]/75">
                  {product.category}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] font-bold text-[#051F20] sm:text-xs">{product.name}</p>
                <div className="mt-1.5 flex items-center justify-between gap-1.5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xs font-extrabold text-[#163832] sm:text-[13px]">{product.price}</span>
                    {product.compareAt && (
                      <span className="text-[9.5px] text-[#235347]/55 line-through">{product.compareAt}</span>
                    )}
                  </div>
                  <span className="rounded-lg bg-[#DAF1DE] px-2 py-1 text-[9.5px] font-bold text-[#163832]">
                    + Add
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Storefront Trust & Checkout Summary Section */}
      <div className="mx-3.5 mb-4 rounded-2xl border border-[#163832]/12 bg-gradient-to-br from-[#F7FCF8] to-[#DAF1DE]/65 p-3.5 sm:mx-5 sm:mb-5 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#163832]">
              <Star className="size-3 fill-[#163832] text-[#163832]" /> 4.9 Rating · Trusted Storefront
            </div>
            <p className="mt-1 text-xs font-bold text-[#051F20] sm:text-[13px]">
              Instant checkout with UPI, Cards &amp; COD
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-medium text-[#235347]">
              <span className="inline-flex items-center gap-1">
                <Check className="size-3 text-[#163832]" strokeWidth={2.5} /> GST invoice
              </span>
              <span className="inline-flex items-center gap-1">
                <Truck className="size-3 text-[#163832]" /> Live tracking
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#163832]/14 bg-white px-3 py-2.5 shadow-xs sm:min-w-[165px]">
            <div className="flex items-center justify-between text-[10px] text-[#235347]">
              <span>Cart (2 items)</span>
              <span className="font-bold text-[#051F20]">₹1,830</span>
            </div>
            <div className="mt-2 rounded-lg bg-[#163832] py-1.5 text-center text-[10.5px] font-semibold text-white">
              Checkout now →
            </div>
          </div>
        </div>
      </div>

      {/* Storefront Footer */}
      <div className="flex items-center justify-between border-t border-[#163832]/10 bg-[#F7FCF8] px-3.5 py-2.5 text-[10px] text-[#235347] sm:px-5">
        <span className="font-semibold text-[#051F20]">{storeTitle}</span>
        <span>Shipping · Returns · Track Order</span>
      </div>
    </div>
  );
}

export function HeroStorefrontPreview({ storePreviewName }: { storePreviewName?: string }) {
  const cleanedName = storePreviewName?.trim();
  const storeTitle = cleanedName || "Verdant Living";
  const previewSlug =
    (cleanedName || "verdant-living")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "verdant-living";

  return (
    <div className="relative mx-auto w-full max-w-[620px] select-none">
      {/* Soft mint-green ambient studio halo */}
      <div
        className="pointer-events-none absolute inset-4 -z-10 rounded-[3rem] bg-[radial-gradient(circle_at_55%_45%,rgba(218,241,222,0.95),rgba(142,182,155,0.24)_56%,transparent_76%)] blur-2xl"
        aria-hidden
      />

      {/* Browser Storefront Window Frame */}
      <div
        role="region"
        aria-label="Live scrolling preview of a customer online store"
        className="group relative overflow-hidden rounded-[1.5rem] border border-[#163832]/16 bg-white shadow-[0_38px_84px_-32px_rgba(5,31,32,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] sm:rounded-[1.85rem]"
      >
        {/* Browser Chrome Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[#163832]/12 bg-[#F4FAF5] px-3.5 py-2.5 sm:px-4">
          <div className="flex items-center gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-[#8EB69B]/60" />
            <span className="size-2.5 rounded-full bg-[#8EB69B]/60" />
            <span className="size-2.5 rounded-full bg-[#8EB69B]/60" />
          </div>

          <div className="flex min-w-0 max-w-[230px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[#163832]/12 bg-white px-3 py-1 text-[10.5px] font-medium text-[#235347] shadow-2xs sm:max-w-[280px] sm:text-[11px]">
            <Lock className="size-2.5 shrink-0 text-[#163832]" />
            <span className="truncate">storva.online/shop/{previewSlug}</span>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#DAF1DE] px-2.5 py-0.5 text-[10px] font-bold text-[#163832]">
            <span className="size-1.5 rounded-full bg-[#235347]" />
            <span className="hidden min-[420px]:inline">Live store</span>
          </span>
        </div>

        {/* Sticky Storefront Header inside the Browser Viewport */}
        <div className="relative z-20 flex items-center justify-between border-b border-[#163832]/10 bg-white/95 px-3.5 py-2.5 backdrop-blur-md sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-[#163832] text-white">
              <Store className="size-3.5" />
            </span>
            <span className="truncate font-display text-xs font-extrabold tracking-tight text-[#051F20] sm:text-[13px]">
              {storeTitle}
            </span>
          </div>

          <div className="hidden items-center gap-3.5 text-[11px] font-medium text-[#235347] sm:flex">
            <span className="font-semibold text-[#051F20]">Shop</span>
            <span>Collections</span>
            <span>About</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-full text-[#235347]" aria-hidden>
              <Search className="size-3.5" />
            </span>
            <span className="hidden size-6 place-items-center rounded-full text-[#235347] sm:grid" aria-hidden>
              <User className="size-3.5" />
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#163832] px-2.5 py-1 text-[10px] font-semibold text-white">
              <ShoppingBag className="size-3" />
              <span>2</span>
            </span>
          </div>
        </div>

        {/* Smooth Continuously Scrolling Website Viewport */}
        <div className="relative h-[330px] overflow-hidden bg-white sm:h-[385px]">
          {/* Subtle top/bottom depth vignette */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-4 bg-gradient-to-b from-black/[0.03] to-transparent"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-8 bg-gradient-to-t from-white/90 to-transparent"
            aria-hidden
          />

          {/* Thin browser scrollbar indicator on the right edge */}
          <div
            className="pointer-events-none absolute bottom-3 right-1.5 top-3 z-20 w-1 rounded-full bg-[#163832]/10"
            aria-hidden
          >
            <div className="animate-store-scrollbar h-12 w-full rounded-full bg-[#163832]/45" />
          </div>

          {/* Seamless 2-copy vertical scroll track (0% -> -50% linear loop = zero jump, zero flicker) */}
          <div className="animate-store-scroll will-change-transform group-hover:[animation-play-state:paused]">
            <StorefrontScrollPage storeTitle={storeTitle} />
            <div aria-hidden="true">
              <StorefrontScrollPage storeTitle={storeTitle} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
            }
