import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Globe,
  GripVertical,
  History,
  ImagePlus,
  LayoutTemplate,
  Lock,
  LockKeyhole,
  Menu,
  Mic,
  Laptop,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
  Wifi,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Chips, demo, Field, PageHeader, panel, StatusBadge, ToggleRow } from "@/components/dash";
import storvaAiRobot from "@/assets/storva-ai-robot.png";
import { PhotoTemplatesWorkspace } from "@/components/photo-templates-workspace";
import { useDemoActions } from "@/components/demo-tools";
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
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

type PageView = "Home" | "Product" | "Collection" | "Cart" | "Checkout";
type SectionKey = "Hero" | "Featured products" | "Banner" | "Testimonials" | "Footer";
type DeviceView = "Desktop" | "Tablet" | "Mobile";
type Density = "Compact" | "Balanced" | "Airy";
type LinkType = "Page" | "Collection" | "External";
type TypographyScale = "Compact" | "Balanced" | "Editorial";
type ShadowDepth = "None" | "Subtle" | "Elevated";
type AnimationPreset = "None" | "Fade" | "Slide";
type HeaderLayout = "Left" | "Centered" | "Minimal";
type GridCardStyle = "Clean" | "Bordered" | "Elevated";
type HoverEffect = "Zoom" | "Lift" | "None";
type ImageFit = "Cover" | "Contain";

type NavLinkItem = {
  id: string;
  placement: "menu" | "footer";
  label: string;
  type: LinkType;
  href: string;
};

type StorefrontSection = {
  id: string;
  kind: "Hero Banner" | "Featured Collection" | "Trust Badges" | "Newsletter" | "Testimonials";
  title: string;
  subtitle: string;
  ctaLabel: string;
  visible: boolean;
};

type CustomPage = {
  id: string;
  title: string;
  slug: string;
  body: string;
};

type PublishedVersion = {
  id: string;
  name: string;
  date: string;
  snapshot: DesignState;
};

type DesignState = {
  presetName: string;
  brandColor: string;
  secondaryColor: string;
  accentColor: string;
  bgColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  buttonColor: string;
  imageBgColor: string;
  headingFont: string;
  bodyFont: string;
  radius: number;
  density: Density;
  typographyScale: TypographyScale;
  shadowDepth: ShadowDepth;
  animationPreset: AnimationPreset;
  animations: boolean;
  subdomain: string;
  links: NavLinkItem[];
  headerLayout: HeaderLayout;
  logoHeight: number;
  stickyHeader: boolean;
  announcementEnabled: boolean;
  announcementText: string;
  announcementBg: string;
  sections: StorefrontSection[];
  gridLayout: "Grid" | "List";
  gridColumns: 2 | 3 | 4;
  cardStyle: GridCardStyle;
  hoverEffect: HoverEffect;
  imageFit: ImageFit;
  showGstBadge: boolean;
  showQuickAdd: boolean;
  pages: CustomPage[];
  footerBio: string;
  instagramUrl: string;
  whatsappPhone: string;
  contactEmail: string;
  copyrightText: string;
};

const defaultSections: StorefrontSection[] = [
  {
    id: "sec-hero",
    kind: "Hero Banner",
    title: "Slow goods for quiet homes.",
    subtitle: "Handwoven cotton dohars, brassware and home scent made in small batches.",
    ctaLabel: "Shop collection",
    visible: true,
  },
  {
    id: "sec-featured",
    kind: "Featured Collection",
    title: "New arrivals",
    subtitle: "Curated crafts shipped across India with GST invoice.",
    ctaLabel: "View all",
    visible: true,
  },
  {
    id: "sec-trust",
    kind: "Trust Badges",
    title: "Free shipping above ₹999 · UPI & COD · 7-day returns",
    subtitle: "",
    ctaLabel: "",
    visible: true,
  },
  {
    id: "sec-testimonials",
    kind: "Testimonials",
    title: "Loved by 1,200+ homes across India",
    subtitle: "“The handloom dohar feels heirloom quality.” — Ananya, Bengaluru",
    ctaLabel: "",
    visible: false,
  },
  {
    id: "sec-newsletter",
    kind: "Newsletter",
    title: "Join the Field & Hearth journal",
    subtitle: "Early access to limited seasonal batches.",
    ctaLabel: "Subscribe",
    visible: false,
  },
];

const defaultPages: CustomPage[] = [
  { id: "pg-about", title: "About Us", slug: "/about", body: "Crafted in Bengaluru & Jaipur." },
  { id: "pg-ship", title: "Shipping Policy", slug: "/shipping", body: "Dispatched within 48 hours." },
  { id: "pg-faq", title: "FAQ", slug: "/faq", body: "Care instructions and GST billing info." },
];

const defaultDesign: DesignState = {
  presetName: "Forest Calm",
  brandColor: "#1f513b",
  secondaryColor: "#ebf2ed",
  accentColor: "#b45309",
  bgColor: "#fafaf8",
  surfaceColor: "#ffffff",
  textColor: "#1c2420",
  mutedTextColor: "#5c6b63",
  buttonColor: "#1f513b",
  imageBgColor: "#ebf2ed",
  headingFont: "Inter, system-ui, sans-serif",
  bodyFont: "Inter, system-ui, sans-serif",
  radius: 12,
  density: "Balanced",
  typographyScale: "Balanced",
  shadowDepth: "Subtle",
  animationPreset: "Fade",
  animations: true,
  subdomain: "fieldandhearth",
  links: [
    { id: "l1", placement: "menu", label: "Shop", type: "Collection", href: "/collections/all" },
    { id: "l2", placement: "menu", label: "About", type: "Page", href: "/about" },
    { id: "l3", placement: "footer", label: "Shipping Policy", type: "Page", href: "/shipping" },
    { id: "l4", placement: "footer", label: "Instagram", type: "External", href: "https://instagram.com" },
  ],
  headerLayout: "Left",
  logoHeight: 28,
  stickyHeader: true,
  announcementEnabled: true,
  announcementText: "Free shipping on orders above ₹999 · COD available across India",
  announcementBg: "#1f513b",
  sections: defaultSections,
  gridLayout: "Grid",
  gridColumns: 4,
  cardStyle: "Bordered",
  hoverEffect: "Lift",
  imageFit: "Cover",
  showGstBadge: true,
  showQuickAdd: true,
  pages: defaultPages,
  footerBio: "Thoughtfully made homeware, textiles and botanical scents from India.",
  instagramUrl: "https://instagram.com/fieldandhearth",
  whatsappPhone: "+91 98450 12345",
  contactEmail: "hello@fieldandhearth.in",
  copyrightText: "© Field & Hearth",
};

const PALETTES = [
  { name: "Kerala Forest", brand: "#1f513b", bg: "#fafaf8", text: "#1c2420", btn: "#1f513b", imgBg: "#ebf2ed" },
  { name: "Terracotta Clay", brand: "#9c4a2d", bg: "#fdfaf6", text: "#2c1e18", btn: "#9c4a2d", imgBg: "#f5e9e2" },
  { name: "Royal Indigo", brand: "#2f3c7e", bg: "#f8f9fc", text: "#171c33", btn: "#2f3c7e", imgBg: "#eaedf8" },
  { name: "Kasavu Gold", brand: "#854d0e", bg: "#fefce8", text: "#2b1d0e", btn: "#854d0e", imgBg: "#fef3c7" },
  { name: "Charcoal Studio", brand: "#18181b", bg: "#ffffff", text: "#09090b", btn: "#18181b", imgBg: "#f4f4f5" },
] as const;

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0.5;
  const rgb = [0, 2, 4].map((i) => {
    const v = parseInt(clean.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (rgb[0] ?? 0) + 0.7152 * (rgb[1] ?? 0) + 0.0722 * (rgb[2] ?? 0);
}

function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const presets: {
  name: string;
  tier: "Free" | "Upgrade";
  brand: string;
  bg: string;
  text: string;
  btn: string;
  imgBg: string;
  headingFont: string;
}[] = [
  { name: "Forest Calm", tier: "Free", brand: "#1f513b", bg: "#fafaf8", text: "#1c2420", btn: "#1f513b", imgBg: "#ebf2ed", headingFont: "Inter, system-ui, sans-serif" },
  { name: "Warm Terracotta", tier: "Free", brand: "#9c4a2d", bg: "#fdfaf6", text: "#2c1e18", btn: "#9c4a2d", imgBg: "#f5e9e2", headingFont: "Georgia, serif" },
  { name: "Midnight Indigo", tier: "Free", brand: "#2f3c7e", bg: "#f8f9fc", text: "#171c33", btn: "#2f3c7e", imgBg: "#eaedf8", headingFont: "Inter, system-ui, sans-serif" },
  { name: "Stone & Linen", tier: "Free", brand: "#57534e", bg: "#f9f8f6", text: "#292524", btn: "#292524", imgBg: "#ece9e2", headingFont: "Georgia, serif" },
  { name: "Saffron Festive", tier: "Upgrade", brand: "#b45309", bg: "#fffdf7", text: "#2b1d0e", btn: "#b45309", imgBg: "#fef3c7", headingFont: "Georgia, serif" },
  { name: "Monochrome Studio", tier: "Upgrade", brand: "#18181b", bg: "#ffffff", text: "#09090b", btn: "#18181b", imgBg: "#f4f4f5", headingFont: "Inter, system-ui, sans-serif" },
  { name: "Sage Minimal", tier: "Upgrade", brand: "#3f6212", bg: "#f7fee7", text: "#1a2e05", btn: "#3f6212", imgBg: "#ecfccb", headingFont: "Inter, system-ui, sans-serif" },
  { name: "Rose Clay", tier: "Upgrade", brand: "#9f1239", bg: "#fff5f7", text: "#31101b", btn: "#9f1239", imgBg: "#ffe4e6", headingFont: "Georgia, serif" },
];

const fontChoices = [
  { label: "Inter (Clean Sans)", value: "Inter, system-ui, sans-serif" },
  { label: "DM Sans (Modern Geometric)", value: "'DM Sans', sans-serif" },
  { label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', sans-serif" },
  { label: "Manrope (Warm Neutral)", value: "'Manrope', sans-serif" },
  { label: "Work Sans (Studio)", value: "'Work Sans', sans-serif" },
  { label: "Outfit (Rounded Sans)", value: "'Outfit', sans-serif" },
  { label: "Space Grotesk (Editorial Tech)", value: "'Space Grotesk', sans-serif" },
  { label: "Syne (Expressive Display)", value: "'Syne', sans-serif" },
  { label: "Georgia (Editorial Serif)", value: "Georgia, serif" },
  { label: "Playfair Display (Luxe Serif)", value: "'Playfair Display', Georgia, serif" },
  { label: "Cormorant Garamond (High Contrast)", value: "'Cormorant Garamond', Georgia, serif" },
  { label: "Fraunces (Soft Serif)", value: "'Fraunces', Georgia, serif" },
  { label: "Lora (Bookish Serif)", value: "'Lora', Georgia, serif" },
  { label: "Merriweather (Readable)", value: "'Merriweather', Georgia, serif" },
  { label: "Baskervville (Classic)", value: "'Baskervville', Georgia, serif" },
  { label: "Noto Sans Malayalam (മലയാളം)", value: "'Noto Sans Malayalam', sans-serif" },
  { label: "Noto Serif Malayalam (മലയാളം Serif)", value: "'Noto Serif Malayalam', serif" },
  { label: "Noto Sans Devanagari (हिन्दी)", value: "'Noto Sans Devanagari', sans-serif" },
  { label: "Trebuchet (Friendly)", value: "'Trebuchet MS', sans-serif" },
  { label: "Courier (Mono Craft)", value: "ui-monospace, monospace" },
];

const templates = [
  { id: "t1", name: "Hearth & Home", category: "Home & Living", tier: "Free" as const, price: "Free" as const, brand: "#1f513b", bg: "#fafaf8" },
  { id: "t2", name: "Kala Pottery", category: "Crafts", tier: "Free" as const, price: "Free" as const, brand: "#9c4a2d", bg: "#fdfaf6" },
  { id: "t3", name: "Studio Apparel", category: "Fashion", tier: "Free" as const, price: "Free" as const, brand: "#18181b", bg: "#ffffff" },
  { id: "t4", name: "Botanica Oils", category: "Beauty", tier: "Free" as const, price: "Free" as const, brand: "#3f6212", bg: "#f9fbf5" },
  { id: "t5", name: "Jaipur Loom", category: "Home & Living", tier: "₹249+" as const, price: "₹249" as const, brand: "#b45309", bg: "#fffdf7" },
  { id: "t6", name: "Boho Bazaar", category: "Crafts", tier: "₹249+" as const, price: "₹249" as const, brand: "#7c2d12", bg: "#fff7ed" },
  { id: "t7", name: "Minimal Edit", category: "Fashion", tier: "₹249+" as const, price: "₹249" as const, brand: "#27272a", bg: "#fafafa" },
  { id: "t8", name: "Pure Skincare", category: "Beauty", tier: "₹249+" as const, price: "₹249" as const, brand: "#0f766e", bg: "#f0fdfa" },
  { id: "t9", name: "Atelier Pro", category: "Home & Living", tier: "Signature" as const, price: "₹899" as const, brand: "#2f3c7e", bg: "#f8f9fc" },
  { id: "t10", name: "Heritage Brass", category: "Crafts", tier: "Signature" as const, price: "₹899" as const, brand: "#854d0e", bg: "#fefce8" },
  { id: "t11", name: "Runway Mono", category: "Fashion", tier: "Signature" as const, price: "₹899" as const, brand: "#09090b", bg: "#ffffff" },
  { id: "t12", name: "Ayurveda Luxe", category: "Beauty", tier: "Signature" as const, price: "₹899" as const, brand: "#14532d", bg: "#f0fdf4" },
];

const templateCategories = ["All", "Home & Living", "Crafts", "Fashion", "Beauty"] as const;
const templateTiers = ["All", "Free", "₹249+", "Signature"] as const;

const previewProducts = [
  { name: "Block-print Dohar", price: 2499 },
  { name: "Brass Diya Set", price: 899 },
  { name: "Mango Wood Tray", price: 1299 },
  { name: "Sandalwood Candle", price: 549 },
];

export const Route = createFileRoute("/_dashboard/design")({
  head: () =>
    pageHead("Design & customize your store", "Preview and customize colours, fonts, layout, menus and templates."),
  component: DesignPage,
});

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
    <div className="flex items-center justify-between gap-2 rounded-lg border p-2.5">
      <div className="flex items-center gap-2.5">
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <label htmlFor={id} className="text-xs font-medium">
          {label}
        </label>
      </div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`${label} hex`}
        className="h-7 w-24 font-mono text-xs"
      />
    </div>
  );
}

function DesignPage() {
  const { openUpgrade } = useDemoActions();
  const [savedState, setSavedState] = useState<DesignState>(defaultDesign);
  const [history, setHistory] = useState<DesignState[]>([defaultDesign]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const current = history[historyIdx] ?? defaultDesign;

  const [published, setPublished] = useState(false);
  const [pageView, setPageView] = useState<PageView>("Home");
  const [section, setSection] = useState<SectionKey>("Hero");
  const [device, setDevice] = useState<DeviceView>("Desktop");

  const [changelogOpen, setChangelogOpen] = useState(false);
  const [changeLog, setChangeLog] = useState([
    { time: "Just now", text: "Initialized Forest Calm theme" },
    { time: "Yesterday", text: "Published festive collection hero" },
  ]);

  const [galleryOpen, setGalleryOpen] = useState(false);
  const [tplCat, setTplCat] = useState<(typeof templateCategories)[number]>("All");
  const [tplTier, setTplTier] = useState<(typeof templateTiers)[number]>("All");
  const [previewTplId, setPreviewTplId] = useState("t1");
  const [domainOpen, setDomainOpen] = useState(false);
  const [customDomain, setCustomDomain] = useState("");
  const [publishOpen, setPublishOpen] = useState(false);
  const [versionName, setVersionName] = useState("Holiday refresh v2");
  const [publishedVersions, setPublishedVersions] = useState<PublishedVersion[]>([
    { id: "v1", name: "Winter Forest Launch", date: "10 Dec · 4:15 PM", snapshot: defaultDesign },
  ]);
  const [studioTab, setStudioTab] = useState<
    "look" | "top" | "banner" | "products" | "pages" | "social" | "history"
  >("look");
  const [studioMode, setStudioMode] = useState<"studio" | "photo">("studio");
  const [photoGalleryPulse, setPhotoGalleryPulse] = useState(0);
  const [designPlan, setDesignPlan] = useState<"Free" | "Growth" | "Pro">("Pro");
  const [activeSectionId, setActiveSectionId] = useState<string>("sec-hero");
  const [aiAssetTarget, setAiAssetTarget] = useState<"Style" | "Logo" | "Banner">("Style");
  const [voiceActive, setVoiceActive] = useState(false);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const photoStageRef = useRef<HTMLElement | null>(null);
  const [stageWidth, setStageWidth] = useState(820);

  const [photoHistory, setPhotoHistory] = useState<(PhotoTemplate | null)[]>([null]);
  const [photoHistoryIdx, setPhotoHistoryIdx] = useState(0);
  const [savedPhotoTpl, setSavedPhotoTpl] = useState<PhotoTemplate | null>(null);
  const activePhotoTemplate = photoHistory[photoHistoryIdx] ?? null;

  useEffect(() => {
    if (activePhotoTemplate) {
      ensureGoogleFontsLoaded([
        activePhotoTemplate.style.headingFont,
        activePhotoTemplate.style.bodyFont,
      ]);
    }
  }, [activePhotoTemplate]);

  useEffect(() => {
    const el = studioMode === "photo" ? photoStageRef.current : previewStageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    setStageWidth(el.getBoundingClientRect().width || 820);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setStageWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [studioMode, activePhotoTemplate]);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiUnlocked, setAiUnlocked] = useState(true);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiScreenshot, setAiScreenshot] = useState("");
  const [aiPreviewActive, setAiPreviewActive] = useState(false);

  const commit = (patch: Partial<DesignState>, note?: string) => {
    const next = { ...current, ...patch };
    const nextHistory = [...history.slice(0, historyIdx + 1), next];
    setHistory(nextHistory);
    setHistoryIdx(nextHistory.length - 1);
    setPublished(false);
    if (note) {
      setChangeLog((log) => [{ time: "Just now", text: note }, ...log]);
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

  const commitPhoto = (next: PhotoTemplate | null, note?: string) => {
    const cloned = next ? clonePhotoTemplate(next) : null;
    const nextHist = [...photoHistory.slice(0, photoHistoryIdx + 1), cloned];
    setPhotoHistory(nextHist);
    setPhotoHistoryIdx(nextHist.length - 1);
    setPublished(false);
    if (note) {
      setChangeLog((log) => [{ time: "Just now", text: note }, ...log]);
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

  const effective: DesignState = aiPreviewActive
    ? {
        ...current,
        brandColor: "#2f3c7e",
        buttonColor: "#2f3c7e",
        bgColor: "#f7f8fc",
        imageBgColor: "#e8ecf8",
        headingFont: "Georgia, serif",
      }
    : current;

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

  const editingSection =
    current.sections.find((s) => s.id === activeSectionId) ?? current.sections[0];
  const heroSection = effective.sections.find((s) => s.kind === "Hero Banner");
  const shadowClass =
    effective.shadowDepth === "None"
      ? ""
      : effective.shadowDepth === "Elevated"
        ? "shadow-md"
        : "shadow-xs";
  const selectedGalleryTpl =
    templates.find((t) => t.id === previewTplId) ?? templates[0];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Design & customize your store"
        description="Edit colours, fonts, spacing, menus and storefront templates in real time."
      >
        <div role="group" aria-label="Edit Store mode" className="inline-flex rounded-lg border border-forest/20 bg-secondary p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setStudioMode("studio")}
            className={cn(
              "rounded-md px-3 py-1.5 font-medium transition-colors",
              studioMode === "studio" ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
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
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors",
              studioMode === "photo"
                ? "bg-forest text-primary-foreground shadow-xs"
                : "text-forest hover:bg-forest-soft",
            )}
          >
            <LayoutTemplate className="size-3.5" />
            Photo Templates ({PHOTO_TEMPLATES.length})
          </button>
        </div>
        <div role="group" aria-label="Demo plan switcher" className="inline-flex rounded-lg bg-secondary p-0.5 text-xs">
          {(
            [
              ["Free", "Free"],
              ["Growth", "Growth ₹249"],
              ["Pro", "Pro ₹899"],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setDesignPlan(val)}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium",
                designPlan === val ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground",
              )}
            >
              {lbl}
            </button>
          ))}
        </div>
        <StatusBadge tone={published ? "good" : "warn"}>
          {published ? "Published" : "Draft"}
        </StatusBadge>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setStudioMode("photo");
            setPhotoGalleryPulse((n) => n + 1);
          }}
        >
          <LayoutTemplate className="size-4 text-forest" /> Templates ({PHOTO_TEMPLATES.length})
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setAiOpen((v) => !v)}>
          <img
            src={storvaAiRobot}
            width={512}
            height={512}
            decoding="async"
            alt=""
            aria-hidden="true"
            className="size-4 shrink-0 rounded-full object-contain"
          />{" "}
          AI design
        </Button>
        <Button
          type="button"
          size="sm"
          className="bg-forest text-primary-foreground"
          onClick={() => setPublishOpen(true)}
        >
          <Check className="size-4" /> Publish changes
        </Button>
      </PageHeader>

      <section className={`${panel} flex flex-wrap items-center justify-between gap-2 p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={pageView} onValueChange={(v) => setPageView(v as PageView)}>
            <SelectTrigger aria-label="Page selector" className="h-8 w-36 text-xs">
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
            <SelectTrigger aria-label="Section selector" className="h-8 w-40 text-xs">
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
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Undo" disabled={!activeCanUndo} onClick={activeUndo}>
              <Undo2 className="size-3.5" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Redo" disabled={!activeCanRedo} onClick={activeRedo}>
              <Redo2 className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                if (studioMode === "photo" && activePhotoTemplate) {
                  const base = PHOTO_TEMPLATES.find((x) => x.id === activePhotoTemplate.id);
                  if (base) commitPhoto(base, `Reset ${base.name} to original`);
                } else {
                  commit(defaultDesign, "Reset to default theme");
                }
              }}
            >
              <RotateCcw className="size-3" /> Reset
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                if (studioMode === "photo" && savedPhotoTpl) {
                  commitPhoto(savedPhotoTpl, "Reset photo template to last saved");
                } else {
                  commit(savedState, "Reset to last saved");
                }
              }}
            >
              Reset saved
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={() => { setPublished(false); demo("Reverted to draft"); }}>
              Back to draft
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                if (studioMode === "photo" && savedPhotoTpl) {
                  commitPhoto(savedPhotoTpl, "Restored photo template draft");
                } else {
                  commit(savedState, "Restored to draft");
                }
              }}
            >
              Restore to draft
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => setChangelogOpen(true)}>
            <History className="size-3.5" /> Design Change Log
          </Button>
          <div role="group" aria-label="Device switcher" className="flex items-center gap-1 rounded-lg bg-secondary p-1">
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
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all",
                  device === d ? "bg-surface shadow-xs text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {aiOpen ? (
        <section className="rounded-xl border border-forest/20 bg-forest-soft p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <img
                src={storvaAiRobot}
                width={512}
                height={512}
                decoding="async"
                alt="STORVA AI Assistant"
                className="size-12 shrink-0 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(5,31,32,0.3)]"
              />
              <div>
                <h2 className="text-sm font-semibold text-forest">STORVA AI · Design Studio</h2>
                <span className="text-xs text-muted-foreground">42 AI credits left</span>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              Unlocked preview
              <Switch checked={aiUnlocked} onCheckedChange={setAiUnlocked} />
            </label>
          </div>
          {!aiUnlocked ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
              <div className="flex items-center gap-3 text-sm">
                <img
                  src={storvaAiRobot}
                  width={512}
                  height={512}
                  decoding="async"
                  alt="STORVA AI locked"
                  className="size-9 shrink-0 rounded-full object-contain grayscale-[40%]"
                />
                <span>AI Design matching is locked on the Free plan.</span>
              </div>
              <Button asChild size="sm" className="bg-forest text-primary-foreground">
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
              />
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={aiAssetTarget}
                  onValueChange={(v) => setAiAssetTarget(v as "Style" | "Logo" | "Banner")}
                >
                  <SelectTrigger aria-label="AI asset target" className="h-8 w-36 bg-surface text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Style">Storefront style</SelectItem>
                    <SelectItem value="Logo">Logo asset</SelectItem>
                    <SelectItem value="Banner">Hero banner</SelectItem>
                  </SelectContent>
                </Select>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border bg-surface px-3 py-1.5 text-xs">
                  <ImagePlus className="size-3.5" />
                  Upload screenshot to match
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0]?.name ?? "";
                      setAiScreenshot(f);
                      if (f) setAiPreviewActive(true);
                    }}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant={voiceActive ? "default" : "outline"}
                  onClick={() => {
                    setVoiceActive((v) => !v);
                    if (!voiceActive) {
                      setAiPrompt("Earthy Kerala handloom boutique with terracotta accents");
                      demo("Voice dictated into prompt (demo)");
                    }
                  }}
                >
                  <Mic className="size-3.5" /> {voiceActive ? "Listening…" : "Voice"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-forest text-primary-foreground"
                  onClick={() => {
                    setAiPreviewActive(true);
                    demo(`AI ${aiAssetTarget.toLowerCase()} preview generated (demo)`);
                  }}
                >
                  Generate preview
                </Button>
                {aiPreviewActive ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAiPreviewActive(false)}
                    >
                      Exit AI preview
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        commit(effective, "Applied AI generated palette & serif typography");
                        setAiPreviewActive(false);
                        demo("AI design applied (demo)");
                      }}
                    >
                      Apply
                    </Button>
                  </>
                ) : null}
                {aiScreenshot ? (
                  <span className="text-xs text-muted-foreground">Matched: {aiScreenshot}</span>
                ) : null}
              </div>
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

      {studioMode === "photo" ? (
        <PhotoTemplatesWorkspace
          plan={designPlan}
          device={device}
          stageRef={photoStageRef}
          stageWidth={stageWidth}
          activeTemplate={activePhotoTemplate}
          subdomain={current.subdomain}
          hasCustomContent={historyIdx > 0 || activePhotoTemplate !== null}
          openGalleryTrigger={photoGalleryPulse}
          onSelectTemplate={(tpl, reason) => commitPhoto(tpl, reason)}
          onUpdateTemplate={(next, reason) => commitPhoto(next, reason)}
          onUpgrade={(feature) => openUpgrade(feature)}
        />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <aside className={`${panel} h-fit p-4`}>
          <Tabs
            value={studioTab}
            onValueChange={(v) =>
              setStudioTab(
                v as "look" | "top" | "banner" | "products" | "pages" | "social" | "history",
              )
            }
          >
            <div className="overflow-x-auto pb-2">
              <TabsList className="w-max">
                <TabsTrigger value="look" className="text-xs">Look</TabsTrigger>
                <TabsTrigger value="top" className="text-xs">Logo &amp; Top</TabsTrigger>
                <TabsTrigger value="banner" className="text-xs">Banner</TabsTrigger>
                <TabsTrigger value="products" className="text-xs">Products</TabsTrigger>
                <TabsTrigger value="pages" className="text-xs">Pages</TabsTrigger>
                <TabsTrigger value="social" className="text-xs">Info &amp; Social</TabsTrigger>
                <TabsTrigger value="history" className="text-xs">History</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="look" className="mt-1 space-y-2">
              <div className="rounded-xl border border-forest/20 bg-forest-soft p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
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
                    className="h-7 bg-forest text-[11px] text-primary-foreground"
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
                  {PALETTES.map((pal) => (
                    <button
                      key={pal.name}
                      type="button"
                      onClick={() =>
                        commit(
                          {
                            presetName: pal.name,
                            brandColor: pal.brand,
                            bgColor: pal.bg,
                            textColor: pal.text,
                            buttonColor: pal.btn,
                            imageBgColor: pal.imgBg,
                          },
                          `Applied palette ${pal.name}`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border bg-surface px-2 py-0.5 text-[11px] hover:bg-secondary"
                    >
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: pal.brand }}
                      />
                      {pal.name}
                    </button>
                  ))}
                </div>
              </div>
              <Accordion type="multiple" defaultValue={["presets", "colours"]}>
            <AccordionItem value="presets">
              <AccordionTrigger>1. Theme presets</AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 gap-2">
                  {presets.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        if (p.tier === "Upgrade") {
                          openUpgrade(`${p.name} theme preset`);
                          return;
                        }
                        commit(
                          {
                            presetName: p.name,
                            brandColor: p.brand,
                            bgColor: p.bg,
                            textColor: p.text,
                            buttonColor: p.btn,
                            imageBgColor: p.imgBg,
                            headingFont: p.headingFont,
                          },
                          `Applied preset ${p.name}`,
                        );
                      }}
                      className={cn(
                        "rounded-lg border p-2.5 text-left transition-colors hover:bg-secondary/60",
                        current.presetName === p.name && "border-forest bg-forest-soft/50",
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="size-4 rounded-full border"
                          style={{ backgroundColor: p.brand }}
                        />
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px]">
                          {p.tier === "Upgrade" ? <LockKeyhole className="size-2.5" /> : null}
                          {p.tier}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-xs font-medium">{p.name}</p>
                    </button>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="colours">
              <AccordionTrigger>2. Colour boxes</AccordionTrigger>
              <AccordionContent className="space-y-2">
                <ColorBox
                  id="col-primary"
                  label="Primary"
                  value={current.brandColor}
                  onChange={(v) => commit({ brandColor: v })}
                />
                <ColorBox
                  id="col-secondary"
                  label="Secondary"
                  value={current.secondaryColor}
                  onChange={(v) => commit({ secondaryColor: v })}
                />
                <ColorBox
                  id="col-accent"
                  label="Accent"
                  value={current.accentColor}
                  onChange={(v) => commit({ accentColor: v })}
                />
                <ColorBox
                  id="col-bg"
                  label="Background"
                  value={current.bgColor}
                  onChange={(v) => commit({ bgColor: v })}
                />
                <ColorBox
                  id="col-surface"
                  label="Card / Surface"
                  value={current.surfaceColor}
                  onChange={(v) => commit({ surfaceColor: v })}
                />
                <ColorBox
                  id="col-text"
                  label="Main text"
                  value={current.textColor}
                  onChange={(v) => commit({ textColor: v })}
                />
                <ColorBox
                  id="col-muted-text"
                  label="Muted text"
                  value={current.mutedTextColor}
                  onChange={(v) => commit({ mutedTextColor: v })}
                />
                <ColorBox
                  id="col-btn"
                  label="Add-to-cart button colour"
                  value={current.buttonColor}
                  onChange={(v) => commit({ buttonColor: v })}
                />
                <ColorBox
                  id="col-imgbg"
                  label="Product image background"
                  value={current.imageBgColor}
                  onChange={(v) => commit({ imageBgColor: v })}
                />
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="fonts">
              <AccordionTrigger>3. Font boxes</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <div className="space-y-1.5 rounded-lg border p-3">
                  <p className="text-xs font-medium">Heading font</p>
                  <p className="text-base font-semibold" style={{ fontFamily: current.headingFont }}>
                    Slow goods for quiet homes.
                  </p>
                  <Select
                    value={current.headingFont}
                    onValueChange={(v) => commit({ headingFont: v }, "Updated heading font")}
                  >
                    <SelectTrigger aria-label="Heading font" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {fontChoices.map((f) => (
                        <SelectItem key={f.label} value={f.value}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 rounded-lg border p-3">
                  <p className="text-xs font-medium">Body font</p>
                  <p className="text-xs text-muted-foreground" style={{ fontFamily: current.bodyFont }}>
                    Handwoven cotton dohars, brassware and home scent made in small batches.
                  </p>
                  <Select
                    value={current.bodyFont}
                    onValueChange={(v) => commit({ bodyFont: v }, "Updated body font")}
                  >
                    <SelectTrigger aria-label="Body font" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {fontChoices.map((f) => (
                        <SelectItem key={f.label} value={f.value}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="shape">
              <AccordionTrigger>4. Shape, spacing &amp; motion</AccordionTrigger>
              <AccordionContent className="space-y-4">
                <div>
                  <div className="mb-2 flex justify-between text-xs">
                    <span>Corner radius</span>
                    <span>{current.radius}px</span>
                  </div>
                  <Slider
                    aria-label="Corner radius"
                    min={0}
                    max={24}
                    step={2}
                    value={[current.radius]}
                    onValueChange={([v]) => commit({ radius: v ?? 12 })}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs">Spacing density</p>
                  <Chips
                    label="Spacing density"
                    options={["Compact", "Balanced", "Airy"] as const}
                    value={current.density}
                    onChange={(v) => commit({ density: v })}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs">Typography scale</p>
                  <Chips
                    label="Typography scale"
                    options={["Compact", "Balanced", "Editorial"] as const}
                    value={current.typographyScale}
                    onChange={(v) => commit({ typographyScale: v }, `Set typography scale ${v}`)}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs">Shadows &amp; depth</p>
                  <Chips
                    label="Shadow depth"
                    options={["None", "Subtle", "Elevated"] as const}
                    value={current.shadowDepth}
                    onChange={(v) => commit({ shadowDepth: v }, `Set card shadow ${v}`)}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs">Section animations</p>
                  <Chips
                    label="Animation preset"
                    options={["None", "Fade", "Slide"] as const}
                    value={current.animationPreset}
                    onChange={(v) => commit({ animationPreset: v, animations: v !== "None" })}
                  />
                </div>
                <ToggleRow
                  id="anim-switch"
                  title="Animations"
                  description="Gentle fade and hover motion on cards."
                  checked={current.animations}
                  onChange={(v) => commit({ animations: v })}
                />
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="menus">
              <AccordionTrigger>5. Menu &amp; footer links</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs"
                    onClick={() =>
                      commit(
                        {
                          links: [
                            ...current.links,
                            {
                              id: `l-${Date.now()}`,
                              placement: "menu",
                              label: "New link",
                              type: "Page",
                              href: "/new-page",
                            },
                          ],
                        },
                        "Added menu link",
                      )
                    }
                  >
                    <Plus className="size-3" /> Add menu link
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs"
                    onClick={() =>
                      commit(
                        {
                          links: [
                            ...current.links,
                            {
                              id: `l-${Date.now()}`,
                              placement: "footer",
                              label: "Contact",
                              type: "Page",
                              href: "/contact",
                            },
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
                    <li key={link.id} className="space-y-2 rounded-lg border p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 font-medium uppercase text-muted-foreground">
                          <GripVertical className="size-3.5" /> {link.placement}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Move ${link.label} up`}
                            disabled={idx === 0}
                            onClick={() => moveLink(link.id, -1)}
                            className="rounded px-1.5 py-0.5 hover:bg-secondary disabled:opacity-40"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${link.label} down`}
                            disabled={idx === current.links.length - 1}
                            onClick={() => moveLink(link.id, 1)}
                            className="rounded px-1.5 py-0.5 hover:bg-secondary disabled:opacity-40"
                          >
                            ↓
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
                            className="p-1 text-danger"
                          >
                            <Trash2 className="size-3" />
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
                        className="h-7 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <Select
                          value={link.type}
                          onValueChange={(v) =>
                            commit({
                              links: current.links.map((x) =>
                                x.id === link.id ? { ...x, type: v as LinkType } : x,
                              ),
                            })
                          }
                        >
                          <SelectTrigger className="h-7 text-xs">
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
                          onChange={(e) =>
                            commit({
                              links: current.links.map((x) =>
                                x.id === link.id ? { ...x, href: e.target.value } : x,
                              ),
                            })
                          }
                          className="h-7 text-xs"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="address">
              <AccordionTrigger>6. Website address</AccordionTrigger>
              <AccordionContent className="space-y-3">
                <div className="flex items-center gap-1.5">
                  <Input
                    aria-label="Subdomain"
                    value={current.subdomain}
                    onChange={(e) =>
                      commit({
                        subdomain: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                      })
                    }
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">.storva.shop</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => setDomainOpen(true)}
                >
                  <Globe className="size-3.5" /> Connect custom domain
                </Button>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
            </TabsContent>

            <TabsContent value="top" className="mt-2 space-y-4">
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
                <div className="mb-1.5 flex justify-between text-xs">
                  <span>Logo height</span>
                  <span>{current.logoHeight}px</span>
                </div>
                <Slider
                  aria-label="Logo height"
                  min={20}
                  max={56}
                  step={2}
                  value={[current.logoHeight]}
                  onValueChange={([v]) => commit({ logoHeight: v ?? 28 })}
                />
              </div>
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
              {current.announcementEnabled ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <Field id="ann-text" label="Announcement message">
                    <Input
                      id="ann-text"
                      value={current.announcementText}
                      onChange={(e) => commit({ announcementText: e.target.value })}
                    />
                  </Field>
                  <ColorBox
                    id="ann-bg"
                    label="Bar colour"
                    value={current.announcementBg}
                    onChange={(v) => commit({ announcementBg: v })}
                  />
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="banner" className="mt-2 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium">Homepage sections</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    commit(
                      {
                        sections: [
                          ...current.sections,
                          {
                            id: `sec-${Date.now()}`,
                            kind: "Banner" as unknown as StorefrontSection["kind"],
                            title: "Monsoon artisan edit",
                            subtitle: "Limited handwoven pieces.",
                            ctaLabel: "Explore",
                            visible: true,
                          },
                        ],
                      },
                      "Added banner section",
                    )
                  }
                >
                  <Plus className="size-3.5" /> Add section
                </Button>
              </div>
              <ul className="space-y-2">
                {current.sections.map((s, idx) => (
                  <li
                    key={s.id}
                    className={cn(
                      "rounded-lg border p-2.5 text-xs",
                      activeSectionId === s.id && "border-forest bg-forest-soft/40",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <GripVertical className="size-3.5 text-muted-foreground" />
                      <button
                        type="button"
                        onClick={() => setActiveSectionId(s.id)}
                        className="min-w-0 flex-1 truncate text-left font-medium"
                      >
                        {s.kind}
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${s.kind} up`}
                        disabled={idx === 0}
                        onClick={() => moveSection(s.id, -1)}
                        className="p-1 text-muted-foreground disabled:opacity-40"
                      >
                        <ArrowUp className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${s.kind} down`}
                        disabled={idx === current.sections.length - 1}
                        onClick={() => moveSection(s.id, 1)}
                        className="p-1 text-muted-foreground disabled:opacity-40"
                      >
                        <ArrowDown className="size-3" />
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
                        className="p-1 text-muted-foreground"
                      >
                        {s.visible ? <Eye className="size-3.5 text-forest" /> : <EyeOff className="size-3.5" />}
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
                      onChange={(e) =>
                        commit({
                          sections: current.sections.map((x) =>
                            x.id === editingSection.id ? { ...x, title: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </Field>
                  <Field id="sec-sub" label="Subtitle">
                    <Input
                      id="sec-sub"
                      value={editingSection.subtitle}
                      onChange={(e) =>
                        commit({
                          sections: current.sections.map((x) =>
                            x.id === editingSection.id ? { ...x, subtitle: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </Field>
                  <Field id="sec-cta" label="Button label">
                    <Input
                      id="sec-cta"
                      value={editingSection.ctaLabel}
                      onChange={(e) =>
                        commit({
                          sections: current.sections.map((x) =>
                            x.id === editingSection.id ? { ...x, ctaLabel: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </Field>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="products" className="mt-2 space-y-4">
              <div>
                <p className="mb-2 text-xs font-medium">Catalog layout</p>
                <Chips
                  label="Catalog layout"
                  options={["Grid", "List"] as const}
                  value={current.gridLayout}
                  onChange={(v) => commit({ gridLayout: v })}
                />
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
                        "rounded-lg border py-1.5 text-xs font-medium",
                        current.gridColumns === cols && "border-forest bg-forest-soft text-forest",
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
                <p className="mb-2 text-xs font-medium">Hover effect</p>
                <Chips
                  label="Hover effect"
                  options={["Zoom", "Lift", "None"] as const}
                  value={current.hoverEffect}
                  onChange={(v) => commit({ hoverEffect: v })}
                />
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
              <ToggleRow
                id="gst-badge-grid"
                title="Show GST included note"
                description="Show inclusive tax hint below prices."
                checked={current.showGstBadge}
                onChange={(v) => commit({ showGstBadge: v })}
              />
              <ToggleRow
                id="quick-add-grid"
                title="Quick add button on cards"
                description="Allow shoppers to add directly from grid."
                checked={current.showQuickAdd}
                onChange={(v) => commit({ showQuickAdd: v })}
              />
            </TabsContent>

            <TabsContent value="pages" className="mt-2 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium">Storefront pages</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    commit(
                      {
                        pages: [
                          ...current.pages,
                          {
                            id: `pg-${Date.now()}`,
                            title: "Care Guide",
                            slug: "/care-guide",
                            body: "Hand wash cold in mild soap.",
                          },
                        ],
                      },
                      "Added custom storefront page",
                    )
                  }
                >
                  <Plus className="size-3.5" /> Add page
                </Button>
              </div>
              <div className="space-y-2">
                {current.pages.map((pg) => (
                  <div key={pg.id} className="space-y-1.5 rounded-lg border p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{pg.title}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">{pg.slug}</span>
                    </div>
                    <Textarea
                      rows={2}
                      value={pg.body}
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

            <TabsContent value="social" className="mt-2 space-y-3">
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

            <TabsContent value="history" className="mt-2 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Published snapshots can be previewed or restored anytime.
                </p>
              </div>
              {designPlan === "Free" ? (
                <div className="rounded-xl border border-forest/20 bg-forest-soft p-4 text-center">
                  <LockKeyhole className="mx-auto size-5 text-forest" />
                  <p className="mt-2 text-xs font-medium text-foreground">
                    Restoring design history requires a Premium plan
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    className="mt-3 bg-forest text-primary-foreground"
                    onClick={() => openUpgrade("Design history restore")}
                  >
                    Upgrade
                  </Button>
                </div>
              ) : publishedVersions.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No published versions yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {publishedVersions.map((ver) => (
                    <li key={ver.id} className="rounded-lg border p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{ver.name}</span>
                        <span className="text-[11px] text-muted-foreground">{ver.date}</span>
                      </div>
                      <div className="mt-2 flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            commit(ver.snapshot, `Previewing version ${ver.name}`);
                            demo(`Loaded snapshot ${ver.name}`);
                          }}
                        >
                          Preview
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setSavedState(ver.snapshot);
                            commit(ver.snapshot, `Restored version ${ver.name}`);
                            demo(`Restored ${ver.name}`);
                          }}
                        >
                          Restore
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px] text-danger"
                          onClick={() =>
                            setPublishedVersions((list) => list.filter((x) => x.id !== ver.id))
                          }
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

        <section ref={previewStageRef} className={`${panel} flex min-w-0 flex-col items-center justify-start bg-secondary/60 p-4 sm:p-8`}>
          <div className="mb-4 flex w-full items-center justify-between text-xs text-muted-foreground">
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
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium">
              {pageView} view
            </span>
          </div>

          {(() => {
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

            return (
              <div className="flex flex-col items-center">
                <div
                  style={{
                    width: outerW,
                    height: outerH,
                  }}
                >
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
                        backgroundColor: effective.bgColor,
                        color: effective.textColor,
                        fontFamily: effective.bodyFont,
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
                              {effective.subdomain || "fieldandhearth"}.storva.shop
                            </span>
                          </div>
                          <span className="text-[10px] uppercase">{pageView}</span>
                        </div>
                      )}

                      <div className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto">
                        {effective.announcementEnabled ? (
                          <div
                            className={cn(
                              "px-3 py-1 text-center font-medium text-white",
                              isMobile ? "text-[9px]" : "text-[11px]",
                            )}
                            style={{ backgroundColor: effective.announcementBg }}
                          >
                            {effective.announcementText}
                          </div>
                        ) : null}

                        <div className={cn("flex flex-col", isMobile ? "gap-2.5 p-3" : densityPad)}>
                          <header
                            className={cn(
                              "sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b pb-2.5 backdrop-blur-sm",
                              effective.headerLayout === "Centered"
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
                                Field &amp; Hearth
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
                                  <ShoppingBag className="size-3" /> 2
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium">
                                  <ShoppingCart className="size-3.5" /> Cart (2)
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
                                className={cn(isMobile ? "p-3.5 text-white" : "p-6 text-white", shadowClass)}
                                style={{
                                  backgroundColor: effective.brandColor,
                                  borderRadius: `${effective.radius}px`,
                                }}
                              >
                                <p className="text-[9px] uppercase tracking-widest opacity-80">
                                  {section} preview
                                </p>
                                <span
                                  className="mt-1 inline-block rounded-full px-2 py-0.5 text-[9px] font-medium"
                                  style={{ backgroundColor: effective.accentColor }}
                                >
                                  New season
                                </span>
                                <h3
                                  className={cn(
                                    "mt-1 font-semibold leading-tight",
                                    isMobile
                                      ? "text-base"
                                      : effective.typographyScale === "Editorial"
                                        ? "text-3xl"
                                        : effective.typographyScale === "Compact"
                                          ? "text-xl"
                                          : "text-2xl",
                                  )}
                                  style={{ fontFamily: effective.headingFont }}
                                >
                                  {heroSection?.title || "Slow goods for quiet homes."}
                                </h3>
                                {heroSection?.subtitle ? (
                                  <p className={cn("mt-1 max-w-md opacity-90", isMobile ? "text-[10px] leading-snug" : "text-xs")}>
                                    {heroSection.subtitle}
                                  </p>
                                ) : null}
                                <button
                                  type="button"
                                  className={cn(
                                    "mt-3 font-medium text-white",
                                    isMobile ? "px-3 py-1.5 text-[10px]" : "px-4 py-2 text-xs",
                                  )}
                                  style={{
                                    backgroundColor: effective.buttonColor,
                                    border: "1px solid rgba(255,255,255,0.4)",
                                    borderRadius: `${Math.max(4, effective.radius - 4)}px`,
                                  }}
                                >
                                  {heroSection?.ctaLabel || "Shop collection"}
                                </button>
                              </div>

                              {isMobile ? (
                                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                                  {["All", "Textiles", "Brassware", "Woodwork"].map((c, idx) => (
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
                                {previewProducts.map((p) => (
                                  <div
                                    key={p.name}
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
                                      className="aspect-square w-full"
                                      style={{
                                        backgroundColor: effective.imageBgColor,
                                        borderRadius: `${Math.max(4, effective.radius - 4)}px`,
                                      }}
                                    />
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
                                      {inr(p.price)} {effective.showGstBadge ? "· GST incl." : ""}
                                    </p>
                                    {effective.showQuickAdd ? (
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
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : pageView === "Product" ? (
                <div className="grid gap-5 py-4 sm:grid-cols-2">
                  <div
                    className="aspect-square"
                    style={{
                      backgroundColor: effective.imageBgColor,
                      borderRadius: `${effective.radius}px`,
                    }}
                  />
                  <div className="space-y-3">
                    <h3 className="text-xl font-semibold" style={{ fontFamily: effective.headingFont }}>
                      Block-print Dohar
                    </h3>
                    <p className="text-lg font-medium">{inr(2499)}</p>
                    <p className="text-xs opacity-80">
                      Three-layer mulmul cotton dohar hand-printed with natural dyes.
                    </p>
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
                    All Home &amp; Living
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {previewProducts.map((p) => (
                      <div key={p.name} className="border p-2.5" style={{ borderRadius: `${effective.radius}px` }}>
                        <div className="aspect-square" style={{ backgroundColor: effective.imageBgColor }} />
                        <p className="mt-2 text-xs font-medium">{p.name}</p>
                        <p className="text-xs opacity-75">{inr(p.price)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : pageView === "Cart" ? (
                <div className="space-y-3 py-4">
                  <h3 className="text-lg font-semibold" style={{ fontFamily: effective.headingFont }}>
                    Your cart (2 items)
                  </h3>
                  <div className="flex items-center justify-between border-b pb-3 text-xs">
                    <span>Block-print Dohar × 1</span>
                    <span>{inr(2499)}</span>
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
                    Express UPI &amp; COD Checkout
                  </h3>
                  <div className="rounded-lg border p-3 text-xs">
                    Delivering to Bengaluru · Free shipping unlocked
                  </div>
                  <button
                    type="button"
                    className="w-full py-2.5 text-xs font-medium text-white"
                    style={{
                      backgroundColor: effective.buttonColor,
                      borderRadius: `${effective.radius}px`,
                    }}
                  >
                    Place order · {inr(2499)}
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
            );
          })()}
        </section>
      </div>
      )}

      <Sheet open={changelogOpen} onOpenChange={setChangelogOpen}>
        <SheetContent>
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

      <Dialog open={galleryOpen} onOpenChange={setGalleryOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Choose a template</DialogTitle>
            <DialogDescription>
              Pick a curated storefront starting point or start with a blank page.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-2">
              <Chips
                label="Template category"
                options={templateCategories}
                value={tplCat}
                onChange={setTplCat}
              />
              <Chips
                label="Plan tier"
                options={templateTiers}
                value={tplTier}
                onChange={setTplTier}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                commit(
                  { ...defaultDesign, presetName: "Blank", brandColor: "#18181b", bgColor: "#ffffff" },
                  "Started from blank page",
                );
                setGalleryOpen(false);
                demo("Blank page loaded");
              }}
            >
              Blank page
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {templates
                .filter(
                  (t) =>
                    (tplCat === "All" || t.category === tplCat) &&
                    (tplTier === "All" || t.tier === tplTier),
                )
                .map((t) => {
                  const locked = t.price !== "Free";
                  return (
                    <div
                      key={t.id}
                      className={cn(
                        "rounded-xl border p-3",
                        previewTplId === t.id && "border-forest bg-forest-soft/30",
                      )}
                    >
                      <div
                        className="flex h-20 items-end rounded-lg p-3 text-xs font-medium text-white"
                        style={{ backgroundColor: t.brand }}
                      >
                        {t.name}
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[11px] text-muted-foreground">{t.category}</span>
                        <StatusBadge tone={locked ? "warn" : "good"}>{t.price}</StatusBadge>
                      </div>
                      <div className="mt-2.5 flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="flex-1 text-xs"
                          onClick={() => setPreviewTplId(t.id)}
                        >
                          Preview
                        </Button>
                        {locked ? (
                          <Button
                            type="button"
                            size="sm"
                            className="flex-1 bg-forest text-xs text-primary-foreground"
                            onClick={() => {
                              setGalleryOpen(false);
                              openUpgrade(`${t.name} template (${t.price})`);
                            }}
                          >
                            Upgrade
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            className="flex-1 bg-forest text-xs text-primary-foreground"
                            onClick={() => {
                              commit(
                                {
                                  presetName: t.name,
                                  brandColor: t.brand,
                                  buttonColor: t.brand,
                                  bgColor: t.bg,
                                },
                                `Applied template ${t.name}`,
                              );
                              setGalleryOpen(false);
                              demo(`Using template ${t.name}`);
                            }}
                          >
                            Use template
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {selectedGalleryTpl ? (
              <div className="h-fit space-y-3 rounded-xl border bg-secondary/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Split-pane preview
                </p>
                <div
                  className="overflow-hidden rounded-lg border p-3"
                  style={{ backgroundColor: selectedGalleryTpl.bg }}
                >
                  <div
                    className="rounded-md p-3 text-xs font-semibold text-white"
                    style={{ backgroundColor: selectedGalleryTpl.brand }}
                  >
                    {selectedGalleryTpl.name}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <div className="h-12 rounded border bg-white/80" />
                    <div className="h-12 rounded border bg-white/80" />
                  </div>
                </div>
                <p className="text-xs font-medium">{selectedGalleryTpl.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  Category: {selectedGalleryTpl.category} · Tier: {selectedGalleryTpl.price}
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="w-full bg-forest text-primary-foreground"
                  onClick={() => {
                    if (selectedGalleryTpl.price !== "Free") {
                      setGalleryOpen(false);
                      openUpgrade(`${selectedGalleryTpl.name} template`);
                      return;
                    }
                    commit(
                      {
                        presetName: selectedGalleryTpl.name,
                        brandColor: selectedGalleryTpl.brand,
                        buttonColor: selectedGalleryTpl.brand,
                        bgColor: selectedGalleryTpl.bg,
                      },
                      `Applied template ${selectedGalleryTpl.name}`,
                    );
                    setGalleryOpen(false);
                    demo(`Using template ${selectedGalleryTpl.name}`);
                  }}
                >
                  Apply to canvas
                </Button>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Publish this design?</DialogTitle>
            <DialogDescription>
              Save a named snapshot to History and push updates live to {current.subdomain}.storva.shop.
            </DialogDescription>
          </DialogHeader>
          <Field id="pub-version" label="Version name">
            <Input
              id="pub-version"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder="e.g. Onam festive launch"
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-forest text-primary-foreground"
              onClick={() => {
                const label = versionName.trim() || `Snapshot v${publishedVersions.length + 1}`;
                if (studioMode === "photo" && activePhotoTemplate) {
                  setSavedPhotoTpl(clonePhotoTemplate(activePhotoTemplate));
                } else {
                  setSavedState(current);
                }
                setPublished(true);
                setPublishedVersions((list) => [
                  { id: `ver-${Date.now()}`, name: label, date: "Just now", snapshot: current },
                  ...list,
                ]);
                setChangeLog((log) => [
                  { time: "Just now", text: `Published "${label}"` },
                  ...log,
                ]);
                setPublishOpen(false);
                demo(`Published "${label}" live (demo)`);
              }}
            >
              Publish live
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={domainOpen} onOpenChange={setDomainOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Connect custom domain</DialogTitle>
            <DialogDescription>
              Point your domain's CNAME record to shops.storva.in (demo).
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder="shop.fieldandhearth.in"
            value={customDomain}
            onChange={(e) => setCustomDomain(e.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDomainOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-forest text-primary-foreground"
              onClick={() => {
                setDomainOpen(false);
                demo(customDomain ? `Domain ${customDomain} verification queued (demo)` : "Enter a domain name");
              }}
            >
              Verify domain
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
