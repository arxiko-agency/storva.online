import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Eye, Image as ImageIcon, Lock, Monitor, Palette, Smartphone, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StorefrontView, type SFProduct } from "@/components/storefront-view";
import {
  PRESETS,
  applyPreset,
  canUsePresetForPlan,
  presetTier,
  type TemplateTier,
  type Theme,
} from "@/lib/theme-rules";
import { PHOTO_TEMPLATES, applyPhotoTemplateToTheme, getPhotoTemplateMeta } from "@/lib/template-catalog";

const DEMO_PREVIEW_PRODUCTS: SFProduct[] = [
  { id: "tpl-1", title: "Signature Everyday Essential", description: "Crafted for daily quality.", price: 1299, compare_at_price: 1699, category: "Featured", image_path: null, available: 18 },
  { id: "tpl-2", title: "Artisan Classic Edition", description: "Clean modern silhouette.", price: 899, compare_at_price: 1199, category: "New Arrivals", image_path: null, available: 12 },
  { id: "tpl-3", title: "Minimalist Studio Pick", description: "Best-selling customer favourite.", price: 1499, compare_at_price: null, category: "Best Sellers", image_path: null, available: 24 },
  { id: "tpl-4", title: "Botanical Reserve Pack", description: "Thoughtfully curated essentials.", price: 649, compare_at_price: 799, category: "Essentials", image_path: null, available: 9 },
  { id: "tpl-5", title: "Heritage Craft Bundle", description: "Limited seasonal release.", price: 2199, compare_at_price: 2699, category: "Featured", image_path: null, available: 6 },
  { id: "tpl-6", title: "Modern Travel Companion", description: "Lightweight & durable build.", price: 1799, compare_at_price: null, category: "Best Sellers", image_path: null, available: 15 },
];

function tierBadge(tier: TemplateTier, unlocked: boolean) {
  if (tier === "free") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#E3F5EC] px-2 py-0.5 text-[10px] font-semibold text-[#0D6832]">
        Free
      </span>
    );
  }
  if (tier === "growth") {
    return (
      <span
        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          unlocked ? "bg-[#163832] text-white" : "bg-[#FEF3C7] text-[#92400E]"
        }`}
      >
        {!unlocked && <Lock className="size-2.5" />}
        ₹249+ Plan
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        unlocked ? "bg-[#163832] text-white" : "bg-[#FEF3C7] text-[#92400E]"
      }`}
    >
      {!unlocked && <Lock className="size-2.5" />}
      Paid · ₹249+
    </span>
  );
}

export function TemplateGalleryModal({
  open,
  onOpenChange,
  currentTheme,
  storeName,
  planId,
  products,
  images,
  onApplyPresetKey,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTheme: Theme;
  storeName: string;
  planId: string;
  products: SFProduct[];
  images: Record<string, string>;
  onApplyPresetKey: (presetKey: string) => void;
}) {
  // Prioritize the 20 uploaded photo-based templates first, followed by classic/specialty presets
  const entries = useMemo(() => {
    const all = Object.entries(PRESETS);
    return all.sort(([ka], [kb]) => {
      const aPhoto = Boolean(PHOTO_TEMPLATES[ka]);
      const bPhoto = Boolean(PHOTO_TEMPLATES[kb]);
      if (aPhoto !== bPhoto) return aPhoto ? -1 : 1;
      return 0;
    });
  }, []);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(entries.map(([, p]) => p.category || "General")))],
    [entries],
  );

  const [tierFilter, setTierFilter] = useState<"all" | TemplateTier>("all");
  const [catFilter, setCatFilter] = useState<string>("All");
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile" | "photo">("desktop");
  const [selectedKey, setSelectedKey] = useState<string>(() =>
    PRESETS[currentTheme.preset] ? currentTheme.preset : "minimal_premium",
  );

  const filtered = useMemo(
    () =>
      entries.filter(([k, p]) => {
        const tier = presetTier(k);
        if (tierFilter !== "all" && tier !== tierFilter) return false;
        if (catFilter !== "All" && (p.category || "General") !== catFilter) return false;
        return true;
      }),
    [entries, tierFilter, catFilter],
  );

  const activeKey = PRESETS[selectedKey] ? selectedKey : filtered[0]?.[0] ?? "minimal_premium";
  const activePreset = PRESETS[activeKey] ?? PRESETS["classic"]!;
  const activePhotoMeta = getPhotoTemplateMeta(activeKey);
  const activeTier = presetTier(activeKey);
  const activeUnlocked = canUsePresetForPlan(activeKey, planId);

  const previewTheme = useMemo(
    () => applyPhotoTemplateToTheme(currentTheme, activeKey, applyPreset),
    [currentTheme, activeKey],
  );

  const previewProducts = products.length > 0 ? products : DEMO_PREVIEW_PRODUCTS;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92dvh] w-[96vw] max-w-6xl flex-col gap-0 overflow-hidden rounded-xl border border-[#E3E3E3] bg-white p-0 text-[#1A1A1A] shadow-xl sm:rounded-xl">
        <DialogHeader className="border-b border-[#E3E3E3] bg-white px-5 py-4 pr-12 text-[#1A1A1A]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-[#1A1A1A]">
                <Palette className="size-5 text-[#616161]" />
                Storefront Template Gallery
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-[#616161]">
                Free templates are ready on ₹0; paid templates unlock from ₹249/mo.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-1">
              {(
                [
                  ["all", `All (${entries.length})`],
                  ["free", "Free"],
                  ["growth", "₹249+ Paid"],
                  ["pro", "Signature Paid"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTierFilter(k)}
                  className={`rounded-md px-3 py-1 text-[11px] font-medium transition-colors ${
                    tierFilter === k
                      ? "bg-white text-[#1A1A1A] shadow-2xs"
                      : "text-[#616161] hover:text-[#1A1A1A]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  catFilter === cat
                    ? "border-[#1A1A1A] bg-[#163832] text-white"
                    : "border-[#E3E3E3] bg-white text-[#616161] hover:bg-[#F6F6F7] hover:text-[#1A1A1A]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[23rem_minmax(0,1fr)]">
          {/* Template List with Real Photo Previews */}
          <div className="min-h-0 overflow-y-auto border-b border-[#E3E3E3] bg-[#F6F6F7] p-3 lg:border-b-0 lg:border-r">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              {filtered.map(([k, p]) => {
                const tier = presetTier(k);
                const unlocked = canUsePresetForPlan(k, planId);
                const isSel = activeKey === k;
                const isCur = currentTheme.preset === k;
                const photoMeta = PHOTO_TEMPLATES[k];
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelectedKey(k)}
                    className={`group flex gap-3 rounded-lg border p-2.5 text-left transition-colors ${
                      isSel
                        ? "border-[#1A1A1A] bg-white ring-1 ring-[#1A1A1A]"
                        : "border-[#E3E3E3] bg-white hover:border-[#C9CCCF]"
                    }`}
                  >
                    <div className="h-20 w-16 shrink-0 overflow-hidden rounded-md border border-[#E3E3E3] bg-[#F6F6F7]">
                      {photoMeta ? (
                        <img
                          src={photoMeta.photoUrl}
                          alt={`${p.label} storefront template preview`}
                          loading="lazy"
                          className="size-full object-cover object-top"
                        />
                      ) : (
                        <div className="flex size-full flex-col items-center justify-center gap-1 p-1.5">
                          <div className="grid grid-cols-2 gap-1">
                            {[p.colors.primary, p.colors.secondary, p.colors.background, p.colors.accent].map((c, idx) => (
                              <span
                                key={`${k}-box-${idx}`}
                                className="size-3.5 rounded-sm border border-black/15"
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="truncate text-xs font-semibold text-[#1A1A1A]">{p.label}</p>
                        {tierBadge(tier, unlocked)}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[#616161]">{p.tagline}</p>
                      <div className="mt-1.5 flex items-center gap-1">
                        {[p.colors.primary, p.colors.secondary, p.colors.background, p.colors.accent].map((c, idx) => (
                          <span
                            key={`${k}-${idx}`}
                            className="size-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                        <span className="ml-1 truncate text-[10px] text-[#616161]">
                          {p.category || "General"}
                        </span>
                      </div>
                      {isCur && (
                        <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0D6832]">
                          <Check className="size-3" /> Active on store
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full-Scroll Preview Pane */}
          <div className="flex min-h-0 flex-col bg-[#F6F6F7]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E3E3] bg-white px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[#1A1A1A]">{activePreset.label}</span>
                {tierBadge(activeTier, activeUnlocked)}
                {activePhotoMeta && (
                  <span className="hidden rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-0.5 text-[10px] font-medium text-[#616161] sm:inline">
                    {activePhotoMeta.structureNotes.length} layout blocks
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("desktop")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      previewMode === "desktop" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                    }`}
                  >
                    <Monitor className="size-3.5" /> Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("mobile")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      previewMode === "mobile" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                    }`}
                  >
                    <Smartphone className="size-3.5" /> Mobile
                  </button>
                  {activePhotoMeta && (
                    <button
                      type="button"
                      onClick={() => setPreviewMode("photo")}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                        previewMode === "photo" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                      }`}
                    >
                      <ImageIcon className="size-3.5" /> Design Photo
                    </button>
                  )}
                </div>

                {activeUnlocked ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onApplyPresetKey(activeKey);
                      onOpenChange(false);
                    }}
                    className="bg-[#163832] font-medium text-white hover:bg-[#235347]"
                  >
                    <Check className="size-3.5" /> Apply Template
                  </Button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onApplyPresetKey(activeKey);
                        onOpenChange(false);
                      }}
                      className="border-[#E3E3E3] bg-white text-xs font-medium text-[#1A1A1A] hover:bg-[#F6F6F7]"
                    >
                      <Eye className="size-3.5" /> Preview in Editor
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      asChild
                      className="bg-[#163832] font-medium text-white hover:bg-[#235347]"
                    >
                      <Link to="/billing">
                        <Sparkles className="size-3.5" />
                        {activeTier === "growth" ? "Unlock ₹249 Plan" : "Unlock ₹249+ Plan"}
                      </Link>
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {activePhotoMeta && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E3E3E3] bg-white px-4 py-2 text-[11px] text-[#616161]">
                <span className="font-semibold text-[#1A1A1A]">Layout Blueprint:</span>
                {activePhotoMeta.structureNotes.map((note) => (
                  <span
                    key={note}
                    className="rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2 py-0.5 text-[10px] text-[#616161]"
                  >
                    {note}
                  </span>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
              {previewMode === "photo" && activePhotoMeta ? (
                <div className="mx-auto max-w-2xl overflow-hidden rounded-lg border border-[#E3E3E3] bg-white shadow-sm">
                  <img
                    src={activePhotoMeta.photoUrl}
                    alt={`${activePreset.label} full-scroll template reference`}
                    className="h-auto w-full object-contain"
                  />
                </div>
              ) : (
                <div
                  className={`mx-auto overflow-hidden border border-[#E3E3E3] bg-white shadow-sm transition-all ${
                    previewMode === "mobile"
                      ? "w-[390px] max-w-full rounded-[1.5rem] border-[5px] border-[#1A1A1A]"
                      : "w-full rounded-lg"
                  }`}
                >
                  <StorefrontView
                    storeName={storeName || "Your Store"}
                    theme={previewTheme}
                    products={previewProducts}
                    images={images}
                    mode="preview"
                    cart={{}}
                    cartCount={0}
                    cartTotal={0}
                    onOpenCart={() => {}}
                    onSetQty={() => {}}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
