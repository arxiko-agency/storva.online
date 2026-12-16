import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  EyeOff,
  ImageOff,
  ImagePlus,
  Mail,
  MapPin,
  Menu,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  Upload,
} from "lucide-react";
import { memo, useEffect, useState, type CSSProperties } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { StyleFocusTarget } from "@/components/style-size-colors";
import { inr } from "@/lib/format";
import { tEditor, type EditorLocale } from "@/lib/i18n";
import {
  isProductSample,
  type CropRect,
  type PhotoContactDetails,
  type PhotoSampleProduct,
  type PhotoSectionConfig,
  type PhotoSectionItem,
  type PhotoTemplate,
} from "@/lib/photo-templates-types";
import { readableHeroHeadingColor, readableOn } from "@/lib/theme-rules";
import { cn } from "@/lib/utils";

function InlineEditableText({
  value,
  displayValue,
  onSave,
  multiline = false,
  inputType = "text",
  ariaLabel,
  className,
  style,
}: {
  value: string;
  displayValue?: string;
  onSave?: ((next: string) => void) | undefined;
  multiline?: boolean;
  inputType?: "text" | "number";
  ariaLabel: string;
  className?: string;
  style?: CSSProperties | undefined;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (!onSave) {
    return (
      <span className={className} style={style}>
        {displayValue ?? value}
      </span>
    );
  }

  if (editing) {
    const commit = () => {
      setEditing(false);
      const trimmed = draft.trim();
      if (trimmed !== value) {
        onSave(trimmed || value);
        toast.success("Saved (demo)");
      }
    };

    if (multiline) {
      return (
        <textarea
          aria-label={ariaLabel}
          autoFocus
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setDraft(value);
              setEditing(false);
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              commit();
            }
          }}
          className="w-full min-w-[120px] rounded bg-white/95 px-1.5 py-0.5 text-zinc-900 shadow-sm ring-2 ring-emerald-500 outline-none"
          style={{ ...style, color: "#111827", fontSize: "12px", lineHeight: 1.3 }}
        />
      );
    }

    return (
      <input
        type={inputType}
        aria-label={ariaLabel}
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          } else if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        className="w-full min-w-[60px] max-w-full rounded bg-white/95 px-1.5 py-0.5 text-zinc-900 shadow-sm ring-2 ring-emerald-500 outline-none"
        style={{ ...style, color: "#111827", fontSize: "12px", lineHeight: 1.3 }}
      />
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`${ariaLabel} (click to edit)`}
      title="Click to edit text"
      onClick={(e) => {
        e.stopPropagation();
        setDraft(value);
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          setDraft(value);
          setEditing(true);
        }
      }}
      className={cn(
        "cursor-text rounded-xs transition-colors hover:bg-emerald-500/15 hover:underline hover:decoration-dotted hover:underline-offset-2",
        className,
      )}
      style={style}
    >
      {displayValue ?? value}
    </span>
  );
}

function CroppedMedia({
  template,
  slot,
  customImage,
  hiddenSample,
  alt,
  focalXProp,
  focalYProp,
  className,
  fallbackAspect = "16 / 10",
  circle = false,
  compactOverlay = false,
  interactive = false,
  onUploadFile,
  onDeleteImage,
  onSaveMeta,
}: {
  template: PhotoTemplate;
  slot?: string | undefined;
  customImage?: string | undefined;
  hiddenSample?: boolean | undefined;
  alt: string;
  focalXProp?: number | undefined;
  focalYProp?: number | undefined;
  className?: string;
  fallbackAspect?: string;
  circle?: boolean;
  compactOverlay?: boolean;
  interactive?: boolean;
  onUploadFile?: ((file: File) => void) | undefined;
  onDeleteImage?: (() => void) | undefined;
  onSaveMeta?: ((patch: { alt?: string; focalX?: number; focalY?: number }) => void) | undefined;
}) {
  const custom = slot ? template.customMedia?.[slot] : undefined;
  const resolvedUrl = customImage ?? custom?.url;
  const isCleared = Boolean(hiddenSample || custom?.cleared);
  const crop: CropRect | undefined = slot ? template.imageCrops[slot] : undefined;
  const resolvedAlt = custom?.alt ?? alt;
  const focalX = focalXProp ?? custom?.focalX ?? 50;
  const focalY = focalYProp ?? custom?.focalY ?? 50;

  const [open, setOpen] = useState(false);
  const [altDraft, setAltDraft] = useState(resolvedAlt);

  useEffect(() => {
    setAltDraft(resolvedAlt);
  }, [resolvedAlt]);

  const showSampleTag = !resolvedUrl && !isCleared && Boolean(crop);

  const shiftX = (focalX - 50) * 0.15;
  const shiftY = (focalY - 50) * 0.15;

  const visualContent = resolvedUrl ? (
    <div
      className={cn(
        "relative overflow-hidden bg-black/5",
        circle && "aspect-square rounded-full",
        className,
      )}
      style={!circle ? { aspectRatio: fallbackAspect } : undefined}
    >
      <img
        src={resolvedUrl}
        alt={resolvedAlt}
        className="size-full object-cover"
        style={{ objectPosition: `${focalX}% ${focalY}%` }}
      />
    </div>
  ) : isCleared || !crop ? (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-1 overflow-hidden border border-dashed border-current/25 bg-current/[0.04] text-[10px] opacity-75",
        circle && "aspect-square rounded-full",
        className,
      )}
      style={!circle ? { aspectRatio: fallbackAspect } : undefined}
    >
      <ImageOff className="size-4" />
      <span className="px-2 text-center">Add photo</span>
    </div>
  ) : (
    (() => {
      const naturalAspect = (crop.w / Math.max(crop.h, 1)) / Math.max(template.aspectRatio, 0.5);
      const effX = Math.max(0, Math.min(100 - crop.w, crop.x + shiftX));
      const effY = Math.max(0, Math.min(100 - crop.h, crop.y + shiftY));
      return (
        <div
          className={cn(
            "relative w-full overflow-hidden",
            circle && "aspect-square rounded-full",
            className,
          )}
          style={
            !circle
              ? { aspectRatio: String(Math.max(0.55, Math.min(2.6, naturalAspect))) }
              : undefined
          }
        >
          <img
            src={template.thumbnail}
            alt={resolvedAlt}
            loading="lazy"
            decoding="async"
            style={{
              position: "absolute",
              maxWidth: "none",
              width: `${(100 / Math.max(crop.w, 1)) * 100}%`,
              height: circle ? `${(100 / Math.max(crop.h, 1)) * 100}%` : "auto",
              left: `${-(effX / Math.max(crop.w, 1)) * 100}%`,
              top: `${-(effY / Math.max(crop.h, 1)) * 100}%`,
              objectFit: circle ? "cover" : undefined,
            }}
          />
          {showSampleTag ? (
            <span className="pointer-events-none absolute left-1.5 top-1.5 z-10 rounded bg-black/75 px-1.5 py-0.5 text-[7.5px] font-medium text-white">
              Sample image
            </span>
          ) : null}
        </div>
      );
    })()
  );

  if (!interactive || (!onUploadFile && !onDeleteImage && !onSaveMeta)) {
    return visualContent;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
          }}
          aria-label={`Edit image tools for ${resolvedAlt}`}
          className="group/media relative cursor-pointer"
        >
          {visualContent}
          <span
            className={cn(
              "pointer-events-none absolute bottom-1.5 right-1.5 z-10 inline-flex items-center gap-1 rounded-full bg-black/80 text-white shadow-sm transition group-hover/media:scale-105 group-hover/media:bg-black",
              compactOverlay ? "px-1.5 py-0.5 text-[8.5px]" : "px-2 py-1 text-[9.5px] font-medium",
            )}
          >
            <Camera className={compactOverlay ? "size-2.5" : "size-3"} />
            {!circle && <span>Change</span>}
          </span>
        </div>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        className="w-72 space-y-3 p-3.5 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="font-semibold">Edit image</p>
          {showSampleTag ? (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
              Sample image
            </span>
          ) : null}
        </div>

        {onUploadFile ? (
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) {
                onUploadFile(f);
                setOpen(false);
              }
            }}
            className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-forest/40 bg-forest-soft/40 px-3 py-3 text-center hover:bg-forest-soft"
          >
            <Upload className="size-4 text-forest" />
            <span className="font-medium text-forest">Replace photo (pick or drop)</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onUploadFile(f);
                  setOpen(false);
                }
                e.target.value = "";
              }}
            />
          </label>
        ) : null}

        {onSaveMeta ? (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Crop / focal point</span>
                <span>{focalX}% × {focalY}%</span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  type="range"
                  aria-label="Focal X"
                  min={0}
                  max={100}
                  value={focalX}
                  onChange={(e) => onSaveMeta({ focalX: Number(e.target.value), focalY })}
                  className="w-full accent-[var(--forest)]"
                />
                <input
                  type="range"
                  aria-label="Focal Y"
                  min={0}
                  max={100}
                  value={focalY}
                  onChange={(e) => onSaveMeta({ focalX, focalY: Number(e.target.value) })}
                  className="w-full accent-[var(--forest)]"
                />
              </div>
              <div className="mt-1 flex gap-1">
                {(
                  [
                    ["Center", 50, 50],
                    ["Top", 50, 15],
                    ["Left", 15, 50],
                    ["Right", 85, 50],
                  ] as const
                ).map(([lbl, fx, fy]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => onSaveMeta({ focalX: fx, focalY: fy })}
                    className="flex-1 rounded border px-1.5 py-0.5 text-[10px] hover:bg-secondary"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium">Alt text</label>
              <div className="flex gap-1.5">
                <Input
                  aria-label="Image alt text"
                  value={altDraft}
                  onChange={(e) => setAltDraft(e.target.value)}
                  className="h-7 flex-1 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    onSaveMeta({ alt: altDraft });
                    toast.success("Saved (demo)");
                  }}
                >
                  Save
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {onDeleteImage ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 w-full justify-center text-xs text-danger hover:bg-danger-soft hover:text-danger"
            onClick={() => {
              onDeleteImage();
              setOpen(false);
            }}
          >
            <Trash2 className="size-3.5" /> Delete sample photo
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export const PhotoStorefrontPreview = memo(function PhotoStorefrontPreview({
  template,
  isMobile,
  isTablet,
  interactive = true,
  locale = "en",
  selectedSectionId,
  focusedStyleTarget = null,
  onSelectSection,
  onToggleSectionVisibility,
  onMoveSection,
  onDeleteSection,
  onDeleteSectionItem,
  onAddTextSection,
  onAddPictureToGallery,
  onOpenAddSection,
  onOpenEditProduct,
  onUpdateContact,
  onQuickAdd,
  onSubscribe,
  onUpdateBrandName,
  onUpdateSection,
  onUpdateProduct,
  onUploadProductPhoto,
  onDeleteProductPhoto,
  onSaveProductMeta,
  onOpenReplaceProductPicker,
  onRemoveProductCard,
  onAddProductClick,
  onChangeCollection,
  onChangeColumns,
  onUploadSectionPhoto,
  onDeleteSectionPhoto,
  onSaveSectionMediaMeta,
}: {
  template: PhotoTemplate;
  isMobile: boolean;
  isTablet: boolean;
  interactive?: boolean;
  locale?: EditorLocale;
  selectedSectionId?: string;
  focusedStyleTarget?: StyleFocusTarget;
  onSelectSection?: (id: string) => void;
  onToggleSectionVisibility?: (sectionId: string) => void;
  onMoveSection?: (sectionId: string, dir: -1 | 1) => void;
  onDeleteSection?: (sectionId: string) => void;
  onDeleteSectionItem?: (sectionId: string, index: number) => void;
  onAddTextSection?: () => void;
  onAddPictureToGallery?: (sectionId: string | null, file?: File) => void;
  onOpenAddSection?: () => void;
  onOpenEditProduct?: (productId: string) => void;
  onUpdateContact?: (patch: Partial<PhotoContactDetails>) => void;
  onQuickAdd?: (productName: string) => void;
  onSubscribe?: (email: string) => void;
  onUpdateBrandName?: (name: string) => void;
  onUpdateSection?: (sectionId: string, patch: Partial<PhotoSectionConfig>) => void;
  onUpdateProduct?: (productId: string, patch: Partial<PhotoSampleProduct>) => void;
  onUploadProductPhoto?: (productId: string, file: File) => void;
  onDeleteProductPhoto?: (productId: string) => void;
  onSaveProductMeta?: (
    productId: string,
    patch: { alt?: string; focalX?: number; focalY?: number },
  ) => void;
  onOpenReplaceProductPicker?: (productId: string) => void;
  onRemoveProductCard?: (productId: string) => void;
  onAddProductClick?: () => void;
  onChangeCollection?: (collection: string) => void;
  onChangeColumns?: (sectionId: string, cols: 2 | 3 | 4) => void;
  onUploadSectionPhoto?: (slot: string, file: File) => void;
  onDeleteSectionPhoto?: (slot: string) => void;
  onSaveSectionMediaMeta?: (
    slot: string,
    patch: { alt?: string; focalX?: number; focalY?: number },
  ) => void;
}) {
  const [email, setEmail] = useState("");
  const { style } = template;
  const surfaceBg = style.surface ?? style.background;
  const mutedColor = style.mutedText ?? style.text;
  const btnBg = style.buttonBg ?? style.accent;
  const btnText = style.buttonText ?? readableOn(btnBg);
  const darkBg = style.darkSectionBg ?? "#141414";
  const titleSizePx = style.titleSizePx ?? 28;
  const textSizePx = style.textSizePx ?? 15;
  const heroHeadingColor = readableHeroHeadingColor(style.accentSoft, style.text);
  const heroMutedColor =
    readableOn(style.accentSoft) === "#ffffff"
      ? "rgba(255,255,255,0.84)"
      : "rgba(17,17,17,0.78)";

  const focusClass = (target: Exclude<StyleFocusTarget, null>) =>
    focusedStyleTarget === target
      ? "ring-2 ring-emerald-500 ring-offset-2 transition-shadow duration-200"
      : "";

  const btnRadius =
    style.buttonShape === "pill"
      ? "9999px"
      : style.buttonShape === "square"
        ? "2px"
        : `${Math.max(4, style.radius - 2)}px`;

  const wrapClick = (sec: PhotoSectionConfig) =>
    interactive && onSelectSection ? () => onSelectSection(sec.id) : undefined;

  const selectedRing = (id: string) =>
    !interactive
      ? ""
      : selectedSectionId === id
        ? "ring-2 ring-emerald-500/70 ring-offset-1"
        : onSelectSection
          ? "hover:outline hover:outline-1 hover:outline-dashed hover:outline-current/25 cursor-pointer"
          : "";

  const updateSectionItem = (
    sec: PhotoSectionConfig,
    idx: number,
    patch: Partial<PhotoSectionItem>,
  ) => {
    if (!onUpdateSection || !sec.items) return;
    onUpdateSection(sec.id, {
      items: sec.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    });
  };

  const visibleSections = template.sections.filter((s) => s.visible);

  const renderSectionToolbar = (sec: PhotoSectionConfig) => {
    if (!interactive || selectedSectionId !== sec.id) return null;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-1.5 flex items-center justify-end gap-1 text-[10px]"
      >
        <span className="mr-auto rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
          {sec.kind}
        </span>
        {onMoveSection ? (
          <>
            <button
              type="button"
              aria-label={`Move ${sec.title} up`}
              onClick={() => onMoveSection(sec.id, -1)}
              className="inline-flex size-6 items-center justify-center rounded border bg-white text-zinc-800 shadow-xs hover:bg-zinc-100"
            >
              <ArrowUp className="size-3" />
            </button>
            <button
              type="button"
              aria-label={`Move ${sec.title} down`}
              onClick={() => onMoveSection(sec.id, 1)}
              className="inline-flex size-6 items-center justify-center rounded border bg-white text-zinc-800 shadow-xs hover:bg-zinc-100"
            >
              <ArrowDown className="size-3" />
            </button>
          </>
        ) : null}
        {onToggleSectionVisibility ? (
          <button
            type="button"
            aria-label={`Hide ${sec.title}`}
            onClick={() => onToggleSectionVisibility(sec.id)}
            className="inline-flex h-6 items-center gap-1 rounded border bg-white px-1.5 font-medium text-zinc-800 shadow-xs hover:bg-zinc-100"
          >
            <EyeOff className="size-3" /> {tEditor(locale, "hideSection")}
          </button>
        ) : null}
        {onDeleteSection ? (
          <button
            type="button"
            aria-label={`Delete ${sec.title}`}
            onClick={() => onDeleteSection(sec.id)}
            className="inline-flex h-6 items-center gap-1 rounded border border-red-200 bg-white px-1.5 font-medium text-red-600 shadow-xs hover:bg-red-50"
          >
            <Trash2 className="size-3" /> {tEditor(locale, "removePicture")}
          </button>
        ) : null}
      </div>
    );
  };

  const renderProductCard = (p: PhotoSampleProduct, isDarkShelf: boolean) => {
    const showSample = isProductSample(p);
    return (
      <div
        key={p.id}
        className={cn(
          "group/card relative flex flex-col justify-between overflow-hidden border p-2",
          focusClass("surface"),
        )}
        style={{
          backgroundColor: isDarkShelf ? "rgba(255,255,255,0.06)" : surfaceBg,
          borderColor: isDarkShelf ? "rgba(255,255,255,0.14)" : "rgba(128,128,128,0.16)",
          borderRadius: `${style.radius}px`,
        }}
      >
        <div>
          <div
            className="relative overflow-hidden"
            style={{ borderRadius: `${Math.max(4, style.radius - 4)}px` }}
          >
            <CroppedMedia
              template={template}
              slot={p.imageSlot}
              customImage={p.customImage}
              hiddenSample={p.hiddenSample}
              alt={p.alt ?? p.name}
              focalXProp={p.focalX}
              focalYProp={p.focalY}
              interactive={interactive}
              fallbackAspect="1 / 1"
              compactOverlay={isMobile}
              onUploadFile={
                onUploadProductPhoto ? (f) => onUploadProductPhoto(p.id, f) : undefined
              }
              onDeleteImage={onDeleteProductPhoto ? () => onDeleteProductPhoto(p.id) : undefined}
              onSaveMeta={
                onSaveProductMeta ? (meta) => onSaveProductMeta(p.id, meta) : undefined
              }
            />
            {showSample ? (
              <span className="pointer-events-none absolute top-1.5 left-1.5 z-10 rounded bg-amber-100/95 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-amber-950 shadow-xs">
                {tEditor(locale, "sampleBadge")}
              </span>
            ) : null}
            {interactive && onUpdateProduct ? (
              <button
                type="button"
                aria-label={`${tEditor(locale, "toggleFeatured")}: ${p.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateProduct(p.id, { featured: !p.featured, isSample: false });
                }}
                className={cn(
                  "absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[8px] font-semibold shadow-xs transition-colors",
                  p.featured
                    ? "bg-amber-400 text-zinc-950"
                    : "bg-black/60 text-white hover:bg-black/80",
                )}
              >
                <Star className={cn("size-2.5", p.featured && "fill-current")} />
                {p.featured ? tEditor(locale, "featuredBadge") : ""}
              </button>
            ) : p.featured ? (
              <span className="pointer-events-none absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[8px] font-semibold text-zinc-950 shadow-xs">
                <Star className="size-2.5 fill-current" />
                {tEditor(locale, "featuredBadge")}
              </span>
            ) : null}
            {p.badge ? (
              <span
                className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 px-1.5 py-0.5 text-[8px] font-semibold text-white"
                style={{ backgroundColor: style.accent, borderRadius: btnRadius }}
              >
                {p.badge}
              </span>
            ) : null}
          </div>
          {p.category ? (
            <p className="mt-1.5 truncate text-[8.5px] uppercase tracking-wider opacity-65">
              <InlineEditableText
                ariaLabel={`Category for ${p.name}`}
                value={p.category}
                onSave={
                  interactive && onUpdateProduct
                    ? (val) => onUpdateProduct(p.id, { category: val, isSample: false })
                    : undefined
                }
              />
            </p>
          ) : null}
          <p
            className="mt-1 truncate text-[11px] font-medium"
            style={{ fontFamily: style.headingFont }}
          >
            <InlineEditableText
              ariaLabel={`Product title for ${p.name}`}
              value={p.name}
              onSave={
                interactive && onUpdateProduct
                  ? (val) => onUpdateProduct(p.id, { name: val, isSample: false })
                  : undefined
              }
            />
          </p>
          {p.description ? (
            <p className="mt-0.5 line-clamp-2 text-[9px]" style={{ color: mutedColor }}>
              <InlineEditableText
                ariaLabel={`Description for ${p.name}`}
                value={p.description}
                multiline
                onSave={
                  interactive && onUpdateProduct
                    ? (val) => onUpdateProduct(p.id, { description: val, isSample: false })
                    : undefined
                }
              />
            </p>
          ) : null}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="font-semibold">
              <InlineEditableText
                ariaLabel={`Price for ${p.name}`}
                value={String(p.price)}
                displayValue={inr(p.price)}
                inputType="number"
                onSave={
                  interactive && onUpdateProduct
                    ? (val) =>
                        onUpdateProduct(p.id, {
                          price: Math.max(0, Number(val) || p.price),
                          isSample: false,
                        })
                    : undefined
                }
              />
            </span>
            {p.compareAt ? (
              <span className="line-through opacity-55">{inr(p.compareAt)}</span>
            ) : null}
            {typeof p.stock === "number" ? (
              <span className="ml-auto text-[8.5px] opacity-70">
                {p.stock > 0 ? `${p.stock} left` : "Out"}
              </span>
            ) : null}
          </div>
          {p.rating ? (
            <p className="mt-0.5 flex items-center gap-1 text-[9px]" style={{ color: mutedColor }}>
              <Star className="size-2.5 fill-amber-400 text-amber-400" />
              <span>{p.rating}</span>
              {p.reviews ? <span>({p.reviews})</span> : null}
            </p>
          ) : null}
        </div>
        <div className="mt-2 space-y-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAdd?.(p.name);
            }}
            className="w-full py-1 text-[10px] font-medium"
            style={{
              backgroundColor: btnBg,
              color: btnText,
              borderRadius: btnRadius,
            }}
          >
            Add to cart
          </button>
          {interactive && (onOpenEditProduct || onOpenReplaceProductPicker || onRemoveProductCard) ? (
            <div
              className="flex flex-wrap items-center justify-between gap-1 text-[8.5px]"
              onClick={(e) => e.stopPropagation()}
            >
              {onOpenEditProduct ? (
                <button
                  type="button"
                  onClick={() => onOpenEditProduct(p.id)}
                  className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 opacity-80 hover:bg-current/10 hover:opacity-100"
                >
                  <Pencil className="size-2.5" /> Edit
                </button>
              ) : null}
              {onOpenReplaceProductPicker ? (
                <button
                  type="button"
                  onClick={() => onOpenReplaceProductPicker(p.id)}
                  className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 opacity-75 hover:bg-current/10 hover:opacity-100"
                >
                  <ArrowLeftRight className="size-2.5" /> Replace
                </button>
              ) : null}
              {onRemoveProductCard ? (
                <button
                  type="button"
                  onClick={() => onRemoveProductCard(p.id)}
                  className="rounded px-1 py-0.5 text-red-500 opacity-75 hover:bg-red-500/10 hover:opacity-100"
                >
                  {tEditor(locale, "removePicture")}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div
      data-sv-preview="photo"
      className={cn("flex flex-col transition-shadow", focusClass("background"))}
      style={
        {
          backgroundColor: style.background,
          color: style.text,
          fontFamily: style.bodyFont,
          fontSize: isMobile ? `${Math.max(12, textSizePx - 2)}px` : `${textSizePx}px`,
          "--sv-title-size": `${titleSizePx}px`,
          "--sv-text-size": `${textSizePx}px`,
        } as CSSProperties
      }
    >
      {visibleSections.map((sec) => {
        if (sec.kind === "announcement") {
          return (
            <div
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn(
                "px-3 py-1.5 text-center font-medium text-white",
                isMobile ? "text-[9px]" : "text-[11px]",
                selectedRing(sec.id),
              )}
              style={{ backgroundColor: style.accent }}
            >
              <InlineEditableText
                ariaLabel="Announcement bar text"
                value={sec.title}
                onSave={
                  interactive && onUpdateSection
                    ? (val) => onUpdateSection(sec.id, { title: val })
                    : undefined
                }
              />
            </div>
          );
        }

        if (sec.kind === "header") {
          const isDarkHeader = sec.layout === "dark";
          return (
            <header
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn(
                "sticky top-0 z-20 flex items-center justify-between gap-3 border-b px-4 py-2.5",
                isMobile && "px-3 py-2",
                selectedRing(sec.id),
              )}
              style={{
                backgroundColor: isDarkHeader ? darkBg : style.background,
                color: isDarkHeader ? "#ffffff" : style.text,
                borderColor: "rgba(128,128,128,0.18)",
              }}
            >
              <div className="flex min-w-0 items-center gap-2">
                {isMobile ? <Menu className="size-3.5 shrink-0 opacity-75" /> : null}
                {template.headerLogoUrl ? (
                  <img
                    src={template.headerLogoUrl}
                    alt={`${template.name} logo`}
                    className="h-6 w-auto max-w-[90px] rounded object-contain"
                  />
                ) : null}
                <div className="truncate">
                  <InlineEditableText
                    ariaLabel="Store header title"
                    value={template.name}
                    onSave={interactive ? onUpdateBrandName : undefined}
                    className={cn("font-semibold tracking-tight", isMobile ? "text-xs" : "text-sm")}
                    style={{ fontFamily: style.headingFont }}
                  />
                  {sec.subtitle && !isMobile ? (
                    <InlineEditableText
                      ariaLabel="Store header subtitle"
                      value={sec.subtitle}
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => onUpdateSection(sec.id, { subtitle: val })
                          : undefined
                      }
                      className="ml-1.5 text-[9px] uppercase tracking-widest opacity-65"
                    />
                  ) : null}
                </div>
              </div>
              {!isMobile && sec.items?.length ? (
                <nav className="flex flex-wrap items-center gap-3 text-[11px] opacity-80">
                  {sec.items.slice(0, isTablet ? 4 : 6).map((item, idx) => (
                    <InlineEditableText
                      key={`${sec.id}-nav-${idx}`}
                      ariaLabel={`Header link ${item.label}`}
                      value={item.label}
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => updateSectionItem(sec, idx, { label: val })
                          : undefined
                      }
                      className="whitespace-nowrap"
                    />
                  ))}
                </nav>
              ) : null}
              <div className="flex shrink-0 items-center gap-2 text-[11px]">
                {!isMobile ? <Search className="size-3.5 opacity-75" /> : null}
                <span className="inline-flex items-center gap-1 rounded-full border border-current/25 px-2 py-0.5 text-[10px]">
                  <ShoppingBag className="size-3" /> 2
                </span>
              </div>
            </header>
          );
        }

        if (sec.kind === "hero") {
          const isSplit = sec.layout === "split" && !isMobile;
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-4", !isMobile && "px-6 py-6", selectedRing(sec.id))}
            >
              <div
                className={cn(
                  "overflow-hidden transition-shadow",
                  isSplit
                    ? "grid grid-cols-[1.05fr_1fr] items-center gap-5 p-5"
                    : "flex flex-col gap-3 p-4",
                  focusClass("hero"),
                )}
                style={{
                  backgroundColor: style.accentSoft,
                  borderRadius: `${style.radius}px`,
                }}
              >
                <div className="space-y-2">
                  {sec.badge ? (
                    <span
                      className="inline-block px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
                      style={{
                        backgroundColor: style.accent,
                        color: readableOn(style.accent),
                        borderRadius: btnRadius,
                      }}
                    >
                      <InlineEditableText
                        ariaLabel="Hero badge"
                        value={sec.badge}
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => onUpdateSection(sec.id, { badge: val })
                            : undefined
                        }
                      />
                    </span>
                  ) : null}
                  <h2
                    className={cn(
                      "font-semibold leading-[1.12] tracking-tight",
                      focusedStyleTarget === "text" && "rounded px-1 ring-2 ring-emerald-400",
                    )}
                    style={{
                      fontFamily: style.headingFont,
                      color: heroHeadingColor,
                      fontSize: isMobile
                        ? `${Math.max(17, Math.round(titleSizePx * 0.72))}px`
                        : isTablet
                          ? `${Math.round(titleSizePx * 0.88)}px`
                          : `${titleSizePx}px`,
                    }}
                  >
                    <InlineEditableText
                      ariaLabel="Hero heading"
                      value={sec.title}
                      multiline
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => onUpdateSection(sec.id, { title: val })
                          : undefined
                      }
                    />
                  </h2>
                  {sec.subtitle ? (
                    <p
                      className={cn(
                        focusedStyleTarget === "text" && "rounded px-1 ring-2 ring-emerald-400",
                      )}
                      style={{
                        color: heroMutedColor,
                        fontSize: isMobile ? `${Math.max(11, textSizePx - 3)}px` : `${Math.max(12, textSizePx - 1)}px`,
                        lineHeight: 1.5,
                      }}
                    >
                      <InlineEditableText
                        ariaLabel="Hero subtitle"
                        value={sec.subtitle}
                        multiline
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => onUpdateSection(sec.id, { subtitle: val })
                            : undefined
                        }
                      />
                    </p>
                  ) : null}
                  {sec.ctaLabel ? (
                    <div>
                      <span
                        className={cn(
                          "mt-1 inline-block font-medium",
                          isMobile ? "px-3.5 py-1.5 text-[10px]" : "px-4 py-2 text-xs",
                          focusClass("accent"),
                        )}
                        style={{
                          backgroundColor: btnBg,
                          color: btnText,
                          borderRadius: btnRadius,
                        }}
                      >
                        <InlineEditableText
                          ariaLabel="Hero button text"
                          value={sec.ctaLabel}
                          onSave={
                            interactive && onUpdateSection
                              ? (val) => onUpdateSection(sec.id, { ctaLabel: val })
                              : undefined
                          }
                        />
                      </span>
                    </div>
                  ) : null}
                </div>
                <CroppedMedia
                  template={template}
                  slot={sec.imageSlot}
                  alt={sec.title}
                  interactive={interactive}
                  className="w-full rounded-lg shadow-xs"
                  fallbackAspect="4 / 3"
                  compactOverlay={isMobile}
                  onUploadFile={
                    onUploadSectionPhoto && sec.imageSlot
                      ? (f) => onUploadSectionPhoto(sec.imageSlot!, f)
                      : undefined
                  }
                  onDeleteImage={
                    onDeleteSectionPhoto && sec.imageSlot
                      ? () => onDeleteSectionPhoto(sec.imageSlot!)
                      : undefined
                  }
                  onSaveMeta={
                    onSaveSectionMediaMeta && sec.imageSlot
                      ? (meta) => onSaveSectionMediaMeta(sec.imageSlot!, meta)
                      : undefined
                  }
                />
              </div>
            </section>
          );
        }

        if (sec.kind === "trust") {
          const items = sec.items ?? [];
          const icons = [Truck, ShieldCheck, CheckCircle2, Star];
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-2.5", !isMobile && "px-6 py-3", selectedRing(sec.id))}
            >
              <div
                className={cn(
                  "border p-3",
                  isMobile
                    ? "no-scrollbar flex gap-3 overflow-x-auto"
                    : items.length <= 2
                      ? "grid grid-cols-2 gap-2"
                      : items.length === 3
                        ? "grid grid-cols-3 gap-2"
                        : "grid grid-cols-4 gap-2",
                )}
                style={{
                  backgroundColor: surfaceBg,
                  borderColor: "rgba(128,128,128,0.16)",
                  borderRadius: `${style.radius}px`,
                }}
              >
                {items.map((item, idx) => {
                  const Icon = icons[idx % icons.length]!;
                  return (
                    <div
                      key={`${sec.id}-trust-${idx}`}
                      className={cn("flex items-start gap-2 text-left", isMobile && "min-w-[130px] shrink-0")}
                    >
                      <Icon className="mt-0.5 size-3.5 shrink-0" style={{ color: style.accent }} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10px] font-semibold">
                          <InlineEditableText
                            ariaLabel={`Trust label ${item.label}`}
                            value={item.label}
                            onSave={
                              interactive && onUpdateSection
                                ? (val) => updateSectionItem(sec, idx, { label: val })
                                : undefined
                            }
                          />
                        </p>
                        {item.sub ? (
                          <p className="truncate text-[9px]" style={{ color: mutedColor }}>
                            <InlineEditableText
                              ariaLabel={`Trust subtitle ${item.label}`}
                              value={item.sub}
                              onSave={
                                interactive && onUpdateSection
                                  ? (val) => updateSectionItem(sec, idx, { sub: val })
                                  : undefined
                              }
                            />
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        }

        if (sec.kind === "categories") {
          const items = sec.items ?? [];
          const isCircle = sec.layout === "circle";
          const isArch = sec.layout === "arch";
          const isDarkCards = sec.layout === "dark-cards";
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              <h3
                className={cn("mb-3 font-semibold", isMobile ? "text-sm" : "text-lg")}
                style={{ fontFamily: style.headingFont }}
              >
                <InlineEditableText
                  ariaLabel="Categories section heading"
                  value={sec.title}
                  onSave={
                    interactive && onUpdateSection
                      ? (val) => onUpdateSection(sec.id, { title: val })
                      : undefined
                  }
                />
              </h3>
              <div
                className={cn(
                  isMobile
                    ? "no-scrollbar flex gap-2.5 overflow-x-auto pb-1"
                    : cn(
                        "grid gap-2.5",
                        items.length >= 5
                          ? "grid-cols-5"
                          : items.length === 4
                            ? "grid-cols-4"
                            : "grid-cols-3",
                      ),
                )}
              >
                {items.map((c, idx) => (
                  <div
                    key={`${sec.id}-cat-${idx}`}
                    className={cn(
                      "overflow-hidden p-2 text-center transition-transform hover:-translate-y-0.5",
                      isMobile && "w-[104px] shrink-0",
                      isDarkCards && "text-white",
                    )}
                    style={{
                      backgroundColor: isDarkCards ? darkBg : surfaceBg,
                      border: isCircle ? "none" : "1px solid rgba(128,128,128,0.16)",
                      borderRadius: isArch ? "999px 999px 10px 10px" : `${style.radius}px`,
                    }}
                  >
                    <CroppedMedia
                      template={template}
                      slot={c.imageSlot}
                      alt={c.label}
                      circle={isCircle}
                      compactOverlay
                      interactive={interactive}
                      className={cn(
                        "w-full",
                        isCircle
                          ? "mx-auto max-w-[76px]"
                          : isArch
                            ? "rounded-t-full"
                            : "rounded-md",
                      )}
                      fallbackAspect="1 / 1"
                      onUploadFile={
                        onUploadSectionPhoto && c.imageSlot
                          ? (f) => onUploadSectionPhoto(c.imageSlot!, f)
                          : undefined
                      }
                      onDeleteImage={
                        onDeleteSectionPhoto && c.imageSlot
                          ? () => onDeleteSectionPhoto(c.imageSlot!)
                          : undefined
                      }
                      onSaveMeta={
                        onSaveSectionMediaMeta && c.imageSlot
                          ? (meta) => onSaveSectionMediaMeta(c.imageSlot!, meta)
                          : undefined
                      }
                    />
                    <p className="mt-1.5 truncate text-[10px] font-medium">
                      <InlineEditableText
                        ariaLabel={`Category ${c.label}`}
                        value={c.label}
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => updateSectionItem(sec, idx, { label: val })
                            : undefined
                        }
                      />
                    </p>
                    {c.sub ? (
                      <p className="truncate text-[9px] opacity-70">
                        <InlineEditableText
                          ariaLabel={`Category subtitle ${c.label}`}
                          value={c.sub}
                          onSave={
                            interactive && onUpdateSection
                              ? (val) => updateSectionItem(sec, idx, { sub: val })
                              : undefined
                          }
                        />
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (sec.kind === "products") {
          const isDarkShelf = sec.layout === "dark-shelf";
          const colsClass = isMobile
            ? "grid-cols-2"
            : sec.layout === "grid-2"
              ? "grid-cols-2"
              : sec.layout === "grid-3"
                ? "grid-cols-3"
                : "grid-cols-4";
          const hasSampleLeft = template.sampleProducts.some((p) => isProductSample(p));
          const featuredProducts = template.sampleProducts.filter((p) => Boolean(p.featured));
          const otherProducts = template.sampleProducts.filter((p) => !p.featured);

          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
              style={isDarkShelf ? { backgroundColor: darkBg, color: "#ffffff" } : undefined}
            >
              {renderSectionToolbar(sec)}

              {featuredProducts.length > 0 ? (
                <div className="mb-4 rounded-xl border border-amber-400/35 bg-amber-500/[0.06] p-2.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p
                      className="flex items-center gap-1.5 font-semibold"
                      style={{
                        fontFamily: style.headingFont,
                        fontSize: isMobile ? "13px" : "15px",
                      }}
                    >
                      <Star className="size-3.5 fill-amber-400 text-amber-500" />
                      {tEditor(locale, "featuredBestSellers")}
                    </p>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold text-amber-900">
                      {featuredProducts.length}
                    </span>
                  </div>
                  <div className={cn("grid gap-2.5", colsClass)}>
                    {featuredProducts.map((p) => renderProductCard(p, isDarkShelf))}
                  </div>
                </div>
              ) : null}

              {interactive && hasSampleLeft && !isMobile ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-current/25 px-2.5 py-1.5 text-[10px]"
                >
                  <span className="opacity-85">Replace all sample products with your catalog</span>
                  <div className="flex items-center gap-1.5">
                    {onChangeCollection ? (
                      <select
                        aria-label="Choose collection"
                        value={template.activeCollection ?? "Best Sellers"}
                        onChange={(e) => onChangeCollection(e.target.value)}
                        className="rounded border border-current/20 bg-transparent px-1.5 py-0.5 text-[10px]"
                      >
                        <option value="Best Sellers" className="text-zinc-900">Best Sellers</option>
                        <option value="New Arrivals" className="text-zinc-900">New Arrivals</option>
                        <option value="Festive Edit" className="text-zinc-900">Festive Edit</option>
                        <option value="All Catalog" className="text-zinc-900">All Catalog</option>
                      </select>
                    ) : null}
                    {onChangeColumns ? (
                      <span className="inline-flex rounded border border-current/20 p-0.5 text-[9px]">
                        {([2, 3, 4] as const).map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => onChangeColumns(sec.id, n)}
                            className={cn(
                              "rounded px-1.5 py-0.5",
                              (sec.layout === `grid-${n}` || (n === 4 && !sec.layout?.startsWith("grid-"))) &&
                                "bg-current/15 font-semibold",
                            )}
                          >
                            {n} col
                          </button>
                        ))}
                      </span>
                    ) : null}
                    {onAddProductClick ? (
                      <button
                        type="button"
                        onClick={onAddProductClick}
                        className="inline-flex items-center gap-0.5 rounded px-2 py-0.5 font-medium"
                        style={{ backgroundColor: btnBg, color: btnText }}
                      >
                        <Plus className="size-2.5" /> Add product
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="mb-3 flex items-center justify-between gap-2">
                <h3
                  className={cn("font-semibold", isMobile ? "text-sm" : "text-lg")}
                  style={{ fontFamily: style.headingFont }}
                >
                  <InlineEditableText
                    ariaLabel="Products section heading"
                    value={sec.title}
                    onSave={
                      interactive && onUpdateSection
                        ? (val) => onUpdateSection(sec.id, { title: val })
                        : undefined
                    }
                  />
                </h3>
                {sec.ctaLabel ? (
                  <span className="text-[10px] font-medium underline opacity-75">
                    <InlineEditableText
                      ariaLabel="Products view all link"
                      value={sec.ctaLabel}
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => onUpdateSection(sec.id, { ctaLabel: val })
                          : undefined
                      }
                    />
                  </span>
                ) : null}
              </div>
              {template.sampleProducts.length === 0 ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-current/25 py-8 text-center"
                >
                  <ShoppingBag className="size-6 opacity-45" />
                  <p className="text-xs font-medium opacity-80">
                    {tEditor(locale, "addFirstProductTitle")}
                  </p>
                  {interactive && onAddProductClick ? (
                    <button
                      type="button"
                      onClick={onAddProductClick}
                      className="rounded-lg px-3.5 py-2 text-xs font-semibold"
                      style={{ backgroundColor: btnBg, color: btnText, borderRadius: btnRadius }}
                    >
                      {tEditor(locale, "addFirstProductButton")}
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className={cn("grid gap-2.5", colsClass)}>
                  {(featuredProducts.length > 0 ? otherProducts : template.sampleProducts).map((p) =>
                    renderProductCard(p, isDarkShelf),
                  )}
                </div>
              )}
            </section>
          );
        }

        if (sec.kind === "split-banner" || sec.kind === "editorial") {
          const isDarkBanner = sec.layout === "dark";
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              <div
                className={cn(
                  "overflow-hidden",
                  !isMobile ? "grid grid-cols-2 items-center gap-4 p-5" : "space-y-3 p-3.5",
                )}
                style={{
                  backgroundColor: isDarkBanner ? darkBg : style.accentSoft,
                  color: isDarkBanner ? "#ffffff" : style.text,
                  borderRadius: `${style.radius}px`,
                }}
              >
                <div className="space-y-1.5">
                  {sec.badge ? (
                    <span className="text-[9px] font-semibold uppercase tracking-widest opacity-75">
                      <InlineEditableText
                        ariaLabel="Banner badge"
                        value={sec.badge}
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => onUpdateSection(sec.id, { badge: val })
                            : undefined
                        }
                      />
                    </span>
                  ) : null}
                  <h3
                    className={cn("font-semibold leading-snug", isMobile ? "text-sm" : "text-lg")}
                    style={{ fontFamily: style.headingFont }}
                  >
                    <InlineEditableText
                      ariaLabel="Banner heading"
                      value={sec.title}
                      multiline
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => onUpdateSection(sec.id, { title: val })
                          : undefined
                      }
                    />
                  </h3>
                  {sec.subtitle ? (
                    <p className="text-[11px] opacity-80">
                      <InlineEditableText
                        ariaLabel="Banner subtitle"
                        value={sec.subtitle}
                        multiline
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => onUpdateSection(sec.id, { subtitle: val })
                            : undefined
                        }
                      />
                    </p>
                  ) : null}
                  {sec.ctaLabel ? (
                    <div>
                      <span
                        className="mt-1 inline-block px-3 py-1.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: isDarkBanner ? "#ffffff" : btnBg,
                          color: isDarkBanner ? darkBg : btnText,
                          borderRadius: btnRadius,
                        }}
                      >
                        <InlineEditableText
                          ariaLabel="Banner button text"
                          value={sec.ctaLabel}
                          onSave={
                            interactive && onUpdateSection
                              ? (val) => onUpdateSection(sec.id, { ctaLabel: val })
                              : undefined
                          }
                        />
                      </span>
                    </div>
                  ) : null}
                </div>
                <CroppedMedia
                  template={template}
                  slot={sec.imageSlot}
                  alt={sec.title}
                  interactive={interactive}
                  className={cn("w-full", sec.layout === "arch" ? "rounded-t-full" : "rounded-lg")}
                  fallbackAspect="4 / 3"
                  compactOverlay={isMobile}
                  onUploadFile={
                    onUploadSectionPhoto && sec.imageSlot
                      ? (f) => onUploadSectionPhoto(sec.imageSlot!, f)
                      : undefined
                  }
                  onDeleteImage={
                    onDeleteSectionPhoto && sec.imageSlot
                      ? () => onDeleteSectionPhoto(sec.imageSlot!)
                      : undefined
                  }
                  onSaveMeta={
                    onSaveSectionMediaMeta && sec.imageSlot
                      ? (meta) => onSaveSectionMediaMeta(sec.imageSlot!, meta)
                      : undefined
                  }
                />
              </div>
            </section>
          );
        }

        if (sec.kind === "testimonials") {
          const items = sec.items ?? [];
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              <h3
                className={cn("mb-3 font-semibold", isMobile ? "text-sm" : "text-lg")}
                style={{ fontFamily: style.headingFont }}
              >
                <InlineEditableText
                  ariaLabel="Testimonials heading"
                  value={sec.title}
                  onSave={
                    interactive && onUpdateSection
                      ? (val) => onUpdateSection(sec.id, { title: val })
                      : undefined
                  }
                />
              </h3>
              <div
                className={cn(
                  isMobile
                    ? "no-scrollbar flex gap-2.5 overflow-x-auto pb-1"
                    : "grid grid-cols-3 gap-2.5",
                )}
              >
                {items.map((t, idx) => (
                  <div
                    key={`${sec.id}-rev-${idx}`}
                    className={cn("border p-3 text-[10px]", isMobile && "min-w-[200px] shrink-0")}
                    style={{
                      backgroundColor: surfaceBg,
                      borderColor: "rgba(128,128,128,0.16)",
                      borderRadius: `${style.radius}px`,
                    }}
                  >
                    <div className="mb-1 flex items-center gap-0.5 text-amber-400">
                      <Star className="size-2.5 fill-current" />
                      <Star className="size-2.5 fill-current" />
                      <Star className="size-2.5 fill-current" />
                      <Star className="size-2.5 fill-current" />
                      <Star className="size-2.5 fill-current" />
                    </div>
                    <p className="opacity-85">
                      “
                      <InlineEditableText
                        ariaLabel={`Review quote from ${t.label}`}
                        value={t.sub ?? ""}
                        multiline
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => updateSectionItem(sec, idx, { sub: val })
                            : undefined
                        }
                      />
                      ”
                    </p>
                    <p className="mt-1.5 font-semibold">
                      —{" "}
                      <InlineEditableText
                        ariaLabel={`Reviewer name ${t.label}`}
                        value={t.label}
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => updateSectionItem(sec, idx, { label: val })
                            : undefined
                        }
                      />
                    </p>
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (sec.kind === "journal") {
          const items = sec.items ?? [];
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              <h3
                className={cn("mb-3 font-semibold", isMobile ? "text-sm" : "text-lg")}
                style={{ fontFamily: style.headingFont }}
              >
                <InlineEditableText
                  ariaLabel="Journal heading"
                  value={sec.title}
                  onSave={
                    interactive && onUpdateSection
                      ? (val) => onUpdateSection(sec.id, { title: val })
                      : undefined
                  }
                />
              </h3>
              <div
                className={cn(
                  isMobile
                    ? "no-scrollbar flex gap-2.5 overflow-x-auto pb-1"
                    : "grid grid-cols-3 gap-2.5",
                )}
              >
                {items.map((j, idx) => (
                  <div
                    key={`${sec.id}-jnl-${idx}`}
                    className={cn("overflow-hidden border", isMobile && "w-[170px] shrink-0")}
                    style={{
                      backgroundColor: surfaceBg,
                      borderColor: "rgba(128,128,128,0.16)",
                      borderRadius: `${style.radius}px`,
                    }}
                  >
                    <CroppedMedia
                      template={template}
                      slot={j.imageSlot}
                      alt={j.label}
                      interactive={interactive}
                      fallbackAspect="4 / 3"
                      compactOverlay={isMobile}
                      onUploadFile={
                        onUploadSectionPhoto && j.imageSlot
                          ? (f) => onUploadSectionPhoto(j.imageSlot!, f)
                          : undefined
                      }
                      onDeleteImage={
                        onDeleteSectionPhoto && j.imageSlot
                          ? () => onDeleteSectionPhoto(j.imageSlot!)
                          : undefined
                      }
                      onSaveMeta={
                        onSaveSectionMediaMeta && j.imageSlot
                          ? (meta) => onSaveSectionMediaMeta(j.imageSlot!, meta)
                          : undefined
                      }
                    />
                    <div className="p-2.5">
                      {j.sub ? (
                        <p className="text-[8px] font-semibold uppercase tracking-wider opacity-65">
                          <InlineEditableText
                            ariaLabel={`Journal tag ${j.label}`}
                            value={j.sub}
                            onSave={
                              interactive && onUpdateSection
                                ? (val) => updateSectionItem(sec, idx, { sub: val })
                                : undefined
                            }
                          />
                        </p>
                      ) : null}
                      <p className="mt-0.5 text-[11px] font-medium">
                        <InlineEditableText
                          ariaLabel={`Journal title ${j.label}`}
                          value={j.label}
                          onSave={
                            interactive && onUpdateSection
                              ? (val) => updateSectionItem(sec, idx, { label: val })
                              : undefined
                          }
                        />
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (sec.kind === "text") {
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              {renderSectionToolbar(sec)}
              <div
                className={cn("border p-4 space-y-2", focusClass("surface"))}
                style={{
                  backgroundColor: surfaceBg,
                  borderColor: "rgba(128,128,128,0.18)",
                  borderRadius: `${style.radius}px`,
                }}
              >
                <h3
                  className={cn("font-semibold", isMobile ? "text-sm" : "text-lg")}
                  style={{ fontFamily: style.headingFont }}
                >
                  <InlineEditableText
                    ariaLabel={`Text heading ${sec.title}`}
                    value={sec.title}
                    onSave={
                      interactive && onUpdateSection
                        ? (val) => onUpdateSection(sec.id, { title: val })
                        : undefined
                    }
                  />
                </h3>
                <p className="text-xs leading-relaxed opacity-85">
                  <InlineEditableText
                    ariaLabel={`Text body ${sec.title}`}
                    value={sec.subtitle ?? "Tap to write your store story, offer details, or policies."}
                    multiline
                    onSave={
                      interactive && onUpdateSection
                        ? (val) => onUpdateSection(sec.id, { subtitle: val })
                        : undefined
                    }
                  />
                </p>
              </div>
            </section>
          );
        }

        if (sec.kind === "gallery") {
          const items = sec.items ?? [];
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              {renderSectionToolbar(sec)}
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3
                  className={cn("font-semibold", isMobile ? "text-sm" : "text-lg")}
                  style={{ fontFamily: style.headingFont }}
                >
                  <InlineEditableText
                    ariaLabel="Gallery heading"
                    value={sec.title}
                    onSave={
                      interactive && onUpdateSection
                        ? (val) => onUpdateSection(sec.id, { title: val })
                        : undefined
                    }
                  />
                </h3>
                {interactive && onAddPictureToGallery ? (
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-current/25 px-2 py-1 text-[10px] font-medium hover:bg-current/5"
                  >
                    <ImagePlus className="size-3" /> {tEditor(locale, "addPicture")}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        onAddPictureToGallery(sec.id, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                ) : null}
              </div>
              <div className={cn("grid gap-2.5", isMobile ? "grid-cols-2" : "grid-cols-3")}>
                {items.map((item, idx) => (
                  <div
                    key={`${sec.id}-gal-${idx}`}
                    className="relative overflow-hidden border p-1.5"
                    style={{
                      backgroundColor: surfaceBg,
                      borderColor: "rgba(128,128,128,0.16)",
                      borderRadius: `${style.radius}px`,
                    }}
                  >
                    <CroppedMedia
                      template={template}
                      slot={item.imageSlot}
                      customImage={item.customUrl}
                      alt={item.label}
                      interactive={interactive}
                      fallbackAspect="4 / 3"
                      compactOverlay={isMobile}
                      onUploadFile={
                        onAddPictureToGallery
                          ? (f) => {
                              const reader = new FileReader();
                              reader.onload = () =>
                                updateSectionItem(sec, idx, { customUrl: String(reader.result) });
                              reader.readAsDataURL(f);
                            }
                          : undefined
                      }
                      onDeleteImage={
                        onDeleteSectionItem ? () => onDeleteSectionItem(sec.id, idx) : undefined
                      }
                    />
                    <div className="mt-1 flex items-center justify-between gap-1 px-0.5 text-[10px]">
                      <span className="truncate font-medium">
                        <InlineEditableText
                          ariaLabel={`Photo caption ${item.label}`}
                          value={item.label}
                          onSave={
                            interactive && onUpdateSection
                              ? (val) => updateSectionItem(sec, idx, { label: val })
                              : undefined
                          }
                        />
                      </span>
                      {interactive && onDeleteSectionItem ? (
                        <button
                          type="button"
                          aria-label={`Delete photo ${item.label}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSectionItem(sec.id, idx);
                          }}
                          className="text-red-500 opacity-75 hover:opacity-100"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (sec.kind === "contact") {
          const emailVal = template.contact?.email || "hello@yourstore.in";
          const phoneVal = template.contact?.phone || "+91 98765 43210";
          const addrVal = template.contact?.address || "Bengaluru, India";
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              {renderSectionToolbar(sec)}
              <div
                className="border p-4 space-y-2.5"
                style={{
                  backgroundColor: surfaceBg,
                  borderColor: "rgba(128,128,128,0.18)",
                  borderRadius: `${style.radius}px`,
                }}
              >
                <h3
                  className={cn("font-semibold", isMobile ? "text-sm" : "text-lg")}
                  style={{ fontFamily: style.headingFont }}
                >
                  <InlineEditableText
                    ariaLabel="Contact heading"
                    value={sec.title}
                    onSave={
                      interactive && onUpdateSection
                        ? (val) => onUpdateSection(sec.id, { title: val })
                        : undefined
                    }
                  />
                </h3>
                <div className="grid gap-2 text-xs sm:grid-cols-3">
                  <div className="flex items-center gap-1.5 opacity-85">
                    <Phone className="size-3.5 shrink-0" style={{ color: style.accent }} />
                    <InlineEditableText
                      ariaLabel="Store contact phone"
                      value={phoneVal}
                      onSave={
                        interactive && onUpdateContact
                          ? (val) => onUpdateContact({ phone: val })
                          : undefined
                      }
                    />
                  </div>
                  <div className="flex items-center gap-1.5 opacity-85">
                    <Mail className="size-3.5 shrink-0" style={{ color: style.accent }} />
                    <InlineEditableText
                      ariaLabel="Store contact email"
                      value={emailVal}
                      onSave={
                        interactive && onUpdateContact
                          ? (val) => onUpdateContact({ email: val })
                          : undefined
                      }
                    />
                  </div>
                  <div className="flex items-center gap-1.5 opacity-85">
                    <MapPin className="size-3.5 shrink-0" style={{ color: style.accent }} />
                    <InlineEditableText
                      ariaLabel="Store contact address"
                      value={addrVal}
                      onSave={
                        interactive && onUpdateContact
                          ? (val) => onUpdateContact({ address: val })
                          : undefined
                      }
                    />
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (sec.kind === "newsletter") {
          return (
            <section
              key={sec.id}
              onClick={wrapClick(sec)}
              className={cn("px-4 py-3", !isMobile && "px-6 py-4", selectedRing(sec.id))}
            >
              <div
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-white"
                style={{ backgroundColor: darkBg, borderRadius: `${style.radius}px` }}
              >
                <div className="min-w-0 flex-1">
                  <p
                    className="flex items-center gap-1.5 text-xs font-semibold"
                    style={{ fontFamily: style.headingFont }}
                  >
                    <Mail className="size-3.5 shrink-0" />
                    <InlineEditableText
                      ariaLabel="Newsletter heading"
                      value={sec.title}
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => onUpdateSection(sec.id, { title: val })
                          : undefined
                      }
                    />
                  </p>
                  {sec.subtitle ? (
                    <p className="mt-0.5 text-[10px] opacity-80">
                      <InlineEditableText
                        ariaLabel="Newsletter subtitle"
                        value={sec.subtitle}
                        onSave={
                          interactive && onUpdateSection
                            ? (val) => onUpdateSection(sec.id, { subtitle: val })
                            : undefined
                        }
                      />
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    aria-label="Newsletter email"
                    className="h-7 w-36 bg-white/95 px-2.5 text-[10px] text-zinc-900 placeholder:text-zinc-500"
                    style={{ borderRadius: btnRadius }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSubscribe?.(email);
                      setEmail("");
                    }}
                    className="h-7 px-3 text-[10px] font-medium"
                    style={{
                      backgroundColor: style.accent,
                      color: "#ffffff",
                      borderRadius: btnRadius,
                    }}
                  >
                    {sec.ctaLabel || "Subscribe"}
                  </button>
                </div>
              </div>
            </section>
          );
        }

        const footerCols = template.footerColumns ?? [
          { title: "Shop", links: ["All Products", "New Arrivals", "Best Sellers"] },
          { title: "Support", links: ["Shipping Policy", "Returns", "Track Order"] },
        ];
        const socials = [
          template.socialLinks?.instagram ? "Instagram" : null,
          template.socialLinks?.facebook ? "Facebook" : null,
          template.socialLinks?.x ? "X" : null,
          template.socialLinks?.youtube ? "YouTube" : null,
          template.socialLinks?.pinterest ? "Pinterest" : null,
          template.socialLinks?.tiktok ? "TikTok" : null,
        ].filter((s): s is string => Boolean(s));

        return (
          <footer
            key={sec.id}
            onClick={wrapClick(sec)}
            className={cn("mt-2 px-4 py-5 text-white", !isMobile && "px-6", selectedRing(sec.id))}
            style={{ backgroundColor: darkBg }}
          >
            <div className={cn("grid gap-4", isMobile ? "grid-cols-1" : "grid-cols-3")}>
              <div>
                <p className="text-sm font-semibold" style={{ fontFamily: style.headingFont }}>
                  <InlineEditableText
                    ariaLabel="Footer brand title"
                    value={sec.title || template.name}
                    onSave={
                      interactive && onUpdateSection
                        ? (val) => onUpdateSection(sec.id, { title: val })
                        : undefined
                    }
                  />
                </p>
                {sec.subtitle ? (
                  <p className="mt-1 text-[10px] opacity-75">
                    <InlineEditableText
                      ariaLabel="Footer tagline"
                      value={sec.subtitle}
                      onSave={
                        interactive && onUpdateSection
                          ? (val) => onUpdateSection(sec.id, { subtitle: val })
                          : undefined
                      }
                    />
                  </p>
                ) : null}
                {template.contact?.email || template.contact?.phone || template.contact?.address ? (
                  <div className="mt-2 space-y-0.5 text-[9.5px] opacity-75">
                    {template.contact.email ? <p>{template.contact.email}</p> : null}
                    {template.contact.phone ? <p>{template.contact.phone}</p> : null}
                    {template.contact.address ? <p>{template.contact.address}</p> : null}
                  </div>
                ) : null}
              </div>

              {footerCols.map((col, idx) => (
                <div key={`${col.title}-${idx}`} className="text-[10px]">
                  <p className="font-semibold opacity-95">{col.title}</p>
                  <ul className="mt-1.5 space-y-1 opacity-75">
                    {col.links.map((lnk) => (
                      <li key={lnk}>{lnk}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-[9px] opacity-70">
              <span>© 2026 {template.name} · Powered by STORVA</span>
              <div className="flex flex-wrap gap-2">
                {(socials.length > 0 ? socials : ["Instagram", "Facebook"]).map((s) => (
                  <span key={s} className="rounded border border-white/20 px-1.5 py-0.5">
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </footer>
        );
      })}
      {interactive && (onAddProductClick || onAddTextSection || onAddPictureToGallery || onOpenAddSection) ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center justify-center gap-1.5 border-t border-dashed border-current/25 bg-black/[0.03] px-3 py-2.5 text-[10px]"
        >
          {onAddProductClick ? (
            <button
              type="button"
              onClick={onAddProductClick}
              className="inline-flex items-center gap-1 rounded-md border border-current/20 bg-white px-2 py-1 font-medium text-zinc-900 shadow-xs hover:bg-zinc-50"
            >
              {tEditor(locale, "addProduct")}
            </button>
          ) : null}
          {onAddTextSection ? (
            <button
              type="button"
              onClick={onAddTextSection}
              className="inline-flex items-center gap-1 rounded-md border border-current/20 bg-white px-2 py-1 font-medium text-zinc-900 shadow-xs hover:bg-zinc-50"
            >
              {tEditor(locale, "addText")}
            </button>
          ) : null}
          {onAddPictureToGallery ? (
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-current/20 bg-white px-2 py-1 font-medium text-zinc-900 shadow-xs hover:bg-zinc-50">
              {tEditor(locale, "addPicture")}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  onAddPictureToGallery(null, e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          ) : null}
          {onOpenAddSection ? (
            <button
              type="button"
              onClick={onOpenAddSection}
              className="inline-flex items-center gap-1 rounded-md border border-current/20 bg-white px-2 py-1 font-medium text-zinc-900 shadow-xs hover:bg-zinc-50"
            >
              {tEditor(locale, "addSection")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
