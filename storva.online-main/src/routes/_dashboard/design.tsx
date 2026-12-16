import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Crown,
  Eye,
  EyeOff,
  GripVertical,
  History,
  ImagePlus,
  LayoutTemplate,
  Lock,
  LockKeyhole,
  Menu,
  Loader2,
  Save,
  Laptop,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  Wifi,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Chips, ErrorState, Field, PageHeader, panel, StatusBadge, ToggleRow } from "@/components/dash";
import storvaAiRobot from "@/assets/storva-ai-robot.webp";
import { clampZoom, contentWidth, heightFit, phoneFrameFit, useViewportHeight, ZoomControls } from "@/components/canvas-zoom";
import { FontPicker } from "@/components/font-picker";
import { HelpTip } from "@/components/help-tip";
import {
  FontSizeControls,
  StyleColorControls,
  type StyleFocusTarget,
} from "@/components/style-size-colors";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { fontNameFromStack } from "@/lib/design-adapter";

const LazyPhotoTemplatesWorkspace = lazy(() =>
  import("@/components/photo-templates-workspace").then((m) => ({
    default: m.PhotoTemplatesWorkspace,
  })),
);
import { tEditor, useEditorLocale } from "@/lib/i18n";
import { hydratePhotoTemplate } from "@/lib/photo-templates-types";
import {
  deleteThemeVersion,
  getThemeEditor,
  publishTheme,
  restoreThemeVersion,
  saveThemeDraft,
} from "@/lib/theme.functions";
import { runAiDesignAssistant } from "@/lib/ai-design.functions";
import {
  designIssues,
  designToTheme,
  newSection,
  photoTemplateToDesign,
  pxToLogoSize,
  pxToRadius,
  themeToDesign,
  type DesignState,
  type NavLinkItem,
  type StorefrontSection,
} from "@/lib/design-adapter";
import { resolveStorefrontUrls } from "@/lib/domain-rules";
import { revertThemeViolation } from "@/lib/plan-features";
import {
  applyPalette,
  applyPreset,
  canUsePresetForPlan,
  contrastRatio,
  defaultTheme,
  googleFontsHref,
  PALETTES,
  PRESETS,
  readableHeroHeadingColor,
  readableOn,
  SECTION_LABELS,
  SECTION_TYPES,
  presetTier,
  safeHref,
  themeViolationsForPlan,
  type SectionType,
  type Theme,
} from "@/lib/theme-rules";
import {
  clonePhotoTemplate,
  ensureGoogleFontsLoaded,
  PHOTO_TEMPLATES,
  type PhotoTemplate,
} from "@/lib/photo-templates";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

type PageView = "Home" | "Product" | "Collection" | "Cart" | "Checkout";
type SectionKey = "Hero" | "Featured products" | "Banner" | "Testimonials" | "Footer";
type DeviceView = "Desktop" | "Tablet" | "Mobile";

const RADIUS_CHOICES = { None: 0, Small: 6, Large: 14 } as const;
const LOGO_CHOICES = { Small: 22, Medium: 32, Large: 46 } as const;
const radiusLabel = (px: number) => (pxToRadius(px) === "none" ? "None" : pxToRadius(px) === "small" ? "Small" : "Large");
const logoLabel = (px: number) => (pxToLogoSize(px) === "sm" ? "Small" : pxToLogoSize(px) === "md" ? "Medium" : "Large");

const themeEditorOptions = queryOptions({
  queryKey: ["theme-editor"],
  queryFn: () => getThemeEditor(),
});
type EditorData = Awaited<ReturnType<typeof getThemeEditor>>;

const designPlanOf = (planId: string): "Free" | "Growth" | "Pro" =>
  planId === "pro" || planId === "enterprise" ? "Pro" : planId === "free" ? "Free" : "Growth";

const timeNow = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const errorMessage = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export const Route = createFileRoute("/_dashboard/design")({
  head: () =>
    pageHead("Design & customize your store", "Preview and customize colours, fonts, layout, menus and templates."),
  loader: ({ context }) => context.queryClient.ensureQueryData(themeEditorOptions),
  errorComponent: DesignError,
  component: DesignPage,
});

function DesignError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <ErrorState
      title="Unable to load the store editor"
      description={errorMessage(error, "Please try again.")}
      onRetry={() => router.invalidate()}
    />
  );
}

const iconBtn =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-40 touch-manipulation max-sm:size-10";
const segWrap = "inline-flex min-h-8 items-center gap-0.5 rounded-lg bg-secondary p-0.5 text-xs pointer-coarse:min-h-11 max-sm:w-full";
const segBtn = "inline-flex h-7 touch-manipulation items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 font-medium transition-colors pointer-coarse:h-10 max-sm:min-w-0 max-sm:flex-1 max-sm:px-2";

function ColorBox({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-surface px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="size-8 shrink-0 cursor-pointer touch-manipulation appearance-none max-sm:size-10 rounded-md border bg-transparent p-0.5 [&::-moz-color-swatch]:rounded-[5px] [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-[5px] [&::-webkit-color-swatch]:border-0"
        />
        <label htmlFor={id} className="min-w-0 truncate text-xs font-medium">
          {label}
        </label>
      </div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`${label} hex`}
        className="h-8 w-24 shrink-0 font-mono text-xs uppercase"
      />
    </div>
  );
}

function DesignPage() {
  const { data } = useSuspenseQuery(themeEditorOptions);
  return <DesignEditor data={data} />;
}

function DesignEditor({ data }: { data: EditorData }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const saveDraft = useServerFn(saveThemeDraft);
  const publish = useServerFn(publishTheme);
  const restoreVersion = useServerFn(restoreThemeVersion);
  const removeVersion = useServerFn(deleteThemeVersion);
  const runAi = useServerFn(runAiDesignAssistant);

  const { entitlements } = data;
  const designPlan = designPlanOf(entitlements.planId);
  const storeName = data.store.store_name || "Your store";
  const storeSlug = data.store.store_slug || "";
  const storeUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return resolveStorefrontUrls({ slug: storeSlug, origin }).primaryUrl;
  }, [storeSlug]);
  const storeHost = storeUrl.replace(/^https?:\/\//, "");
  const logoUrl = data.draft.header.logoPath ? (data.images[data.draft.header.logoPath] ?? null) : null;
  const previewProducts = useMemo(
    () =>
      data.products.slice(0, 4).map((p) => ({
        id: p.id,
        name: p.title,
        price: p.price,
        description: p.description ?? "",
        image: p.image_path ? (data.images[p.image_path] ?? null) : null,
      })),
    [data.products, data.images],
  );
  const previewCategories = useMemo(
    () => [...new Set(data.products.map((p) => p.category).filter((c): c is string => !!c))].slice(0, 3),
    [data.products],
  );
  const sample = previewProducts[0] ?? { id: "", name: "Your product", price: 0, description: "", image: null };

  const initialDesign = useMemo(() => themeToDesign(data.draft), []); // eslint-disable-line react-hooks/exhaustive-deps
  const initialPhotoTpl = useMemo(
    () => hydratePhotoTemplate(data.draft.photoTemplate, PHOTO_TEMPLATES),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [savedState, setSavedState] = useState<DesignState>(initialDesign);
  const [history, setHistory] = useState<DesignState[]>([initialDesign]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const current = history[historyIdx] ?? initialDesign;

  const [published, setPublished] = useState(data.hasPublished && !data.unpublishedChanges);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [busyVersion, setBusyVersion] = useState<string | null>(null);
  const [pageView, setPageView] = useState<PageView>("Home");
  const [section, setSection] = useState<SectionKey>("Hero");
  const [device, setDevice] = useState<DeviceView>("Desktop");

  const [changelogOpen, setChangelogOpen] = useState(false);
  const [changeLog, setChangeLog] = useState<{ time: string; text: string }[]>(
    data.publishedAt ? [{ time: formatWhen(data.publishedAt), text: "Last published to your live store" }] : [],
  );

  const [publishOpen, setPublishOpen] = useState(false);
  const [versionName, setVersionName] = useState("");
  const [studioTab, setStudioTab] = useState<
    "look" | "top" | "banner" | "products" | "pages" | "social" | "history"
  >("look");
  const [studioMode, setStudioMode] = useState<"studio" | "photo">(
    initialPhotoTpl ? "photo" : "studio",
  );
  const [locale, setLocale] = useEditorLocale();
  const [photoGalleryPulse, setPhotoGalleryPulse] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState<string>(initialDesign.sections[0]?.id ?? "");
  const [previewStageRefLocal, setFocusedStyleTarget] = [useRef<HTMLDivElement | null>(null), useState<StyleFocusTarget>(null)] as const;
  const previewStageRef = previewStageRefLocal;
  const [focusedStyleTarget, setFocusedStyleTargetRaw] = setFocusedStyleTarget;
  const styleFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightStyleTarget = (target: StyleFocusTarget) => {
    setFocusedStyleTargetRaw(target);
    if (styleFocusTimerRef.current) clearTimeout(styleFocusTimerRef.current);
    if (target) {
      styleFocusTimerRef.current = setTimeout(() => setFocusedStyleTargetRaw(null), 2000);
    }
  };
  const photoStageRef = useRef<HTMLElement | null>(null);
  const [stageWidth, setStageWidth] = useState(820);
  const [zoom, setZoom] = useState(1);
  const viewportH = useViewportHeight();

  const upgrade = (feature: string) =>
    toast(`${feature} is available on a paid plan.`, {
      action: { label: "Upgrade", onClick: () => navigate({ to: "/billing" }) },
    });

  // Phones open on the mobile preview so the canvas is readable without zooming.
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 640) setDevice("Mobile");
  }, []);

  // Load only the currently selected storefront fonts so the preview matches the live shop without extra network overhead.
  const fontsHref = useMemo(
    () =>
      googleFontsHref({
        heading: fontNameFromStack(current.headingFont, current.base.fonts.heading),
        body: fontNameFromStack(current.bodyFont, current.base.fonts.body),
      }),
    [current.headingFont, current.bodyFont, current.base.fonts.heading, current.base.fonts.body],
  );
  useEffect(() => {
    if (typeof document === "undefined") return;
    let link = document.getElementById("sv-editor-theme-fonts") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = "sv-editor-theme-fonts";
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.href !== fontsHref) link.href = fontsHref;
  }, [fontsHref]);

  const [photoHistory, setPhotoHistory] = useState<(PhotoTemplate | null)[]>([initialPhotoTpl]);
  const [photoHistoryIdx, setPhotoHistoryIdx] = useState(0);
  const activePhotoTemplate = photoHistory[photoHistoryIdx] ?? null;

  const activePhotoHeadingFont = activePhotoTemplate?.style.headingFont ?? "";
  const activePhotoBodyFont = activePhotoTemplate?.style.bodyFont ?? "";
  useEffect(() => {
    if (activePhotoHeadingFont || activePhotoBodyFont) {
      ensureGoogleFontsLoaded([activePhotoHeadingFont, activePhotoBodyFont].filter(Boolean));
    }
  }, [activePhotoHeadingFont, activePhotoBodyFont]);

  useEffect(() => {
    const el = studioMode === "photo" ? photoStageRef.current : previewStageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    setStageWidth(contentWidth(el) || 820);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setStageWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [studioMode, activePhotoTemplate]);

  // AI design (real server call; previews first, applied only when the merchant confirms).
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiScreenshot, setAiScreenshot] = useState<{ name: string; dataUrl: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{ nextTheme: Theme; summary: string; changes: string[]; warnings: string[] } | null>(null);
  const aiPreview = useMemo(() => (aiResult ? themeToDesign(aiResult.nextTheme) : null), [aiResult]);
  const aiPreviewActive = aiPreview !== null;
  const aiCreditsLabel = entitlements.isUnlimitedAi
    ? "Unlimited AI credits"
    : `${entitlements.aiCreditsRemaining ?? 0} AI credits left`;

  const commit = (patch: Partial<DesignState>, note?: string) => {
    const next = { ...current, ...patch };
    const nextHistory = [...history.slice(0, historyIdx + 1), next];
    setHistory(nextHistory);
    setHistoryIdx(nextHistory.length - 1);
    setPublished(false);
    if (note) {
      setChangeLog((log) => [{ time: timeNow(), text: note }, ...log]);
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const undo = () => {
    if (canUndo) setHistoryIdx((i) => i - 1);
  };
  const redo = () => {
    if (canRedo) setHistoryIdx((i) => i + 1);
  };

  // A Photo Template is applied to the real draft: its palette, fonts, header and section copy
  // become theme fields, so what is saved and published is exactly what the live shop renders.
  const commitPhoto = (next: PhotoTemplate | null, note?: string) => {
    const cloned = next ? clonePhotoTemplate(next) : null;
    const nextHist = [...photoHistory.slice(0, photoHistoryIdx + 1), cloned];
    setPhotoHistory(nextHist);
    setPhotoHistoryIdx(nextHist.length - 1);
    if (cloned) {
      const applied = photoTemplateToDesign(cloned, current);
      const nextHistory = [...history.slice(0, historyIdx + 1), applied];
      setHistory(nextHistory);
      setHistoryIdx(nextHistory.length - 1);
    }
    setPublished(false);
    if (note) {
      setChangeLog((log) => [{ time: timeNow(), text: note }, ...log]);
    }
  };

  const activeCanUndo = studioMode === "photo" ? photoHistoryIdx > 0 : canUndo;
  const activeCanRedo = studioMode === "photo" ? photoHistoryIdx < photoHistory.length - 1 : canRedo;
  const activeUndo = () => {
    if (studioMode === "photo") {
      if (photoHistoryIdx > 0) setPhotoHistoryIdx((i) => i - 1);
    } else {
      undo();
    }
  };
  const activeRedo = () => {
    if (studioMode === "photo") {
      if (photoHistoryIdx < photoHistory.length - 1) setPhotoHistoryIdx((i) => i + 1);
    } else {
      redo();
    }
  };

  const effective: DesignState = aiPreview ?? current;
  const debouncedPreview = useDebouncedValue(effective, 160);

  // ----- real persistence -----
  const currentTheme = useMemo(() => designToTheme(current), [current]);
  const savedKey = useMemo(() => JSON.stringify(designToTheme(savedState)), [savedState]);
  const dirty = JSON.stringify(currentTheme) !== savedKey;
  const issues = useMemo(() => designIssues(current), [current]);
  const planViolations = useMemo(
    () => themeViolationsForPlan(currentTheme, entitlements.planId),
    [currentTheme, entitlements.planId],
  );
  const lockedFeatures = useMemo(
    () => planViolations.map((v) => v.label),
    [planViolations],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const blockReason = (): string | null => {
    if (issues[0]) return issues[0].message;
    if (lockedFeatures.length > 0)
      return `Your ${entitlements.planName} plan does not include: ${lockedFeatures.join(", ")}. Upgrade in Billing to save this design.`;
    return null;
  };

  const handleSaveDraft = async () => {
    const reason = blockReason();
    if (reason) {
      toast.error(reason);
      return;
    }
    setSaving(true);
    try {
      await saveDraft({ data: { theme: currentTheme } });
      setSavedState(current);
      setChangeLog((log) => [{ time: timeNow(), text: "Saved draft" }, ...log]);
      await cache.invalidateQueries({ queryKey: ["theme-editor"] });
      toast.success("Draft saved");
    } catch (e) {
      toast.error(errorMessage(e, "Could not save your design."));
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    const reason = blockReason();
    if (reason) {
      setPublishError(reason);
      return;
    }
    const label = versionName.trim() || `Snapshot ${new Date().toLocaleDateString([], { day: "numeric", month: "short" })} ${timeNow()}`;
    setPublishing(true);
    setPublishError("");
    try {
      const res = await publish({ data: { theme: currentTheme, name: label.slice(0, 80) } });
      if (!res.historySaved) toast.warning("Published live, but this version could not be added to your history.");
      setSavedState(current);
      setPublished(true);
      setChangeLog((log) => [{ time: timeNow(), text: `Published "${label}"` }, ...log]);
      setPublishOpen(false);
      setVersionName("");
      await cache.invalidateQueries({ queryKey: ["theme-editor"] });
      toast.success(`Published "${label}" to your live store`);
    } catch (e) {
      setPublishError(errorMessage(e, "Could not publish your design."));
    } finally {
      setPublishing(false);
    }
  };

  const handleRestoreVersion = async (id: string, name: string, publishNow: boolean) => {
    setBusyVersion(id);
    try {
      await restoreVersion({ data: { id, publish: publishNow } });
      const v = data.versions.find((x) => x.id === id);
      if (v) {
        const restored = themeToDesign(v.config);
        setSavedState(restored);
        const nextHistory = [...history.slice(0, historyIdx + 1), restored];
        setHistory(nextHistory);
        setHistoryIdx(nextHistory.length - 1);
        setPublished(publishNow);
      }
      setChangeLog((log) => [{ time: timeNow(), text: `${publishNow ? "Restored and published" : "Restored"} version ${name}` }, ...log]);
      await cache.invalidateQueries({ queryKey: ["theme-editor"] });
      toast.success(publishNow ? `Restored and published ${name}` : `Restored ${name} to your draft`);
    } catch (e) {
      toast.error(errorMessage(e, "Could not restore this version."));
    } finally {
      setBusyVersion(null);
    }
  };

  const handleDeleteVersion = async (id: string, name: string) => {
    setBusyVersion(id);
    try {
      await removeVersion({ data: { id } });
      await cache.invalidateQueries({ queryKey: ["theme-editor"] });
      toast.success(`Deleted version ${name}`);
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete this version."));
    } finally {
      setBusyVersion(null);
    }
  };

  const handleAiGenerate = async () => {
    const message = aiPrompt.trim();
    if (!message) {
      toast.error("Describe the look you want first.");
      return;
    }
    const reason = issues[0]?.message;
    if (reason) {
      toast.error(reason);
      return;
    }
    setAiBusy(true);
    try {
      const res = await runAi({
        data: { message, currentTheme, previewOnly: true, ...(aiScreenshot ? { referenceImage: aiScreenshot.dataUrl } : {}) },
      });
      setAiResult({
        nextTheme: res.nextTheme,
        summary: res.summary,
        changes: (res.changes as unknown[]).map(String),
        warnings: res.warnings.map((w) => `${w.pair} contrast ${w.ratio.toFixed(1)}:1`),
      });
      await cache.invalidateQueries({ queryKey: ["theme-editor"] });
    } catch (e) {
      toast.error(errorMessage(e, "AI design could not run right now."));
    } finally {
      setAiBusy(false);
    }
  };

  const onPickScreenshot = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5_000_000) {
      toast.error("Use a JPEG, PNG or WebP image under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAiScreenshot({ name: file.name, dataUrl: String(reader.result) });
    reader.onerror = () => toast.error("Could not read that image.");
    reader.readAsDataURL(file);
  };

  const densityPad =
    effective.density === "Compact"
      ? "p-3 gap-2"
      : effective.density === "Airy"
        ? "p-7 gap-5"
        : "p-5 gap-3";

  const moveLink = (id: string, dir: -1 | 1) => {
    const idx = current.links.findIndex((l) => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= current.links.length) return;
    const copy = [...current.links];
    const [item] = copy.splice(idx, 1);
    if (!item) return;
    copy.splice(target, 0, item);
    commit({ links: copy }, "Reordered navigation links");
  };

  const menuLinks = effective.links.filter((l) => l.placement === "menu");
  const footerLinks = effective.links.filter((l) => l.placement === "footer");

  const textBgContrast = contrastRatio(effective.textColor, effective.bgColor);
  const btnContrast = contrastRatio(effective.buttonColor, "#ffffff");
  const contrastWarnings: string[] = [];
  if (textBgContrast < 4.5) {
    contrastWarnings.push(
      `Main text vs Background contrast is ${textBgContrast.toFixed(1)}:1 (recommended 4.5:1+)`,
    );
  }
  if (btnContrast < 3.5) {
    contrastWarnings.push(
      `Button colour vs white label contrast is ${btnContrast.toFixed(1)}:1`,
    );
  }

  const moveSection = (id: string, dir: -1 | 1) => {
    const idx = current.sections.findIndex((s) => s.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= current.sections.length) return;
    const copy = [...current.sections];
    const [item] = copy.splice(idx, 1);
    if (!item) return;
    copy.splice(target, 0, item);
    commit({ sections: copy }, `Moved ${item.kind} section`);
  };

  const patchSection = (id: string, patch: Partial<StorefrontSection>, note?: string) =>
    commit({ sections: current.sections.map((x) => (x.id === id ? { ...x, ...patch } : x)) }, note);

  const editingSection =
    current.sections.find((s) => s.id === activeSectionId) ?? current.sections[0];
  const heroSection = effective.sections.find((s) => s.type === "hero");
  const shadowClass =
    effective.shadowDepth === "None"
      ? ""
      : effective.shadowDepth === "Elevated"
        ? "shadow-md"
        : "shadow-xs";

  return (
    <div className="sv-editor min-w-0 max-w-full space-y-4 overflow-x-clip short:space-y-3 [&_button]:touch-manipulation max-md:[&_input:not([type=color]):not([type=file])]:text-base max-md:[&_textarea]:text-base">
      <PageHeader
        title="Design & customize your store"
        description={`Edit ${storeName} — changes save to your draft and go live only when you publish.`}
      >
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:justify-end">
          <div
            role="group"
            aria-label="Edit Store mode"
            className="inline-flex min-h-8 items-center gap-0.5 rounded-lg border border-forest/20 bg-secondary p-0.5 text-xs pointer-coarse:min-h-11 max-sm:grid max-sm:w-full max-sm:grid-cols-2"
          >
            <button
              type="button"
              onClick={() => setStudioMode("studio")}
              className={cn(
                segBtn,
                studioMode === "studio"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Design Studio
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioMode("photo");
                setPhotoGalleryPulse((n) => n + 1);
              }}
              className={cn(
                segBtn,
                studioMode === "photo"
                  ? "bg-forest text-primary-foreground shadow-xs hover:bg-forest/90"
                  : "text-forest hover:bg-forest-soft",
              )}
            >
              <LayoutTemplate className="size-3.5" />
              <span>Photo Templates<span className="max-sm:hidden"> ({PHOTO_TEMPLATES.length})</span></span>
            </button>
          </div>
          <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:contents">
            <Link
              to="/billing"
              aria-label={`${entitlements.planName} plan, open billing`}
              className="inline-flex h-8 items-center rounded-lg border bg-secondary px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-11"
            >
              {entitlements.planName} plan
            </Link>
            <StatusBadge tone={dirty ? "bad" : published ? "good" : "warn"}>
              {dirty ? "Unsaved changes" : published ? "Published" : "Draft saved"}
            </StatusBadge>
          </div>
          <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-border lg:block" />
          <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:contents">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-sm:h-11 max-sm:w-full max-sm:min-w-0 max-sm:justify-center"
              onClick={() => {
                setStudioMode("photo");
                setPhotoGalleryPulse((n) => n + 1);
              }}
            >
              <LayoutTemplate className="text-forest" /> <span>Templates<span className="max-sm:hidden"> ({PHOTO_TEMPLATES.length})</span></span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-sm:h-11 max-sm:w-full max-sm:min-w-0 max-sm:justify-center"
              onClick={() => setAiOpen((v) => !v)}
            >
              <img
                src={storvaAiRobot}
                width={16}
                height={16}
                loading="lazy"
                decoding="async"
                alt=""
                aria-hidden="true"
                className="size-4 shrink-0 rounded-full object-contain"
              />
              AI design
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!dirty || saving}
              className="max-sm:h-11 max-sm:w-full max-sm:min-w-0 max-sm:justify-center"
              onClick={handleSaveDraft}
            >
              {saving ? <Loader2 className="animate-spin" /> : <Save />} <span>Save draft</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-forest text-primary-foreground hover:bg-forest/90 max-sm:h-11 max-sm:w-full max-sm:min-w-0 max-sm:justify-center"
              onClick={() => {
                setPublishError("");
                setPublishOpen(true);
              }}
            >
              <Check /> <span>Publish changes</span>
            </Button>
          </div>
        </div>
      </PageHeader>

      <section
        aria-label="Editor toolbar"
        className={`${panel} flex flex-col gap-2 p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4`}
      >
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Select value={pageView} onValueChange={(v) => setPageView(v as PageView)}>
              <SelectTrigger aria-label="Page selector" className="h-8 w-full min-w-0 text-xs max-sm:h-10 sm:w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["Home", "Product", "Collection", "Cart", "Checkout"] as const).map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={section} onValueChange={(v) => setSection(v as SectionKey)}>
              <SelectTrigger aria-label="Section selector" className="h-8 w-full min-w-0 text-xs max-sm:h-10 sm:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["Hero", "Featured products", "Banner", "Testimonials", "Footer"] as const).map(
                  (s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>

          <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />

          <div className="flex min-w-0 items-center gap-1 sm:contents">
            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 max-sm:size-10"
                aria-label="Undo"
                disabled={!activeCanUndo}
                onClick={activeUndo}
              >
                <Undo2 />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 max-sm:size-10"
                aria-label="Redo"
                disabled={!activeCanRedo}
                onClick={activeRedo}
              >
                <Redo2 />
              </Button>
            </div>

            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />

            <div
              role="group"
              aria-label="Reset and restore"
              className="no-scrollbar sv-fade-x-phone flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto overscroll-x-contain max-sm:flex-nowrap max-sm:pr-6 sm:flex-none sm:flex-wrap sm:overflow-visible"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 px-2.5 text-muted-foreground hover:text-foreground max-sm:h-10 [&_svg]:size-3.5"
                onClick={() => {
                if (studioMode === "photo" && activePhotoTemplate) {
                  const base = PHOTO_TEMPLATES.find((x) => x.id === activePhotoTemplate.id);
                  if (base) commitPhoto(base, `Reset ${base.name} to original`);
                } else {
                  commit(themeToDesign({ ...defaultTheme(), header: current.base.header, footer: current.base.footer, pages: current.base.pages }), "Reset to default theme");
                }
              }}
              >
                <RotateCcw /> Reset
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 px-2.5 text-muted-foreground hover:text-foreground max-sm:h-10"
                disabled={!dirty}
                onClick={() => {
                  commit(savedState, "Reset to last saved draft");
                }}
              >
                Reset saved
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 items-center gap-2 sm:flex">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 max-sm:h-11 max-sm:w-full [&_svg]:size-3.5"
            onClick={() => setChangelogOpen(true)}
          >
            <History /> <span><span className="max-sm:hidden">Design </span>Change Log</span>
          </Button>
          <div role="group" aria-label="Device switcher" className={segWrap}>
            {(
              [
                ["Desktop", "Laptop", Laptop],
                ["Tablet", "Tablet", Tablet],
                ["Mobile", "Mobile", Smartphone],
              ] as const
            ).map(([d, label, Icon]) => (
              <button
                key={d}
                type="button"
                aria-label={d}
                aria-pressed={device === d}
                onClick={() => setDevice(d)}
                className={cn(
                  segBtn,
                  "max-sm:min-w-0",
                  device === d
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="max-[359px]:sr-only">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {aiOpen ? (
        <section className="rounded-xl border border-forest/20 bg-forest-soft p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <img
                src={storvaAiRobot}
                width={48}
                height={48}
                loading="lazy"
                decoding="async"
                alt="STORVA AI Assistant"
                className="size-12 shrink-0 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(5,31,32,0.3)]"
              />
              <div>
                <h2 className="text-sm font-semibold text-forest">STORVA AI · Design Studio</h2>
                <span className="text-xs text-muted-foreground">{aiCreditsLabel}</span>
              </div>
            </div>
          </div>
          {!entitlements.aiStudioAllowed ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
              <div className="flex items-center gap-3 text-sm">
                <img
                  src={storvaAiRobot}
                  width={36}
                  height={36}
                  loading="lazy"
                  decoding="async"
                  alt="STORVA AI locked"
                  className="size-9 shrink-0 rounded-full object-contain grayscale-[40%]"
                />
                <span>AI Design is locked on the Free plan.</span>
              </div>
              <Button asChild size="sm" className="bg-forest text-primary-foreground hover:bg-forest/90">
                <Link to="/billing">Upgrade to unlock</Link>
              </Button>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <Textarea
                aria-label="AI design prompt"
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Describe a vibe, e.g. 'Minimal ceramic studio in indigo and warm cream'…"
                className="bg-surface"
                maxLength={2000}
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border bg-surface px-3 text-xs font-medium max-sm:h-11 max-sm:w-full max-sm:justify-center transition-colors hover:bg-secondary">
                  <ImagePlus className="size-3.5" />
                  Upload screenshot to match
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      onPickScreenshot(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {aiScreenshot ? (
                  <span className="flex max-w-[16rem] items-center gap-1 truncate text-xs text-muted-foreground">
                    Reference: {aiScreenshot.name}
                    <button type="button" aria-label="Remove reference image" className="underline" onClick={() => setAiScreenshot(null)}>
                      remove
                    </button>
                  </span>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  disabled={aiBusy}
                  className="bg-forest text-primary-foreground hover:bg-forest/90 max-sm:h-11 max-sm:flex-1 sm:ml-auto"
                  onClick={handleAiGenerate}
                >
                  {aiBusy ? <Loader2 className="animate-spin" /> : null} {aiBusy ? "Designing…" : "Generate preview"}
                </Button>
                {aiPreviewActive ? (
                  <>
                    <Button type="button" size="sm" variant="outline" onClick={() => setAiResult(null)}>
                      Discard preview
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        if (!aiResult) return;
                        commit(themeToDesign(aiResult.nextTheme), "Applied AI design");
                        setAiResult(null);
                        toast.success("AI design applied to your draft. Save or publish to keep it.");
                      }}
                    >
                      Apply to draft
                    </Button>
                  </>
                ) : null}
              </div>
              {aiResult ? (
                <div className="rounded-lg bg-surface p-3 text-xs">
                  <p className="font-medium">{aiResult.summary}</p>
                  {aiResult.changes.length ? (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                      {aiResult.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  ) : null}
                  {aiResult.warnings.length ? (
                    <p className="mt-1.5 text-warning">Contrast notice: {aiResult.warnings.join(" · ")}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {contrastWarnings.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-xs text-warning"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">Accessibility contrast notice</p>
            <p className="opacity-90">{contrastWarnings.join(" · ")}</p>
          </div>
        </div>
      ) : null}

      {issues.length > 0 || planViolations.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">Fix these before saving or publishing</p>
              <Link to="/billing" className="font-semibold underline">
                Upgrade plan
              </Link>
            </div>
            <ul className="space-y-1.5 opacity-95">
              {issues.slice(0, 4).map((i, n) => (
                <li key={`i${n}`} className="list-inside list-disc">
                  {i.message}
                </li>
              ))}
              {planViolations.map((v) => (
                <li
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/75 px-2.5 py-1.5 text-danger"
                >
                  <span>
                    <strong className="font-semibold">{v.label}</strong> requires {v.requiredTier}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const reverted = revertThemeViolation(currentTheme, v.revertKey);
                      commit(themeToDesign(reverted), `Changed ${v.label} to free option`);
                    }}
                    className="rounded-md border border-danger/30 bg-white px-2 py-0.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary"
                  >
                    {v.revertLabel}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {studioMode === "photo" ? (
        <Suspense fallback={<Skeleton aria-label="Loading template editor" className="h-96 w-full rounded-xl" />}>
          <LazyPhotoTemplatesWorkspace
            plan={designPlan}
            device={device}
            stageRef={photoStageRef}
            stageWidth={stageWidth}
            activeTemplate={activePhotoTemplate}
            subdomain={storeHost}
            hasCustomContent={historyIdx > 0 || activePhotoTemplate !== null}
            openGalleryTrigger={photoGalleryPulse}
            onSelectTemplate={(tpl, reason) => commitPhoto(tpl, reason)}
            onUpdateTemplate={(next, reason) => commitPhoto(next, reason)}
            onUpgrade={upgrade}
          />
        </Suspense>
      ) : (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[380px_minmax(0,1fr)] short:max-lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] short:max-lg:items-start short:max-lg:gap-3">
        <aside
          className={cn(
            panel,
            "h-fit min-w-0 p-3 max-lg:order-2 sm:p-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-y-auto short:max-lg:order-2 short:max-lg:sticky short:max-lg:top-14 short:max-lg:max-h-[calc(100dvh-8rem)] short:max-lg:overflow-y-auto short:max-lg:overscroll-contain",
            "[&_[role=group]>button]:px-3 [&_[role=group]>button]:py-1 [&_[role=group]>button]:text-xs",
            "[&_label+p]:text-xs [&_label+p]:leading-snug",
            "max-sm:[&_button]:min-h-10 max-sm:[&_input:not([type=color])]:h-11 max-sm:[&_[role=combobox]]:h-11 max-sm:[&_[role=slider]]:size-6 max-sm:[&_[role=group]>button]:py-2",
          )}
        >
          <Tabs
            value={studioTab}
            onValueChange={(v) =>
              setStudioTab(
                v as "look" | "top" | "banner" | "products" | "pages" | "social" | "history",
              )
            }
          >
            <div className="pb-3">
              <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
                {(
                  [
                    ["look", "Look"],
                    ["top", "Logo & Top"],
                    ["banner", "Banner"],
                    ["products", "Products"],
                    ["pages", "Pages"],
                    ["social", "Info & Social"],
                    ["history", "History"],
                  ] as const
                ).map(([val, lbl]) => (
                  <TabsTrigger key={val} value={val} className="flex-auto px-2.5 py-1.5 text-xs max-sm:py-2.5">
                    {lbl}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <TabsContent value="look" className="mt-3 space-y-2">
              <div className="rounded-xl border border-forest/20 bg-forest-soft p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-forest">
                      Website Photo Templates ({PHOTO_TEMPLATES.length})
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Pick from your full-page screenshot themes
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0 bg-forest text-xs text-primary-foreground hover:bg-forest/90"
                    onClick={() => {
                      setStudioMode("photo");
                      setPhotoGalleryPulse((n) => n + 1);
                    }}
                  >
                    Browse all {PHOTO_TEMPLATES.length}
                  </Button>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                  {PHOTO_TEMPLATES.slice(0, 4).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      title={t.name}
                      onClick={() => {
                        setStudioMode("photo");
                        commitPhoto(t, `Applied Photo Template: ${t.name}`);
                      }}
                      className="overflow-hidden rounded-md border bg-surface text-left transition hover:ring-2 hover:ring-forest"
                    >
                      <img
                        src={t.thumbnail}
                        alt={t.name}
                        className="h-14 w-full object-cover object-top"
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border bg-secondary/30 p-2.5">
                <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                  Quick curated palettes
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PALETTES.map((pal, idx) => (
                    <button
                      key={pal.label}
                      type="button"
                      onClick={() =>
                        commit(
                          themeToDesign(applyPalette(designToTheme(current), idx)),
                          `Applied palette ${pal.label}`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border bg-surface px-2.5 py-1 text-xs transition-colors hover:bg-secondary"
                    >
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: pal.colors.primary }}
                      />
                      {pal.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-secondary/30 px-2.5 py-2">
                <span className="text-[11px] font-semibold text-foreground">
                  {tEditor(locale, "styleLanguageLabel")}
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-surface p-0.5">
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
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 flex-1 text-xs"
                  onClick={() => {
                    const clean = applyPreset(designToTheme(current), "classic");
                    commit(themeToDesign(clean), tEditor(locale, "resetStyleToTemplate"));
                    toast.success("Reset style to default");
                  }}
                >
                  <RotateCcw className="size-3.5" /> {tEditor(locale, "resetStyleToTemplate")}
                </Button>
                <HelpTip
                  label={tEditor(locale, "resetStyleToTemplate")}
                  tip={tEditor(locale, "resetStyleTip")}
                />
              </div>
              <Accordion
                type="multiple"
                defaultValue={["presets", "colours"]}
                className="[&>div:last-child]:border-b-0"
              >
            <AccordionItem value="presets">
              <AccordionTrigger className="py-3 hover:no-underline">1. Theme presets</AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(PRESETS).map(([key, p]) => {
                    const tier = presetTier(key);
                    const locked = !canUsePresetForPlan(key, entitlements.planId);
                    const selected = current.presetName === p.label;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          const applied = applyPreset(designToTheme(current), key);
                          commit(themeToDesign(applied), `Applied preset ${p.label}`);
                        }}
                        className={cn(
                          "rounded-lg border p-2.5 text-left transition-colors hover:bg-secondary/60",
                          selected && "border-forest bg-forest-soft/50",
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="size-4 rounded-full border"
                            style={{ backgroundColor: p.colors.primary }}
                          />
                          <span
                            className={cn(
                              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                              tier === "free"
                                ? "bg-forest-soft text-forest"
                                : "bg-amber-100 text-amber-950",
                            )}
                          >
                            {tier !== "free" ? <Crown className="size-2.5 text-amber-700" /> : null}
                            {tier === "free" ? "Free" : tier === "pro" ? "Pro" : "Premium"}
                          </span>
                        </div>
                        <p className="mt-2 truncate text-xs font-medium">{p.label}</p>
                        {locked && selected ? (
                          <p className="mt-0.5 text-[10px] font-medium text-amber-800">
                            Premium – upgrade to publish
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="colours">
              <AccordionTrigger className="py-3 hover:no-underline">2. Colors &amp; contrast</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <StyleColorControls
                  idPrefix="ds-col"
                  locale={locale}
                  colors={{
                    accent: current.brandColor,
                    accentSoft: current.secondaryColor,
                    background: current.bgColor,
                    surface: current.surfaceColor,
                    text: current.textColor,
                    muted: current.mutedTextColor,
                  }}
                  onFocusTarget={highlightStyleTarget}
                  onChange={(patch) =>
                    commit(
                      {
                        ...(patch.accent !== undefined ? { brandColor: patch.accent, accentColor: patch.accent } : {}),
                        ...(patch.accentSoft !== undefined ? { secondaryColor: patch.accentSoft } : {}),
                        ...(patch.background !== undefined ? { bgColor: patch.background } : {}),
                        ...(patch.surface !== undefined ? { surfaceColor: patch.surface } : {}),
                        ...(patch.text !== undefined ? { textColor: patch.text } : {}),
                        ...(patch.muted !== undefined ? { mutedTextColor: patch.muted } : {}),
                      },
                      "Updated store colors",
                    )
                  }
                />
                <details className="rounded-lg border bg-secondary/20 p-2.5 text-xs">
                  <summary className="flex cursor-pointer items-center justify-between font-medium">
                    <span>Custom product card colors (optional)</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                      <Crown className="size-2.5 text-amber-700" /> Premium
                    </span>
                  </summary>
                  <div className="mt-2 space-y-2">
                    <ColorBox
                      id="col-btn"
                      label="Card button color"
                      value={current.buttonColor}
                      onChange={(v) => commit({ buttonColor: v })}
                    />
                    <ColorBox
                      id="col-imgbg"
                      label="Product photo backdrop"
                      value={current.imageBgColor}
                      onChange={(v) => commit({ imageBgColor: v })}
                    />
                    {designPlan === "Free" &&
                    (current.buttonColor.toLowerCase() !== current.brandColor.toLowerCase() ||
                      current.imageBgColor.toLowerCase() !== current.secondaryColor.toLowerCase()) ? (
                      <p className="text-[11px] font-medium text-amber-800">
                        Premium – upgrade to publish
                      </p>
                    ) : null}
                  </div>
                </details>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="fonts">
              <AccordionTrigger className="py-3 hover:no-underline">3. Fonts &amp; sizes</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <FontPicker
                  id="ds-hfont"
                  label={tEditor(locale, "titleFontLabel")}
                  helperText={tEditor(locale, "titleFontHelper")}
                  tip={tEditor(locale, "titleFontTip")}
                  value={current.headingFont}
                  plan={designPlan}
                  locale={locale}
                  onUpgrade={upgrade}
                  onChange={(v) => commit({ headingFont: v }, "Updated title font")}
                />
                <FontPicker
                  id="ds-bfont"
                  label={tEditor(locale, "textFontLabel")}
                  helperText={tEditor(locale, "textFontHelper")}
                  tip={tEditor(locale, "textFontTip")}
                  value={current.bodyFont}
                  plan={designPlan}
                  locale={locale}
                  onUpgrade={upgrade}
                  onChange={(v) => commit({ bodyFont: v }, "Updated text font")}
                />
                <FontSizeControls
                  locale={locale}
                  titleSizePx={current.titleSizePx}
                  textSizePx={current.textSizePx}
                  onTitleSizeChange={(px) => commit({ titleSizePx: px }, `Updated title size (${px}px)`)}
                  onTextSizeChange={(px) => commit({ textSizePx: px }, `Updated text size (${px}px)`)}
                />
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="shape">
              <AccordionTrigger className="py-3 hover:no-underline">4. Shape, spacing &amp; motion</AccordionTrigger>
              <AccordionContent className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-medium">Corner radius</p>
                  <Chips
                    label="Corner radius"
                    options={["None", "Small", "Large"] as const}
                    value={radiusLabel(current.radius)}
                    onChange={(v) => commit({ radius: RADIUS_CHOICES[v] })}
                  />
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium">Spacing density</p>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                      <Crown className="size-2.5 text-amber-700" /> Airy = Premium
                    </span>
                  </div>
                  <Chips
                    label="Spacing density"
                    options={["Compact", "Balanced", "Airy"] as const}
                    value={current.density}
                    onChange={(v) => commit({ density: v })}
                  />
                  {designPlan === "Free" && current.density === "Airy" ? (
                    <p className="mt-1 text-[11px] font-medium text-amber-800">Premium – upgrade to publish</p>
                  ) : null}
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium">Typography scale</p>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                      <Crown className="size-2.5 text-amber-700" /> Compact/Editorial = Premium
                    </span>
                  </div>
                  <Chips
                    label="Typography scale"
                    options={["Compact", "Balanced", "Editorial"] as const}
                    value={current.typographyScale}
                    onChange={(v) => commit({ typographyScale: v }, `Set typography scale ${v}`)}
                  />
                  {designPlan === "Free" && current.typographyScale !== "Balanced" ? (
                    <p className="mt-1 text-[11px] font-medium text-amber-800">Premium – upgrade to publish</p>
                  ) : null}
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium">Shadows &amp; depth</p>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                      <Crown className="size-2.5 text-amber-700" /> Elevated = Premium
                    </span>
                  </div>
                  <Chips
                    label="Shadow depth"
                    options={["None", "Subtle", "Elevated"] as const}
                    value={current.shadowDepth}
                    onChange={(v) => commit({ shadowDepth: v }, `Set card shadow ${v}`)}
                  />
                  {designPlan === "Free" && current.shadowDepth === "Elevated" ? (
                    <p className="mt-1 text-[11px] font-medium text-amber-800">Premium – upgrade to publish</p>
                  ) : null}
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium">Section animations</p>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                      <Crown className="size-2.5 text-amber-700" /> Pro
                    </span>
                  </div>
                  <Chips
                    label="Animation preset"
                    options={["None", "Fade", "Slide"] as const}
                    value={current.animationPreset}
                    onChange={(v) => commit({ animationPreset: v, animations: v !== "None" })}
                  />
                  {designPlan !== "Pro" && current.animations ? (
                    <p className="mt-1 text-[11px] font-medium text-amber-800">Premium – upgrade to publish</p>
                  ) : null}
                </div>
                <div className="rounded-lg border px-3">
                  <ToggleRow
                    id="anim-switch"
                    title="Animations"
                    description="Gentle fade and hover motion on cards."
                    checked={current.animations}
                    onChange={(v) => commit({ animations: v })}
                  />
                </div>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="menus">
              <AccordionTrigger className="py-3 hover:no-underline">5. Menu &amp; footer links</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs"
                    disabled={current.links.filter((l) => l.placement === "menu").length >= 12}
                    onClick={() => {
                      const firstPage = current.pages[0];
                      commit(
                        {
                          links: [
                            ...current.links,
                            firstPage
                              ? { id: `l-${Date.now()}`, placement: "menu", label: firstPage.title, type: "Page", href: firstPage.slug }
                              : { id: `l-${Date.now()}`, placement: "menu", label: "New link", type: "External", href: "https://" },
                          ],
                        },
                        "Added menu link",
                      );
                    }}
                  >
                    <Plus className="size-3" /> Add menu link
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs"
                    disabled={current.links.filter((l) => l.placement === "footer").length >= 12}
                    onClick={() =>
                      commit(
                        {
                          links: [
                            ...current.links,
                            { id: `l-${Date.now()}`, placement: "footer", label: "New link", type: "External", href: "https://" },
                          ],
                        },
                        "Added footer link",
                      )
                    }
                  >
                    <Plus className="size-3" /> Add footer link
                  </Button>
                </div>
                <ul className="space-y-2">
                  {current.links.map((link, idx) => (
                    <li key={link.id} className="space-y-2 rounded-lg border bg-surface p-2.5 pt-1.5 text-xs">
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          <GripVertical className="size-3.5" /> {link.placement}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`Move ${link.label} up`}
                            disabled={idx === 0}
                            onClick={() => moveLink(link.id, -1)}
                            className={iconBtn}
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${link.label} down`}
                            disabled={idx === current.links.length - 1}
                            onClick={() => moveLink(link.id, 1)}
                            className={iconBtn}
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${link.label}`}
                            onClick={() =>
                              commit(
                                { links: current.links.filter((x) => x.id !== link.id) },
                                `Removed link ${link.label}`,
                              )
                            }
                            className={cn(iconBtn, "text-danger hover:bg-danger-soft hover:text-danger")}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                      <Input
                        value={link.label}
                        aria-label="Link label"
                        onChange={(e) =>
                          commit({
                            links: current.links.map((x) =>
                              x.id === link.id ? { ...x, label: e.target.value } : x,
                            ),
                          })
                        }
                        className="h-8 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <Select
                          value={link.type}
                          onValueChange={(v) =>
                            commit({
                              links: current.links.map((x) =>
                                x.id === link.id ? { ...x, type: v as NavLinkItem["type"] } : x,
                              ),
                            })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Page">Page</SelectItem>
                            <SelectItem value="Collection">Collection</SelectItem>
                            <SelectItem value="External">External</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input
                          value={link.href}
                          aria-label="Link address"
                          placeholder={link.type === "Page" ? "/about" : link.type === "Collection" ? "Category name" : "https://…"}
                          onChange={(e) =>
                            commit({
                              links: current.links.map((x) =>
                                x.id === link.id ? { ...x, href: e.target.value } : x,
                              ),
                            })
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="address">
              <AccordionTrigger className="py-3 hover:no-underline">6. Website address</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <div className="rounded-lg border bg-secondary/40 px-3 py-2 text-xs">
                  <p className="text-muted-foreground">Your live store</p>
                  <a href={storeUrl} target="_blank" rel="noreferrer" className="break-all font-medium text-forest underline-offset-2 hover:underline">
                    {storeHost}
                  </a>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Change your store name or address in <Link to="/settings" className="underline">Settings</Link>.
                </p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
            </TabsContent>

            <TabsContent value="top" className="mt-3 space-y-4">
              <div>
                <p className="mb-2 text-xs font-medium">Header alignment</p>
                <Chips
                  label="Header alignment"
                  options={["Left", "Centered", "Minimal"] as const}
                  value={current.headerLayout}
                  onChange={(v) => commit({ headerLayout: v }, `Header layout ${v}`)}
                />
              </div>
              <div>
                <p className="mb-2 text-xs font-medium">Logo size</p>
                <Chips
                  label="Logo size"
                  options={["Small", "Medium", "Large"] as const}
                  value={logoLabel(current.logoHeight)}
                  onChange={(v) => commit({ logoHeight: LOGO_CHOICES[v] })}
                />
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Upload or change your logo image in <Link to="/settings" className="underline">Settings</Link>.
                </p>
              </div>
              <div className="divide-y divide-border rounded-lg border px-3">
                <ToggleRow
                  id="sticky-header-toggle"
                  title="Sticky navigation bar"
                  description="Keep header pinned while scrolling."
                  checked={current.stickyHeader}
                  onChange={(v) => commit({ stickyHeader: v })}
                />
                <ToggleRow
                  id="ann-bar-toggle"
                  title="Announcement bar"
                  description="Top promo strip above your logo."
                  checked={current.announcementEnabled}
                  onChange={(v) => commit({ announcementEnabled: v })}
                />
              </div>
              {current.announcementEnabled ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <Field id="ann-text" label="Announcement message">
                    <Input
                      id="ann-text"
                      value={current.announcementText}
                      maxLength={140}
                      onChange={(e) => commit({ announcementText: e.target.value })}
                    />
                  </Field>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="banner" className="mt-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium">Homepage sections</p>
                <Select
                  value=""
                  onValueChange={(t) => {
                    const sec = newSection(t as SectionType);
                    commit({ sections: [...current.sections, sec] }, `Added ${sec.kind} section`);
                    setActiveSectionId(sec.id);
                  }}
                >
                  <SelectTrigger
                    aria-label="Add section"
                    disabled={current.sections.length >= 20}
                    className="h-8 w-36 text-xs max-sm:h-10"
                  >
                    <SelectValue placeholder="+ Add section" />
                  </SelectTrigger>
                  <SelectContent>
                    {SECTION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {SECTION_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <ul className="space-y-2">
                {current.sections.map((s, idx) => (
                  <li
                    key={s.id}
                    className={cn(
                      "rounded-lg border bg-surface px-2 py-1.5 text-xs transition-colors",
                      activeSectionId === s.id && "border-forest bg-forest-soft/40",
                    )}
                  >
                    <div className="flex items-center gap-0.5">
                      <GripVertical className="mr-1 size-3.5 shrink-0 text-muted-foreground" />
                      <button
                        type="button"
                        onClick={() => setActiveSectionId(s.id)}
                        className="min-w-0 flex-1 truncate py-1 text-left font-medium"
                      >
                        {s.kind}
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${s.kind} up`}
                        disabled={idx === 0}
                        onClick={() => moveSection(s.id, -1)}
                        className={iconBtn}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${s.kind} down`}
                        disabled={idx === current.sections.length - 1}
                        onClick={() => moveSection(s.id, 1)}
                        className={iconBtn}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Toggle ${s.kind}`}
                        onClick={() =>
                          commit({
                            sections: current.sections.map((x) =>
                              x.id === s.id ? { ...x, visible: !x.visible } : x,
                            ),
                          })
                        }
                        className={iconBtn}
                      >
                        {s.visible ? <Eye className="size-3.5 text-forest" /> : <EyeOff className="size-3.5" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${s.kind}`}
                        onClick={() => {
                          commit({ sections: current.sections.filter((x) => x.id !== s.id) }, `Removed ${s.kind} section`);
                          if (activeSectionId === s.id) setActiveSectionId(current.sections.find((x) => x.id !== s.id)?.id ?? "");
                        }}
                        className={cn(iconBtn, "text-danger hover:bg-danger-soft hover:text-danger")}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {editingSection ? (
                <div className="space-y-2 rounded-lg border bg-secondary/20 p-3">
                  <p className="text-xs font-semibold">Edit {editingSection.kind}</p>
                  <Field id="sec-title" label="Heading">
                    <Input
                      id="sec-title"
                      value={editingSection.title}
                      maxLength={120}
                      onChange={(e) => patchSection(editingSection.id, { title: e.target.value })}
                    />
                  </Field>
                  <Field id="sec-sub" label="Subtitle">
                    <Input
                      id="sec-sub"
                      value={editingSection.subtitle}
                      maxLength={240}
                      onChange={(e) => patchSection(editingSection.id, { subtitle: e.target.value })}
                    />
                  </Field>
                  {["text", "banner", "hero", "faq", "contact"].includes(editingSection.type) ? (
                    <Field id="sec-body" label="Body text">
                      <Textarea
                        id="sec-body"
                        rows={3}
                        value={editingSection.raw.body}
                        maxLength={2000}
                        onChange={(e) =>
                          patchSection(editingSection.id, { raw: { ...editingSection.raw, body: e.target.value } })
                        }
                      />
                    </Field>
                  ) : null}
                  <Field id="sec-cta" label="Button label">
                    <Input
                      id="sec-cta"
                      value={editingSection.ctaLabel}
                      maxLength={40}
                      onChange={(e) => patchSection(editingSection.id, { ctaLabel: e.target.value })}
                    />
                  </Field>
                  <Field id="sec-href" label="Button link">
                    <Input
                      id="sec-href"
                      value={editingSection.raw.ctaHref}
                      placeholder="https://… or /page or #section"
                      aria-invalid={!!editingSection.raw.ctaHref && safeHref(editingSection.raw.ctaHref) === null}
                      onChange={(e) =>
                        patchSection(editingSection.id, { raw: { ...editingSection.raw, ctaHref: e.target.value } })
                      }
                    />
                  </Field>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="products" className="mt-3 space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-medium">Catalog layout</p>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                    <Crown className="size-2.5 text-amber-700" /> List = Premium
                  </span>
                </div>
                <Chips
                  label="Catalog layout"
                  options={["Grid", "List"] as const}
                  value={current.gridLayout}
                  onChange={(v) => commit({ gridLayout: v })}
                />
                {designPlan === "Free" && current.gridLayout === "List" ? (
                  <p className="mt-1 text-[11px] font-medium text-amber-800">Premium – upgrade to publish</p>
                ) : null}
              </div>
              <div>
                <p className="mb-2 text-xs font-medium">Desktop columns</p>
                <div className="grid grid-cols-3 gap-2">
                  {([2, 3, 4] as const).map((cols) => (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => commit({ gridColumns: cols })}
                      className={cn(
                        "rounded-lg border py-1.5 text-xs font-medium transition-colors",
                        current.gridColumns === cols
                          ? "border-forest bg-forest-soft text-forest"
                          : "bg-surface text-muted-foreground hover:bg-secondary hover:text-foreground",
                      )}
                    >
                      {cols} cols
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium">Card style</p>
                <Chips
                  label="Card style"
                  options={["Clean", "Bordered", "Elevated"] as const}
                  value={current.cardStyle}
                  onChange={(v) => commit({ cardStyle: v })}
                />
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-medium">Hover effect</p>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                    <Crown className="size-2.5 text-amber-700" /> Zoom = Premium
                  </span>
                </div>
                <Chips
                  label="Hover effect"
                  options={["Zoom", "Lift", "None"] as const}
                  value={current.hoverEffect}
                  onChange={(v) => commit({ hoverEffect: v })}
                />
                {designPlan === "Free" && current.hoverEffect === "Zoom" ? (
                  <p className="mt-1 text-[11px] font-medium text-amber-800">Premium – upgrade to publish</p>
                ) : null}
              </div>
              <div>
                <p className="mb-2 text-xs font-medium">Image fit</p>
                <Chips
                  label="Image fit"
                  options={["Cover", "Contain"] as const}
                  value={current.imageFit}
                  onChange={(v) => commit({ imageFit: v })}
                />
              </div>
            </TabsContent>

            <TabsContent value="pages" className="mt-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium">Storefront pages</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={current.pages.length >= 10}
                  onClick={() => {
                    const n = current.pages.length + 1;
                    commit(
                      {
                        pages: [
                          ...current.pages,
                          { id: `pg-${Date.now()}`, title: `New page ${n}`, slug: `/new-page-${n}`, body: "", showInFooter: true },
                        ],
                      },
                      "Added custom storefront page",
                    );
                  }}
                >
                  <Plus className="size-3.5" /> Add page
                </Button>
              </div>
              {current.pages.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No pages yet. Add About, shipping or returns pages for your shoppers.
                </p>
              ) : null}
              <div className="space-y-2">
                {current.pages.map((pg) => (
                  <div key={pg.id} className="space-y-1.5 rounded-lg border p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Input
                        aria-label="Page title"
                        value={pg.title}
                        maxLength={80}
                        onChange={(e) =>
                          commit({ pages: current.pages.map((x) => (x.id === pg.id ? { ...x, title: e.target.value } : x)) })
                        }
                        className="h-8 text-xs font-medium"
                      />
                      <button
                        type="button"
                        aria-label={`Remove page ${pg.title}`}
                        onClick={() =>
                          commit(
                            {
                              pages: current.pages.filter((x) => x.id !== pg.id),
                              links: current.links.filter((l) => !(l.type === "Page" && l.placement === "menu" && l.href.replace(/^\/+/, "") === pg.slug.replace(/^\/+/, ""))),
                            },
                            `Removed page ${pg.title}`,
                          )
                        }
                        className={cn(iconBtn, "text-danger hover:bg-danger-soft hover:text-danger")}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <Input
                      aria-label="Page address"
                      value={pg.slug}
                      onChange={(e) =>
                        commit({
                          pages: current.pages.map((x) =>
                            x.id === pg.id
                              ? { ...x, slug: `/${e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")}` }
                              : x,
                          ),
                        })
                      }
                      className="h-8 font-mono text-[11px]"
                    />
                    <Textarea
                      rows={3}
                      aria-label="Page content"
                      value={pg.body}
                      maxLength={10000}
                      onChange={(e) =>
                        commit({
                          pages: current.pages.map((x) =>
                            x.id === pg.id ? { ...x, body: e.target.value } : x,
                          ),
                        })
                      }
                      className="text-xs"
                    />
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="social" className="mt-3 space-y-3">
              <Field id="footer-bio" label="Footer brand bio">
                <Textarea
                  id="footer-bio"
                  rows={2}
                  value={current.footerBio}
                  onChange={(e) => commit({ footerBio: e.target.value })}
                />
              </Field>
              <Field id="soc-ig" label="Instagram URL">
                <Input
                  id="soc-ig"
                  value={current.instagramUrl}
                  onChange={(e) => commit({ instagramUrl: e.target.value })}
                />
              </Field>
              <Field id="soc-wa" label="WhatsApp support number">
                <Input
                  id="soc-wa"
                  value={current.whatsappPhone}
                  onChange={(e) => commit({ whatsappPhone: e.target.value })}
                />
              </Field>
              <Field id="soc-email" label="Support email">
                <Input
                  id="soc-email"
                  value={current.contactEmail}
                  onChange={(e) => commit({ contactEmail: e.target.value })}
                />
              </Field>
              <Field id="footer-copy" label="Copyright line">
                <Input
                  id="footer-copy"
                  value={current.copyrightText}
                  onChange={(e) => commit({ copyrightText: e.target.value })}
                />
              </Field>
            </TabsContent>

            <TabsContent value="history" className="mt-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Published snapshots can be previewed or restored anytime.
                </p>
              </div>
              {!entitlements.isPremium ? (
                <div className="rounded-xl border border-forest/20 bg-forest-soft p-4 text-center">
                  <LockKeyhole className="mx-auto size-5 text-forest" />
                  <p className="mt-2 text-xs font-medium text-foreground">
                    Restoring design history requires a Premium plan
                  </p>
                  <Button asChild size="sm" className="mt-3 bg-forest text-primary-foreground hover:bg-forest/90">
                    <Link to="/billing">Upgrade</Link>
                  </Button>
                </div>
              ) : null}
              {data.versions.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No published versions yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.versions.map((ver) => (
                    <li key={ver.id} className="rounded-lg border p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-medium">{ver.name}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{formatWhen(ver.created_at)}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-xs"
                          disabled={busyVersion === ver.id}
                          onClick={() => commit(themeToDesign(ver.config), `Previewing version ${ver.name}`)}
                        >
                          Preview
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-xs"
                          disabled={busyVersion === ver.id || !entitlements.isPremium}
                          onClick={() => handleRestoreVersion(ver.id, ver.name, false)}
                        >
                          {busyVersion === ver.id ? <Loader2 className="animate-spin" /> : null} Restore
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-xs"
                          disabled={busyVersion === ver.id || !entitlements.isPremium}
                          onClick={() => handleRestoreVersion(ver.id, ver.name, true)}
                        >
                          Restore &amp; publish
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-xs text-danger hover:text-danger"
                          disabled={busyVersion === ver.id}
                          onClick={() => handleDeleteVersion(ver.id, ver.name)}
                        >
                          Delete
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          </Tabs>
        </aside>

        <section ref={previewStageRef} className={`${panel} flex min-w-0 max-w-full flex-col items-center justify-start overflow-hidden bg-secondary/60 p-3 max-lg:order-1 sm:p-6 short:max-lg:order-1 short:max-lg:sticky short:max-lg:top-14 short:max-lg:max-h-[calc(100dvh-8rem)] short:max-lg:overflow-auto short:max-lg:p-2 short:[&>div:first-child]:mb-2`}>
          <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground max-sm:mb-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              {device === "Mobile" ? (
                <Smartphone className="size-3.5 text-forest" />
              ) : device === "Tablet" ? (
                <Tablet className="size-3.5 text-forest" />
              ) : (
                <Laptop className="size-3.5 text-forest" />
              )}
              {device === "Mobile"
                ? "iPhone Preview"
                : device === "Tablet"
                  ? "Tablet Storefront (768px)"
                  : "Laptop Storefront (1280px)"}
            </span>
            <div className="flex min-w-0 items-center gap-2 max-sm:w-full max-sm:justify-between">
              <ZoomControls zoom={zoom} onChange={(z) => setZoom(clampZoom(z))} />
              <span className="truncate rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium">
                {pageView} view
              </span>
            </div>
          </div>

          {(() => {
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

            return (
              <div data-canvas-preview className="sv-canvas-scroll w-full touch-pan-x touch-pan-y overflow-x-auto overflow-y-hidden pb-3">
              <div className="mx-auto flex w-max flex-col items-center">
                <div
                  style={{
                    width: outerW,
                    height: outerH,
                  }}
                >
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
                        "flex flex-1 flex-col overflow-hidden transition-shadow",
                        isMobile ? "rounded-[36px]" : isTablet ? "rounded-2xl" : "rounded-lg",
                        focusedStyleTarget === "background" && "ring-2 ring-inset ring-emerald-500",
                      )}
                      style={
                        {
                          backgroundColor: effective.bgColor,
                          color: effective.textColor,
                          fontFamily: effective.bodyFont,
                          fontSize: isMobile ? `${Math.max(12, effective.textSizePx - 2)}px` : `${effective.textSizePx}px`,
                          "--sv-title-size": `${effective.titleSizePx}px`,
                          "--sv-text-size": `${effective.textSizePx}px`,
                        } as React.CSSProperties
                      }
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
                              {storeHost}
                            </span>
                          </div>
                          <span className="w-14 shrink-0 truncate text-right text-[10px] font-medium uppercase tracking-wide">{pageView}</span>
                        </div>
                      )}

                      <div className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto">
                        {effective.announcementEnabled ? (
                          <div
                            className={cn(
                              "px-3 py-1 text-center font-medium text-white",
                              isMobile ? "text-[9px]" : "text-[11px]",
                            )}
                            style={{ backgroundColor: effective.brandColor }}
                          >
                            {effective.announcementText}
                          </div>
                        ) : null}

                        <div className={cn("flex flex-col", isMobile ? "gap-2.5 p-3" : densityPad)}>
                          <header
                            className={cn(
                              "sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b pb-2.5",
                              debouncedPreview.headerLayout === "Centered"
                                ? "flex-col justify-center text-center"
                                : "justify-between",
                            )}
                            style={{ backgroundColor: effective.bgColor }}
                          >
                            <div className="flex items-center gap-2">
                              {isMobile ? <Menu className="size-4 opacity-75" /> : null}
                              <span
                                className="font-semibold tracking-tight"
                                style={{
                                  fontFamily: effective.headingFont,
                                  fontSize: isMobile
                                    ? "13px"
                                    : `${Math.max(15, Math.round(effective.logoHeight * 0.65))}px`,
                                }}
                              >
                                {logoUrl && current.base.header.showLogo ? (
                                  <img src={logoUrl} alt={storeName} style={{ height: `${effective.logoHeight}px` }} className="w-auto max-w-[8rem] object-contain" />
                                ) : null}
                                {current.base.header.showStoreName || !logoUrl ? storeName : null}
                              </span>
                            </div>
                            <nav className="flex flex-wrap items-center gap-2.5 text-xs">
                              {!isMobile && effective.headerLayout !== "Minimal"
                                ? menuLinks.map((l) => (
                                    <span key={l.id} className="opacity-80">
                                      {l.label}
                                    </span>
                                  ))
                                : null}
                              {isMobile ? (
                                <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium">
                                  <ShoppingBag className="size-3" />
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium">
                                  <ShoppingCart className="size-3.5" /> Cart
                                </span>
                              )}
                            </nav>
                          </header>

                          {isMobile && pageView === "Home" ? (
                            <div className="flex items-center gap-1.5 rounded-lg border bg-white/75 px-2.5 py-1.5 text-[10px] opacity-75">
                              <Search className="size-3" />
                              <span>Search products…</span>
                            </div>
                          ) : null}

                          {pageView === "Home" ? (
                            <>
                              <div
                                className={cn(
                                  isMobile ? "p-3.5" : "p-6",
                                  shadowClass,
                                  focusedStyleTarget === "hero" && "ring-2 ring-emerald-400 ring-offset-2",
                                )}
                                style={{
                                  backgroundColor: effective.brandColor,
                                  color: readableHeroHeadingColor(effective.brandColor, effective.textColor),
                                  borderRadius: `${effective.radius}px`,
                                }}
                              >
                                <p className="text-[9px] uppercase tracking-widest opacity-80">
                                  {section} preview
                                </p>
                                <span
                                  className="mt-1 inline-block rounded-full px-2 py-0.5 text-[9px] font-medium"
                                  style={{
                                    backgroundColor: effective.accentColor,
                                    color: readableOn(effective.accentColor),
                                  }}
                                >
                                  {storeName}
                                </span>
                                <h3
                                  className={cn(
                                    "mt-1 font-semibold leading-tight",
                                    focusedStyleTarget === "text" && "rounded px-1 ring-2 ring-emerald-400",
                                  )}
                                  style={{
                                    fontFamily: effective.headingFont,
                                    color: readableHeroHeadingColor(effective.brandColor, effective.textColor),
                                    fontSize: isMobile
                                      ? `${Math.max(16, Math.round(effective.titleSizePx * 0.68))}px`
                                      : `${effective.titleSizePx}px`,
                                  }}
                                >
                                  {heroSection?.title || storeName}
                                </h3>
                                {heroSection?.subtitle ? (
                                  <p
                                    className="mt-1 max-w-md opacity-90"
                                    style={{
                                      fontSize: isMobile
                                        ? `${Math.max(11, effective.textSizePx - 3)}px`
                                        : `${Math.max(12, effective.textSizePx - 1)}px`,
                                    }}
                                  >
                                    {heroSection.subtitle}
                                  </p>
                                ) : null}
                                <button
                                  type="button"
                                  className={cn(
                                    "mt-3 font-medium",
                                    isMobile ? "px-3 py-1.5 text-[10px]" : "px-4 py-2 text-xs",
                                    focusedStyleTarget === "accent" && "ring-2 ring-emerald-400 ring-offset-2",
                                  )}
                                  style={{
                                    backgroundColor: effective.buttonColor,
                                    color: readableOn(effective.buttonColor),
                                    border: "1px solid rgba(255,255,255,0.4)",
                                    borderRadius: `${Math.max(4, effective.radius - 4)}px`,
                                  }}
                                >
                                  {heroSection?.ctaLabel || "Shop now"}
                                </button>
                              </div>

                              {isMobile ? (
                                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                                  {["All", ...previewCategories].map((c, idx) => (
                                    <span
                                      key={c}
                                      className={cn(
                                        "shrink-0 rounded-full border px-2.5 py-0.5 text-[9.5px] font-medium",
                                        idx === 0 ? "text-white" : "bg-white/70 opacity-80",
                                      )}
                                      style={idx === 0 ? { backgroundColor: effective.brandColor } : undefined}
                                    >
                                      {c}
                                    </span>
                                  ))}
                                </div>
                              ) : null}

                              <div
                                className={cn(
                                  "grid gap-2.5",
                                  isMobile || effective.gridLayout === "List"
                                    ? "grid-cols-2"
                                    : effective.gridColumns === 2
                                      ? "grid-cols-2"
                                      : effective.gridColumns === 3
                                        ? "grid-cols-3"
                                        : "grid-cols-4",
                                )}
                              >
                                {(previewProducts.length ? previewProducts : [{ id: "p0", name: "Add products to preview them here", price: 0, description: "", image: null }]).map((p) => (
                                  <div
                                    key={p.id}
                                    className={cn(
                                      "min-w-0",
                                      isMobile ? "p-2" : "p-2.5",
                                      effective.cardStyle !== "Clean" && "border",
                                      effective.cardStyle === "Elevated" && shadowClass,
                                    )}
                                    style={{
                                      backgroundColor: effective.surfaceColor,
                                      borderRadius: `${effective.radius}px`,
                                    }}
                                  >
                                    <div
                                      className="aspect-square w-full overflow-hidden"
                                      style={{
                                        backgroundColor: effective.imageBgColor,
                                        borderRadius: `${Math.max(4, effective.radius - 4)}px`,
                                      }}
                                    >
                                      {p.image ? (
                                        <img
                                          src={p.image}
                                          alt=""
                                          className={cn("size-full", effective.imageFit === "Contain" ? "object-contain" : "object-cover")}
                                        />
                                      ) : null}
                                    </div>
                                    <p
                                      className={cn("mt-1.5 truncate font-medium", isMobile ? "text-[10.5px]" : "text-xs")}
                                      style={{ fontFamily: effective.headingFont }}
                                    >
                                      {p.name}
                                    </p>
                                    <p
                                      className={cn(isMobile ? "text-[10px]" : "text-xs")}
                                      style={{ color: effective.mutedTextColor }}
                                    >
                                      {p.price > 0 ? inr(p.price) : ""}
                                    </p>
                                    <button
                                      type="button"
                                      className={cn(
                                        "mt-1.5 w-full whitespace-nowrap py-1 font-medium text-white",
                                        isMobile ? "text-[10px]" : "py-1.5 text-[11px]",
                                      )}
                                      style={{
                                        backgroundColor: effective.buttonColor,
                                        borderRadius: `${Math.max(4, effective.radius - 4)}px`,
                                      }}
                                    >
                                      Add to cart
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : pageView === "Product" ? (
                <div className="grid gap-5 py-4 sm:grid-cols-2">
                  <div
                    className="aspect-square overflow-hidden"
                    style={{
                      backgroundColor: effective.imageBgColor,
                      borderRadius: `${effective.radius}px`,
                    }}
                  >
                    {sample.image ? (
                      <img src={sample.image} alt="" className={cn("size-full", effective.imageFit === "Contain" ? "object-contain" : "object-cover")} />
                    ) : null}
                  </div>
                  <div className="space-y-3">
                    <h3 className="text-xl font-semibold" style={{ fontFamily: effective.headingFont }}>
                      {sample.name}
                    </h3>
                    <p className="text-lg font-medium">{inr(sample.price)}</p>
                    {sample.description ? <p className="line-clamp-4 text-xs opacity-80">{sample.description}</p> : null}
                    <button
                      type="button"
                      className="w-full py-2.5 text-xs font-medium text-white"
                      style={{
                        backgroundColor: effective.buttonColor,
                        borderRadius: `${effective.radius}px`,
                      }}
                    >
                      Add to cart
                    </button>
                  </div>
                </div>
              ) : pageView === "Collection" ? (
                <div className="space-y-3 py-3">
                  <h3 className="text-lg font-semibold" style={{ fontFamily: effective.headingFont }}>
                    All products
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {previewProducts.map((p) => (
                      <div key={p.id} className="border p-2.5" style={{ borderRadius: `${effective.radius}px` }}>
                        <div className="aspect-square overflow-hidden" style={{ backgroundColor: effective.imageBgColor }}>
                          {p.image ? <img src={p.image} alt="" className="size-full object-cover" /> : null}
                        </div>
                        <p className="mt-2 text-xs font-medium">{p.name}</p>
                        <p className="text-xs opacity-75">{inr(p.price)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : pageView === "Cart" ? (
                <div className="space-y-3 py-4">
                  <h3 className="text-lg font-semibold" style={{ fontFamily: effective.headingFont }}>
                    Your cart
                  </h3>
                  <div className="flex items-center justify-between border-b pb-3 text-xs">
                    <span>{sample.name} × 1</span>
                    <span>{inr(sample.price)}</span>
                  </div>
                  <button
                    type="button"
                    className="w-full py-2.5 text-xs font-medium text-white"
                    style={{
                      backgroundColor: effective.buttonColor,
                      borderRadius: `${effective.radius}px`,
                    }}
                  >
                    Proceed to checkout
                  </button>
                </div>
              ) : (
                <div className="space-y-3 py-4">
                  <h3 className="text-lg font-semibold" style={{ fontFamily: effective.headingFont }}>
                    Checkout
                  </h3>
                  <div className="rounded-lg border p-3 text-xs">
                    Shoppers enter their delivery details and choose how to pay here.
                  </div>
                  <button
                    type="button"
                    className="w-full py-2.5 text-xs font-medium text-white"
                    style={{
                      backgroundColor: effective.buttonColor,
                      borderRadius: `${effective.radius}px`,
                    }}
                  >
                    Place order · {inr(sample.price)}
                  </button>
                </div>
              )}

              <footer className="mt-2 space-y-2 border-t pt-3 text-xs opacity-80">
                <p className="text-[11px]">{effective.footerBio}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{effective.copyrightText}</span>
                  <div className="flex flex-wrap gap-3">
                    {footerLinks.map((l) => (
                      <span key={l.id}>{l.label}</span>
                    ))}
                  </div>
                </div>
              </footer>
                        </div>
                      </div>
                      {isMobile ? (
                        <div className="flex shrink-0 justify-center py-1.5">
                          <span className="h-1 w-20 rounded-full bg-zinc-400/60" />
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
                {device === "Desktop" ? (
                  <div
                    style={{ width: Math.round(outerW * 0.94) }}
                    className="h-3 rounded-b-2xl bg-gradient-to-b from-zinc-300 to-zinc-400 shadow-sm"
                  />
                ) : null}
              </div>
              </div>
            );
          })()}
        </section>
      </div>
      )}

      <Sheet open={changelogOpen} onOpenChange={setChangelogOpen}>
        <SheetContent className="sv-editor overflow-y-auto overscroll-contain">
          <SheetHeader>
            <SheetTitle>Design Change Log</SheetTitle>
            <SheetDescription>Timeline of theme edits and publishes.</SheetDescription>
          </SheetHeader>
          <ul className="mt-6 space-y-4">
            {changeLog.map((c, i) => (
              <li key={i} className="border-l-2 border-forest/40 pl-3 text-sm">
                <p className="font-medium">{c.text}</p>
                <p className="text-xs text-muted-foreground">{c.time}</p>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="sv-editor max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain sm:w-full sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Publish this design?</DialogTitle>
            <DialogDescription>
              Save a named snapshot to History and push updates live to {storeHost}.
            </DialogDescription>
          </DialogHeader>
          <Field id="pub-version" label="Version name">
            <Input
              id="pub-version"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder="e.g. Onam festive launch"
              maxLength={80}
            />
          </Field>
          {publishError ? (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
              {publishError}{" "}
              {lockedFeatures.length > 0 ? (
                <Link to="/billing" className="underline">
                  Upgrade
                </Link>
              ) : null}
            </p>
          ) : null}
          <DialogFooter className="max-sm:gap-2 max-sm:[&_button]:h-11">
            <Button type="button" variant="outline" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-forest text-primary-foreground hover:bg-forest/90"
              disabled={publishing}
              onClick={handlePublish}
            >
              {publishing ? <Loader2 className="animate-spin" /> : null}
              Publish live
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
