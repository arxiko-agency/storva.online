import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  Lock,
  Monitor,
  Tablet,
  Smartphone,
  Save,
  Rocket,
  ExternalLink,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  History,
  RotateCcw,
  AlertTriangle,
  Upload,
  X,
  Check,
  RefreshCw,
  Undo2,
  Redo2,
  Sparkles,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StorefrontView, type SFProduct } from "@/components/storefront-view";
import { SortableList } from "@/components/sortable-list";

const AiDesignPanel = lazy(() =>
  import("@/components/ai-design-panel").then((m) => ({ default: m.AiDesignPanel })),
);
import {
  getThemeEditor,
  saveThemeDraft,
  publishTheme,
  restoreThemeVersion,
  deleteThemeVersion,
  signOwnImage,
} from "@/lib/theme.functions";
import { resolveStorefrontUrls } from "@/lib/domain-rules";
import {
  FONT_OPTIONS,
  PAGE_TEMPLATES,
  PALETTES,
  PRESETS,
  SECTION_LABELS,
  SECTION_TYPES,
  applyPalette,
  applyPreset,
  canUsePresetForPlan,
  contrastWarnings,
  newId,
  presetTier,
  sectionSchema,
  stripPremiumThemeFeatures,
  themeFeaturesForPlan,
  themeSchema,
  type Theme,
  type ThemeSection,
  type SectionType,
  type NavLink,
  type ShopPage,
} from "@/lib/theme-rules";
import { PHOTO_TEMPLATES, applyPhotoTemplateToTheme } from "@/lib/template-catalog";
import { TemplateGalleryModal } from "@/components/template-gallery-modal";
import { uploadImage } from "@/lib/upload-image";

type Device = "desktop" | "tablet" | "mobile";
const WIDTH: Record<Device, string> = { desktop: "100%", tablet: "768px", mobile: "390px" };
type Editor = Awaited<ReturnType<typeof getThemeEditor>>;
const ALL_FONTS_HREF = `https://fonts.googleapis.com/css2?${FONT_OPTIONS.map((f) => `family=${f.replace(/ /g, "+")}:wght@400;600;700`).join("&")}&display=swap`;

type AccordionSectionKey = "look" | "header" | "sections" | "menu" | "grid" | "pages" | "footer" | "versions" | "ai";

const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <label className="grid gap-1.5 text-xs">
    <span className="font-medium text-[#1A1A1A]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#616161]">{hint}</span>}
  </label>
);

const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-[36px] items-center justify-between gap-3 text-xs text-[#1A1A1A]">
    <span>{label}</span>
    <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
  </label>
);

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid gap-1.5 text-xs">
      <span className="font-medium text-[#1A1A1A]">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <Button
            key={String(o.value)}
            type="button"
            size="sm"
            role="radio"
            aria-checked={value === o.value}
            variant={value === o.value ? "default" : "outline"}
            onClick={() => onChange(o.value)}
            className={
              value === o.value
                ? "h-8 bg-[#163832] px-2.5 text-xs text-white hover:bg-[#235347]"
                : "h-8 border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
            }
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className="grid gap-1 text-xs">
      <span className="font-medium text-[#1A1A1A]">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} colour picker`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-9 shrink-0 cursor-pointer rounded-md border border-[#E3E3E3] bg-white p-0.5"
        />
        <Input
          aria-label={`${label} hex code`}
          value={text}
          maxLength={7}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setText(v);
            if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toLowerCase());
          }}
          className="h-9 min-w-0 flex-1 border-[#E3E3E3] bg-white font-mono text-xs text-[#1A1A1A]"
        />
      </div>
    </div>
  );
}

function ImageField({
  label,
  path,
  images,
  onChange,
  onSigned,
}: {
  label: string;
  path: string;
  images: Record<string, string>;
  onChange: (p: string) => void;
  onSigned: (p: string, url: string) => void;
}) {
  const sign = useServerFn(signOwnImage);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const p = await uploadImage(file);
      const { url } = await sign({ data: { path: p } });
      if (url) onSigned(p, url);
      onChange(p);
      toast.success("Image uploaded.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="grid gap-1.5 text-xs">
      <span className="font-medium text-[#1A1A1A]">{label}</span>
      <div className="flex items-center gap-2">
        {path && images[path] ? (
          <img src={images[path]} alt="" className="size-12 rounded-lg border border-[#E3E3E3] object-cover" />
        ) : (
          <div className="flex size-12 items-center justify-center rounded-lg border border-dashed border-[#C9CCCF] bg-[#F6F6F7] text-[11px] text-[#8A8A8A]">
            None
          </div>
        )}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          aria-label={`Upload ${label}`}
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="h-8 border-[#E3E3E3] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
        >
          {busy ? <Loader2 className="animate-spin" /> : <Upload />}Upload
        </Button>
        {path && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange("")}
            className="h-8 border-[#E3E3E3] bg-white text-xs text-[#616161] hover:text-[#1A1A1A]"
          >
            <X />Remove
          </Button>
        )}
      </div>
    </div>
  );
}

function AccordionSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-[#E3E3E3] last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-semibold text-[#1A1A1A] transition-colors hover:bg-[#F6F6F7]"
      >
        <span>{title}</span>
        {open ? <ChevronDown className="size-4 text-[#616161]" /> : <ChevronRight className="size-4 text-[#616161]" />}
      </button>
      {open && <div className="grid gap-4 border-t border-[#E3E3E3] bg-white px-4 py-4">{children}</div>}
    </div>
  );
}

export function ThemeDesigner() {
  const load = useServerFn(getThemeEditor);
  const q = useQuery({
    queryKey: ["theme-editor"],
    queryFn: () => load(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  if (q.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading store editor">
        <div className="sv-skel h-12 w-full rounded-lg" />
        <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="sv-card space-y-3">
            <div className="sv-skel h-10 w-full" />
            <div className="sv-skel h-64 w-full" />
          </div>
          <div className="sv-card">
            <div className="sv-skel h-[60vh] w-full" />
          </div>
        </div>
      </div>
    );
  }
  if (q.error || !q.data) {
    return (
      <div role="alert" className="sv-card mx-auto max-w-xl p-8 text-center">
        <p className="text-sm text-[#991B1B]">{q.error?.message ?? "Store customizer is unavailable right now."}</p>
        <Button className="mt-4" variant="outline" onClick={() => q.refetch()}>
          <RefreshCw />Try again
        </Button>
      </div>
    );
  }
  return <DesignerBody data={q.data} />;
}

function DesignerBody({ data }: { data: Editor }) {
  const client = useQueryClient();
  const save = useServerFn(saveThemeDraft);
  const publish = useServerFn(publishTheme);
  const restore = useServerFn(restoreThemeVersion);
  const remove = useServerFn(deleteThemeVersion);

  const [theme, setThemeState] = useState<Theme>(data.draft);
  const [undoStack, setUndoStack] = useState<Theme[]>([]);
  const [redoStack, setRedoStack] = useState<Theme[]>([]);
  const [lastSaved, setLastSaved] = useState<Theme>(data.draft);
  const [images, setImages] = useState<Record<string, string>>(data.images);
  const [device, setDevice] = useState<Device>(() => (typeof window !== "undefined" && window.innerWidth < 768 ? "mobile" : "desktop"));
  const [mobileShowPreview, setMobileShowPreview] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [openSection, setOpenSection] = useState<AccordionSectionKey | null>("look");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [versionName, setVersionName] = useState("");
  const [busy, setBusy] = useState("");
  const [previewVersion, setPreviewVersion] = useState<Editor["versions"][number] | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [previewPage, setPreviewPage] = useState<string | null>(null);
  const [selectedPage, setSelectedPage] = useState<string | null>(null);
  const [aiPreviewTheme, setAiPreviewTheme] = useState<Theme | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);

  const setTheme = (fn: (t: Theme) => Theme) => {
    setAiPreviewTheme(null);
    setThemeState((prev) => {
      const next = fn(prev);
      setUndoStack((s) => [...s.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
    setDirty(true);
  };

  function applyExternalTheme(next: Theme) {
    setAiPreviewTheme(null);
    setUndoStack((s) => [...s.slice(-39), theme]);
    setRedoStack([]);
    setThemeState(next);
    setLastSaved(next);
    setDirty(false);
    setSavedAt(new Date().toISOString());
  }

  function undo() {
    setUndoStack((s) => {
      if (!s.length) return s;
      const prev = s[s.length - 1]!;
      setRedoStack((r) => [...r.slice(-39), theme]);
      setThemeState(prev);
      setDirty(true);
      return s.slice(0, -1);
    });
  }

  function redo() {
    setRedoStack((r) => {
      if (!r.length) return r;
      const next = r[r.length - 1]!;
      setUndoStack((s) => [...s.slice(-39), theme]);
      setThemeState(next);
      setDirty(true);
      return r.slice(0, -1);
    });
  }

  const warnings = useMemo(() => contrastWarnings(theme.colors), [theme.colors]);
  const isPremium = data.entitlements.isPremium;
  const planId = data.entitlements.planId;
  const canUseGrowth = data.entitlements.canUseGrowthTemplates;
  const lockedFeatures = useMemo(() => themeFeaturesForPlan(theme, planId), [planId, theme]);
  const products: SFProduct[] = data.products;
  const categories = useMemo(() => [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))], [products]);

  // Autosave the draft 1.5 s after the last change when current settings are permitted by plan.
  useEffect(() => {
    if (!dirty || lockedFeatures.length > 0) return;
    const t = setTimeout(() => {
      void saveDraft(true);
    }, 1500);
    return () => clearTimeout(t);
  }, [theme, dirty, lockedFeatures.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveDraft(quiet = false) {
    const parsed = themeSchema.safeParse(theme);
    if (!parsed.success) {
      if (!quiet) toast.error(parsed.error.issues[0]?.message ?? "Check your design settings.");
      return false;
    }
    setSaving(true);
    try {
      const r = await save({ data: { theme: parsed.data } });
      setDirty(false);
      setLastSaved(parsed.data);
      setSavedAt(r.savedAt);
      if (!quiet) toast.success("Changes saved.");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function doPublish() {
    const parsed = themeSchema.safeParse(theme);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check your design settings.");
      return;
    }
    setBusy("publish");
    try {
      await publish({
        data: {
          theme: parsed.data,
          name: versionName.trim() || `Published ${new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`,
        },
      });
      setDirty(false);
      setLastSaved(parsed.data);
      setPublishOpen(false);
      setVersionName("");
      toast.success("Your shop now shows this design.");
      await client.invalidateQueries({ queryKey: ["theme-editor"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not publish.");
    } finally {
      setBusy("");
    }
  }

  async function doRestore(v: Editor["versions"][number], andPublish: boolean) {
    setBusy(`restore-${v.id}-${andPublish}`);
    try {
      await restore({ data: { id: v.id, publish: andPublish } });
      setUndoStack((s) => [...s.slice(-39), theme]);
      setThemeState(v.config);
      setLastSaved(v.config);
      setDirty(false);
      setPreviewVersion(null);
      toast.success(andPublish ? `Restored and published “${v.name}”.` : `“${v.name}” loaded into your draft.`);
      await client.invalidateQueries({ queryKey: ["theme-editor"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore.");
    } finally {
      setBusy("");
    }
  }

  async function doDelete(v: Editor["versions"][number]) {
    setBusy(`delete-${v.id}`);
    try {
      await remove({ data: { id: v.id } });
      if (previewVersion?.id === v.id) setPreviewVersion(null);
      await client.invalidateQueries({ queryKey: ["theme-editor"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete.");
    } finally {
      setBusy("");
    }
  }

  function selectFromPreview(target: string) {
    setSelected(target);
    setOpenSection(target === "header" ? "header" : target === "footer" ? "footer" : "sections");
    setMobileShowPreview(false);
  }

  const updateSection = (id: string, patch: Partial<ThemeSection>) =>
    setTheme((t) => ({ ...t, sections: t.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  function addSection(type: SectionType) {
    const s = sectionSchema.parse({ id: newId("s"), type, title: SECTION_LABELS[type] });
    setTheme((t) => ({ ...t, sections: [...t.sections, s] }));
    setSelected(s.id);
  }

  const signed = (p: string, url: string) => setImages((m) => ({ ...m, [p]: url }));
  const current = theme.sections.find((s) => s.id === selected) ?? null;
  const shown = previewVersion ? previewVersion.config : aiPreviewTheme ?? theme;
  const toggleAccordion = (key: AccordionSectionKey) => setOpenSection((prev) => (prev === key ? null : key));

  const previewUrl = `${resolveStorefrontUrls({
    slug: data.store.store_slug ?? "",
    origin: typeof window !== "undefined" ? window.location.origin : "",
  }).primaryUrl}?preview=1`;

  return (
    <div className="space-y-4">
      <link rel="stylesheet" href={ALL_FONTS_HREF} precedence="default" />

      {/* Compact Single-Row Action Bar */}
      <header className="sv-card flex flex-wrap items-center justify-between gap-3 !px-4 !py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-semibold text-[#1A1A1A] sm:text-lg">Online Store</h1>
            <span className="rounded-full bg-[#F1F2F4] px-2 py-0.5 text-[11px] font-medium text-[#616161]">
              {data.entitlements.planName}
            </span>
          </div>
          <p className="truncate text-[11px] text-[#616161]" aria-live="polite">
            {saving
              ? "Saving draft…"
              : dirty
                ? "Unsaved changes"
                : savedAt
                  ? `Saved ${new Date(savedAt).toLocaleTimeString("en-IN", { timeStyle: "short" })}`
                  : data.hasPublished
                    ? "Published"
                    : "Draft"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!undoStack.length}
            onClick={undo}
            aria-label="Undo"
            className="h-9 border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
          >
            <Undo2 className="size-3.5" />
            <span className="hidden sm:inline">Undo</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!redoStack.length}
            onClick={redo}
            aria-label="Redo"
            className="h-9 border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
          >
            <Redo2 className="size-3.5" />
            <span className="hidden sm:inline">Redo</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving || !dirty}
            onClick={() => saveDraft()}
            className="h-9 border-[#E3E3E3] bg-white px-3 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setPublishOpen(true)}
            className="h-9 bg-[#163832] px-3 text-xs text-white hover:bg-[#235347]"
          >
            <Rocket className="size-3.5" />
            Publish
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="hidden h-9 border-[#E3E3E3] bg-white px-3 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7] sm:inline-flex"
          >
            <a href={previewUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="size-3.5" />
              Preview store
            </a>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMobileShowPreview((v) => !v)}
            className="h-12 w-full bg-[#163832] text-sm font-semibold text-white hover:bg-[#235347] hover:text-white lg:hidden"
          >
            {mobileShowPreview ? <ArrowLeft className="size-3.5" /> : <Eye className="size-3.5" />}
            {mobileShowPreview ? "Back to settings" : "See my website (Preview)"}
          </Button>
          <p className="w-full text-xs text-[#616161] lg:hidden">
            Tap the eye button to see how your website looks. ഈ button അമർത്തിയാൽ നിങ്ങളുടെ website കാണാം.
          </p>
        </div>
      </header>

      {/* Compact single-line locked feature note (only if previewing locked features) */}
      {lockedFeatures.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E3E3E3] bg-white px-3.5 py-2 text-xs text-[#616161]"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded bg-[#F1F2F4] px-1.5 py-0.5 text-[11px] font-medium text-[#1A1A1A]">
              <Lock className="size-3" /> Locked
            </span>
            <span>
              Previewing {lockedFeatures.join(", ")}.{" "}
              <Link to="/billing" className="font-medium text-[#1A1A1A] underline underline-offset-2">
                Upgrade plan
              </Link>{" "}
              to publish.
            </span>
          </span>
          <button
            type="button"
            onClick={() => setTheme((t) => stripPremiumThemeFeatures(t, canUseGrowth))}
            className="text-xs font-medium text-[#1A1A1A] hover:underline"
          >
            Reset to plan look
          </button>
        </div>
      )}

      {/* Two-Pane Desktop Layout (Settings first on mobile; toggleable Preview on mobile) */}
      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* Left Settings Panel */}
        <aside className={`sv-card !p-0 overflow-hidden self-start ${mobileShowPreview ? "hidden lg:block" : "block"}`}>
          <AccordionSection title="Look" open={openSection === "look"} onToggle={() => toggleAccordion("look")}>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1A1A1A]">Themes &amp; templates</span>
                <button
                  type="button"
                  onClick={() => setGalleryOpen(true)}
                  className="text-xs font-medium text-[#1A1A1A] underline underline-offset-2 hover:text-[#616161]"
                >
                  Browse all ({Object.keys(PRESETS).length})
                </button>
              </div>
              <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto pr-1">
                {Object.entries(PRESETS).map(([k, p]) => {
                  const tier = presetTier(k);
                  const unlocked = canUsePresetForPlan(k, planId);
                  const active = theme.preset === k;
                  const photoMeta = PHOTO_TEMPLATES[k];
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTheme((t) => applyPhotoTemplateToTheme(t, k, applyPreset))}
                      className={`overflow-hidden rounded-lg border p-2 text-left text-xs transition-colors ${
                        active ? "border-[#1A1A1A] bg-[#F6F6F7]" : "border-[#E3E3E3] bg-white hover:border-[#C9CCCF]"
                      }`}
                      aria-pressed={active}
                    >
                      {photoMeta && (
                        <div className="mb-1.5 h-16 w-full overflow-hidden rounded border border-[#E3E3E3] bg-[#F6F6F7]">
                          <img
                            src={photoMeta.photoUrl}
                            alt={`${p.label} preview`}
                            loading="lazy"
                            className="size-full object-cover object-top"
                          />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-medium text-[#1A1A1A]">{p.label}</span>
                        {tier !== "free" && !unlocked && <Lock className="size-3 shrink-0 text-[#8A8A8A]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Palettes as small swatch rows */}
            <div className="space-y-2 border-t border-[#E3E3E3] pt-3">
              <span className="block text-xs font-semibold text-[#1A1A1A]">Color palettes</span>
              <div className="grid gap-1.5">
                {PALETTES.map((p, i) => {
                  const active = (Object.keys(p.colors) as (keyof Theme["colors"])[]).every((k) => theme.colors[k] === p.colors[k]);
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setTheme((t) => applyPalette(t, i))}
                      aria-pressed={active}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        active ? "border-[#1A1A1A] bg-[#F6F6F7] font-semibold" : "border-[#E3E3E3] bg-white hover:bg-[#F6F6F7]"
                      }`}
                    >
                      <span className="text-[#1A1A1A]">{p.label}</span>
                      <span className="flex items-center gap-1">
                        {[p.colors.primary, p.colors.background, p.colors.accent, p.colors.text].map((c, idx) => (
                          <span key={`${p.label}-${idx}`} className="size-3.5 rounded-full border border-black/15" style={{ background: c }} />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual Colors: swatch + full-width hex input in one row */}
            <div className="grid gap-2.5 border-t border-[#E3E3E3] pt-3">
              <span className="text-xs font-semibold text-[#1A1A1A]">Custom colors</span>
              {(
                [
                  ["primary", "Primary"],
                  ["secondary", "Secondary"],
                  ["accent", "Accent"],
                  ["background", "Background"],
                  ["surface", "Card / Surface"],
                  ["text", "Main text"],
                  ["muted", "Muted text"],
                ] as const
              ).map(([k, l]) => (
                <ColorField
                  key={k}
                  label={l}
                  value={theme.colors[k]}
                  onChange={(v) => setTheme((t) => ({ ...t, preset: "custom", colors: { ...t.colors, [k]: v } }))}
                />
              ))}
              {warnings.length > 0 && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#991B1B]">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="size-3.5" />
                    Low color contrast
                  </p>
                  <ul className="mt-1 list-disc pl-4">
                    {warnings.map((w) => (
                      <li key={w.pair}>
                        {w.pair}: {w.ratio}:1
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Typography: simple dropdowns with live sample (English-only fonts) */}
            <div className="grid gap-3 border-t border-[#E3E3E3] pt-3">
              <span className="text-xs font-semibold text-[#1A1A1A]">Typography</span>
              <div className="grid gap-1.5">
                <label htmlFor="heading-font-select" className="text-xs font-medium text-[#1A1A1A]">
                  Heading font
                </label>
                <select
                  id="heading-font-select"
                  value={theme.fonts.heading}
                  onChange={(e) => setTheme((t) => ({ ...t, fonts: { ...t.fonts, heading: e.target.value as Theme["fonts"]["heading"] } }))}
                  className="h-9 w-full rounded-lg border border-[#E3E3E3] bg-white px-3 text-xs text-[#1A1A1A]"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <p
                  className="rounded-md border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-1.5 text-sm font-semibold text-[#1A1A1A]"
                  style={{ fontFamily: `"${theme.fonts.heading}", sans-serif` }}
                >
                  The quick brown fox · Store Heading
                </p>
              </div>

              <div className="grid gap-1.5">
                <label htmlFor="body-font-select" className="text-xs font-medium text-[#1A1A1A]">
                  Body font
                </label>
                <select
                  id="body-font-select"
                  value={theme.fonts.body}
                  onChange={(e) => setTheme((t) => ({ ...t, fonts: { ...t.fonts, body: e.target.value as Theme["fonts"]["body"] } }))}
                  className="h-9 w-full rounded-lg border border-[#E3E3E3] bg-white px-3 text-xs text-[#1A1A1A]"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <p
                  className="rounded-md border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-1.5 text-xs text-[#616161]"
                  style={{ fontFamily: `"${theme.fonts.body}", sans-serif` }}
                >
                  Sample product description · ₹499
                </p>
              </div>

              <Choice
                label={isPremium ? "Typography scale" : "Typography scale (Pro)"}
                value={theme.fonts.scale}
                options={[
                  { value: "compact", label: "Compact" },
                  { value: "balanced", label: "Balanced" },
                  { value: "editorial", label: "Editorial" },
                ]}
                onChange={(v) => setTheme((t) => ({ ...t, fonts: { ...t.fonts, scale: v } }))}
              />
            </div>

            {/* Shape, Spacing & Motion */}
            <div className="grid gap-3 border-t border-[#E3E3E3] pt-3">
              <span className="text-xs font-semibold text-[#1A1A1A]">Shape &amp; spacing</span>
              <Choice
                label="Border radius"
                value={theme.radius}
                options={[
                  { value: "none", label: "Square" },
                  { value: "small", label: "Soft" },
                  { value: "large", label: "Round" },
                ]}
                onChange={(v) => setTheme((t) => ({ ...t, radius: v }))}
              />
              <Choice
                label={isPremium ? "Section spacing" : "Section spacing (Pro)"}
                value={theme.layout.sectionSpacing}
                options={[
                  { value: "compact", label: "Compact" },
                  { value: "normal", label: "Normal" },
                  { value: "airy", label: "Airy" },
                ]}
                onChange={(v) => setTheme((t) => ({ ...t, layout: { ...t.layout, sectionSpacing: v } }))}
              />
              <Choice
                label={isPremium ? "Shadows & depth" : "Shadows & depth (Pro)"}
                value={theme.layout.shadow}
                options={[
                  { value: "none", label: "Flat" },
                  { value: "soft", label: "Soft" },
                  { value: "elevated", label: "Elevated" },
                ]}
                onChange={(v) => setTheme((t) => ({ ...t, layout: { ...t.layout, shadow: v } }))}
              />
              <Choice
                label={isPremium ? "Section animation" : "Section animation (Pro)"}
                value={theme.layout.animation}
                options={[
                  { value: "none", label: "None" },
                  { value: "fade", label: "Fade" },
                  { value: "slide", label: "Slide" },
                ]}
                onChange={(v) => setTheme((t) => ({ ...t, layout: { ...t.layout, animation: v } }))}
              />
            </div>
          </AccordionSection>

          <AccordionSection title="Logo & Top" open={openSection === "header"} onToggle={() => toggleAccordion("header")}>
            <Choice
              label="Header layout"
              value={theme.header.style}
              options={[
                { value: "classic", label: "Classic" },
                { value: "centered", label: "Centered" },
                { value: "minimal", label: "Minimal" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, style: v } }))}
            />
            <Toggle
              label="Show store name in header"
              checked={theme.header.showStoreName}
              onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, showStoreName: v } }))}
            />
            <Toggle
              label="Show logo"
              checked={theme.header.showLogo}
              onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, showLogo: v } }))}
            />
            {theme.header.showLogo && (
              <>
                <ImageField
                  label="Store Logo or Custom Photo"
                  path={theme.header.logoPath}
                  images={images}
                  onSigned={signed}
                  onChange={(p) => setTheme((t) => ({ ...t, header: { ...t.header, logoPath: p } }))}
                />
                <Choice
                  label="Logo size"
                  value={theme.header.logoSize}
                  options={[
                    { value: "sm", label: "Small" },
                    { value: "md", label: "Medium" },
                    { value: "lg", label: "Large" },
                  ]}
                  onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, logoSize: v } }))}
                />
                <Choice
                  label="Logo position"
                  value={theme.header.logoPosition}
                  options={[
                    { value: "left", label: "Left" },
                    { value: "center", label: "Center" },
                  ]}
                  onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, logoPosition: v } }))}
                />
              </>
            )}
            <Toggle
              label="Stick to top while scrolling"
              checked={theme.header.sticky}
              onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, sticky: v } }))}
            />
            <Toggle
              label="Search button"
              checked={theme.header.showSearch}
              onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, showSearch: v } }))}
            />
            <Toggle
              label="Cart button"
              checked={theme.header.showCart}
              onChange={(v) => setTheme((t) => ({ ...t, header: { ...t.header, showCart: v } }))}
            />
            <Toggle
              label="Announcement bar"
              checked={theme.header.announcement.enabled}
              onChange={(v) =>
                setTheme((t) => ({ ...t, header: { ...t.header, announcement: { ...t.header.announcement, enabled: v } } }))
              }
            />
            {theme.header.announcement.enabled && (
              <>
                <Field label="Announcement text">
                  <Input
                    maxLength={140}
                    value={theme.header.announcement.text}
                    onChange={(e) =>
                      setTheme((t) => ({
                        ...t,
                        header: { ...t.header, announcement: { ...t.header.announcement, text: e.target.value } },
                      }))
                    }
                  />
                </Field>
                <Field label="Announcement link (optional)" hint="https://…, /shop/… or #section">
                  <Input
                    maxLength={300}
                    value={theme.header.announcement.href}
                    onChange={(e) =>
                      setTheme((t) => ({
                        ...t,
                        header: { ...t.header, announcement: { ...t.header.announcement, href: e.target.value } },
                      }))
                    }
                  />
                </Field>
              </>
            )}
          </AccordionSection>

          <AccordionSection title="Banner" open={openSection === "sections"} onToggle={() => toggleAccordion("sections")}>
            <p className="text-xs text-[#616161]">Drag to reorder. Click a section here or in the preview to edit it.</p>
            <SortableList
              items={theme.sections}
              label={(s) => SECTION_LABELS[s.type]}
              onChange={(sections) => setTheme((t) => ({ ...t, sections }))}
              render={(s) => (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelected(s.id)}
                    className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-xs ${
                      selected === s.id ? "bg-[#F1F2F4] font-semibold text-[#1A1A1A]" : "text-[#1A1A1A]"
                    } ${s.enabled ? "" : "text-[#8A8A8A] line-through"}`}
                  >
                    {s.title || SECTION_LABELS[s.type]}
                    <span className="block text-[11px] text-[#616161] no-underline">{SECTION_LABELS[s.type]}</span>
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 text-[#616161] hover:text-[#1A1A1A]"
                    aria-label={s.enabled ? `Hide ${s.title || SECTION_LABELS[s.type]}` : `Show ${s.title || SECTION_LABELS[s.type]}`}
                    onClick={() => updateSection(s.id, { enabled: !s.enabled })}
                  >
                    {s.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 text-[#616161] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                    aria-label={`Remove ${s.title || SECTION_LABELS[s.type]}`}
                    onClick={() => {
                      setTheme((t) => ({
                        ...t,
                        sections: t.sections.filter((x) => x.id !== s.id),
                        nav: { ...t.nav, links: t.nav.links.filter((l) => !(l.type === "section" && l.target === s.id)) },
                      }));
                      if (selected === s.id) setSelected(null);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}
            />
            <div className="flex flex-wrap gap-1.5">
              {SECTION_TYPES.map((type) => (
                <Button
                  key={type}
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={theme.sections.length >= 20}
                  onClick={() => addSection(type)}
                  className="h-8 border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
                >
                  <Plus className="size-3" />
                  {SECTION_LABELS[type]}
                </Button>
              ))}
            </div>
            {current && (
              <SectionEditor
                key={current.id}
                section={current}
                categories={categories}
                products={products}
                images={images}
                onSigned={signed}
                onChange={(patch) => updateSection(current.id, patch)}
              />
            )}
          </AccordionSection>

          <AccordionSection title="Menu" open={openSection === "menu"} onToggle={() => toggleAccordion("menu")}>
            <Choice
              label="Menu style"
              value={theme.nav.style}
              options={[
                { value: "bar", label: "Links bar" },
                { value: "menu", label: "Menu button" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, nav: { ...t.nav, style: v } }))}
            />
            <SortableList
              items={theme.nav.links}
              label={(l) => l.label || "link"}
              onChange={(links) => setTheme((t) => ({ ...t, nav: { ...t.nav, links } }))}
              render={(l) => (
                <NavLinkEditor
                  link={l}
                  sections={theme.sections}
                  categories={categories}
                  pages={theme.pages}
                  onChange={(patch) =>
                    setTheme((t) => ({
                      ...t,
                      nav: { ...t.nav, links: t.nav.links.map((x) => (x.id === l.id ? ({ ...x, ...patch } as NavLink) : x)) },
                    }))
                  }
                  onRemove={() =>
                    setTheme((t) => ({ ...t, nav: { ...t.nav, links: t.nav.links.filter((x) => x.id !== l.id) } }))
                  }
                />
              )}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={theme.nav.links.length >= 12}
              onClick={() =>
                setTheme((t) => ({
                  ...t,
                  nav: {
                    ...t.nav,
                    links: [...t.nav.links, { id: newId("n"), label: "New link", type: "section", target: t.sections[0]?.id ?? "" }],
                  },
                }))
              }
            >
              <Plus />Add menu link
            </Button>
          </AccordionSection>

          <AccordionSection title="Products" open={openSection === "grid"} onToggle={() => toggleAccordion("grid")}>
            <Choice
              label="Product layout"
              value={theme.grid.layout}
              options={[
                { value: "grid", label: "Grid" },
                { value: "carousel", label: "Carousel" },
                { value: "list", label: "Rows" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, layout: v } }))}
            />
            <Choice
              label="Card density"
              value={theme.grid.cardDensity}
              options={[
                { value: "compact", label: "Compact" },
                { value: "comfortable", label: "Comfortable" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, cardDensity: v } }))}
            />
            <Choice
              label="Columns on large screens"
              value={theme.grid.columnsDesktop}
              options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, columnsDesktop: v } }))}
            />
            <Choice
              label="Columns on phones"
              value={theme.grid.columnsMobile}
              options={[
                { value: 2, label: "2 (Side-by-side)" },
                { value: 1, label: "1 (Full)" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, columnsMobile: v } }))}
            />
            <Choice
              label="Card style"
              value={theme.grid.cardStyle}
              options={[
                { value: "bordered", label: "Outlined" },
                { value: "shadow", label: "Shadow" },
                { value: "flat", label: "Flat" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, cardStyle: v } }))}
            />
            <Choice
              label={isPremium ? "Card hover effect" : "Card hover effect (Pro)"}
              value={theme.grid.hoverEffect}
              options={[
                { value: "none", label: "None" },
                { value: "lift", label: "Lift" },
                { value: "zoom", label: "Zoom" },
                { value: "glow", label: "Glow" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, hoverEffect: v } }))}
            />
            <Choice
              label="Image shape"
              value={theme.grid.imageShape}
              options={[
                { value: "square", label: "Square" },
                { value: "portrait", label: "Portrait" },
                { value: "landscape", label: "Landscape" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, imageShape: v } }))}
            />
            <Choice
              label="Image fit"
              value={theme.grid.imageFit}
              options={[
                { value: "cover", label: "Fill" },
                { value: "contain", label: "Whole image" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, imageFit: v } }))}
            />
            <div className="grid gap-1 text-xs">
              <span className="font-medium text-[#1A1A1A]">Product image background</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Product image background picker"
                  value={theme.grid.imageBackground || "#f3f4f6"}
                  onChange={(e) => setTheme((t) => ({ ...t, grid: { ...t.grid, imageBackground: e.target.value } }))}
                  className="size-9 shrink-0 cursor-pointer rounded-md border border-[#E3E3E3] bg-white p-0.5"
                />
                <Input
                  aria-label="Product image background hex"
                  placeholder="Default"
                  value={theme.grid.imageBackground}
                  maxLength={7}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "" || /^#[0-9a-fA-F]{6}$/.test(v))
                      setTheme((t) => ({ ...t, grid: { ...t.grid, imageBackground: v } }));
                  }}
                  className="h-9 min-w-0 flex-1 font-mono text-xs"
                />
                {theme.grid.imageBackground && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setTheme((t) => ({ ...t, grid: { ...t.grid, imageBackground: "" } }))}
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>
            <Choice
              label="Product name size"
              value={theme.fonts.productTitleSize}
              options={[
                { value: "sm", label: "Small" },
                { value: "base", label: "Normal" },
                { value: "lg", label: "Large" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, fonts: { ...t.fonts, productTitleSize: v } }))}
            />
            <Choice
              label="Product name weight"
              value={theme.fonts.productTitleWeight}
              options={[
                { value: "medium", label: "Medium" },
                { value: "semibold", label: "Semibold" },
                { value: "bold", label: "Bold" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, fonts: { ...t.fonts, productTitleWeight: v } }))}
            />
            <Choice
              label="Title lines"
              value={theme.grid.titleLines}
              options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, titleLines: v } }))}
            />
            <Choice
              label="Price style"
              value={theme.grid.priceStyle}
              options={[
                { value: "default", label: "Standard" },
                { value: "accent", label: "Primary colour" },
                { value: "pill", label: "Pill badge" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, priceStyle: v } }))}
            />
            <Choice
              label="Add-to-cart button style"
              value={theme.grid.buttonStyle}
              options={[
                { value: "solid", label: "Solid" },
                { value: "outline", label: "Outline" },
                { value: "soft", label: "Soft" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, buttonStyle: v } }))}
            />
            <Choice
              label={isPremium ? "Button shape" : "Button shape (Pro)"}
              value={theme.grid.buttonShape}
              options={[
                { value: "theme", label: "Theme" },
                { value: "pill", label: "Pill" },
                { value: "square", label: "Square" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, buttonShape: v } }))}
            />
            <div className="grid gap-1 text-xs">
              <span className="font-medium text-[#1A1A1A]">Add-to-cart button color</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Button colour picker"
                  value={theme.grid.buttonColor || theme.colors.primary}
                  onChange={(e) => setTheme((t) => ({ ...t, grid: { ...t.grid, buttonColor: e.target.value } }))}
                  className="size-9 shrink-0 cursor-pointer rounded-md border border-[#E3E3E3] bg-white p-0.5"
                />
                <Input
                  aria-label="Button colour hex"
                  placeholder="Primary"
                  value={theme.grid.buttonColor}
                  maxLength={7}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "" || /^#[0-9a-fA-F]{6}$/.test(v))
                      setTheme((t) => ({ ...t, grid: { ...t.grid, buttonColor: v } }));
                  }}
                  className="h-9 min-w-0 flex-1 font-mono text-xs"
                />
                {theme.grid.buttonColor && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setTheme((t) => ({ ...t, grid: { ...t.grid, buttonColor: "" } }))}
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>
            <Field label="Products per page">
              <Input
                type="number"
                min={4}
                max={48}
                value={theme.grid.perPage}
                onChange={(e) =>
                  setTheme((t) => ({ ...t, grid: { ...t.grid, perPage: Math.max(4, Math.min(48, Number(e.target.value) || 12)) } }))
                }
              />
            </Field>
            <Toggle
              label="Show discount badge and old price"
              checked={theme.grid.showSaleBadge}
              onChange={(v) => setTheme((t) => ({ ...t, grid: { ...t.grid, showSaleBadge: v } }))}
            />
          </AccordionSection>

          <AccordionSection title="Pages" open={openSection === "pages"} onToggle={() => toggleAccordion("pages")}>
            <p className="text-xs text-[#616161]">
              Extra pages such as About us and shipping, refund and privacy policies. Replace everything in [brackets].
            </p>
            <SortableList
              items={theme.pages}
              label={(p) => p.title}
              onChange={(pages) => setTheme((t) => ({ ...t, pages }))}
              render={(p) => (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedPage(p.id)}
                    className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-xs ${
                      selectedPage === p.id ? "bg-[#F1F2F4] font-semibold" : ""
                    }`}
                  >
                    {p.title}
                    <span className="block text-[11px] text-[#616161]">
                      ?page={p.slug}
                      {p.showInFooter ? " · in footer" : ""}
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    aria-label={`Preview ${p.title}`}
                    onClick={() => setPreviewPage(previewPage === p.slug ? null : p.slug)}
                  >
                    {previewPage === p.slug ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 text-[#991B1B]"
                    aria-label={`Remove ${p.title}`}
                    onClick={() => {
                      setTheme((t) => ({
                        ...t,
                        pages: t.pages.filter((x) => x.id !== p.id),
                        nav: { ...t.nav, links: t.nav.links.filter((l) => !(l.type === "page" && l.target === p.slug)) },
                      }));
                      if (selectedPage === p.id) setSelectedPage(null);
                      if (previewPage === p.slug) setPreviewPage(null);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}
            />
            <div className="flex flex-wrap gap-1">
              {PAGE_TEMPLATES.filter((tpl) => !theme.pages.some((p) => p.slug === tpl.slug)).map((tpl) => (
                <Button
                  key={tpl.slug}
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={theme.pages.length >= 10}
                  onClick={() => {
                    const pg: ShopPage = { id: newId("p"), slug: tpl.slug, title: tpl.title, body: tpl.body, showInFooter: true };
                    setTheme((t) => ({ ...t, pages: [...t.pages, pg] }));
                    setSelectedPage(pg.id);
                    setPreviewPage(pg.slug);
                  }}
                >
                  <Plus />
                  {tpl.title}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={theme.pages.length >= 10}
                onClick={() => {
                  let n = 1;
                  while (theme.pages.some((p) => p.slug === `page-${n}`)) n++;
                  const pg: ShopPage = { id: newId("p"), slug: `page-${n}`, title: "New page", body: "", showInFooter: true };
                  setTheme((t) => ({ ...t, pages: [...t.pages, pg] }));
                  setSelectedPage(pg.id);
                  setPreviewPage(pg.slug);
                }}
              >
                <Plus />
                Blank page
              </Button>
            </div>
            {(() => {
              const pg = theme.pages.find((p) => p.id === selectedPage);
              if (!pg) return null;
              const patch = (v: Partial<ShopPage>) => {
                setTheme((t) => ({
                  ...t,
                  pages: t.pages.map((x) => (x.id === pg.id ? { ...x, ...v } : x)),
                  nav:
                    v.slug !== undefined
                      ? { ...t.nav, links: t.nav.links.map((l) => (l.type === "page" && l.target === pg.slug ? { ...l, target: v.slug! } : l)) }
                      : t.nav,
                }));
                if (v.slug !== undefined && previewPage === pg.slug) setPreviewPage(v.slug);
              };
              return (
                <div key={pg.id} className="grid gap-3 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3">
                  <p className="text-xs font-semibold text-[#1A1A1A]">Edit page</p>
                  <Field label="Page title">
                    <Input maxLength={80} value={pg.title} onChange={(e) => patch({ title: e.target.value })} />
                  </Field>
                  <Field label="Page address" hint={`/shop/${data.store.store_slug}?page=${pg.slug}`}>
                    <Input
                      maxLength={40}
                      value={pg.slug}
                      onChange={(e) => patch({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40) })}
                    />
                  </Field>
                  <Field label="Page text" hint="Leave a blank line between paragraphs.">
                    <Textarea rows={8} maxLength={10000} value={pg.body} onChange={(e) => patch({ body: e.target.value })} />
                  </Field>
                  <Toggle label="Show in footer" checked={pg.showInFooter} onChange={(v) => patch({ showInFooter: v })} />
                </div>
              );
            })()}
          </AccordionSection>

          <AccordionSection title="Info & Social" open={openSection === "footer"} onToggle={() => toggleAccordion("footer")}>
            <Choice
              label="Footer layout"
              value={theme.footer.style}
              options={[
                { value: "columns", label: "Columns" },
                { value: "simple", label: "Simple" },
              ]}
              onChange={(v) => setTheme((t) => ({ ...t, footer: { ...t.footer, style: v } }))}
            />
            <Field label="About your shop">
              <Textarea
                rows={3}
                maxLength={400}
                value={theme.footer.about}
                onChange={(e) => setTheme((t) => ({ ...t, footer: { ...t.footer, about: e.target.value } }))}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Phone">
                <Input
                  maxLength={20}
                  value={theme.footer.phone}
                  onChange={(e) => setTheme((t) => ({ ...t, footer: { ...t.footer, phone: e.target.value } }))}
                />
              </Field>
              <Field label="Email">
                <Input
                  type="email"
                  maxLength={254}
                  value={theme.footer.email}
                  onChange={(e) => setTheme((t) => ({ ...t, footer: { ...t.footer, email: e.target.value } }))}
                />
              </Field>
            </div>
            <Field label="Address">
              <Input
                maxLength={300}
                value={theme.footer.address}
                onChange={(e) => setTheme((t) => ({ ...t, footer: { ...t.footer, address: e.target.value } }))}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["instagram", "Instagram"],
                  ["facebook", "Facebook"],
                  ["youtube", "YouTube"],
                  ["x", "X"],
                ] as const
              ).map(([k, l]) => (
                <Field key={k} label={l}>
                  <Input
                    placeholder="https://"
                    maxLength={300}
                    value={theme.footer.socials[k]}
                    onChange={(e) =>
                      setTheme((t) => ({ ...t, footer: { ...t.footer, socials: { ...t.footer.socials, [k]: e.target.value } } }))
                    }
                  />
                </Field>
              ))}
              <Field label="WhatsApp number" hint="Digits with country code">
                <Input
                  inputMode="numeric"
                  maxLength={15}
                  value={theme.footer.socials.whatsapp}
                  onChange={(e) =>
                    setTheme((t) => ({
                      ...t,
                      footer: { ...t.footer, socials: { ...t.footer.socials, whatsapp: e.target.value.replace(/\D/g, "") } },
                    }))
                  }
                />
              </Field>
            </div>
            <span className="text-xs font-medium text-[#1A1A1A]">Footer links</span>
            <SortableList
              items={theme.footer.links}
              label={(l) => l.label}
              onChange={(links) => setTheme((t) => ({ ...t, footer: { ...t.footer, links } }))}
              render={(l) => (
                <div className="grid gap-1 sm:grid-cols-[1fr_1.3fr_auto]">
                  <Input
                    aria-label="Link label"
                    value={l.label}
                    maxLength={40}
                    onChange={(e) =>
                      setTheme((t) => ({
                        ...t,
                        footer: { ...t.footer, links: t.footer.links.map((x) => (x.id === l.id ? { ...x, label: e.target.value } : x)) },
                      }))
                    }
                  />
                  <Input
                    aria-label="Link address"
                    placeholder="https://"
                    value={l.url}
                    maxLength={300}
                    onChange={(e) =>
                      setTheme((t) => ({
                        ...t,
                        footer: { ...t.footer, links: t.footer.links.map((x) => (x.id === l.id ? { ...x, url: e.target.value } : x)) },
                      }))
                    }
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove ${l.label}`}
                    onClick={() =>
                      setTheme((t) => ({ ...t, footer: { ...t.footer, links: t.footer.links.filter((x) => x.id !== l.id) } }))
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={theme.footer.links.length >= 12}
              onClick={() =>
                setTheme((t) => ({
                  ...t,
                  footer: { ...t.footer, links: [...t.footer.links, { id: newId("f"), label: "New link", url: "https://" }] },
                }))
              }
            >
              <Plus />Add footer link
            </Button>
            <Field label="Copyright line">
              <Input
                maxLength={120}
                placeholder={`© ${new Date().getFullYear()} ${data.store.store_name}`}
                value={theme.footer.copyright}
                onChange={(e) => setTheme((t) => ({ ...t, footer: { ...t.footer, copyright: e.target.value } }))}
              />
            </Field>
          </AccordionSection>

          <AccordionSection title="History" open={openSection === "versions"} onToggle={() => toggleAccordion("versions")}>
            <p className="text-xs text-[#616161]">Every publish is saved here (last 30). Preview before restoring.</p>
            {!isPremium && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] px-3 py-2 text-xs text-[#616161]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="size-3.5 text-[#1A1A1A]" />
                  Restoring history requires Pro.
                </span>
                <Link to="/billing" className="font-medium text-[#1A1A1A] underline">
                  Upgrade
                </Link>
              </div>
            )}
            {!data.versions.length ? (
              <p className="rounded-lg border border-dashed border-[#E3E3E3] p-5 text-center text-xs text-[#616161]">
                No published versions yet.
              </p>
            ) : (
              <ul className="grid gap-2">
                {data.versions.map((v) => (
                  <li
                    key={v.id}
                    className={`rounded-lg border p-3 text-xs ${
                      previewVersion?.id === v.id ? "border-[#1A1A1A] bg-[#F6F6F7]" : "border-[#E3E3E3] bg-white"
                    }`}
                  >
                    <p className="font-medium text-[#1A1A1A]">{v.name}</p>
                    <p className="text-[11px] text-[#616161]">
                      {new Date(v.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewVersion(previewVersion?.id === v.id ? null : v)}
                      >
                        <Eye className="size-3" />
                        {previewVersion?.id === v.id ? "Stop" : "Preview"}
                      </Button>
                      <Button size="sm" variant="outline" disabled={!!busy || !isPremium} onClick={() => doRestore(v, false)}>
                        <RotateCcw className="size-3" />
                        Draft
                      </Button>
                      <Button size="sm" disabled={!!busy || !isPremium} onClick={() => doRestore(v, true)}>
                        {busy === `restore-${v.id}-true` ? <Loader2 className="size-3 animate-spin" /> : <Rocket className="size-3" />}
                        Publish
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete version ${v.name}`}
                        disabled={!!busy}
                        onClick={() => doDelete(v)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AccordionSection>

          <AccordionSection title="AI Help" open={openSection === "ai"} onToggle={() => toggleAccordion("ai")}>
            {openSection === "ai" && (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#616161]">
                    <Loader2 className="size-4 animate-spin text-[#1A1A1A]" />
                    Loading AI Designer…
                  </div>
                }
              >
                <AiDesignPanel
                  currentTheme={theme}
                  onApplyTheme={applyExternalTheme}
                  onPreviewTheme={(next) => setAiPreviewTheme(next)}
                  onSignedImage={signed}
                />
              </Suspense>
            )}
          </AccordionSection>
        </aside>

        {/* Right Live Preview Pane */}
        <section
          className={`sv-card !p-3 sm:!p-4 ${mobileShowPreview ? "block" : "hidden lg:block"}`}
          aria-label="Live preview"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Preview size">
              {(
                [
                  ["desktop", Monitor, "Desktop"],
                  ["tablet", Tablet, "Tablet"],
                  ["mobile", Smartphone, "Phone"],
                ] as const
              ).map(([d, Icon, l]) => (
                <Button
                  key={d}
                  size="sm"
                  role="radio"
                  aria-checked={device === d}
                  variant={device === d ? "default" : "outline"}
                  onClick={() => setDevice(d)}
                  className={
                    device === d
                      ? "h-8 bg-[#163832] px-2.5 text-xs text-white hover:bg-[#235347]"
                      : "h-8 border-[#E3E3E3] bg-white px-2.5 text-xs text-[#616161] hover:bg-[#F6F6F7] hover:text-[#1A1A1A]"
                  }
                >
                  <Icon className="size-3.5" />
                  {l}
                </Button>
              ))}
            </div>

            {previewVersion ? (
              <p className="flex items-center gap-2 text-xs text-[#1A1A1A]">
                <History className="size-3.5 text-[#616161]" />
                Previewing “{previewVersion.name}”
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPreviewVersion(null)}>
                  Back to draft
                </Button>
              </p>
            ) : aiPreviewTheme ? (
              <p className="flex items-center gap-2 text-xs text-[#1A1A1A]">
                <Sparkles className="size-3.5" />
                AI preview
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAiPreviewTheme(null)}>
                  Exit AI preview
                </Button>
              </p>
            ) : (
              <p className="text-xs text-[#616161]">Click any section in the preview to edit it.</p>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-2 sm:p-4">
            <div
              className={`mx-auto overflow-y-auto overflow-x-hidden bg-white shadow-sm transition-[width] ${
                device === "mobile"
                  ? "h-[min(68dvh,590px)] w-full max-w-[360px] rounded-[3rem] border-[10px] border-[#111111] ring-2 ring-[#8E8E93]"
                  : device === "tablet"
                    ? "h-[min(72dvh,640px)] max-w-[768px] rounded-lg border border-[#E3E3E3]"
                    : "h-[min(74dvh,700px)] rounded-lg border border-[#E3E3E3]"
              }`}
              style={device === "mobile" ? undefined : { width: WIDTH[device], maxWidth: "100%" }}
            >
              {device === "mobile" && (
                <div aria-hidden className="sticky top-0 z-50 flex h-10 items-center justify-center bg-white">
                  <span className="h-6 w-24 rounded-full bg-black" />
                </div>
              )}
              <StorefrontView
                storeName={data.store.store_name}
                theme={shown}
                products={products}
                images={images}
                mode="preview"
                page={previewPage}
                onPage={setPreviewPage}
                selected={previewVersion ? null : selected}
                {...(previewVersion ? {} : { onSelect: selectFromPreview })}
                cart={cart}
                cartCount={Object.values(cart).reduce((a, b) => a + b, 0)}
                cartTotal={0}
                onOpenCart={() => {}}
                onSetQty={(p, n) => setCart((c) => ({ ...c, [p.id]: n }))}
              />
            </div>
          </div>
        </section>
      </div>

      <TemplateGalleryModal
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        currentTheme={theme}
        storeName={data.store.store_name}
        planId={planId}
        products={products}
        images={images}
        onApplyPresetKey={(key) => {
          setTheme((t) => applyPhotoTemplateToTheme(t, key, applyPreset));
          setMobileShowPreview(true);
          toast.success(`Applied ${PRESETS[key]?.label ?? "template"} layout & sections to preview.`);
        }}
      />

      <Dialog open={publishOpen} onOpenChange={(o) => !busy && setPublishOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish this design?</DialogTitle>
            <DialogDescription>
              Shoppers see it right away. A copy is saved in History so you can go back.
            </DialogDescription>
          </DialogHeader>
          <Field label="Version name (optional)">
            <Input
              maxLength={80}
              value={versionName}
              placeholder="e.g. Festive look"
              onChange={(e) => setVersionName(e.target.value)}
            />
          </Field>
          {warnings.length > 0 && (
            <p className="flex items-center gap-2 text-sm text-[#991B1B]">
              <AlertTriangle className="size-4" />
              Some colours are hard to read. You can still publish.
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={!!busy} onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!!busy} onClick={doPublish}>
              {busy === "publish" ? <Loader2 className="animate-spin" /> : <Check />}Publish now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NavLinkEditor({
  link,
  sections,
  categories,
  pages,
  onChange,
  onRemove,
}: {
  link: NavLink;
  sections: ThemeSection[];
  categories: string[];
  pages: ShopPage[];
  onChange: (p: Partial<NavLink>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="grid gap-1">
      <div className="flex gap-1">
        <Input
          aria-label="Menu link label"
          value={link.label}
          maxLength={40}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${link.label}`} onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <div className="grid grid-cols-[7rem_1fr] gap-1">
        <select
          aria-label="Link type"
          className="h-9 rounded-md border border-[#E3E3E3] bg-white px-2 text-xs text-[#1A1A1A]"
          value={link.type}
          onChange={(e) =>
            onChange({
              type: e.target.value as NavLink["type"],
              target:
                e.target.value === "section"
                  ? sections[0]?.id ?? ""
                  : e.target.value === "category"
                    ? categories[0] ?? ""
                    : e.target.value === "page"
                      ? pages[0]?.slug ?? ""
                      : "https://",
            })
          }
        >
          <option value="section">Section</option>
          <option value="category">Category</option>
          <option value="page" disabled={!pages.length}>
            Page
          </option>
          <option value="external">Website</option>
        </select>
        {link.type === "section" ? (
          <select
            aria-label="Section"
            className="h-9 rounded-md border border-[#E3E3E3] bg-white px-2 text-xs text-[#1A1A1A]"
            value={link.target}
            onChange={(e) => onChange({ target: e.target.value })}
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title || SECTION_LABELS[s.type]}
              </option>
            ))}
          </select>
        ) : link.type === "page" ? (
          <select
            aria-label="Page"
            className="h-9 rounded-md border border-[#E3E3E3] bg-white px-2 text-xs text-[#1A1A1A]"
            value={link.target}
            onChange={(e) => onChange({ target: e.target.value })}
          >
            {pages.map((p) => (
              <option key={p.id} value={p.slug}>
                {p.title}
              </option>
            ))}
          </select>
        ) : link.type === "category" ? (
          <select
            aria-label="Category"
            className="h-9 rounded-md border border-[#E3E3E3] bg-white px-2 text-xs text-[#1A1A1A]"
            value={link.target}
            onChange={(e) => onChange({ target: e.target.value })}
          >
            <option value="">All products</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        ) : (
          <Input aria-label="Website address" value={link.target} maxLength={300} onChange={(e) => onChange({ target: e.target.value })} />
        )}
      </div>
    </div>
  );
}

function SectionEditor({
  section: s,
  categories,
  products,
  images,
  onSigned,
  onChange,
}: {
  section: ThemeSection;
  categories: string[];
  products: SFProduct[];
  images: Record<string, string>;
  onSigned: (p: string, u: string) => void;
  onChange: (p: Partial<ThemeSection>) => void;
}) {
  const hasItems = s.type === "testimonials" || s.type === "faq";
  const toggleFeatured = (id: string) => {
    const exists = s.productIds.includes(id);
    const next = exists ? s.productIds.filter((x) => x !== id) : [...s.productIds, id].slice(0, 24);
    onChange({ productIds: next });
  };
  return (
    <div className="grid gap-3 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3.5 text-[#1A1A1A]">
      <p className="text-xs font-semibold text-[#1A1A1A]">Edit: {SECTION_LABELS[s.type]}</p>
      <Field label="Title">
        <Input maxLength={120} value={s.title} onChange={(e) => onChange({ title: e.target.value })} />
      </Field>
      {s.type === "hero" && (
        <Field label="Subtitle">
          <Input maxLength={240} value={s.subtitle} onChange={(e) => onChange({ subtitle: e.target.value })} />
        </Field>
      )}
      {(s.type === "text" || s.type === "banner" || s.type === "contact") && (
        <Field label="Text">
          <Textarea rows={4} maxLength={2000} value={s.body} onChange={(e) => onChange({ body: e.target.value })} />
        </Field>
      )}
      {(s.type === "hero" || s.type === "text" || s.type === "banner") && (
        <ImageField label="Image" path={s.imagePath} images={images} onSigned={onSigned} onChange={(p) => onChange({ imagePath: p })} />
      )}
      {(s.type === "hero" || s.type === "banner" || s.type === "text") && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Button label">
            <Input maxLength={40} value={s.ctaLabel} onChange={(e) => onChange({ ctaLabel: e.target.value })} />
          </Field>
          <Field label="Button link" hint="#products, /… or https://">
            <Input maxLength={300} value={s.ctaHref} onChange={(e) => onChange({ ctaHref: e.target.value })} />
          </Field>
        </div>
      )}
      {s.type === "products" && (
        <Field label="Show only this category">
          <select
            className="h-9 rounded-md border border-[#E3E3E3] bg-white px-3 text-xs text-[#1A1A1A]"
            value={s.category}
            onChange={(e) => onChange({ category: e.target.value })}
          >
            <option value="">All products</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      )}
      {s.type === "featured" && (
        <>
          <Field label="Max featured products">
            <Input
              type="number"
              min={1}
              max={24}
              value={s.limit}
              onChange={(e) => onChange({ limit: Math.max(1, Math.min(24, Number(e.target.value) || 8)) })}
            />
          </Field>
          <div className="grid gap-1.5 text-xs">
            <span className="font-medium">
              Choose products ({s.productIds.length ? `${s.productIds.length} picked` : "showing first products"})
            </span>
            {!products.length ? (
              <p className="text-xs text-[#616161]">Add products in your catalog to pick featured items.</p>
            ) : (
              <div className="grid max-h-44 gap-1 overflow-y-auto rounded border border-[#E3E3E3] bg-white p-2">
                {products.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-[#F6F6F7]">
                    <input type="checkbox" checked={s.productIds.includes(p.id)} onChange={() => toggleFeatured(p.id)} />
                    <span className="truncate">{p.title}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      {hasItems && (
        <>
          <span className="text-xs font-medium">{s.type === "faq" ? "Questions" : "Quotes"}</span>
          <SortableList
            items={s.items}
            label={(i) => i.title || "item"}
            onChange={(items) => onChange({ items })}
            render={(i) => (
              <div className="grid gap-1">
                <Input
                  aria-label={s.type === "faq" ? "Question" : "Customer name"}
                  placeholder={s.type === "faq" ? "Question" : "Customer name"}
                  maxLength={120}
                  value={i.title}
                  onChange={(e) =>
                    onChange({ items: s.items.map((x) => (x.id === i.id ? { ...x, title: e.target.value } : x)) })
                  }
                />
                <Textarea
                  aria-label={s.type === "faq" ? "Answer" : "Quote"}
                  rows={2}
                  placeholder={s.type === "faq" ? "Answer" : "What they said"}
                  maxLength={600}
                  value={i.body}
                  onChange={(e) =>
                    onChange({ items: s.items.map((x) => (x.id === i.id ? { ...x, body: e.target.value } : x)) })
                  }
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="justify-self-start"
                  onClick={() => onChange({ items: s.items.filter((x) => x.id !== i.id) })}
                >
                  <Trash2 className="size-3.5" />
                  Remove
                </Button>
              </div>
            )}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={s.items.length >= 12}
            onClick={() => onChange({ items: [...s.items, { id: newId("i"), title: "", body: "" }] })}
          >
            <Plus />
            Add
          </Button>
        </>
      )}
    </div>
  );
}
