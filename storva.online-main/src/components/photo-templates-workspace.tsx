import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Crown,
  Eraser,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Laptop,
  Lock,
  LockKeyhole,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Star,
  Tablet,
  Trash2,
  Wifi,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { Field, panel, StatusBadge } from "@/components/dash";
import { FontPicker } from "@/components/font-picker";
import { HelpTip } from "@/components/help-tip";
import { PhotoStorefrontPreview } from "@/components/photo-storefront-preview";
import {
  FontSizeControls,
  StyleColorControls,
  type StyleFocusTarget,
} from "@/components/style-size-colors";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { tEditor, useEditorLocale } from "@/lib/i18n";
import { isProductSample } from "@/lib/photo-templates-types";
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
import { clampZoom, contentWidth, heightFit, phoneFrameFit, useViewportHeight, ZoomControls } from "@/components/canvas-zoom";
import { cn } from "@/lib/utils";

const ADDABLE_SECTION_TYPES: { kind: PhotoSectionKind; label: string }[] = [
  { kind: "announcement", label: "Announcement bar" },
  { kind: "header", label: "Header navigation" },
  { kind: "hero", label: "Hero banner" },
  { kind: "trust", label: "Trust badges" },
  { kind: "categories", label: "Category row" },
  { kind: "products", label: "Product grid" },
  { kind: "split-banner", label: "Split promo banner" },
  { kind: "editorial", label: "Editorial story" },
  { kind: "text", label: "Text block" },
  { kind: "gallery", label: "Photo gallery" },
  { kind: "contact", label: "Contact info" },
  { kind: "testimonials", label: "Testimonials" },
  { kind: "journal", label: "Journal / Lookbook" },
  { kind: "newsletter", label: "Newsletter signup" },
  { kind: "footer", label: "Footer" },
];

function tierLabel(tier: PhotoTemplateTier): string {
  return tier === "free" ? "Free" : tier === "pro" ? "Pro" : "Premium";
}

function tierAllowed(plan: "Free" | "Growth" | "Pro", tier: PhotoTemplateTier): boolean {
  if (plan === "Pro") return true;
  if (plan === "Growth") return true;
  return tier === "free";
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
  const [zoom, setZoom] = useState(1);
  const viewportH = useViewportHeight();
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
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [locale, setLocale] = useEditorLocale();
  const [focusedStyleTarget, setFocusedStyleTarget] = useState<StyleFocusTarget>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debouncedActiveTemplate = useDebouncedValue(activeTemplate, 160);

  const highlightStyleTarget = (target: StyleFocusTarget) => {
    setFocusedStyleTarget(target);
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    if (target) {
      focusTimerRef.current = setTimeout(() => setFocusedStyleTarget(null), 2000);
    }
  };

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
          <section className={`${panel} space-y-3 p-3 sm:p-4`}>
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
                  className="bg-forest text-primary-foreground hover:bg-forest/90"
                  onClick={() => setViewMode("editor")}
                >
                  Resume editing: {activeTemplate.name}
                </Button>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <div className="relative col-span-2 sm:min-w-[200px] sm:max-w-xs sm:flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Search photo templates"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by brand, style or category…"
                  className="h-8 pl-8 text-xs max-sm:h-11"
                />
              </div>

              <Select value={catFilter} onValueChange={setCatFilter}>
                <SelectTrigger aria-label="Filter by category" className="h-8 w-full text-xs max-sm:h-11 sm:w-44">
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
                <SelectTrigger aria-label="Sort templates" className="h-8 w-full text-xs max-sm:h-11 sm:w-36">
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
                className="no-scrollbar col-span-2 flex h-8 max-w-full items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-lg bg-secondary p-0.5 text-xs max-sm:h-11 sm:inline-flex"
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
                      "inline-flex h-7 shrink-0 touch-manipulation items-center whitespace-nowrap rounded-md px-2.5 font-medium transition-colors max-sm:h-10 max-sm:flex-1 max-sm:justify-center",
                      tierFilter === val
                        ? "bg-surface text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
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
                  className="col-span-2 h-8 text-xs max-sm:h-10"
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
                          width={360}
                          height={540}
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
                                : "bg-amber-100 text-amber-950",
                            )}
                          >
                            {tpl.tier !== "free" ? <Crown className="size-2.5 text-amber-700" /> : null}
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
                          className="absolute bottom-2 right-2 rounded-full bg-black/80 px-2 py-0.5 text-[9px] font-medium text-white hover:bg-black"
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
                            className="h-8 flex-1 text-xs max-sm:h-10"
                            onClick={() => setPreviewModalIdx(idx)}
                          >
                            Preview
                          </Button>
                          {allowed ? (
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 flex-1 bg-forest text-xs text-primary-foreground hover:bg-forest/90 max-sm:h-10"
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
                              className="h-8 flex-1 text-xs max-sm:h-10"
                              onClick={() => requestApplyTemplate(tpl)}
                            >
                              <Crown className="size-3 text-amber-700" /> Try preview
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
          toast.info(`Duplicated "${sec.title}". Save your draft to keep it.`);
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
            text: {
              title: "Our Story & Promise",
              subtitle: "Share your craft story, shipping details, or seasonal notes here.",
            },
            gallery: {
              title: "Gallery & Lookbook",
              items: [
                { label: "Highlight photo", imageSlot: tpl.sampleProducts[0]?.imageSlot ?? "hero" },
              ],
            },
            contact: {
              title: "Visit or Contact Us",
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
          toast.info(`Added ${title}. Save your draft to keep it.`);
        };

        const addPictureToGallery = (sectionId: string | null, file: File | undefined) => {
          const applyUrl = (customUrl?: string) => {
            const target = sectionId
              ? tpl.sections.find((s) => s.id === sectionId)
              : tpl.sections.find((s) => s.kind === "gallery");
            const newItem = {
              label: file ? file.name.replace(/\.[^.]+$/, "").slice(0, 40) : "New picture",
              imageSlot: tpl.sampleProducts[0]?.imageSlot ?? "hero",
              ...(customUrl ? { customUrl } : {}),
            };
            if (target) {
              updateSections(
                (list) =>
                  list.map((x) =>
                    x.id === target.id ? { ...x, items: [...(x.items ?? []), newItem] } : x,
                  ),
                "Added picture to gallery",
              );
              setSelectedSectionId(target.id);
            } else {
              const galSec: PhotoSectionConfig = {
                id: `sec-${Date.now()}`,
                kind: "gallery",
                title: "Gallery",
                items: [newItem],
                visible: true,
              };
              onUpdateTemplate(
                { ...tpl, sections: [...tpl.sections, galSec] },
                "Added photo gallery section",
              );
              setSelectedSectionId(galSec.id);
            }
          };
          if (!file) {
            applyUrl(undefined);
            return;
          }
          const reader = new FileReader();
          reader.onload = () => applyUrl(String(reader.result));
          reader.readAsDataURL(file);
        };

        const deleteSectionWithUndo = (sectionId: string) => {
          const target = tpl.sections.find((x) => x.id === sectionId);
          if (!target) return;
          const prev = clonePhotoTemplate(tpl);
          onUpdateTemplate(
            { ...tpl, sections: tpl.sections.filter((x) => x.id !== sectionId) },
            `Deleted ${target.title}`,
          );
          toast(`Deleted "${target.title}"`, {
            action: {
              label: tEditor(locale, "undoAction"),
              onClick: () => onUpdateTemplate(prev, `Restored ${target.title}`),
            },
          });
        };

        const deleteProductWithUndo = (productId: string) => {
          const target = tpl.sampleProducts.find((p) => p.id === productId);
          if (!target) return;
          const prev = clonePhotoTemplate(tpl);
          onUpdateTemplate(
            {
              ...tpl,
              sampleProducts: tpl.sampleProducts.filter((x) => x.id !== productId),
            },
            `Removed product ${target.name}`,
          );
          toast(`Removed "${target.name}"`, {
            action: {
              label: tEditor(locale, "undoAction"),
              onClick: () => onUpdateTemplate(prev, `Restored ${target.name}`),
            },
          });
        };

        const clearAllSampleProducts = () => {
          const prev = clonePhotoTemplate(tpl);
          const kept = tpl.sampleProducts.filter((p) => !isProductSample(p));
          onUpdateTemplate(
            { ...tpl, sampleProducts: kept },
            tEditor(locale, "clearAllSampleProducts"),
          );
          toast(
            kept.length === 0
              ? "Cleared all sample products. Add your first product below."
              : "Cleared remaining sample products.",
            {
              action: {
                label: tEditor(locale, "undoAction"),
                onClick: () => onUpdateTemplate(prev, "Restored sample products"),
              },
            },
          );
        };

        const resetStyleToTemplateDefault = () => {
          const base = PHOTO_TEMPLATES.find((x) => x.id === tpl.id);
          if (!base) return;
          const prev = clonePhotoTemplate(tpl);
          onUpdateTemplate(
            { ...tpl, style: { ...base.style } },
            tEditor(locale, "resetStyleToTemplate"),
          );
          toast.success(`Reset styles to ${base.name} defaults`, {
            action: {
              label: tEditor(locale, "undoAction"),
              onClick: () => onUpdateTemplate(prev, "Undid style reset"),
            },
          });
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
          toast.info("Sample pictures cleared. Save your draft to keep this.");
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
          toast.info("Sample pictures restored. Save your draft to keep this.");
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
            toast.info("Photo added to this preview only. Photo uploads are not saved to your store from here.");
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
            toast.info("Photo added to this preview only. Photo uploads are not saved to your store from here.");
          };
          reader.readAsDataURL(file);
        };

        const handleLogoUpload = (file: File | undefined) => {
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            onUpdateTemplate({ ...tpl, headerLogoUrl: String(reader.result) }, "Uploaded store logo");
            toast.info("Logo added to this preview only. Set your real store logo on the Home page.");
          };
          reader.readAsDataURL(file);
        };

        const isMobile = device === "Mobile";
        const isTablet = device === "Tablet";
        const desktopBaseW = 960;
        const desktopBaseH = 600;
        const tabletBaseW = 620;
        const tabletBaseH = 740;
        const availableW = Math.max(200, stageWidth - (stageWidth < 500 ? 8 : 32));
        const baseW = isMobile ? 268 : isTablet ? tabletBaseW : desktopBaseW;
        const baseH = isMobile ? 546 : isTablet ? tabletBaseH : desktopBaseH;
        const hFit = heightFit(viewportH, baseH);
            const fit = isMobile
              ? hFit < 1
                ? hFit
                : phoneFrameFit(stageWidth, baseW)
              : Math.min(1, availableW / baseW, hFit);
        const scale = fit * zoom;
        const outerW = Math.round(baseW * scale);
        const outerH = Math.round(baseH * scale);

        const footerCols: PhotoFooterColumn[] = tpl.footerColumns ?? [
          { title: "Shop", links: ["All Products", "New Arrivals", "Best Sellers"] },
          { title: "Support", links: ["Shipping Policy", "Returns", "Track Order"] },
        ];
        const debouncedTpl = debouncedActiveTemplate ?? tpl;

        return (
          <div className="space-y-4">
            <div className={`${panel} flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-2.5`}>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs max-sm:h-10"
                  onClick={() => setViewMode("gallery")}
                >
                  <ArrowLeft className="size-3.5" /> Switch template
                </Button>
                <span className="text-sm font-semibold">{tpl.name}</span>
                <StatusBadge tone="good">{tpl.category}</StatusBadge>
                <StatusBadge tone={tpl.tier === "free" ? "neutral" : "warn"}>
                  {tpl.tier !== "free" ? "Premium" : "Free"}
                </StatusBadge>
                {!tierAllowed(plan, tpl.tier) ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-950">
                    <Crown className="size-3 text-amber-700" />
                    Premium – upgrade to publish
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs max-sm:h-10 max-sm:flex-1"
                  onClick={clearAllSamplePhotos}
                >
                  <Eraser className="size-3.5" /> Clear sample pictures
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs text-danger hover:text-danger max-sm:h-10 max-sm:flex-1"
                  onClick={() => setResetConfirmOpen(true)}
                >
                  <RotateCcw className="size-3.5" /> Reset to template
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[380px_minmax(0,1fr)] short:max-lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] short:max-lg:items-start short:max-lg:gap-3">
              <aside className={cn(panel, "h-fit min-w-0 p-3 max-lg:order-2 sm:p-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-y-auto short:max-lg:order-2 short:max-lg:sticky short:max-lg:top-14 short:max-lg:max-h-[calc(100dvh-8rem)] short:max-lg:overflow-y-auto short:max-lg:overscroll-contain max-sm:[&_button]:min-h-10 max-sm:[&_input:not([type=color])]:h-11 max-sm:[&_[role=combobox]]:h-11 max-sm:[&_[role=slider]]:size-6")}>
                <Tabs
                  value={editorTab}
                  onValueChange={(v) =>
                    setEditorTab(v as "sections" | "products" | "style" | "hf")
                  }
                >
                  <TabsList className="grid h-auto w-full grid-cols-4">
                    <TabsTrigger value="sections" className="text-xs max-sm:py-2.5">Sections</TabsTrigger>
                    <TabsTrigger value="products" className="text-xs max-sm:py-2.5">Products</TabsTrigger>
                    <TabsTrigger value="style" className="text-xs max-sm:py-2.5">Style</TabsTrigger>
                    <TabsTrigger value="hf" className="text-xs max-sm:py-2.5">Header</TabsTrigger>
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
                            "flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors",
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
                              className="size-7 max-sm:size-10 [&_svg]:size-3.5"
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
                              className="size-7 max-sm:size-10 [&_svg]:size-3.5"
                              aria-label={`Duplicate ${s.title}`}
                              onClick={() => duplicateSection(s)}
                            >
                              <Copy className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-11 sm:size-8 text-danger hover:text-danger [&_svg]:size-3.5"
                              aria-label={`Delete ${s.title}`}
                              onClick={() => deleteSectionWithUndo(s.id)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 border-t pt-3">
                      <Select
                        value={addSectionKind}
                        onValueChange={(v) => setAddSectionKind(v as PhotoSectionKind)}
                      >
                        <SelectTrigger aria-label="Choose section type to add" className="h-8 flex-1 text-xs max-sm:h-10">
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
                        className="h-8 bg-forest text-xs text-primary-foreground hover:bg-forest/90"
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
                          className="min-h-11 sm:min-h-8 bg-surface text-xs"
                          onClick={clearAllSamplePhotos}
                        >
                          <Eraser className="size-3.5" /> {tEditor(locale, "clearSamplePictures")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11 sm:min-h-8 bg-surface text-xs text-danger hover:text-danger"
                          onClick={clearAllSampleProducts}
                        >
                          <Trash2 className="size-3.5" /> {tEditor(locale, "clearAllSampleProducts")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="min-h-11 sm:min-h-8 text-xs"
                          onClick={restoreSamplePhotos}
                        >
                          {tEditor(locale, "restoreSamples")}
                        </Button>
                      </div>
                    </div>

                    {tpl.sampleProducts.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-5 text-center text-xs">
                        <p className="font-semibold text-foreground">
                          {tEditor(locale, "addFirstProductTitle")}
                        </p>
                        <p className="mt-1 text-muted-foreground">
                          Use the form below to add your own product or restore samples above.
                        </p>
                      </div>
                    ) : (
                      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                        {tpl.sampleProducts.map((p) => {
                          const sampleFlag = isProductSample(p);
                          return (
                            <div key={p.id} className="space-y-2 rounded-lg border p-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5">
                                  {sampleFlag ? (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                                      {tEditor(locale, "sampleBadge")}
                                    </span>
                                  ) : null}
                                  {p.badge ? (
                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                                      {p.badge}
                                    </span>
                                  ) : null}
                                </div>
                                <button
                                  type="button"
                                  aria-label={`${tEditor(locale, "toggleFeatured")}: ${p.name}`}
                                  onClick={() =>
                                    onUpdateTemplate(
                                      {
                                        ...tpl,
                                        sampleProducts: tpl.sampleProducts.map((x) =>
                                          x.id === p.id
                                            ? { ...x, featured: !x.featured, isSample: false }
                                            : x,
                                        ),
                                      },
                                      `${p.featured ? "Unfeatured" : "Featured"} ${p.name}`,
                                    )
                                  }
                                  className={cn(
                                    "inline-flex min-h-11 sm:min-h-7 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                                    p.featured
                                      ? "bg-amber-400 text-zinc-950"
                                      : "bg-secondary text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  <Star className={cn("size-3", p.featured && "fill-current")} />
                                  {tEditor(locale, "featuredBadge")}
                                </button>
                              </div>
                              <div className="flex items-center gap-2">
                                <Input
                                  aria-label={`Name for ${p.name}`}
                                  value={p.name}
                                  onChange={(e) =>
                                    onUpdateTemplate({
                                      ...tpl,
                                      sampleProducts: tpl.sampleProducts.map((x) =>
                                        x.id === p.id
                                          ? { ...x, name: e.target.value, isSample: false }
                                          : x,
                                      ),
                                    })
                                  }
                                  className="h-11 sm:h-8 flex-1 text-xs"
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
                                          ? {
                                              ...x,
                                              price: Math.max(0, Number(e.target.value) || 0),
                                              isSample: false,
                                            }
                                          : x,
                                      ),
                                    })
                                  }
                                  className="h-11 sm:h-8 w-20 text-xs"
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingProdId(p.id)}
                                    className="inline-flex min-h-11 sm:min-h-7 items-center gap-1 rounded px-1.5 text-[11px] font-semibold text-forest hover:bg-forest-soft"
                                  >
                                    <Pencil className="size-3" /> Edit all fields
                                  </button>
                                  <label className="inline-flex min-h-11 sm:min-h-7 cursor-pointer items-center gap-1 text-[11px] font-medium text-forest hover:underline">
                                    <ImagePlus className="size-3" />
                                    {tEditor(locale, "replacePicture")}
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
                                    className="inline-flex min-h-11 sm:min-h-7 items-center gap-1 text-[11px] font-medium text-foreground hover:underline"
                                  >
                                    <ArrowLeftRight className="size-3" /> Catalog
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => deleteProductWithUndo(p.id)}
                                  className="min-h-11 sm:min-h-7 text-[11px] font-medium text-danger hover:underline"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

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
                          isSample: false,
                          stock: 10,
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
                      <p className="text-xs font-medium">{tEditor(locale, "addProduct")}</p>
                      <div className="flex gap-1.5">
                        <Input
                          placeholder="Product title…"
                          value={newProdName}
                          onChange={(e) => setNewProdName(e.target.value)}
                          className="h-11 sm:h-8 flex-1 text-xs"
                        />
                        <Input
                          type="number"
                          min="1"
                          placeholder="₹"
                          value={newProdPrice}
                          onChange={(e) => setNewProdPrice(e.target.value)}
                          className="h-11 sm:h-8 w-20 text-xs"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        className="min-h-11 sm:min-h-8 w-full bg-forest text-xs text-primary-foreground hover:bg-forest/90"
                      >
                        <Plus className="size-3.5" /> Add product to storefront
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="style" className="mt-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-secondary/30 px-2.5 py-2">
                      <span className="text-[11px] font-semibold text-foreground">
                        {tEditor(locale, "styleLanguageLabel")}
                      </span>
                      <div
                        role="group"
                        aria-label="Editor language selector"
                        className="flex items-center gap-1 rounded-lg bg-surface p-0.5"
                      >
                        {(
                          [
                            ["en", "English"],
                            ["ml", "മലയാളം"],
                          ] as const
                        ).map(([code, lbl]) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setLocale(code)}
                            className={cn(
                              "min-h-11 sm:min-h-8 rounded-md px-2.5 text-[11px] font-medium transition-colors",
                              locale === code
                                ? "bg-forest text-primary-foreground"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <Accordion
                      type="multiple"
                      defaultValue={["brand", "colors", "fonts", "shape"]}
                      className="space-y-2 [&>div]:rounded-xl [&>div]:border [&>div]:bg-surface [&>div]:px-2.5"
                    >
                      <AccordionItem value="brand">
                        <AccordionTrigger className="min-h-11 py-2.5 text-xs font-semibold hover:no-underline">
                          <span className="flex items-center gap-1">
                            {tEditor(locale, "brandSection")}
                            <HelpTip
                              label={tEditor(locale, "brandSection")}
                              tip={tEditor(locale, "brandSectionTip")}
                            />
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="pb-3 pt-1">
                          <Field id="pt-brand-name" label={tEditor(locale, "storeBrandName")}>
                            <Input
                              id="pt-brand-name"
                              value={tpl.name}
                              onChange={(e) => onUpdateTemplate({ ...tpl, name: e.target.value })}
                              className="h-11 sm:h-9 text-xs"
                            />
                          </Field>
                        </AccordionContent>
                      </AccordionItem>

                      <AccordionItem value="colors">
                        <AccordionTrigger className="min-h-11 py-2.5 text-xs font-semibold hover:no-underline">
                          <span className="flex items-center gap-1">
                            {tEditor(locale, "colorsSection")}
                            <HelpTip
                              label={tEditor(locale, "colorsSection")}
                              tip={tEditor(locale, "colorsSectionTip")}
                            />
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="pb-3 pt-1">
                          <StyleColorControls
                            idPrefix="pt-col"
                            locale={locale}
                            colors={{
                              accent: tpl.style.accent,
                              accentSoft: tpl.style.accentSoft,
                              background: tpl.style.background,
                              surface: tpl.style.surface ?? tpl.style.background,
                              text: tpl.style.text,
                              muted: tpl.style.mutedText,
                            }}
                            onFocusTarget={highlightStyleTarget}
                            onChange={(patch) =>
                              onUpdateTemplate(
                                {
                                  ...tpl,
                                  style: {
                                    ...tpl.style,
                                    ...(patch.accent !== undefined
                                      ? { accent: patch.accent, buttonBg: patch.accent }
                                      : {}),
                                    ...(patch.accentSoft !== undefined
                                      ? { accentSoft: patch.accentSoft }
                                      : {}),
                                    ...(patch.background !== undefined
                                      ? { background: patch.background }
                                      : {}),
                                    ...(patch.surface !== undefined ? { surface: patch.surface } : {}),
                                    ...(patch.text !== undefined ? { text: patch.text } : {}),
                                    ...(patch.muted !== undefined ? { mutedText: patch.muted } : {}),
                                  },
                                },
                                "Updated store colors",
                              )
                            }
                          />
                        </AccordionContent>
                      </AccordionItem>

                      <AccordionItem value="fonts">
                        <AccordionTrigger className="min-h-11 py-2.5 text-xs font-semibold hover:no-underline">
                          <span className="flex items-center gap-1">
                            {tEditor(locale, "fontsSection")}
                            <HelpTip
                              label={tEditor(locale, "fontsSection")}
                              tip={tEditor(locale, "fontsSectionTip")}
                            />
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-2.5 pb-3 pt-1">
                          <FontPicker
                            id="pt-hfont"
                            label={tEditor(locale, "titleFontLabel")}
                            helperText={tEditor(locale, "titleFontHelper")}
                            tip={tEditor(locale, "titleFontTip")}
                            value={tpl.style.headingFont}
                            plan={plan}
                            locale={locale}
                            onUpgrade={onUpgrade}
                            onChange={(v) =>
                              onUpdateTemplate(
                                { ...tpl, style: { ...tpl.style, headingFont: v } },
                                "Updated title font",
                              )
                            }
                          />
                          <FontPicker
                            id="pt-bfont"
                            label={tEditor(locale, "textFontLabel")}
                            helperText={tEditor(locale, "textFontHelper")}
                            tip={tEditor(locale, "textFontTip")}
                            value={tpl.style.bodyFont}
                            plan={plan}
                            locale={locale}
                            onUpgrade={onUpgrade}
                            onChange={(v) =>
                              onUpdateTemplate(
                                { ...tpl, style: { ...tpl.style, bodyFont: v } },
                                "Updated text font",
                              )
                            }
                          />
                          <FontSizeControls
                            locale={locale}
                            titleSizePx={tpl.style.titleSizePx ?? 28}
                            textSizePx={tpl.style.textSizePx ?? 15}
                            onTitleSizeChange={(px) =>
                              onUpdateTemplate(
                                { ...tpl, style: { ...tpl.style, titleSizePx: px } },
                                `Updated title size (${px}px)`,
                              )
                            }
                            onTextSizeChange={(px) =>
                              onUpdateTemplate(
                                { ...tpl, style: { ...tpl.style, textSizePx: px } },
                                `Updated text size (${px}px)`,
                              )
                            }
                          />
                        </AccordionContent>
                      </AccordionItem>

                      <AccordionItem value="shape">
                        <AccordionTrigger className="min-h-11 py-2.5 text-xs font-semibold hover:no-underline">
                          <span className="flex items-center gap-1">
                            {tEditor(locale, "shapeButtonsSection")}
                            <HelpTip
                              label={tEditor(locale, "shapeButtonsSection")}
                              tip={tEditor(locale, "shapeButtonsSectionTip")}
                            />
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-2.5 pb-3 pt-1">
                          <div className="space-y-1.5 rounded-xl border bg-background p-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="flex items-center gap-1 font-semibold">
                                {tEditor(locale, "cornerRoundness")}
                                <HelpTip
                                  label={tEditor(locale, "cornerRoundness")}
                                  tip={tEditor(locale, "cornerRoundnessTip")}
                                />
                              </span>
                              <span className="font-mono text-muted-foreground">
                                {tpl.style.radius}px
                              </span>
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
                              className="h-8 w-full accent-[var(--forest)]"
                            />
                          </div>

                          <div className="space-y-1.5 rounded-xl border bg-background p-2.5">
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1 text-xs font-semibold">
                                {tEditor(locale, "buttonShapeLabel")}
                                <HelpTip
                                  label={tEditor(locale, "buttonShapeLabel")}
                                  tip={tEditor(locale, "buttonShapeTip")}
                                />
                              </span>
                            </div>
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
                                    "min-h-11 sm:min-h-8 rounded-md py-1 capitalize",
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
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>

                    <div className="flex items-center gap-1.5 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 flex-1 text-xs"
                        onClick={resetStyleToTemplateDefault}
                      >
                        <RotateCcw className="size-3.5" /> {tEditor(locale, "resetStyleToTemplate")}
                      </Button>
                      <HelpTip
                        label={tEditor(locale, "resetStyleToTemplate")}
                        tip={tEditor(locale, "resetStyleTip")}
                      />
                    </div>
                  </TabsContent>

                  <TabsContent value="hf" className="mt-3 space-y-3 text-xs">
                    <div className="space-y-2 rounded-lg border p-2.5">
                      <p className="font-semibold">Header logo &amp; menu</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border bg-surface px-3 h-8 text-xs font-medium transition-colors hover:bg-secondary">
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
                            className="text-xs text-danger hover:text-danger"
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
                                  className="size-7 max-sm:size-10 [&_svg]:size-3.5"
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
                                  className="size-7 max-sm:size-10 [&_svg]:size-3.5"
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
                                  className="size-7 text-danger hover:text-danger max-sm:size-10 [&_svg]:size-3.5"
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
                              className="h-8 flex-1 text-xs max-sm:h-10"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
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
                                toast.info("Menu item added to this preview only. It is not saved to your store.");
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
                            className="h-8 text-xs font-medium"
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
                            className="h-8 text-xs"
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
                            className="h-8 text-xs"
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
                        className="h-8 text-xs"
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
                        className="h-8 text-xs"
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
                        className="h-8 text-xs"
                      />
                    </div>
                  </TabsContent>
                </Tabs>
              </aside>

              <section
                ref={stageRef}
                className={`${panel} flex min-w-0 flex-col items-center justify-start overflow-hidden bg-secondary/60 p-3 max-lg:order-1 sm:p-6 short:max-lg:order-1 short:max-lg:sticky short:max-lg:top-14 short:max-lg:max-h-[calc(100dvh-8rem)] short:max-lg:overflow-auto short:max-lg:p-2 short:[&>div:first-child]:mb-2`}
              >
                <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground max-sm:mb-3">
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
                  <div className="flex min-w-0 items-center gap-2 max-sm:w-full max-sm:justify-between">
                    <ZoomControls zoom={zoom} onChange={(z) => setZoom(clampZoom(z))} />
                    <span className="truncate rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium">
                      <span className="max-sm:hidden">Click</span><span className="sm:hidden">Tap</span> any text or photo to edit
                    </span>
                  </div>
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
                  <div data-canvas-preview className="sv-canvas-scroll w-full touch-pan-x touch-pan-y overflow-x-auto overflow-y-hidden pb-3">
                  <div className="mx-auto flex w-max flex-col items-center">
                    <div style={{ width: outerW, height: outerH }}>
                      <div
                        style={{
                          width: baseW,
                          height: baseH,
                          transform: `scale(${scale})`,
                          transformOrigin: "top left",
                        }}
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
                              <div className="flex w-14 shrink-0 items-center gap-1.5">
                                <span className="size-2.5 rounded-full bg-rose-400" />
                                <span className="size-2.5 rounded-full bg-amber-400" />
                                <span className="size-2.5 rounded-full bg-emerald-400" />
                              </div>
                              <div className="mx-auto flex max-w-xs flex-1 items-center justify-center gap-1.5 rounded-full border bg-background/80 px-3 py-0.5 text-[11px]">
                                <Lock className="size-3 shrink-0 text-forest" />
                                <span className="truncate">
                                  {subdomain || "your-store"}
                                </span>
                              </div>
                              <span className="w-14 shrink-0 truncate text-right text-[10px] font-medium uppercase tracking-wide">{tpl.id}</span>
                            </div>
                          )}

                          <div className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto">
                            <PhotoStorefrontPreview
                              template={debouncedTpl}
                              isMobile={isMobile}
                              isTablet={isTablet}
                              locale={locale}
                              selectedSectionId={selectedSectionId}
                              focusedStyleTarget={focusedStyleTarget}
                              onSelectSection={(id) => {
                                setSelectedSectionId(id);
                                setEditorTab("sections");
                              }}
                              onToggleSectionVisibility={(secId) =>
                                updateSections(
                                  (list) =>
                                    list.map((x) =>
                                      x.id === secId ? { ...x, visible: !x.visible } : x,
                                    ),
                                  "Toggled section visibility",
                                )
                              }
                              onMoveSection={(secId, dir) => {
                                const idx = tpl.sections.findIndex((x) => x.id === secId);
                                moveSection(idx, idx + dir);
                              }}
                              onDeleteSection={(secId) => deleteSectionWithUndo(secId)}
                              onDeleteSectionItem={(secId, itemIdx) =>
                                updateSections(
                                  (list) =>
                                    list.map((x) =>
                                      x.id === secId
                                        ? {
                                            ...x,
                                            items: (x.items ?? []).filter((_, idx) => idx !== itemIdx),
                                          }
                                        : x,
                                    ),
                                  "Deleted item",
                                )
                              }
                              onAddTextSection={() => addSectionByKind("text")}
                              onAddPictureToGallery={(secId, file) =>
                                addPictureToGallery(secId, file)
                              }
                              onOpenAddSection={() => setEditorTab("sections")}
                              onOpenEditProduct={(pid) => setEditingProdId(pid)}
                              onUpdateContact={(patch) =>
                                onUpdateTemplate(
                                  {
                                    ...tpl,
                                    contact: { ...(tpl.contact ?? {}), ...patch },
                                  },
                                  "Updated contact info",
                                )
                              }
                              onQuickAdd={() => toast.info("Preview only. Shoppers can add to cart on your live store.")}
                              onSubscribe={() => toast.info("Preview only. Newsletter sign-ups are not collected in the editor.")}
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
                                    sampleProducts: tpl.sampleProducts.map((p) => {
                                      if (p.id !== productId) return p;
                                      const { customImage: _removed, ...rest } = p;
                                      return { ...rest, hiddenSample: true, isSample: false };
                                    }),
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
                              onRemoveProductCard={(productId) => deleteProductWithUndo(productId)}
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
                  </div>
                )}
              </section>
            </div>
            <button
              type="button"
              onClick={() =>
                stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="fixed bottom-[calc(162px+env(safe-area-inset-bottom))] right-3 z-30 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-forest px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-lg ring-1 ring-white/25 lg:hidden"
            >
              <Eye className="size-3.5" /> {tEditor(locale, "previewButton")}
            </button>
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
        <DialogContent className="sv-editor flex h-[92dvh] max-w-[96vw] flex-col overflow-hidden p-0 sm:max-w-[96vw]">
          {modalTpl ? (
            <div className="flex h-full flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
              <div className="flex min-h-[70dvh] flex-1 flex-col bg-secondary/60 lg:min-h-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-surface py-2.5 pl-4 pr-12">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="size-8 max-sm:size-10"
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
                      className="size-8 max-sm:size-10"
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
                    className="flex max-w-full items-center gap-1 rounded-lg bg-secondary p-1"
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
                          "inline-flex touch-manipulation items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium max-sm:min-h-9 max-sm:px-2",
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
                <div className="flex flex-1 justify-center overflow-x-hidden overflow-y-auto p-3 sm:p-6">
                  <div
                    className={cn(
                      "h-fit overflow-hidden border bg-surface shadow-xl transition-all",
                      modalDevice === "Mobile"
                        ? "w-[360px] max-w-full rounded-[28px] border-4 border-zinc-800"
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

              <aside className="flex w-full shrink-0 flex-col justify-between overflow-y-auto border-t bg-surface p-4 sm:p-5 lg:w-80 lg:border-l lg:border-t-0">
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
                    className="w-full bg-forest text-primary-foreground hover:bg-forest/90"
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
        <DialogContent className="sv-editor max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain sm:w-full sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Switch to {confirmApplyTpl?.name}?</DialogTitle>
            <DialogDescription>
              Your products, orders and settings are kept. Your current homepage layout and text
              will be replaced. You can restore your previous design from History.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="max-sm:gap-2 max-sm:[&_button]:h-11">
            <Button type="button" variant="outline" onClick={() => setConfirmApplyTpl(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-forest text-primary-foreground hover:bg-forest/90"
              onClick={() => confirmApplyTpl && executeApplyTemplate(confirmApplyTpl)}
            >
              Use this template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Section 8: Confirm Reset to Template Dialog */}
      <Dialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <DialogContent className="sv-editor max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain sm:w-full sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset to original template?</DialogTitle>
            <DialogDescription>
              All inline text edits, uploaded photos and section changes on {activeTemplate?.name} will revert to its starter design.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="max-sm:gap-2 max-sm:[&_button]:h-11">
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
                    toast.info(`Reset "${base.name}" to its starter design. Save your draft to keep it.`);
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

      {/* Section 9: Edit Full Product Details Dialog */}
      <Dialog
        open={editingProdId !== null}
        onOpenChange={(v) => {
          if (!v) setEditingProdId(null);
        }}
      >
        <DialogContent className="sv-editor max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain sm:w-full sm:max-w-md">
          {(() => {
            const prod = activeTemplate?.sampleProducts.find((p) => p.id === editingProdId);
            if (!prod || !activeTemplate) return null;
            const updateProd = (patch: Partial<typeof prod>) =>
              onUpdateTemplate({
                ...activeTemplate,
                sampleProducts: activeTemplate.sampleProducts.map((x) =>
                  x.id === prod.id ? { ...x, ...patch, isSample: false } : x,
                ),
              });
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{tEditor(locale, "editProductDetails")}</DialogTitle>
                  <DialogDescription>
                    Changes appear immediately inside the phone preview and persist with your theme.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-xs">
                  <Field id="ep-name" label="Product name">
                    <Input
                      id="ep-name"
                      value={prod.name}
                      onChange={(e) => updateProd({ name: e.target.value })}
                      className="h-11 sm:h-9"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field id="ep-price" label="Price (₹)">
                      <Input
                        id="ep-price"
                        type="number"
                        min="0"
                        value={prod.price}
                        onChange={(e) =>
                          updateProd({ price: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="h-11 sm:h-9"
                      />
                    </Field>
                    <Field id="ep-compare" label="Compare-at price (₹)">
                      <Input
                        id="ep-compare"
                        type="number"
                        min="0"
                        value={prod.compareAt ?? ""}
                        placeholder="Optional"
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (n > 0) {
                            updateProd({ compareAt: n });
                          } else {
                            onUpdateTemplate({
                              ...activeTemplate,
                              sampleProducts: activeTemplate.sampleProducts.map((x) => {
                                if (x.id !== prod.id) return x;
                                const { compareAt: _c, ...rest } = x;
                                return { ...rest, isSample: false };
                              }),
                            });
                          }
                        }}
                        className="h-11 sm:h-9"
                      />
                    </Field>
                  </div>
                  <Field id="ep-desc" label={tEditor(locale, "productDescription")}>
                    <Textarea
                      id="ep-desc"
                      rows={2}
                      value={prod.description ?? ""}
                      placeholder="Short product description…"
                      onChange={(e) => updateProd({ description: e.target.value })}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field id="ep-cat" label={tEditor(locale, "productCategory")}>
                      <Input
                        id="ep-cat"
                        value={prod.category ?? ""}
                        placeholder="e.g. Coffee, Skincare"
                        onChange={(e) => updateProd({ category: e.target.value })}
                        className="h-11 sm:h-9"
                      />
                    </Field>
                    <Field id="ep-stock" label={tEditor(locale, "productStock")}>
                      <Input
                        id="ep-stock"
                        type="number"
                        min="0"
                        value={prod.stock ?? ""}
                        placeholder="e.g. 25"
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw !== "") {
                            updateProd({ stock: Math.max(0, Number(raw) || 0) });
                          } else {
                            onUpdateTemplate({
                              ...activeTemplate,
                              sampleProducts: activeTemplate.sampleProducts.map((x) => {
                                if (x.id !== prod.id) return x;
                                const { stock: _s, ...rest } = x;
                                return { ...rest, isSample: false };
                              }),
                            });
                          }
                        }}
                        className="h-11 sm:h-9"
                      />
                    </Field>
                  </div>
                  <Field id="ep-badge" label={tEditor(locale, "discountBadge")}>
                    <Input
                      id="ep-badge"
                      value={prod.badge ?? ""}
                      placeholder="e.g. 20% OFF"
                      onChange={(e) => updateProd({ badge: e.target.value })}
                      className="h-11 sm:h-9"
                    />
                  </Field>
                  <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <span className="font-medium">{tEditor(locale, "featuredBadge")}</span>
                    <button
                      type="button"
                      onClick={() => updateProd({ featured: !prod.featured })}
                      className={cn(
                        "inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold",
                        prod.featured
                          ? "bg-amber-400 text-zinc-950"
                          : "bg-secondary text-muted-foreground",
                      )}
                    >
                      <Star className={cn("size-3.5", prod.featured && "fill-current")} />
                      {prod.featured ? "Featured" : "Mark featured"}
                    </button>
                  </div>
                </div>
                <DialogFooter className="mt-2">
                  <Button
                    type="button"
                    className="min-h-11 sm:min-h-9 w-full bg-forest text-primary-foreground"
                    onClick={() => setEditingProdId(null)}
                  >
                    Done
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Section 8: Replace Product With Catalog Picker Dialog */}
      <Dialog
        open={catalogPickerProdId !== null}
        onOpenChange={(v) => {
          if (!v) setCatalogPickerProdId(null);
        }}
      >
        <DialogContent className="sv-editor max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain sm:w-full sm:max-w-lg">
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
                  className="bg-forest text-xs text-primary-foreground hover:bg-forest/90"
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
