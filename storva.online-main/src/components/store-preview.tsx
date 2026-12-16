import { Laptop, Lock, Menu, MessageCircle, Search, ShoppingBag, Smartphone, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Device = "desktop" | "mobile";

/** Real storefront content. When omitted, the preview falls back to built-in sample content. */
export type PreviewContent = {
  storeName: string;
  host: string;
  hero: { title: string; subtitle: string; ctaLabel: string } | null;
  products: { id: string; name: string; price: number; imageUrl: string | null }[];
  categories: string[];
  testimonial: { text: string; by: string } | null;
  footerText: string;
};

const previewProducts = [
  { name: "Block-print Dohar", price: 2499, tone: "bg-forest-soft" },
  { name: "Brass Diya Set", price: 899, tone: "bg-secondary" },
  { name: "Mango Wood Tray", price: 1299, tone: "bg-muted" },
  { name: "Sandalwood Candle", price: 549, tone: "bg-accent" },
];

export function DeviceToggle({ device, onChange }: { device: Device; onChange: (d: Device) => void }) {
  return (
    <div role="group" aria-label="Preview device" className="flex items-center gap-1 rounded-lg bg-secondary p-1">
      {(
        [
          ["desktop", "Laptop", Laptop],
          ["mobile", "Mobile", Smartphone],
        ] as const
      ).map(([d, label, Icon]) => (
        <button
          key={d}
          type="button"
          aria-label={`${d} preview`}
          aria-pressed={device === d}
          onClick={() => onChange(d)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all",
            device === d
              ? "bg-surface text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export function StorePreview({
  device,
  accent = "bg-forest",
  announcement = "",
  showHero = true,
  showFeatured = true,
  showTestimonials = false,
  showWhatsApp = true,
  content,
}: {
  device: Device;
  accent?: string;
  announcement?: string;
  showHero?: boolean;
  showFeatured?: boolean;
  showTestimonials?: boolean;
  showWhatsApp?: boolean;
  content?: PreviewContent;
}) {
  const storeName = content?.storeName ?? "Field & Hearth";
  const host = content?.host ?? "fieldandhearth.storva.shop";
  const tiles: { key: string; name: string; price: number; tone: string; imageUrl: string | null }[] = content
    ? content.products.map((p) => ({ key: p.id, name: p.name, price: p.price, tone: "bg-secondary", imageUrl: p.imageUrl }))
    : previewProducts.map((p) => ({ key: p.name, name: p.name, price: p.price, tone: p.tone, imageUrl: null }));
  const cats = content ? ["All", ...content.categories] : ["All", "Textiles", "Brassware", "Woodwork"];
  const heroEyebrow = content ? "" : "New arrival";
  const heroTitle = content?.hero?.title ?? "Slow goods for quiet homes.";
  const heroCta = content?.hero?.ctaLabel ?? "Shop now";
  const heroSub = content?.hero?.subtitle ?? "";
  const showHeroBlock = showHero && (!content || content.hero !== null);
  const quote = content ? content.testimonial : { text: "The dohar is even softer than it looks. Delivered to Pune in three days.", by: "Meera, Pune" };
  const footer = content?.footerText ?? "UPI · COD · GST invoice · © Field & Hearth";
  const tile = (p: (typeof tiles)[number], size: "sm" | "lg") => (
    <div key={p.key} className={cn("min-w-0 rounded-lg border border-border/70 bg-surface", size === "sm" ? "p-1.5" : "p-2")}>
      {p.imageUrl ? (
        <img src={p.imageUrl} alt={p.name} className="aspect-square w-full rounded-md object-cover" />
      ) : (
        <div className={cn("aspect-square rounded-md", p.tone)} />
      )}
      <p className={cn("truncate font-medium", size === "sm" ? "mt-1.5 text-[9.5px]" : "mt-2 text-xs")}>{p.name}</p>
      <p className={cn(size === "sm" ? "text-[9.5px] font-semibold" : "text-xs text-muted-foreground")}>{inr(p.price)}</p>
    </div>
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(360);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setStageWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (device === "mobile") {
    return (
      <div className="flex justify-center rounded-xl bg-secondary/70 p-4">
        <div className="relative h-[504px] w-[244px] shrink-0 rounded-[42px] bg-[#1b1b1e] p-[7px] shadow-2xl ring-1 ring-white/15">
          <span aria-hidden className="absolute -left-[2.5px] top-20 h-5 w-[2.5px] rounded-l bg-zinc-700" />
          <span aria-hidden className="absolute -left-[2.5px] top-28 h-8 w-[2.5px] rounded-l bg-zinc-700" />
          <span aria-hidden className="absolute -left-[2.5px] top-38 h-8 w-[2.5px] rounded-l bg-zinc-700" />
          <span aria-hidden className="absolute -right-[2.5px] top-32 h-11 w-[2.5px] rounded-r bg-zinc-700" />

          <div className="relative flex size-full flex-col overflow-hidden rounded-[35px] bg-surface">
            <div className="flex shrink-0 items-center justify-between px-4 pt-2 pb-1.5 text-[9px] font-semibold text-foreground">
              <span className="w-8">9:41</span>
              <span className="flex h-[17px] w-[68px] items-center justify-end rounded-full bg-black px-1.5">
                <span className="size-2 rounded-full bg-zinc-800 ring-1 ring-zinc-700" />
              </span>
              <span className="flex w-8 items-center justify-end gap-1">
                <Wifi className="size-2.5" />
                <span className="inline-block h-2 w-3.5 rounded-[2px] border border-current p-[1px]">
                  <span className="block size-full bg-current" />
                </span>
              </span>
            </div>

            <div className="no-scrollbar relative flex-1 overflow-x-hidden overflow-y-auto">
              {announcement ? (
                <p className={cn("truncate px-3 py-1 text-center text-[8.5px] font-medium text-primary-foreground", accent)}>
                  {announcement}
                </p>
              ) : null}

              <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-surface px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <Menu className="size-3.5 text-muted-foreground" />
                  <span className="max-w-[110px] truncate text-[11px] font-semibold tracking-tight">{storeName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Search className="size-3 text-muted-foreground" />
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[9px] font-medium">
                    <ShoppingBag className="size-2.5" /> {content ? "" : 2}
                  </span>
                </div>
              </div>

              <div className="space-y-3 p-3">
                <div className="flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-[9px] text-muted-foreground">
                  <Search className="size-2.5" />
                  <span>{content ? "Search products…" : "Search handmade goods…"}</span>
                </div>

                {showHeroBlock ? (
                  <div className={cn("rounded-xl p-3 text-primary-foreground", accent)}>
                    {heroEyebrow ? <p className="text-[7.5px] uppercase tracking-widest opacity-75">{heroEyebrow}</p> : null}
                    <p className="mt-0.5 text-sm font-semibold leading-tight">{heroTitle}</p>
                    {heroSub ? <p className="mt-1 text-[8.5px] opacity-85">{heroSub}</p> : null}
                    {heroCta ? (
                      <span className="mt-2 inline-block rounded-md bg-surface px-2.5 py-1 text-[9px] font-medium text-foreground">
                        {heroCta}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                  {cats.map((c, idx) => (
                    <span
                      key={c}
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-[8.5px] font-medium",
                        idx === 0 ? "bg-forest text-primary-foreground" : "bg-secondary text-muted-foreground",
                      )}
                    >
                      {c}
                    </span>
                  ))}
                </div>

                {showFeatured ? (
                  tiles.length === 0 ? (
                    <p className="py-3 text-center text-[10px] text-muted-foreground">No products yet. Add products to see them here.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">{tiles.map((p) => tile(p, "sm"))}</div>
                  )
                ) : null}

                {showTestimonials && quote ? (
                  <div className="rounded-lg border border-border p-2.5">
                    <p className="text-[9px] leading-relaxed">“{quote.text}”</p>
                    <p className="mt-1 text-[8px] text-muted-foreground">— {quote.by}</p>
                  </div>
                ) : null}

                {!showHeroBlock && !showFeatured && !(showTestimonials && quote) ? (
                  <p className="py-4 text-center text-[10px] text-muted-foreground">All sections are hidden.</p>
                ) : null}

                <footer className="border-t pt-2.5 text-center text-[8px] text-muted-foreground">
                  {footer}
                </footer>
              </div>

              {showWhatsApp ? (
                <span
                  className={cn(
                    "sticky bottom-2 float-right mr-2.5 flex size-6 items-center justify-center rounded-full text-primary-foreground shadow-md",
                    accent,
                  )}
                  aria-hidden
                >
                  <MessageCircle className="size-3" />
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 justify-center bg-surface py-1.5">
              <span className="h-1 w-20 rounded-full bg-zinc-400/60" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const desktopBaseWidth = 760;
  const desktopBaseHeight = 475;
  const scale = Math.min(1, Math.max(0.32, (stageWidth - 24) / desktopBaseWidth));
  const scaledHeight = Math.round(desktopBaseHeight * scale);

  return (
    <div ref={stageRef} className="flex flex-col items-center justify-center rounded-xl bg-secondary/70 p-3">
      <div style={{ width: Math.round(desktopBaseWidth * scale), height: scaledHeight + 12 }}>
        <div
          style={{
            width: desktopBaseWidth,
            height: desktopBaseHeight,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
          className="flex flex-col rounded-2xl bg-[#1b1b1e] p-2.5 shadow-xl ring-1 ring-white/15"
        >
          <div className="mb-1.5 flex items-center justify-center">
            <span className="size-1.5 rounded-full bg-zinc-600" />
          </div>
          <div className="no-scrollbar relative flex-1 overflow-x-hidden overflow-y-auto rounded-lg bg-surface">
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-secondary px-3 py-2">
              <div className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-rose-400" />
                <span className="size-2.5 rounded-full bg-amber-400" />
                <span className="size-2.5 rounded-full bg-emerald-400" />
              </div>
              <div className="mx-auto flex items-center gap-1.5 rounded-full bg-surface px-3 py-0.5 text-[11px] text-muted-foreground shadow-2xs">
                <Lock className="size-2.5 text-forest" />
                <span>{host}</span>
              </div>
            </div>
            {announcement ? (
              <p className={cn("truncate px-4 py-1 text-center text-[11px] font-medium text-primary-foreground", accent)}>
                {announcement}
              </p>
            ) : null}
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sm font-semibold tracking-tight">{storeName}</span>
                <span className="text-muted-foreground">{content ? "Shop · Cart" : "Shop · Collections · About · Cart (2)"}</span>
              </div>
              {showHeroBlock ? (
                <div className={cn("rounded-xl p-6 text-primary-foreground", accent)}>
                  {content ? null : <p className="text-[10px] uppercase tracking-widest opacity-75">Festive collection</p>}
                  <p className="mt-1 text-2xl font-semibold leading-tight">{heroTitle}</p>
                  {heroSub ? <p className="mt-1 text-xs opacity-85">{heroSub}</p> : null}
                  {heroCta ? (
                    <span className="mt-3 inline-block rounded-md bg-surface px-3 py-1.5 text-xs font-medium text-foreground">
                      {heroCta}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {showFeatured ? (
                tiles.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">No products yet. Add products to see them here.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-3">{tiles.map((p) => tile(p, "lg"))}</div>
                )
              ) : null}
              {showTestimonials && quote ? (
                <div className="rounded-lg border border-border p-3.5 text-xs">
                  “{quote.text}” — {quote.by}
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div
          style={{ width: Math.round(desktopBaseWidth * scale * 0.94) }}
          className="mx-auto h-2.5 rounded-b-xl bg-gradient-to-b from-zinc-300 to-zinc-400 shadow-sm"
        />
      </div>
    </div>
  );
}
