import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Laptop,
  Lock,
  LockKeyhole,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  Wifi,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { demo, Field, panel, StatusBadge } from "@/components/dash";
import { PhotoStorefrontPreview } from "@/components/photo-storefront-preview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { listProducts } from "@/lib/store.functions";
import { inr } from "@/lib/format";
import {
  clonePhotoTemplate,
  ensureGoogleFontsLoaded,
  PHOTO_TEMPLATE_CATEGORIES,
  PHOTO_TEMPLATES,
  type PhotoFooterColumn,
  type PhotoSectionConfig,
  type PhotoSectionKind,
  type PhotoTemplate,
  type PhotoTemplateTier,
} from "@/lib/photo-templates";
import { cn } from "@/lib/utils";

const FONT_OPTIONS = [
  { label: "Playfair Display", value: "'Playfair Display', Georgia, serif" },
  { label: "Cormorant Garamond", value: "'Cormorant Garamond', Georgia, serif" },
  { label: "Fraunces", value: "'Fraunces', Georgia, serif" },
  { label: "DM Sans", value: "'DM Sans', sans-serif" },
  { label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', sans-serif" },
  { label: "Space Grotesk", value: "'Space Grotesk', sans-serif" },
  { label: "Syne", value: "'Syne', sans-serif" },
  { label: "Outfit", value: "'Outfit', sans-serif" },
  { label: "Work Sans", value: "'Work Sans', sans-serif" },
  { label: "Inter", value: "'Inter', sans-serif" },
];

const ADDABLE_SECTION_TYPES: { kind: PhotoSectionKind; label: string }[] = [
  { kind: "announcement", label: "Announcement bar" },
  { kind: "header", label: "Header navigation" },
  { kind: "hero", label: "Hero banner" },
  { kind: "trust", label: "Trust badges" },
  { kind: "categories", label: "Category row" },
  { kind: "products", label: "Product grid" },
  { kind: "split-banner", label: "Split promo banner" },
  { kind: "editorial", label: "Editorial story" },
  { kind: "testimonials", label: "Testimonials" },
  { kind: "journal", label: "Journal / Lookbook" },
  { kind: "newsletter", label: "Newsletter signup" },
  { kind: "footer", label: "Footer" },
];

function tierLabel(tier: PhotoTemplateTier): string {
  return tier === "free" ? "Free" : tier === "growth" ? "Growth ₹249" : "Pro ₹899";
}

function tierAllowed(plan: "Free" | "Growth" | "Pro", tier: PhotoTemplateTier): boolean {
  if (plan === "Pro") return true;
  if (plan === "Growth") return tier === "free" || tier === "growth";
  return tier === "free";
}

function MiniColorInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border bg-surface px-2.5 py-2">
      <label htmlFor={id} className="text-xs font-medium">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <span className="size-4 rounded-full border" style={{ backgroundColor: value }} />
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <Input
          aria-label={`${label} hex`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-20 font-mono text-[11px]"
        />
      </div>
    </div>
  );
}

export function PhotoTemplatesWorkspace({
  plan,
  device,
  stageRef,
  stageWidth,
  activeTemplate,
  subdomain,
  hasCustomContent = false,
  openGalleryTrigger,
  onSelectTemplate,
  onUpdateTemplate,
  onUpgrade,
}: {
  plan: "Free" | "Growth" | "Pro";
  device: "Desktop" | "Tablet" | "Mobile";
  stageRef: React.RefObject<HTMLElement | null>;
  stageWidth: number;
  activeTemplate: PhotoTemplate | null;
  subdomain: string;
  hasCustomContent?: boolean;
  openGalleryTrigger?: number;
  onSelectTemplate: (tpl: PhotoTemplate, reason: string) => void;
  onUpdateTemplate: (next: PhotoTemplate, reason?: string) => void;
  onUpgrade: (feature: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"gallery" | "editor">(
    activeTemplate ? "editor" : "gallery",
  );
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("All");
  const [tierFilter, setTierFilter] = useState<"All" | PhotoTemplateTier>("All");
  const [sortBy, setSortBy] = useState<"featured" | "newest" | "name" | "tier">("featured");
  const [visibleCount, setVisibleCount] = useState(12);
  const [mobileScrolledIds, setMobileScrolledIds] = useState<Record<string, boolean>>({});

  const [previewModalIdx, setPreviewModalIdx] = useState<number | null>(null);
  const [modalDevice, setModalDevice] = useState<"Desktop" | "Tablet" | "Mobile">("Desktop");

  const [confirmApplyTpl, setConfirmApplyTpl] = useState<PhotoTemplate | null>(null);
  const [applyingShimmer, setApplyingShimmer] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const [editorTab, setEditorTab] = useState<"sections" | "products" | "style" | "hf">("sections");
  const [selectedSectionId, setSelectedSectionId] = useState<string>("s3");
  const [dragSectionIdx, setDragSectionIdx] = useState<number | null>(null);
  const [addSectionKind, setAddSectionKind] = useState<PhotoSectionKind>("split-banner");

  const [newProdName, setNewProdName] = useState("");
  const [newProdPrice, setNewProdPrice] = useState("1499");
  const [catalogPickerProdId, setCatalogPickerProdId] = useState<string | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const { data: catalogProducts = [] } = useQuery({
    queryKey: ["products", "catalog-picker"],
    queryFn: async () =>
      (await listProducts()).map((p) => ({ id: p.id, name: p.title, price: p.price, category: p.category ?? "" })),
  });
  const [newMenuLabel, setNewMenuLabel] = useState("");

  useEffect(() => {
    if (openGalleryTrigger && openGalleryTrigger > 0) {
      setViewMode("gallery");
    }
  }, [openGalleryTrigger]);

  const filtered = PHOTO_TEMPLATES.filter((t) => {
    if (catFilter !== "All" && t.category !== catFilter) return false;
    if (tierFilter !== "All" && t.tier !== tierFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.features.some((f) => f.toLowerCase().includes(q))
      );
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === "name") return a.name.localeCompare(b.name);
    if (sortBy === "newest") return Number(Boolean(b.isNew)) - Number(Boolean(a.isNew));
    if (sortBy === "tier") {
      const ord: Record<PhotoTemplateTier, number> = { free: 0, growth: 1, pro: 2 };
      return ord[a.tier] - ord[b.tier];
    }
    return Number(Boolean(b.isPopular)) - Number(Boolean(a.isPopular));
  });

  const modalTpl = previewModalIdx !== null ? filtered[previewModalIdx] ?? null : null;

  useEffect(() => {
    if (modalTpl) {
      ensureGoogleFontsLoaded([modalTpl.style.headingFont, modalTpl.style.bodyFont]);
    }
  }, [modalTpl]);

  useEffect(() => {
    if (previewModalIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        setPreviewModalIdx((idx) => (idx === null ? null : (idx + 1) % filtered.length));
      } else if (e.key === "ArrowLeft") {
        setPreviewModalIdx((idx) =>
          idx === null ? null : (idx - 1 + filtered.length) % filtered.length,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewModalIdx, filtered.length]);

  const executeApplyTemplate = (tpl: PhotoTemplate) => {
    setPreviewModalIdx(null);
    setConfirmApplyTpl(null);
    const cloned = clonePhotoTemplate(tpl);
    onSelectTemplate(cloned, `Applied template ${tpl.name}`);
    const firstHero = cloned.sections.find((s) => s.kind === "hero") ?? cloned.sections[0];
    if (firstHero) setSelectedSectionId(firstHero.id);
    setViewMode("editor");
    setApplyingShimmer(true);
    setTimeout(() => {
      setApplyingShimmer(false);
    }, 700);
    toast.success(`${tpl.name} applied. Replace the sample photos and add your products.`);
  };

  const requestApplyTemplate = (tpl: PhotoTemplate) => {
    if (!tierAllowed(plan, tpl.tier)) {
      setPreviewModalIdx(null);
      onUpgrade(`${tpl.name} (${tierLabel(tpl.tier)})`);
      return;
    }
    if (hasCustomContent || activeTemplate) {
      setConfirmApplyTpl(tpl);
      return;
    }
    executeApplyTemplate(tpl);
  };

  const usedCategories = Array.from(new Set(PHOTO_TEMPLATES.map((t) => t.category)));
  const orderedCats = PHOTO_TEMPLATE_CATEGORIES.filter((c) => usedCategories.includes(c));
  const displayedGallery = filtered.slice(0, visibleCount);

  return (
    <>
      {viewMode === "gallery" || !activeTemplate ? (
        <div className="space-y-4">
          <section className={`${panel} space-y-3 p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  Photo Templates ({PHOTO_TEMPLATES.length} full storefront designs)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Hover any card (or tap Scroll preview on mobile) to view the full design top-to-bottom.
                </p>
              </div>
              {activeTemplate ? (
                <Button
                  type="button"
                  size="sm"
                  className="bg-forest text-primary-foreground"
                  onClick={() => setViewMode("editor")}
                >
                  Resume editing: {activeTemplate.name}
                </Button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Search photo templates"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by brand, style or category…"
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <Select value={catFilter} onValueChange={setCatFilter}>
                <SelectTrigger aria-label="Filter by category" className="h-8 w-44 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All categories ({PHOTO_TEMPLATES.length})</SelectItem>
                  {orderedCats.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={sortBy}
                onValueChange={(v) => setSortBy(v as "featured" | "newest" | "name" | "tier")}
              >
                <SelectTrigger aria-label="Sort templates" className="h-8 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="featured">Sort: Featured</SelectItem>
                  <SelectItem value="newest">Sort: Newest</SelectItem>
                  <SelectItem value="name">Sort: Name A–Z</SelectItem>
                  <SelectItem value="tier">Sort: Free first</SelectItem>
                </SelectContent>
              </Select>

              <div
                role="group"
                aria-label="Filter by plan tier"
                className="inline-flex rounded-lg bg-secondary p-0.5 text-xs"
              >
                {(
                  [
                    ["All", "All tiers"],
                    ["free", "Free"],
                    ["growth", "Growth ₹249"],
                    ["pro", "Pro ₹899"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTierFilter(val)}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium",
                      tierFilter === val ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground",
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {(query || catFilter !== "All" || tierFilter !== "All") ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setQuery("");
                    setCatFilter("All");
                    setTierFilter("All");
                  }}
                >
                  Reset filters
                </Button>
              ) : null}
            </div>
          </section>

          {filtered.length === 0 ? (
            <section className={`${panel} p-10 text-center`}>
              <p className="text-sm font-medium">No photo templates match your filter</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setQuery("");
                  setCatFilter("All");
                  setTierFilter("All");
                }}
              >
                Reset filters
              </Button>
            </section>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {displayedGallery.map((tpl, idx) => {
                  const allowed = tierAllowed(plan, tpl.tier);
                  const isCurrent = activeTemplate?.id === tpl.id;
                  const scrolled = Boolean(mobileScrolledIds[tpl.id]);
                  return (
                    <article
                      key={tpl.id}
                      className={cn(
                        "group flex flex-col overflow-hidden rounded-xl border bg-surface transition-shadow hover:shadow-md",
                        isCurrent && "ring-2 ring-forest",
                      )}
                    >
                      <div className="relative h-64 w-full overflow-hidden border-b bg-secondary/40">
                        <img
                          src={tpl.thumbnail}
                          alt={`${tpl.name} full storefront preview`}
                          loading="lazy"
                          decoding="async"
                          style={scrolled ? { objectPosition: "50% 100%" } : undefined}
                          className="size-full sv-template-thumb"
                        />
                        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-xs",
                              tpl.tier === "free"
                                ? "bg-forest-soft text-forest"
                                : tpl.tier === "growth"
                                  ? "border bg-surface text-foreground"
                                  : "bg-forest text-primary-foreground",
                            )}
                          >
                            {!allowed ? <LockKeyhole className="size-2.5" /> : null}
                            {tierLabel(tpl.tier)}
                          </span>
                          <div className="flex gap-1">
                            {tpl.isNew ? (
                              <span className="rounded-full bg-surface/95 px-2 py-0.5 text-[10px] font-medium text-forest shadow-xs">
                                New
                              </span>
                            ) : null}
                            {tpl.isPopular ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 shadow-xs">
                                Popular
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setMobileScrolledIds((prev) => ({ ...prev, [tpl.id]: !scrolled }))
                          }
                          className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-medium text-white backdrop-blur-xs hover:bg-black"
                        >
                          {scrolled ? "Top ↑" : "Scroll preview ↓"}
                        </button>
                      </div>

                      <div className="flex flex-1 flex-col justify-between space-y-3 p-3.5">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-semibold">{tpl.name}</h3>
                              <p className="text-[11px] text-muted-foreground">
                                {tpl.category} · {tpl.sections.length} sections
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1 pt-0.5" title="Sampled palette">
                              {[
                                tpl.style.background,
                                tpl.style.accentSoft,
                                tpl.style.accent,
                                tpl.style.text,
                              ].map((hex, swIdx) => (
                                <span
                                  key={`${tpl.id}-sw-${swIdx}`}
                                  className="size-2.5 rounded-full border border-black/15"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                          </div>
                          <p className="line-clamp-2 text-[11px] text-muted-foreground">
                            {tpl.features.join(" · ")}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 flex-1 text-xs"
                            onClick={() => setPreviewModalIdx(idx)}
                          >
                            Preview
                          </Button>
                          {allowed ? (
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 flex-1 bg-forest text-xs text-primary-foreground"
                              onClick={() => requestApplyTemplate(tpl)}
                            >
                              {isCurrent ? (
                                <>
                                  <Check className="size-3.5" /> Active
                                </>
                              ) : (
                                "Use template"
                              )}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-8 flex-1 text-xs"
                              onClick={() => onUpgrade(`${tpl.name} (${tierLabel(tpl.tier)})`)}
                            >
                              <Lock className="size-3" /> Upgrade
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {visibleCount < filtered.length ? (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setVisibleCount((n) => n + 12)}
                  >
                    Load more templates ({displayedGallery.length} / {filtered.length})
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setVisibleCount(filtered.length)}
                  >
                    Show all {filtered.length}
                  </Button>
                </div>
              ) : (
                <p className="pt-1 text-center text-xs text-muted-foreground">
                  Showing all {filtered.length} templates
                </p>
              )}
            </>
          )}
        </div>
      ) : (() => {
        const tpl = activeTemplate;
        const currentSec = tpl.sections.find((s) => s.id === selectedSectionId) ?? tpl.sections[0];
        const headerSec = tpl.sections.find((s) => s.kind === "header");

        const updateSections = (
          fn: (list: PhotoSectionConfig[]) => PhotoSectionConfig[],
          reason?: string,
        ) => {
          onUpdateTemplate({ ...tpl, sections: fn(tpl.sections) }, reason);
        };

        const moveSection = (fromIdx: number, toIdx: number) => {
          if (fromIdx < 0 || toIdx < 0 || toIdx >= tpl.sections.length || fromIdx === toIdx) return;
          const copy = [...tpl.sections];
          const [picked] = copy.splice(fromIdx, 1);
          if (!picked) return;
          copy.splice(toIdx, 0, picked);
          onUpdateTemplate({ ...tpl, sections: copy }, `Reordered ${picked.title}`);
        };

        const duplicateSection = (sec: PhotoSectionConfig) => {
          const cloneSec: PhotoSectionConfig = {
            ...sec,
            id: `sec-${Date.now()}`,
            title: `${sec.title} (Copy)`,
            ...(sec.items ? { items: sec.items.map((x) => ({ ...x })) } : {}),
          };
          const idx = tpl.sections.findIndex((x) => x.id === sec.id);
          const next = [...tpl.sections];
          next.splice(idx + 1, 0, cloneSec);
          onUpdateTemplate({ ...tpl, sections: next }, `Duplicated ${sec.title}`);
          setSelectedSectionId(cloneSec.id);
          demo(`Duplicated "${sec.title}"`);
        };

        const addSectionByKind = (kind: PhotoSectionKind) => {
          const entry = ADDABLE_SECTION_TYPES.find((x) => x.kind === kind);
          const title = entry?.label ?? "New Section";
          const defaults: Record<PhotoSectionKind, Partial<PhotoSectionConfig>> = {
            announcement: { title: "Free shipping across India on orders above ₹999" },
            header: { items: [{ label: "Shop" }, { label: "Collections" }, { label: "About" }] },
            hero: {
              title: "Crafted for Quiet Everyday Living",
              subtitle: "Thoughtful pieces curated with natural textures.",
              ctaLabel: "Shop Now",
              layout: "split",
              imageSlot: "hero",
            },
            trust: {
              items: [
                { label: "Fast Delivery", sub: "Pan-India shipping" },
                { label: "UPI & COD", sub: "Zero gateway fee" },
                { label: "Easy Returns", sub: "14-day return window" },
              ],
            },
            categories: {
              title: "Shop By Category",
              layout: "square",
              items: [{ label: "Bestsellers", imageSlot: tpl.sampleProducts[0]?.imageSlot ?? "hero" }],
            },
            products: { title: "Featured Collection", layout: "grid-4", ctaLabel: "View all" },
            "split-banner": {
              title: "Seasonal Capsule Drop",
              subtitle: "Limited batch pieces freshly restocked.",
              ctaLabel: "Explore Drop",
              imageSlot: "hero",
            },
            editorial: {
              title: "Our Story & Craft",
              subtitle: "Small-batch designs made with care.",
              imageSlot: "hero",
            },
            testimonials: {
              title: "Loved By Customers",
              items: [{ label: "Ananya R.", sub: "Lovely quality and quick dispatch!" }],
            },
            journal: {
              title: "From the Journal",
              items: [{ label: "Care & Styling Guide", sub: "EDITORIAL", imageSlot: "hero" }],
            },
            newsletter: {
              title: "Join Our List",
              subtitle: "Early access to drops & private offers.",
              ctaLabel: "Subscribe",
            },
            footer: { title: tpl.name, subtitle: "Quality craft delivered across India." },
          };
          const patch = defaults[kind] ?? {};
          const nextSec: PhotoSectionConfig = {
            id: `sec-${Date.now()}`,
            kind,
            title: patch.title ?? title,
            ...(patch.subtitle ? { subtitle: patch.subtitle } : {}),
            ...(patch.ctaLabel ? { ctaLabel: patch.ctaLabel } : {}),
            ...(patch.layout ? { layout: patch.layout } : {}),
            ...(patch.imageSlot ? { imageSlot: patch.imageSlot } : {}),
            ...(patch.items ? { items: patch.items } : {}),
            visible: true,
          };
          onUpdateTemplate({ ...tpl, sections: [...tpl.sections, nextSec] }, `Added ${nextSec.title}`);
          setSelectedSectionId(nextSec.id);
          demo(`Added ${title}`);
        };

        const clearAllSamplePhotos = () => {
          const clearedMedia: Record<string, { cleared: boolean }> = {};
          for (const slot of Object.keys(tpl.imageCrops)) {
            clearedMedia[slot] = { cleared: true };
          }
          onUpdateTemplate(
            {
              ...tpl,
              customMedia: clearedMedia,
              sampleProducts: tpl.sampleProducts.map((p) => {
                const next = { ...p, hiddenSample: true };
                delete next.customImage;
                return next;
              }),
            },
            "Cleared sample pictures",
          );
          demo("Sample pictures cleared");
        };

        const restoreSamplePhotos = () => {
          onUpdateTemplate(
            {
              ...tpl,
              customMedia: {},
              sampleProducts: tpl.sampleProducts.map((p) => {
                const next = { ...p, hiddenSample: false };
                delete next.customImage;
                return next;
              }),
            },
            "Restored sample pictures",
          );
          demo("Sample pictures restored");
        };

        const handleProductPhotoUpload = (productId: string, file: File | undefined) => {
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            onUpdateTemplate(
              {
                ...tpl,
                sampleProducts: tpl.sampleProducts.map((p) =>
                  p.id === productId
                    ? { ...p, customImage: String(reader.result), hiddenSample: false }
                    : p,
                ),
              },
              "Uploaded product photo",
            );
            toast.success("Saved (demo)");
          };
          reader.readAsDataURL(file);
        };

        const handleSectionPhotoUpload = (slot: string, file: File | undefined) => {
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            onUpdateTemplate(
              {
                ...tpl,
                customMedia: {
                  ...(tpl.customMedia ?? {}),
                  [slot]: {
                    ...(tpl.customMedia?.[slot] ?? {}),
                    url: String(reader.result),
                    cleared: false,
                  },
                },
              },
              `Updated ${slot} photo`,
            );
            toast.success("Saved (demo)");
          };
          reader.readAsDataURL(file);
        };

        const handleLogoUpload = (file: File | undefined) => {
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            onUpdateTemplate({ ...tpl, headerLogoUrl: String(reader.result) }, "Uploaded store logo");
            toast.success("Saved (demo)");
          };
          reader.readAsDataURL(file);
        };

        const isMobile = device === "Mobile";
        const isTablet = device === "Tablet";
        const desktopBaseW = 960;
        const desktopBaseH = 600;
        const tabletBaseW = 620;
        const tabletBaseH = 740;
        const availableW = Math.max(240, stageWidth - 32);
        const scale = isMobile
          ? 1
          : isTablet
            ? Math.min(1, availableW / tabletBaseW)
            : Math.min(1, availableW / desktopBaseW);
        const outerW = isMobile
          ? 268
          : Math.round((isTablet ? tabletBaseW : desktopBaseW) * scale);
        const outerH = isMobile
          ? 546
          : Math.round((isTablet ? tabletBaseH : desktopBaseH) * scale);

        const footerCols: PhotoFooterColumn[] = tpl.footerColumns ?? [
          { title: "Shop", links: ["All Products", "New Arrivals", "Best Sellers"] },
          { title: "Support", links: ["Shipping Policy", "Returns", "Track Order"] },
        ];

        return (
          <div className="space-y-4">
            <div className={`${panel} flex flex-wrap items-center justify-between gap-2 p-3`}>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setViewMode("gallery")}
                >
                  <ArrowLeft className="size-3.5" /> Switch template
                </Button>
                <span className="text-sm font-semibold">{tpl.name}</span>
                <StatusBadge tone="good">{tpl.category}</StatusBadge>
                <StatusBadge tone="neutral">{tierLabel(tpl.tier)}</StatusBadge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={clearAllSamplePhotos}
                >
                  <Eraser className="size-3.5" /> Clear sample pictures
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs text-danger hover:text-danger"
                  onClick={() => setResetConfirmOpen(true)}
                >
                  <RotateCcw className="size-3.5" /> Reset to template
                </Button>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
              <aside className={`${panel} h-fit p-4`}>
                <Tabs
                  value={editorTab}
                  onValueChange={(v) =>
                    setEditorTab(v as "sections" | "products" | "style" | "hf")
                  }
                >
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="sections" className="text-[11px]">Sections</TabsTrigger>
                    <TabsTrigger value="products" className="text-[11px]">Products</TabsTrigger>
                    <TabsTrigger value="style" className="text-[11px]">Style</TabsTrigger>
                    <TabsTrigger value="hf" className="text-[11px]">Header</TabsTrigger>
                  </TabsList>

                  <TabsContent value="sections" className="mt-3 space-y-3">
                    <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                      {tpl.sections.map((s, idx) => (
                        <div
                          key={s.id}
                          draggable
                          onDragStart={() => setDragSectionIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragSectionIdx !== null) moveSection(dragSectionIdx, idx);
                            setDragSectionIdx(null);
                          }}
                          className={cn(
                            "flex items-center justify-between gap-1 rounded-lg border px-2 py-2 text-xs",
                            selectedSectionId === s.id
                              ? "border-forest bg-forest-soft/50"
                              : "bg-surface",
                          )}
                        >
                          <GripVertical className="size-3.5 shrink-0 cursor-grab text-muted-foreground" />
                          <button
                            type="button"
                            onClick={() => setSelectedSectionId(s.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate font-medium">{s.title}</p>
                            <p className="text-[10px] uppercase text-muted-foreground">{s.kind}</p>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-6"
                              aria-label={s.visible ? `Hide ${s.title}` : `Show ${s.title}`}
                              onClick={() =>
                                updateSections(
                                  (list) =>
                                    list.map((x) =>
                                      x.id === s.id ? { ...x, visible: !x.visible } : x,
                                    ),
                                  `Toggled ${s.title}`,
                                )
                              }
                            >
                              {s.visible ? (
                                <Eye className="size-3 text-forest" />
                              ) : (
                                <EyeOff className="size-3 text-muted-foreground" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-6"
                              aria-label={`Duplicate ${s.title}`}
                              onClick={() => duplicateSection(s)}
                            >
                              <Copy className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-6 text-danger hover:text-danger"
                              aria-label={`Delete ${s.title}`}
                              onClick={() =>
                                updateSections(
                                  (list) => list.filter((x) => x.id !== s.id),
                                  `Deleted ${s.title}`,
                                )
                              }
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 border-t pt-2.5">
                      <Select
                        value={addSectionKind}
                        onValueChange={(v) => setAddSectionKind(v as PhotoSectionKind)}
                      >
                        <SelectTrigger aria-label="Choose section type to add" className="h-8 flex-1 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ADDABLE_SECTION_TYPES.map((st) => (
                            <SelectItem key={st.kind} value={st.kind}>
                              {st.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 bg-forest text-xs text-primary-foreground"
                        onClick={() => addSectionByKind(addSectionKind)}
                      >
                        <Plus className="size-3.5" /> Add section
                      </Button>
                    </div>

                    {currentSec ? (
                      <div className="space-y-2.5 border-t pt-3">
                        <p className="text-xs font-semibold text-forest">
                          Edit section: {currentSec.kind}
                        </p>
                        <Field id="pt-sec-title" label="Heading / Title">
                          <Input
                            id="pt-sec-title"
                            value={currentSec.title}
                            onChange={(e) =>
                              updateSections((list) =>
                                list.map((x) =>
                                  x.id === currentSec.id ? { ...x, title: e.target.value } : x,
                                ),
                              )
                            }
                            className="h-8 text-xs"
                          />
                        </Field>
                        <Field id="pt-sec-sub" label="Subtitle">
                          <Textarea
                            id="pt-sec-sub"
                            rows={2}
                            value={currentSec.subtitle ?? ""}
                            onChange={(e) =>
                              updateSections((list) =>
                                list.map((x) =>
                                  x.id === currentSec.id ? { ...x, subtitle: e.target.value } : x,
                                ),
                              )
                            }
                            className="text-xs"
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-2">
                          <Field id="pt-sec-badge" label="Badge">
                            <Input
                              id="pt-sec-badge"
                              value={currentSec.badge ?? ""}
                              onChange={(e) =>
                                updateSections((list) =>
                                  list.map((x) =>
                                    x.id === currentSec.id ? { ...x, badge: e.target.value } : x,
                                  ),
                                )
                              }
                              className="h-8 text-xs"
                            />
                          </Field>
                          <Field id="pt-sec-cta" label="Button text">
                            <Input
                              id="pt-sec-cta"
                              value={currentSec.ctaLabel ?? ""}
                              onChange={(e) =>
                                updateSections((list) =>
                                  list.map((x) =>
                                    x.id === currentSec.id
                                      ? { ...x, ctaLabel: e.target.value }
                                      : x,
                                  ),
                                )
                              }
                              className="h-8 text-xs"
                            />
                          </Field>
                        </div>
                      </div>
                    ) : null}
                  </TabsContent>

                  <TabsContent value="products" className="mt-3 space-y-3">
                    <div className="rounded-lg border border-forest/20 bg-forest-soft p-2.5 text-xs">
                      <p className="font-medium text-forest">
                        Replace all sample products with your catalog
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 bg-surface text-[11px]"
                          onClick={clearAllSamplePhotos}
                        >
                          <Eraser className="size-3" /> Clear sample photos
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          onClick={restoreSamplePhotos}
                        >
                          Restore samples
                        </Button>
                      </div>
                    </div>

                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {tpl.sampleProducts.map((p) => (
                        <div key={p.id} className="space-y-2 rounded-lg border p-2.5 text-xs">
                          <div className="flex items-center gap-2">
                            <Input
                              aria-label={`Name for ${p.name}`}
                              value={p.name}
                              onChange={(e) =>
                                onUpdateTemplate({
                                  ...tpl,
                                  sampleProducts: tpl.sampleProducts.map((x) =>
                                    x.id === p.id ? { ...x, name: e.target.value } : x,
                                  ),
                                })
                              }
                              className="h-7 flex-1 text-xs"
                            />
                            <Input
                              aria-label={`Price for ${p.name}`}
                              type="number"
                              min="0"
                              value={p.price}
                              onChange={(e) =>
                                onUpdateTemplate({
                                  ...tpl,
                                  sampleProducts: tpl.sampleProducts.map((x) =>
                                    x.id === p.id
                                      ? { ...x, price: Math.max(0, Number(e.target.value) || 0) }
                                      : x,
                                  ),
                                })
                              }
                              className="h-7 w-20 text-xs"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-forest hover:underline">
                                <ImagePlus className="size-3" />
                                Replace photo
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="sr-only"
                                  onChange={(e) =>
                                    handleProductPhotoUpload(p.id, e.target.files?.[0])
                                  }
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => setCatalogPickerProdId(p.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline"
                              >
                                <ArrowLeftRight className="size-3" /> Replace with my product
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTemplate(
                                  {
                                    ...tpl,
                                    sampleProducts: tpl.sampleProducts.filter((x) => x.id !== p.id),
                                  },
                                  `Removed sample product ${p.name}`,
                                )
                              }
                              className="text-[11px] text-danger hover:underline"
                            >
                              Remove sample
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newProdName.trim()) return;
                        const nextProd = {
                          id: `custom-${Date.now()}`,
                          name: newProdName.trim(),
                          price: Math.max(1, Number(newProdPrice) || 999),
                          imageSlot: tpl.sampleProducts[0]?.imageSlot ?? "hero",
                          hiddenSample: true,
                        };
                        onUpdateTemplate(
                          { ...tpl, sampleProducts: [...tpl.sampleProducts, nextProd] },
                          `Added product ${nextProd.name}`,
                        );
                        setNewProdName("");
                        toast.success(`Added "${nextProd.name}" (${inr(nextProd.price)})`);
                      }}
                      className="space-y-2 rounded-lg border border-dashed p-3"
                    >
                      <p className="text-xs font-medium">+ Add product</p>
                      <div className="flex gap-1.5">
                        <Input
                          placeholder="Product title…"
                          value={newProdName}
                          onChange={(e) => setNewProdName(e.target.value)}
                          className="h-8 flex-1 text-xs"
                        />
                        <Input
                          type="number"
                          min="1"
                          placeholder="₹"
                          value={newProdPrice}
                          onChange={(e) => setNewProdPrice(e.target.value)}
                          className="h-8 w-20 text-xs"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        className="h-7 w-full bg-forest text-xs text-primary-foreground"
                      >
                        <Plus className="size-3.5" /> Add product to storefront
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="style" className="mt-3 space-y-2.5">
                    <p className="rounded-lg bg-secondary/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      Template style applies only to this Photo Template (separate from Design Studio).
                    </p>
                    <Field id="pt-brand-name" label="Store / Brand Name">
                      <Input
                        id="pt-brand-name"
                        value={tpl.name}
                        onChange={(e) => onUpdateTemplate({ ...tpl, name: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </Field>
                    <MiniColorInput
                      id="pt-col-accent"
                      label="Accent & button"
                      value={tpl.style.accent}
                      onChange={(v) =>
                        onUpdateTemplate({
                          ...tpl,
                          style: { ...tpl.style, accent: v, buttonBg: v },
                        })
                      }
                    />
                    <MiniColorInput
                      id="pt-col-soft"
                      label="Hero / soft tint"
                      value={tpl.style.accentSoft}
                      onChange={(v) =>
                        onUpdateTemplate({
                          ...tpl,
                          style: { ...tpl.style, accentSoft: v },
                        })
                      }
                    />
                    <MiniColorInput
                      id="pt-col-bg"
                      label="Background"
                      value={tpl.style.background}
                      onChange={(v) =>
                        onUpdateTemplate({
                          ...tpl,
                          style: { ...tpl.style, background: v },
                        })
                      }
                    />
                    <MiniColorInput
                      id="pt-col-surf"
                      label="Card surface"
                      value={tpl.style.surface ?? tpl.style.background}
                      onChange={(v) =>
                        onUpdateTemplate({
                          ...tpl,
                          style: { ...tpl.style, surface: v },
                        })
                      }
                    />
                    <MiniColorInput
                      id="pt-col-text"
                      label="Main text"
                      value={tpl.style.text}
                      onChange={(v) =>
                        onUpdateTemplate({
                          ...tpl,
                          style: { ...tpl.style, text: v },
                        })
                      }
                    />

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Field id="pt-hfont" label="Heading font">
                        <Select
                          value={tpl.style.headingFont}
                          onValueChange={(v) =>
                            onUpdateTemplate({ ...tpl, style: { ...tpl.style, headingFont: v } })
                          }
                        >
                          <SelectTrigger id="pt-hfont" className="h-8 text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FONT_OPTIONS.map((f) => (
                              <SelectItem key={f.value} value={f.value}>
                                {f.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field id="pt-bfont" label="Body font">
                        <Select
                          value={tpl.style.bodyFont}
                          onValueChange={(v) =>
                            onUpdateTemplate({ ...tpl, style: { ...tpl.style, bodyFont: v } })
                          }
                        >
                          <SelectTrigger id="pt-bfont" className="h-8 text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FONT_OPTIONS.map((f) => (
                              <SelectItem key={f.value} value={f.value}>
                                {f.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">Corner radius</span>
                        <span className="text-muted-foreground">{tpl.style.radius}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        value={tpl.style.radius}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...tpl,
                            style: { ...tpl.style, radius: Number(e.target.value) },
                          })
                        }
                        className="w-full accent-[var(--forest)]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-medium">Button shape</span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1 text-xs">
                        {(["square", "rounded", "pill"] as const).map((shape) => (
                          <button
                            key={shape}
                            type="button"
                            onClick={() =>
                              onUpdateTemplate({
                                ...tpl,
                                style: { ...tpl.style, buttonShape: shape },
                              })
                            }
                            className={cn(
                              "rounded-md py-1 capitalize",
                              tpl.style.buttonShape === shape
                                ? "bg-surface font-medium text-foreground shadow-xs"
                                : "text-muted-foreground",
                            )}
                          >
                            {shape}
                          </button>
                        ))}
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="hf" className="mt-3 space-y-3 text-xs">
                    <div className="space-y-2 rounded-lg border p-2.5">
                      <p className="font-semibold">Header logo &amp; menu</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary">
                          <ImagePlus className="size-3.5" />
                          Upload logo
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => handleLogoUpload(e.target.files?.[0])}
                          />
                        </label>
                        {tpl.headerLogoUrl ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[11px] text-danger"
                            onClick={() => {
                              const next = clonePhotoTemplate(tpl);
                              delete next.headerLogoUrl;
                              onUpdateTemplate(next, "Removed header logo");
                            }}
                          >
                            Remove logo
                          </Button>
                        ) : null}
                      </div>

                      {headerSec ? (
                        <div className="space-y-1.5 pt-1">
                          {(headerSec.items ?? []).map((item, idx) => (
                            <div
                              key={`nav-${idx}`}
                              className="flex items-center justify-between gap-1 rounded border px-2 py-1"
                            >
                              <span className="truncate">{item.label}</span>
                              <div className="flex items-center gap-0.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-6"
                                  disabled={idx === 0}
                                  onClick={() => {
                                    const copy = [...(headerSec.items ?? [])];
                                    const [m] = copy.splice(idx, 1);
                                    if (!m) return;
                                    copy.splice(idx - 1, 0, m);
                                    updateSections((l) =>
                                      l.map((x) =>
                                        x.id === headerSec.id ? { ...x, items: copy } : x,
                                      ),
                                    );
                                  }}
                                >
                                  <ArrowUp className="size-3" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-6"
                                  disabled={idx === (headerSec.items?.length ?? 1) - 1}
                                  onClick={() => {
                                    const copy = [...(headerSec.items ?? [])];
                                    const [m] = copy.splice(idx, 1);
                                    if (!m) return;
                                    copy.splice(idx + 1, 0, m);
                                    updateSections((l) =>
                                      l.map((x) =>
                                        x.id === headerSec.id ? { ...x, items: copy } : x,
                                      ),
                                    );
                                  }}
                                >
                                  <ArrowDown className="size-3" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-6 text-danger"
                                  onClick={() =>
                                    updateSections((l) =>
                                      l.map((x) =>
                                        x.id === headerSec.id
                                          ? {
                                              ...x,
                                              items: (x.items ?? []).filter((_, i) => i !== idx),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                >
                                  <Trash2 className="size-3" />
                                </Button>
                              </div>
                            </div>
                          ))}
                          <div className="flex gap-1.5 pt-1">
                            <Input
                              placeholder="New menu link…"
                              value={newMenuLabel}
                              onChange={(e) => setNewMenuLabel(e.target.value)}
                              className="h-7 flex-1 text-xs"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => {
                                if (!newMenuLabel.trim()) return;
                                updateSections((l) =>
                                  l.map((x) =>
                                    x.id === headerSec.id
                                      ? {
                                          ...x,
                                          items: [
                                            ...(x.items ?? []),
                                            { label: newMenuLabel.trim() },
                                          ],
                                        }
                                      : x,
                                  ),
                                );
                                setNewMenuLabel("");
                                toast.success("Saved (demo)");
                              }}
                            >
                              Add
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-2 rounded-lg border p-2.5">
                      <p className="font-semibold">Footer columns</p>
                      {footerCols.map((col, idx) => (
                        <div key={`fc-${idx}`} className="space-y-1 rounded bg-secondary/40 p-2">
                          <Input
                            aria-label={`Footer column ${idx + 1} title`}
                            value={col.title}
                            onChange={(e) => {
                              const next = footerCols.map((c, i) =>
                                i === idx ? { ...c, title: e.target.value } : c,
                              );
                              onUpdateTemplate({ ...tpl, footerColumns: next });
                            }}
                            className="h-7 text-xs font-medium"
                          />
                          <Input
                            aria-label={`Footer column ${idx + 1} links`}
                            value={col.links.join(", ")}
                            onChange={(e) => {
                              const next = footerCols.map((c, i) =>
                                i === idx
                                  ? {
                                      ...c,
                                      links: e.target.value
                                        .split(",")
                                        .map((s) => s.trim())
                                        .filter(Boolean),
                                    }
                                  : c,
                              );
                              onUpdateTemplate({ ...tpl, footerColumns: next });
                            }}
                            className="h-7 text-[11px]"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2 rounded-lg border p-2.5">
                      <p className="font-semibold">Social links</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ["instagram", "Instagram"],
                            ["facebook", "Facebook"],
                            ["x", "X / Twitter"],
                            ["youtube", "YouTube"],
                            ["pinterest", "Pinterest"],
                            ["tiktok", "TikTok"],
                          ] as const
                        ).map(([k, lbl]) => (
                          <Input
                            key={k}
                            aria-label={lbl}
                            placeholder={lbl}
                            value={tpl.socialLinks?.[k] ?? ""}
                            onChange={(e) =>
                              onUpdateTemplate({
                                ...tpl,
                                socialLinks: {
                                  ...(tpl.socialLinks ?? {}),
                                  [k]: e.target.value,
                                },
                              })
                            }
                            className="h-7 text-[11px]"
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 rounded-lg border p-2.5">
                      <p className="font-semibold">Contact details</p>
                      <Input
                        aria-label="Footer email"
                        placeholder="Email (e.g. hello@store.in)"
                        value={tpl.contact?.email ?? ""}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...tpl,
                            contact: { ...(tpl.contact ?? {}), email: e.target.value },
                          })
                        }
                        className="h-7 text-[11px]"
                      />
                      <Input
                        aria-label="Footer phone"
                        placeholder="Phone (+91 98450 12345)"
                        value={tpl.contact?.phone ?? ""}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...tpl,
                            contact: { ...(tpl.contact ?? {}), phone: e.target.value },
                          })
                        }
                        className="h-7 text-[11px]"
                      />
                      <Input
                        aria-label="Footer address"
                        placeholder="Address (City, State)"
                        value={tpl.contact?.address ?? ""}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...tpl,
                            contact: { ...(tpl.contact ?? {}), address: e.target.value },
                          })
                        }
                        className="h-7 text-[11px]"
                      />
                    </div>
                  </TabsContent>
                </Tabs>
              </aside>

              <section
                ref={stageRef}
                className={`${panel} flex min-w-0 flex-col items-center justify-start bg-secondary/60 p-4 sm:p-8`}
              >
                <div className="mb-4 flex w-full items-center justify-between text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    {isMobile ? (
                      <Smartphone className="size-3.5 text-forest" />
                    ) : isTablet ? (
                      <Tablet className="size-3.5 text-forest" />
                    ) : (
                      <Laptop className="size-3.5 text-forest" />
                    )}
                    {isMobile
                      ? `iPhone Preview · ${tpl.name}`
                      : isTablet
                        ? `Tablet Preview · ${tpl.name}`
                        : `Desktop Preview · ${tpl.name}`}
                  </span>
                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium">
                    Click any text or photo to edit
                  </span>
                </div>

                {applyingShimmer ? (
                  <div className="w-full max-w-4xl space-y-4 rounded-2xl border bg-surface p-6">
                    <Skeleton className="h-8 w-56" />
                    <Skeleton className="h-56 w-full rounded-xl" />
                    <div className="grid grid-cols-4 gap-3">
                      <Skeleton className="h-32 rounded-xl" />
                      <Skeleton className="h-32 rounded-xl" />
                      <Skeleton className="h-32 rounded-xl" />
                      <Skeleton className="h-32 rounded-xl" />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div style={{ width: outerW, height: outerH }}>
                      <div
                        style={
                          isMobile
                            ? { width: 268, height: 546 }
                            : {
                                width: isTablet ? tabletBaseW : desktopBaseW,
                                height: isTablet ? tabletBaseH : desktopBaseH,
                                transform: `scale(${scale})`,
                                transformOrigin: "top left",
                              }
                        }
                        className={cn(
                          "relative flex flex-col transition-shadow duration-300",
                          isMobile
                            ? "rounded-[44px] bg-[#1b1b1e] p-[8px] shadow-2xl ring-1 ring-white/15"
                            : isTablet
                              ? "rounded-[28px] bg-[#1b1b1e] p-3.5 shadow-xl ring-1 ring-white/15"
                              : "rounded-2xl bg-[#1b1b1e] p-3 shadow-xl ring-1 ring-white/15",
                        )}
                      >
                        {isMobile ? (
                          <>
                            <span aria-hidden className="absolute -left-[3px] top-24 h-6 w-[3px] rounded-l bg-zinc-700" />
                            <span aria-hidden className="absolute -left-[3px] top-32 h-9 w-[3px] rounded-l bg-zinc-700" />
                            <span aria-hidden className="absolute -left-[3px] top-44 h-9 w-[3px] rounded-l bg-zinc-700" />
                            <span aria-hidden className="absolute -right-[3px] top-36 h-12 w-[3px] rounded-r bg-zinc-700" />
                          </>
                        ) : (
                          <div className="mb-2 flex items-center justify-center">
                            <span className="size-1.5 rounded-full bg-zinc-600" />
                          </div>
                        )}

                        <div
                          className={cn(
                            "flex flex-1 flex-col overflow-hidden",
                            isMobile ? "rounded-[36px]" : isTablet ? "rounded-2xl" : "rounded-lg",
                          )}
                          style={{
                            backgroundColor: tpl.style.background,
                            color: tpl.style.text,
                          }}
                        >
                          {isMobile ? (
                            <div className="flex shrink-0 items-center justify-between px-4 pt-2.5 pb-1.5 text-[10px] font-semibold">
                              <span className="w-8">9:41</span>
                              <span className="flex h-[18px] w-[76px] items-center justify-end rounded-full bg-black px-2">
                                <span className="size-2 rounded-full bg-zinc-800 ring-1 ring-zinc-700" />
                              </span>
                              <span className="flex w-8 items-center justify-end gap-1">
                                <Wifi className="size-2.5" />
                                <span className="inline-block h-2 w-3.5 rounded-[2px] border border-current p-[1px]">
                                  <span className="block size-full bg-current" />
                                </span>
                              </span>
                            </div>
                          ) : (
                            <div className="flex shrink-0 items-center gap-2 border-b bg-surface/90 px-4 py-2 text-xs text-muted-foreground">
                              <div className="flex items-center gap-1.5">
                                <span className="size-2.5 rounded-full bg-rose-400" />
                                <span className="size-2.5 rounded-full bg-amber-400" />
                                <span className="size-2.5 rounded-full bg-emerald-400" />
                              </div>
                              <div className="mx-auto flex max-w-xs flex-1 items-center justify-center gap-1.5 rounded-full border bg-background/80 px-3 py-0.5 text-[11px]">
                                <Lock className="size-3 shrink-0 text-forest" />
                                <span className="truncate">
                                  {subdomain || "fieldandhearth"}.storva.shop
                                </span>
                              </div>
                              <span className="text-[10px] uppercase">{tpl.id}</span>
                            </div>
                          )}

                          <div className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto">
                            <PhotoStorefrontPreview
                              template={tpl}
                              isMobile={isMobile}
                              isTablet={isTablet}
                              selectedSectionId={selectedSectionId}
                              onSelectSection={(id) => {
                                setSelectedSectionId(id);
                                setEditorTab("sections");
                              }}
                              onQuickAdd={(name) => demo(`Added "${name}" to cart (preview)`)}
                              onSubscribe={(em) =>
                                demo(em ? `Subscribed ${em} (demo)` : "Subscribed (demo)")
                              }
                              onUpdateBrandName={(name) =>
                                onUpdateTemplate({ ...tpl, name }, `Renamed store to ${name}`)
                              }
                              onUpdateSection={(sectionId, patch) =>
                                updateSections(
                                  (list) =>
                                    list.map((x) => (x.id === sectionId ? { ...x, ...patch } : x)),
                                  "Edited section text inline",
                                )
                              }
                              onUpdateProduct={(productId, patch) =>
                                onUpdateTemplate(
                                  {
                                    ...tpl,
                                    sampleProducts: tpl.sampleProducts.map((p) =>
                                      p.id === productId ? { ...p, ...patch } : p,
                                    ),
                                  },
                                  "Edited product inline",
                                )
                              }
                              onUploadProductPhoto={(productId, file) =>
                                handleProductPhotoUpload(productId, file)
                              }
                              onDeleteProductPhoto={(productId) =>
                                onUpdateTemplate(
                                  {
                                    ...tpl,
                                    sampleProducts: tpl.sampleProducts.map((p) =>
                                      p.id === productId ? { ...p, hiddenSample: true } : p,
                                    ),
                                  },
                                  "Removed sample product photo",
                                )
                              }
                              onSaveProductMeta={(productId, meta) =>
                                onUpdateTemplate({
                                  ...tpl,
                                  sampleProducts: tpl.sampleProducts.map((p) =>
                                    p.id === productId ? { ...p, ...meta } : p,
                                  ),
                                })
                              }
                              onOpenReplaceProductPicker={(productId) =>
                                setCatalogPickerProdId(productId)
                              }
                              onRemoveProductCard={(productId) =>
                                onUpdateTemplate(
                                  {
                                    ...tpl,
                                    sampleProducts: tpl.sampleProducts.filter(
                                      (p) => p.id !== productId,
                                    ),
                                  },
                                  "Removed product card",
                                )
                              }
                              onAddProductClick={() => setEditorTab("products")}
                              onChangeCollection={(col) =>
                                onUpdateTemplate(
                                  { ...tpl, activeCollection: col },
                                  `Selected collection ${col}`,
                                )
                              }
                              onChangeColumns={(secId, cols) =>
                                updateSections(
                                  (list) =>
                                    list.map((x) =>
                                      x.id === secId ? { ...x, layout: `grid-${cols}` } : x,
                                    ),
                                  `Set product columns to ${cols}`,
                                )
                              }
                              onUploadSectionPhoto={(slot, file) =>
                                handleSectionPhotoUpload(slot, file)
                              }
                              onDeleteSectionPhoto={(slot) =>
                                onUpdateTemplate(
                                  {
                                    ...tpl,
                                    customMedia: {
                                      ...(tpl.customMedia ?? {}),
                                      [slot]: { cleared: true },
                                    },
                                  },
                                  `Cleared ${slot} photo`,
                                )
                              }
                              onSaveSectionMediaMeta={(slot, meta) =>
                                onUpdateTemplate({
                                  ...tpl,
                                  customMedia: {
                                    ...(tpl.customMedia ?? {}),
                                    [slot]: {
                                      ...(tpl.customMedia?.[slot] ?? {}),
                                      ...meta,
                                    },
                                  },
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        );
      })()}

      {/* Section 6: Full-screen Preview Modal */}
      <Dialog
        open={previewModalIdx !== null}
        onOpenChange={(v) => {
          if (!v) setPreviewModalIdx(null);
        }}
      >
        <DialogContent className="flex h-[92vh] max-w-[96vw] flex-col overflow-hidden p-0 sm:max-w-[96vw]">
          {modalTpl ? (
            <div className="flex h-full flex-col lg:flex-row">
              <div className="flex min-h-0 flex-1 flex-col bg-secondary/60">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-surface px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="size-8"
                      aria-label="Previous template"
                      onClick={() =>
                        setPreviewModalIdx((idx) =>
                          idx === null ? 0 : (idx - 1 + filtered.length) % filtered.length,
                        )
                      }
                    >
                      <ArrowLeft className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="size-8"
                      aria-label="Next template"
                      onClick={() =>
                        setPreviewModalIdx((idx) =>
                          idx === null ? 0 : (idx + 1) % filtered.length,
                        )
                      }
                    >
                      <ArrowRight className="size-3.5" />
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      {(previewModalIdx ?? 0) + 1} / {filtered.length}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Preview modal device"
                    className="flex items-center gap-1 rounded-lg bg-secondary p-1"
                  >
                    {(
                      [
                        ["Desktop", Laptop],
                        ["Tablet", Tablet],
                        ["Mobile", Smartphone],
                      ] as const
                    ).map(([d, Icon]) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setModalDevice(d)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium",
                          modalDevice === d
                            ? "bg-surface text-foreground shadow-xs"
                            : "text-muted-foreground",
                        )}
                      >
                        <Icon className="size-3.5" /> {d}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-1 justify-center overflow-y-auto p-4 sm:p-6">
                  <div
                    className={cn(
                      "h-fit overflow-hidden border bg-surface shadow-xl transition-all",
                      modalDevice === "Mobile"
                        ? "w-[360px] rounded-[28px] border-4 border-zinc-800"
                        : modalDevice === "Tablet"
                          ? "w-[740px] max-w-full rounded-2xl"
                          : "w-[1040px] max-w-full rounded-xl",
                    )}
                  >
                    <PhotoStorefrontPreview
                      template={modalTpl}
                      isMobile={modalDevice === "Mobile"}
                      isTablet={modalDevice === "Tablet"}
                      interactive={false}
                    />
                  </div>
                </div>
              </div>

              <aside className="flex w-full shrink-0 flex-col justify-between border-t bg-surface p-5 lg:w-80 lg:border-l lg:border-t-0 overflow-y-auto">
                <div className="space-y-4">
                  <DialogHeader className="text-left">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone="good">{modalTpl.category}</StatusBadge>
                      <StatusBadge tone="neutral">{tierLabel(modalTpl.tier)}</StatusBadge>
                    </div>
                    <DialogTitle className="mt-2">{modalTpl.name}</DialogTitle>
                    <DialogDescription>
                      Full structured layout with cropped sample images and editable ₹ pricing.
                    </DialogDescription>
                  </DialogHeader>

                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Included sections ({modalTpl.sections.length})
                    </p>
                    <ul className="space-y-1.5 text-xs">
                      {modalTpl.sections.map((s, idx) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between rounded border px-2.5 py-1.5"
                        >
                          <span className="truncate font-medium">
                            {idx + 1}. {s.title}
                          </span>
                          <span className="ml-2 shrink-0 text-[10px] uppercase text-muted-foreground">
                            {s.kind}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-6 space-y-2 border-t pt-4">
                  <Button
                    type="button"
                    className="w-full bg-forest text-primary-foreground"
                    onClick={() => requestApplyTemplate(modalTpl)}
                  >
                    Use this template
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => setPreviewModalIdx(null)}
                  >
                    Back to gallery
                  </Button>
                </div>
              </aside>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Section 7: Confirm Switch Template Dialog */}
      <Dialog
        open={confirmApplyTpl !== null}
        onOpenChange={(v) => {
          if (!v) setConfirmApplyTpl(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Switch to {confirmApplyTpl?.name}?</DialogTitle>
            <DialogDescription>
              Your products, orders and settings are kept. Your current homepage layout and text
              will be replaced. You can restore your previous design from History.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmApplyTpl(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-forest text-primary-foreground"
              onClick={() => confirmApplyTpl && executeApplyTemplate(confirmApplyTpl)}
            >
              Use this template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Section 8: Confirm Reset to Template Dialog */}
      <Dialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset to original template?</DialogTitle>
            <DialogDescription>
              All inline text edits, uploaded photos and section changes on {activeTemplate?.name} will revert to its starter design.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setResetConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (activeTemplate) {
                  const base = PHOTO_TEMPLATES.find((x) => x.id === activeTemplate.id);
                  if (base) {
                    onSelectTemplate(
                      clonePhotoTemplate(base),
                      `Reset ${base.name} to original template`,
                    );
                    demo(`Reset "${base.name}"`);
                  }
                }
                setResetConfirmOpen(false);
              }}
            >
              Reset template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Section 8: Replace Product With Catalog Picker Dialog */}
      <Dialog
        open={catalogPickerProdId !== null}
        onOpenChange={(v) => {
          if (!v) setCatalogPickerProdId(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Replace with my product</DialogTitle>
            <DialogDescription>
              Pick any product from your store catalog to replace the template sample card.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Search store catalog"
            placeholder="Search products…"
            value={catalogSearch}
            onChange={(e) => setCatalogSearch(e.target.value)}
          />
          <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
            {catalogProducts.filter((cp) =>
              cp.name.toLowerCase().includes(catalogSearch.toLowerCase()),
            ).map((cp) => (
              <li key={cp.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{cp.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {cp.category} · {inr(cp.price)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="bg-forest text-xs text-primary-foreground"
                  onClick={() => {
                    if (activeTemplate && catalogPickerProdId) {
                      onUpdateTemplate(
                        {
                          ...activeTemplate,
                          sampleProducts: activeTemplate.sampleProducts.map((p) =>
                            p.id === catalogPickerProdId
                              ? {
                                  ...p,
                                  name: cp.name,
                                  price: cp.price,
                                  fromCatalogId: cp.id,
                                  hiddenSample: true,
                                }
                              : p,
                          ),
                        },
                        `Replaced sample with catalog product ${cp.name}`,
                      );
                      toast.success(`Replaced with "${cp.name}"`);
                    }
                    setCatalogPickerProdId(null);
                  }}
                >
                  Select
                </Button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
