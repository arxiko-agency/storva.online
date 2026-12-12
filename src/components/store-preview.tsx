import { Laptop, Lock, Menu, MessageCircle, Search, ShoppingBag, Smartphone, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Device = "desktop" | "mobile";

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
}: {
  device: Device;
  accent?: string;
  announcement?: string;
  showHero?: boolean;
  showFeatured?: boolean;
  showTestimonials?: boolean;
  showWhatsApp?: boolean;
}) {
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

              <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-surface/95 px-3 py-2 backdrop-blur-sm">
                <div className="flex items-center gap-1.5">
                  <Menu className="size-3.5 text-muted-foreground" />
                  <span className="text-[11px] font-semibold tracking-tight">Field &amp; Hearth</span>
                </div>
                <div className="flex items-center gap-2">
                  <Search className="size-3 text-muted-foreground" />
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[9px] font-medium">
                    <ShoppingBag className="size-2.5" /> 2
                  </span>
                </div>
              </div>

              <div className="space-y-3 p-3">
                <div className="flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-[9px] text-muted-foreground">
                  <Search className="size-2.5" />
                  <span>Search handmade goods…</span>
                </div>

                {showHero ? (
                  <div className={cn("rounded-xl p-3 text-primary-foreground", accent)}>
                    <p className="text-[7.5px] uppercase tracking-widest opacity-75">New arrival</p>
                    <p className="mt-0.5 text-sm font-semibold leading-tight">
                      Slow goods for quiet homes.
                    </p>
                    <span className="mt-2 inline-block rounded-md bg-surface px-2.5 py-1 text-[9px] font-medium text-foreground">
                      Shop now
                    </span>
                  </div>
                ) : null}

                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                  {["All", "Textiles", "Brassware", "Woodwork"].map((c, idx) => (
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
                  <div className="grid grid-cols-2 gap-2">
                    {previewProducts.map((p) => (
                      <div key={p.name} className="min-w-0 rounded-lg border border-border/70 bg-surface p-1.5">
                        <div className={cn("aspect-square rounded-md", p.tone)} />
                        <p className="mt-1.5 truncate text-[9.5px] font-medium">{p.name}</p>
                        <div className="mt-0.5 flex items-center justify-between gap-1">
                          <span className="text-[9.5px] font-semibold">{inr(p.price)}</span>
                          <span className={cn("rounded px-1.5 py-0.5 text-[8px] font-medium text-primary-foreground", accent)}>
                            Add
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {showTestimonials ? (
                  <div className="rounded-lg border border-border p-2.5">
                    <p className="text-[9px] leading-relaxed">
                      “The dohar is even softer than it looks. Delivered to Pune in three days.”
                    </p>
                    <p className="mt-1 text-[8px] text-muted-foreground">— Meera, Pune</p>
                  </div>
                ) : null}

                {!showHero && !showFeatured && !showTestimonials ? (
                  <p className="py-4 text-center text-[10px] text-muted-foreground">All sections are hidden.</p>
                ) : null}

                <footer className="border-t pt-2.5 text-center text-[8px] text-muted-foreground">
                  UPI · COD · GST invoice · © Field &amp; Hearth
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
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-secondary/70 px-3 py-2 backdrop-blur-sm">
              <div className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-rose-400" />
                <span className="size-2.5 rounded-full bg-amber-400" />
                <span className="size-2.5 rounded-full bg-emerald-400" />
              </div>
              <div className="mx-auto flex items-center gap-1.5 rounded-full bg-surface px-3 py-0.5 text-[11px] text-muted-foreground shadow-2xs">
                <Lock className="size-2.5 text-forest" />
                <span>fieldandhearth.storva.shop</span>
              </div>
            </div>
            {announcement ? (
              <p className={cn("truncate px-4 py-1 text-center text-[11px] font-medium text-primary-foreground", accent)}>
                {announcement}
              </p>
            ) : null}
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sm font-semibold tracking-tight">Field &amp; Hearth</span>
                <span className="text-muted-foreground">Shop · Collections · About · Cart (2)</span>
              </div>
              {showHero ? (
                <div className={cn("rounded-xl p-6 text-primary-foreground", accent)}>
                  <p className="text-[10px] uppercase tracking-widest opacity-75">Festive collection</p>
                  <p className="mt-1 text-2xl font-semibold leading-tight">
                    Slow goods for quiet homes.
                  </p>
                  <span className="mt-3 inline-block rounded-md bg-surface px-3 py-1.5 text-xs font-medium text-foreground">
                    Shop now
                  </span>
                </div>
              ) : null}
              {showFeatured ? (
                <div className="grid grid-cols-4 gap-3">
                  {previewProducts.map((p) => (
                    <div key={p.name} className="min-w-0 rounded-lg border border-border/70 p-2">
                      <div className={cn("aspect-square rounded-md", p.tone)} />
                      <p className="mt-2 truncate text-xs font-medium">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{inr(p.price)}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              {showTestimonials ? (
                <div className="rounded-lg border border-border p-3.5 text-xs">
                  “The dohar is even softer than it looks. Delivered to Pune in three days.” — Meera, Pune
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
