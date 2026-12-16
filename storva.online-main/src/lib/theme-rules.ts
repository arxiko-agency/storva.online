import { z } from "zod";
import {
  ALL_FONT_NAMES,
  FONT_META_MAP,
  FREE_PRESET_KEYS,
  evaluateThemePlanViolations,
  isTierAllowedForPlan,
  type FontName,
  type PlanViolation,
} from "./plan-features";

/** Storefront theme: shared by the designer, the server and the public shop page. */
export const FONT_OPTIONS = ALL_FONT_NAMES;
export type { FontName };

export const SECTION_TYPES = ["hero", "products", "featured", "categories", "banner", "text", "testimonials", "faq", "contact"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];
export const SECTION_LABELS: Record<SectionType, string> = {
  hero: "Hero banner", products: "Product grid", featured: "Featured products", categories: "Categories", banner: "Promo banner",
  text: "Text block", testimonials: "Testimonials", faq: "FAQ", contact: "Contact",
};

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1d6b52");
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const short = (max: number) => z.string().trim().max(max);
/** Storage path inside the merchant's own folder, or empty. */
const imagePath = z.union([z.literal(""), z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/)]);

/** Only https links, same-site paths, mailto/tel and in-page anchors are allowed. */
export function safeHref(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^#[a-z0-9-]{1,40}$/.test(v)) return v;
  if (/^\/(?!\/)[\w\-./?=&%#]*$/.test(v)) return v;
  if (/^mailto:[^\s<>"]+$/.test(v) || /^tel:\+?[\d\s-]{6,20}$/.test(v)) return v;
  try { const u = new URL(v); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
}
const href = short(300).refine(v => v === "" || safeHref(v) !== null, "Links must start with https://, / or #");

export const itemSchema = z.object({ id, title: short(120).default(""), body: short(600).default("") });
export const sectionSchema = z.object({
  id,
  type: z.enum(SECTION_TYPES),
  enabled: z.boolean().default(true),
  title: short(120).default(""),
  subtitle: short(240).default(""),
  body: short(2000).default(""),
  imagePath: imagePath.default(""),
  ctaLabel: short(40).default(""),
  ctaHref: href.default(""),
  category: short(80).default(""),
  limit: z.number().int().min(1).max(48).default(8),
  productIds: z.array(z.string().uuid()).max(24).default([]),
  items: z.array(itemSchema).max(12).default([]),
});
export type ThemeSection = z.infer<typeof sectionSchema>;

export const navLinkSchema = z.object({
  id, label: short(40).min(1, "Give the link a label"),
  type: z.enum(["section", "category", "page", "external"]),
  target: short(300),
}).refine(l => l.type !== "external" || safeHref(l.target) !== null, { message: "External links must start with https://", path: ["target"] });

/** Extra shop pages (About, policies…), shown at /shop/<link>?page=<slug>. */
export const pageSlug = z.string().regex(/^[a-z0-9-]{1,40}$/, "Page address: lowercase letters, numbers and dashes");
export const pageSchema = z.object({
  id, slug: pageSlug,
  title: short(80).min(1, "Give the page a title"),
  body: short(10000).default(""),
  showInFooter: z.boolean().default(true),
});
export type ShopPage = z.infer<typeof pageSchema>;
export type NavLink = z.infer<typeof navLinkSchema>;

export const footerLinkSchema = z.object({ id, label: short(40).min(1), url: href });

const safeMediaUrl = z
  .string()
  .max(300_000)
  .refine(
    (v) =>
      !v ||
      /^https:\/\//i.test(v) ||
      /^\/(?!\/)/.test(v) ||
      /^data:image\/(png|jpeg|jpg|webp|avif|gif);base64,/i.test(v),
    "Invalid image URL",
  );

const photoTemplateSectionSchema = z.object({
  id: z.string().max(80),
  kind: z.enum([
    "announcement",
    "header",
    "hero",
    "trust",
    "categories",
    "products",
    "split-banner",
    "editorial",
    "testimonials",
    "journal",
    "text",
    "gallery",
    "contact",
    "newsletter",
    "footer",
  ]),
  title: z.string().max(240).default(""),
  subtitle: z.string().max(2000).optional(),
  badge: z.string().max(80).optional(),
  ctaLabel: z.string().max(80).optional(),
  layout: z.string().max(60).optional(),
  imageSlot: z.string().max(80).optional(),
  items: z
    .array(
      z.object({
        label: z.string().max(180).default(""),
        sub: z.string().max(600).optional(),
        price: z.number().optional(),
        imageSlot: z.string().max(80).optional(),
        customUrl: safeMediaUrl.optional(),
        badge: z.string().max(60).optional(),
        featured: z.boolean().optional(),
      }),
    )
    .max(24)
    .optional(),
  visible: z.boolean().default(true),
});

const photoTemplateSnapshotSchema = z.object({
  id: z.string().max(80),
  name: z.string().max(120),
  category: z.enum([
    "Skincare & Beauty",
    "Fashion",
    "Home & Living",
    "Food & Cafe",
    "Electronics",
    "Kids & Toys",
    "Jewellery",
    "Footwear",
    "Grocery",
    "Sports & Fitness",
    "Books & Stationery",
    "Other",
  ]),
  tier: z.enum(["free", "growth", "pro"]),
  style: z.object({
    accent: z.string().max(40),
    accentSoft: z.string().max(40),
    background: z.string().max(40),
    surface: z.string().max(40).optional(),
    text: z.string().max(40),
    mutedText: z.string().max(40).optional(),
    buttonBg: z.string().max(40).optional(),
    buttonText: z.string().max(40).optional(),
    darkSectionBg: z.string().max(40).optional(),
    headingFont: z.string().max(120),
    bodyFont: z.string().max(120),
    titleSizePx: z.number().min(14).max(64).optional(),
    textSizePx: z.number().min(10).max(32).optional(),
    radius: z.number().min(0).max(32),
    buttonShape: z.enum(["square", "rounded", "pill"]),
  }),
  sections: z.array(photoTemplateSectionSchema).max(40),
  sampleProducts: z
    .array(
      z.object({
        id: z.string().max(80),
        name: z.string().max(160),
        price: z.number().min(0),
        compareAt: z.number().min(0).optional(),
        description: z.string().max(1000).optional(),
        category: z.string().max(80).optional(),
        stock: z.number().int().min(0).optional(),
        featured: z.boolean().optional(),
        isSample: z.boolean().optional(),
        rating: z.number().min(0).max(5).optional(),
        reviews: z.number().int().min(0).optional(),
        badge: z.string().max(60).optional(),
        imageSlot: z.string().max(80),
        customImage: safeMediaUrl.optional(),
        hiddenSample: z.boolean().optional(),
        alt: z.string().max(200).optional(),
        focalX: z.number().min(0).max(100).optional(),
        focalY: z.number().min(0).max(100).optional(),
        fromCatalogId: z.string().max(80).optional(),
      }),
    )
    .max(60),
  customMedia: z
    .record(
      z.string(),
      z.object({
        url: safeMediaUrl.optional(),
        cleared: z.boolean().optional(),
        alt: z.string().max(200).optional(),
        focalX: z.number().min(0).max(100).optional(),
        focalY: z.number().min(0).max(100).optional(),
      }),
    )
    .optional(),
  headerLogoUrl: safeMediaUrl.optional(),
  footerColumns: z
    .array(z.object({ title: z.string().max(80), links: z.array(z.string().max(80)).max(12) }))
    .max(6)
    .optional(),
  socialLinks: z.record(z.string(), z.string().max(300)).optional(),
  contact: z
    .object({
      email: z.string().max(254).optional(),
      phone: z.string().max(40).optional(),
      address: z.string().max(300).optional(),
    })
    .optional(),
  activeCollection: z.string().max(80).optional(),
});

export const themeSchema = z.object({
  version: z.literal(1).default(1),
  preset: short(40).default("classic"),
  templateMeta: z
    .object({
      id: short(80),
      name: short(80),
      tier: z.enum(["free", "growth", "pro"]).default("free"),
    })
    .optional(),
  photoTemplate: photoTemplateSnapshotSchema.optional(),
  colors: z.object({
    primary: hex.default("#0f3d2e"), secondary: hex.default("#edf4f0"), background: hex.default("#fafbf9"), surface: hex.default("#ffffff"),
    text: hex.default("#111827"), muted: hex.default("#526058"), accent: hex.default("#c9a227"),
  }).default({ primary: "#0f3d2e", secondary: "#edf4f0", background: "#fafbf9", surface: "#ffffff", text: "#111827", muted: "#526058", accent: "#c9a227" }),
  fonts: z.object({
    heading: z.enum(FONT_OPTIONS).default("Space Grotesk"),
    body: z.enum(FONT_OPTIONS).default("DM Sans"),
    scale: z.enum(["compact", "balanced", "editorial"]).default("balanced"),
    titleSizePx: z.number().int().min(18).max(48).default(28),
    textSizePx: z.number().int().min(12).max(22).default(15),
    productTitleSize: z.enum(["sm", "base", "lg"]).default("base"),
    productTitleWeight: z.enum(["medium", "semibold", "bold"]).default("semibold"),
  }).default({ heading: "Space Grotesk", body: "DM Sans", scale: "balanced", titleSizePx: 28, textSizePx: 15, productTitleSize: "base", productTitleWeight: "semibold" }),
  radius: z.enum(["none", "small", "large"]).default("small"),
  layout: z.object({
    sectionSpacing: z.enum(["compact", "normal", "airy"]).default("normal"),
    shadow: z.enum(["none", "soft", "elevated"]).default("soft"),
    animation: z.enum(["none", "fade", "slide"]).default("none"),
    blueprint: short(40).default(""),
  }).default({ sectionSpacing: "normal", shadow: "soft", animation: "none", blueprint: "" }),
  header: z.object({
    style: z.enum(["classic", "centered", "minimal"]).default("classic"),
    showLogo: z.boolean().default(false),
    showStoreName: z.boolean().default(true),
    logoPath: imagePath.default(""),
    logoSize: z.enum(["sm", "md", "lg"]).default("md"),
    logoPosition: z.enum(["left", "center"]).default("left"),
    sticky: z.boolean().default(true),
    showSearch: z.boolean().default(true),
    showCart: z.boolean().default(true),
    announcement: z.object({ enabled: z.boolean().default(false), text: short(140).default(""), href: href.default("") }).default({ enabled: false, text: "", href: "" }),
  }).default({ style: "classic", showLogo: false, showStoreName: true, logoPath: "", logoSize: "md", logoPosition: "left", sticky: true, showSearch: true, showCart: true, announcement: { enabled: false, text: "", href: "" } }),
  nav: z.object({ style: z.enum(["bar", "menu"]).default("bar"), links: z.array(navLinkSchema).max(12).default([]) }).default({ style: "bar", links: [] }),
  sections: z.array(sectionSchema).max(20).default([]),
  grid: z.object({
    layout: z.enum(["grid", "carousel", "list"]).default("grid"),
    cardDensity: z.enum(["compact", "comfortable"]).default("compact"),
    columnsDesktop: z.number().int().min(2).max(5).default(3),
    columnsMobile: z.number().int().min(1).max(2).default(2),
    cardStyle: z.enum(["bordered", "shadow", "flat"]).default("bordered"),
    imageShape: z.enum(["square", "portrait", "landscape"]).default("square"),
    imageFit: z.enum(["cover", "contain"]).default("cover"),
    imageBackground: z.union([z.literal(""), hex]).default(""),
    priceStyle: z.enum(["default", "accent", "pill"]).default("default"),
    buttonStyle: z.enum(["solid", "outline", "soft"]).default("solid"),
    buttonShape: z.enum(["theme", "pill", "square"]).default("theme"),
    buttonColor: z.union([z.literal(""), hex]).default(""),
    hoverEffect: z.enum(["none", "lift", "zoom", "glow"]).default("lift"),
    showSaleBadge: z.boolean().default(true),
    titleLines: z.number().int().min(1).max(3).default(2),
    perPage: z.number().int().min(4).max(48).default(12),
  }).default({ layout: "grid", cardDensity: "compact", columnsDesktop: 3, columnsMobile: 2, cardStyle: "bordered", imageShape: "square", imageFit: "cover", imageBackground: "", priceStyle: "default", buttonStyle: "solid", buttonShape: "theme", buttonColor: "", hoverEffect: "lift", showSaleBadge: true, titleLines: 2, perPage: 12 }),
  footer: z.object({
    style: z.enum(["simple", "columns"]).default("columns"),
    about: short(400).default(""),
    email: z.union([z.literal(""), z.string().trim().email().max(254)]).default(""),
    phone: short(20).default(""),
    address: short(300).default(""),
    socials: z.object({ instagram: href.default(""), facebook: href.default(""), x: href.default(""), youtube: href.default(""), whatsapp: short(15).regex(/^\d*$/).default("") })
      .default({ instagram: "", facebook: "", x: "", youtube: "", whatsapp: "" }),
    links: z.array(footerLinkSchema).max(12).default([]),
    copyright: short(120).default(""),
  }).default({ style: "columns", about: "", email: "", phone: "", address: "", socials: { instagram: "", facebook: "", x: "", youtube: "", whatsapp: "" }, links: [], copyright: "" }),
  pages: z.array(pageSchema).max(10).default([]),
}).superRefine((t, ctx) => {
  const seen = new Set<string>();
  t.pages.forEach((p, i) => { if (seen.has(p.slug)) ctx.addIssue({ code: "custom", message: `Two pages use the address "${p.slug}"`, path: ["pages", i, "slug"] }); seen.add(p.slug); });
  t.nav.links.forEach((l, i) => { if (l.type === "page" && !seen.has(l.target)) ctx.addIssue({ code: "custom", message: `Menu link "${l.label}" points to a page that does not exist`, path: ["nav", "links", i, "target"] }); });
});
export type Theme = z.infer<typeof themeSchema>;

export function newId(prefix = "s") {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultSections(): ThemeSection[] {
  return [
    sectionSchema.parse({ id: "hero", type: "hero", title: "Fresh picks, delivered to your door", subtitle: "Order online and pay cash on delivery.", ctaLabel: "Shop now", ctaHref: "#products" }),
    sectionSchema.parse({ id: "products", type: "products", title: "Our products", limit: 12 }),
    sectionSchema.parse({ id: "contact", type: "contact", title: "Questions? We're here to help" }),
  ];
}

export type TemplateTier = "free" | "growth" | "pro";

export type ThemePreset = {
  label: string;
  tagline: string;
  tier?: TemplateTier;
  category?: string;
  blueprint?: string;
  colors: Theme["colors"];
  fonts: Pick<Theme["fonts"], "heading" | "body" | "scale">;
  radius: Theme["radius"];
  cardStyle: Theme["grid"]["cardStyle"];
  headerStyle: Theme["header"]["style"];
  hoverEffect?: Theme["grid"]["hoverEffect"];
  buttonShape?: Theme["grid"]["buttonShape"];
  shadow?: Theme["layout"]["shadow"];
  sectionSpacing?: Theme["layout"]["sectionSpacing"];
};

export const PRESETS: Record<string, ThemePreset> = {
  classic: { label: "STORVA Signature", tagline: "Dark green & crisp white", tier: "free", category: "General", blueprint: "classic", colors: { primary: "#0f3d2e", secondary: "#edf4f0", background: "#fafbf9", surface: "#ffffff", text: "#111827", muted: "#526058", accent: "#c9a227" }, fonts: { heading: "Space Grotesk", body: "DM Sans", scale: "balanced" }, radius: "small", cardStyle: "bordered", headerStyle: "classic" },
  minimal_premium: { label: "The Act Editorial", tagline: "Clean editorial cosmetics & lifestyle", tier: "free", category: "Beauty", blueprint: "bento_editorial", colors: { primary: "#18181b", secondary: "#f4f4f5", background: "#ffffff", surface: "#fafafa", text: "#09090b", muted: "#52525b", accent: "#2563eb" }, fonts: { heading: "DM Sans", body: "Work Sans", scale: "balanced" }, radius: "small", cardStyle: "flat", headerStyle: "minimal", hoverEffect: "lift", buttonShape: "theme", shadow: "none", sectionSpacing: "normal" },
  general_retail: { label: "General Retail", tagline: "Versatile & crisp", tier: "free", category: "General", blueprint: "classic", colors: { primary: "#1d4ed8", secondary: "#eff6ff", background: "#f9fafb", surface: "#ffffff", text: "#111827", muted: "#4b5563", accent: "#10b981" }, fonts: { heading: "Montserrat", body: "DM Sans", scale: "balanced" }, radius: "small", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "lift", buttonShape: "theme", shadow: "soft", sectionSpacing: "normal" },
  nord_stone: { label: "NORD Architectural", tagline: "Architectural stone & espresso", tier: "free", category: "Footwear", blueprint: "architectural_serif", colors: { primary: "#1c1917", secondary: "#e7e2d8", background: "#f4f1ea", surface: "#ffffff", text: "#1c1917", muted: "#57534e", accent: "#a16207" }, fonts: { heading: "Cormorant Garamond", body: "DM Sans", scale: "balanced" }, radius: "none", cardStyle: "flat", headerStyle: "centered", hoverEffect: "lift", buttonShape: "theme", shadow: "none", sectionSpacing: "normal" },
  fresh_harvest: { label: "FreshCart Market", tagline: "Vibrant leaf green grocery", tier: "free", category: "Grocery", blueprint: "fresh_deals", colors: { primary: "#15803d", secondary: "#dcfce7", background: "#f7fee7", surface: "#ffffff", text: "#14291b", muted: "#3f624d", accent: "#ea580c" }, fonts: { heading: "Rubik", body: "Nunito Sans", scale: "balanced" }, radius: "large", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "lift", buttonShape: "theme", shadow: "soft", sectionSpacing: "compact" },

  viva_emerald: { label: "ViVA Everyday", tagline: "Forest green multi-category flagship", tier: "growth", category: "General", blueprint: "marketplace_carousel", colors: { primary: "#0b3b2c", secondary: "#e6f0ea", background: "#f7f9f7", surface: "#ffffff", text: "#0d261e", muted: "#466358", accent: "#8eb69b" }, fonts: { heading: "Playfair Display", body: "DM Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "classic", hoverEffect: "lift", buttonShape: "pill", shadow: "soft", sectionSpacing: "normal" },
  velvetique_rose: { label: "Velvetique Beauty", tagline: "Dusty rose & ivory clean beauty", tier: "growth", category: "Beauty", blueprint: "beauty_editorial", colors: { primary: "#8c4a5e", secondary: "#f7ecee", background: "#fcf8f9", surface: "#ffffff", text: "#2b161d", muted: "#6b4c56", accent: "#c98a9a" }, fonts: { heading: "Cormorant Garamond", body: "DM Sans", scale: "editorial" }, radius: "small", cardStyle: "bordered", headerStyle: "centered", hoverEffect: "lift", buttonShape: "square", shadow: "soft", sectionSpacing: "normal" },
  purelis_botanical: { label: "Purelis Botanicals", tagline: "Botanical olive & pure white", tier: "free", category: "Beauty", blueprint: "botanical_clean", colors: { primary: "#2f4f24", secondary: "#edf3e6", background: "#fafcf7", surface: "#ffffff", text: "#1a2815", muted: "#4e6145", accent: "#84a955" }, fonts: { heading: "Lora", body: "Nunito Sans", scale: "balanced" }, radius: "small", cardStyle: "bordered", headerStyle: "centered", hoverEffect: "lift", buttonShape: "theme", shadow: "soft", sectionSpacing: "normal" },
  solex_mono: { label: "SoleX Footwear", tagline: "High-contrast athletic footwear", tier: "growth", category: "Footwear", blueprint: "athletic_drops", colors: { primary: "#111111", secondary: "#f1f1f1", background: "#f8f8f8", surface: "#ffffff", text: "#09090b", muted: "#52525b", accent: "#d4a853" }, fonts: { heading: "Space Grotesk", body: "Work Sans", scale: "balanced" }, radius: "small", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "zoom", buttonShape: "pill", shadow: "soft", sectionSpacing: "normal" },
  simply_living: { label: "Simply Furniture", tagline: "Warm sage & walnut furniture", tier: "free", category: "Home", blueprint: "organic_furniture", colors: { primary: "#3b2c20", secondary: "#e4e6d9", background: "#f5f2eb", surface: "#ffffff", text: "#261c14", muted: "#5d5044", accent: "#6d7d59" }, fonts: { heading: "Rubik", body: "DM Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "minimal", hoverEffect: "lift", buttonShape: "theme", shadow: "soft", sectionSpacing: "normal" },
  belora_lavender: { label: "Belora Skincare", tagline: "Soft violet & radiant white", tier: "growth", category: "Beauty", blueprint: "lavender_story", colors: { primary: "#6d48a8", secondary: "#f3eefc", background: "#fbfaff", surface: "#ffffff", text: "#201533", muted: "#5c4d73", accent: "#a88beb" }, fonts: { heading: "Playfair Display", body: "Nunito Sans", scale: "balanced" }, radius: "small", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "lift", buttonShape: "square", shadow: "soft", sectionSpacing: "normal" },
  electova_tech: { label: "Electova Tech", tagline: "Sleek slate & titanium gadgets", tier: "growth", category: "Electronics", blueprint: "tech_curved", colors: { primary: "#1e293b", secondary: "#e2e8f0", background: "#f8fafc", surface: "#ffffff", text: "#0f172a", muted: "#475569", accent: "#3b82f6" }, fonts: { heading: "Space Grotesk", body: "Work Sans", scale: "balanced" }, radius: "small", cardStyle: "shadow", headerStyle: "centered", hoverEffect: "lift", buttonShape: "square", shadow: "soft", sectionSpacing: "normal" },
  novatrend_pop: { label: "NovaTrend Lifestyle", tagline: "Vibrant coral & modern lifestyle", tier: "growth", category: "General", blueprint: "pop_floating", colors: { primary: "#c2410c", secondary: "#ffedd5", background: "#fffaf7", surface: "#ffffff", text: "#18181b", muted: "#52525b", accent: "#fb923c" }, fonts: { heading: "Space Grotesk", body: "DM Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "classic", hoverEffect: "lift", buttonShape: "pill", shadow: "soft", sectionSpacing: "normal" },
  leaf_grain_cafe: { label: "Leaf & Grain Cafe", tagline: "Sage & terracotta artisan bakery", tier: "growth", category: "Food & Cafe", blueprint: "cafe_sage", colors: { primary: "#335c4b", secondary: "#e3ebe4", background: "#f6f5ef", surface: "#ffffff", text: "#1c2b24", muted: "#4f6359", accent: "#d97736" }, fonts: { heading: "Merriweather", body: "Nunito Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "classic", hoverEffect: "lift", buttonShape: "pill", shadow: "soft", sectionSpacing: "normal" },
  modern_ecommerce: { label: "Modern E-commerce", tagline: "High-converting D2C", tier: "growth", category: "General", blueprint: "classic", colors: { primary: "#0f766e", secondary: "#ecfdf5", background: "#f8fafc", surface: "#ffffff", text: "#0f172a", muted: "#475569", accent: "#f59e0b" }, fonts: { heading: "Space Grotesk", body: "Nunito Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "classic", hoverEffect: "lift", buttonShape: "pill", shadow: "soft", sectionSpacing: "normal" },

  bodrin_espresso: { label: "Bodrin Espresso", tagline: "Rich dark roast & sage crema", tier: "pro", category: "Food & Cafe", blueprint: "espresso_pillars", colors: { primary: "#5a9a90", secondary: "#36271f", background: "#231914", surface: "#2f221b", text: "#f7f1ea", muted: "#cbbba9", accent: "#d8a468" }, fonts: { heading: "Montserrat", body: "DM Sans", scale: "editorial" }, radius: "large", cardStyle: "bordered", headerStyle: "centered", hoverEffect: "glow", buttonShape: "pill", shadow: "elevated", sectionSpacing: "airy" },
  timeless_atelier: { label: "Timeless Atelier", tagline: "Obsidian & champagne menswear", tier: "pro", category: "Fashion", blueprint: "obsidian_atelier", colors: { primary: "#c4a47c", secondary: "#1c1a17", background: "#0e0d0b", surface: "#171512", text: "#f5f2ec", muted: "#a89f91", accent: "#d6b88d" }, fonts: { heading: "Cormorant Garamond", body: "Work Sans", scale: "editorial" }, radius: "none", cardStyle: "flat", headerStyle: "minimal", hoverEffect: "zoom", buttonShape: "square", shadow: "none", sectionSpacing: "airy" },
  lunora_fashion: { label: "Lunora Fashion", tagline: "Warm linen & espresso luxury", tier: "pro", category: "Fashion", blueprint: "linen_lookbook", colors: { primary: "#1c1917", secondary: "#ece6dc", background: "#f9f6f0", surface: "#ffffff", text: "#1c1917", muted: "#645c53", accent: "#9a7b56" }, fonts: { heading: "Playfair Display", body: "DM Sans", scale: "editorial" }, radius: "small", cardStyle: "flat", headerStyle: "centered", hoverEffect: "zoom", buttonShape: "square", shadow: "soft", sectionSpacing: "airy" },
  muse_atelier: { label: "Muse Accessories", tagline: "Ivory, onyx & metallic silver", tier: "pro", category: "Fashion", blueprint: "monochrome_bands", colors: { primary: "#141414", secondary: "#ebe8e2", background: "#f5f3ef", surface: "#ffffff", text: "#111111", muted: "#5c5a55", accent: "#c7c2b8" }, fonts: { heading: "Playfair Display", body: "Work Sans", scale: "editorial" }, radius: "large", cardStyle: "shadow", headerStyle: "centered", hoverEffect: "zoom", buttonShape: "pill", shadow: "elevated", sectionSpacing: "airy" },
  frzn_alpine: { label: "FRZN Alpine Techwear", tagline: "Glacier slate & frost techwear", tier: "pro", category: "Fashion", blueprint: "alpine_techgrid", colors: { primary: "#7dd3fc", secondary: "#4b6278", background: "#324454", surface: "#3d5265", text: "#f8fafc", muted: "#cbd5e1", accent: "#bae6fd" }, fonts: { heading: "Space Grotesk", body: "Work Sans", scale: "editorial" }, radius: "none", cardStyle: "bordered", headerStyle: "minimal", hoverEffect: "glow", buttonShape: "square", shadow: "elevated", sectionSpacing: "compact" },
  gazu_street: { label: "GAZU Streetwear", tagline: "Bold minimalist streetwear", tier: "pro", category: "Fashion", blueprint: "street_bold", colors: { primary: "#111111", secondary: "#e4e2dd", background: "#f0eee9", surface: "#ffffff", text: "#111111", muted: "#57534e", accent: "#3f3f46" }, fonts: { heading: "Space Grotesk", body: "DM Sans", scale: "editorial" }, radius: "none", cardStyle: "flat", headerStyle: "centered", hoverEffect: "zoom", buttonShape: "square", shadow: "none", sectionSpacing: "airy" },
  wst_drops: { label: "WSTABLISHED Urban", tagline: "Dark concrete & bold drops", tier: "pro", category: "Fashion", blueprint: "urban_concrete", colors: { primary: "#f5f5f4", secondary: "#262626", background: "#121212", surface: "#1c1c1c", text: "#fafafa", muted: "#a3a3a3", accent: "#a16207" }, fonts: { heading: "Montserrat", body: "Work Sans", scale: "editorial" }, radius: "none", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "zoom", buttonShape: "square", shadow: "elevated", sectionSpacing: "normal" },
  jenahara_modest: { label: "Jenahara Editorial", tagline: "Sculpted silver & onyx runway", tier: "pro", category: "Fashion", blueprint: "studio_watermark", colors: { primary: "#18181b", secondary: "#e4e4e7", background: "#f4f4f5", surface: "#ffffff", text: "#09090b", muted: "#52525b", accent: "#71717a" }, fonts: { heading: "Cormorant Garamond", body: "DM Sans", scale: "editorial" }, radius: "large", cardStyle: "shadow", headerStyle: "minimal", hoverEffect: "zoom", buttonShape: "pill", shadow: "soft", sectionSpacing: "airy" },

  luxury_boutique: { label: "Luxury Boutique", tagline: "Serif sophistication", tier: "pro", category: "Fashion", colors: { primary: "#1c1917", secondary: "#f5f0e8", background: "#faf7f2", surface: "#ffffff", text: "#1c1917", muted: "#6b6258", accent: "#b08d57" }, fonts: { heading: "Cormorant Garamond", body: "Lora", scale: "editorial" }, radius: "none", cardStyle: "flat", headerStyle: "centered", hoverEffect: "zoom", buttonShape: "square", shadow: "none", sectionSpacing: "airy" },
  fashion_store: { label: "Fashion Store", tagline: "Lookbook & apparel", tier: "pro", category: "Fashion", colors: { primary: "#9f1239", secondary: "#fff1f2", background: "#fffbfa", surface: "#ffffff", text: "#1f1215", muted: "#6b4f56", accent: "#111827" }, fonts: { heading: "Playfair Display", body: "DM Sans", scale: "editorial" }, radius: "small", cardStyle: "flat", headerStyle: "centered", hoverEffect: "zoom", buttonShape: "square", shadow: "soft", sectionSpacing: "airy" },
  electronics_store: { label: "Electronics Store", tagline: "Sleek dark tech", tier: "pro", category: "Electronics", colors: { primary: "#38bdf8", secondary: "#1e293b", background: "#0b1120", surface: "#111827", text: "#f8fafc", muted: "#94a3b8", accent: "#6366f1" }, fonts: { heading: "Space Grotesk", body: "Work Sans", scale: "compact" }, radius: "small", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "glow", buttonShape: "theme", shadow: "elevated", sectionSpacing: "compact" },
  grocery_store: { label: "Grocery Store", tagline: "Fresh daily market", tier: "growth", category: "Grocery", colors: { primary: "#15803d", secondary: "#f0fdf4", background: "#f7fee7", surface: "#ffffff", text: "#14291b", muted: "#4d6b57", accent: "#ea580c" }, fonts: { heading: "Rubik", body: "Nunito Sans", scale: "compact" }, radius: "large", cardStyle: "bordered", headerStyle: "classic", hoverEffect: "lift", buttonShape: "pill", shadow: "soft", sectionSpacing: "compact" },
  bakery_store: { label: "Bakery Store", tagline: "Warm artisan treats", tier: "growth", category: "Food & Cafe", colors: { primary: "#9a3412", secondary: "#fef3c7", background: "#fffaf3", surface: "#ffffff", text: "#2b1a12", muted: "#7c5a48", accent: "#d97706" }, fonts: { heading: "Merriweather", body: "Nunito Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "centered", hoverEffect: "lift", buttonShape: "pill", shadow: "soft", sectionSpacing: "normal" },
  spice: { label: "Spice market", tagline: "Earthy & vibrant", tier: "pro", category: "Food & Cafe", colors: { primary: "#9a3412", secondary: "#fff1e6", background: "#fff8f1", surface: "#ffffff", text: "#2b1a12", muted: "#7c5a48", accent: "#f59e0b" }, fonts: { heading: "Playfair Display", body: "Nunito Sans", scale: "balanced" }, radius: "large", cardStyle: "shadow", headerStyle: "centered" },
  monsoon: { label: "Monsoon blue", tagline: "Coastal calm", tier: "pro", category: "General", colors: { primary: "#1e40af", secondary: "#e0f2fe", background: "#f5f8ff", surface: "#ffffff", text: "#0f172a", muted: "#475569", accent: "#06b6d4" }, fonts: { heading: "Montserrat", body: "Work Sans", scale: "balanced" }, radius: "small", cardStyle: "flat", headerStyle: "classic" },
  boutique: { label: "Boutique", tagline: "Timeless minimalism", tier: "pro", category: "Fashion", colors: { primary: "#111111", secondary: "#f1ece3", background: "#faf7f2", surface: "#ffffff", text: "#111111", muted: "#6b6258", accent: "#b08d57" }, fonts: { heading: "Cormorant Garamond", body: "Lora", scale: "editorial" }, radius: "none", cardStyle: "flat", headerStyle: "minimal" },
  night: { label: "Night bazaar", tagline: "Bold evening glow", tier: "pro", category: "General", colors: { primary: "#facc15", secondary: "#374151", background: "#111827", surface: "#1f2937", text: "#f9fafb", muted: "#9ca3af", accent: "#fb7185" }, fonts: { heading: "Rubik", body: "DM Sans", scale: "balanced" }, radius: "large", cardStyle: "bordered", headerStyle: "classic" },
  malayalam: { label: "Malayalam", tagline: "Regional typography", tier: "pro", category: "General", colors: { primary: "#7c2d12", secondary: "#fef3c7", background: "#fffbeb", surface: "#ffffff", text: "#1c1917", muted: "#57534e", accent: "#15803d" }, fonts: { heading: "Manjari", body: "Noto Sans Malayalam", scale: "balanced" }, radius: "small", cardStyle: "bordered", headerStyle: "centered" },
};

/** Colour-only palettes (presets also change fonts and layout). */
export const PALETTES: { label: string; colors: Theme["colors"] }[] = [
  { label: "Banana leaf", colors: { primary: "#2f6f3e", secondary: "#ebf5eb", background: "#f6faf3", surface: "#ffffff", text: "#18261b", muted: "#55675a", accent: "#f2c14e" } },
  { label: "Kasavu", colors: { primary: "#8a6d1d", secondary: "#fbf6e5", background: "#fffdf7", surface: "#ffffff", text: "#2a2414", muted: "#6b604a", accent: "#c9a227" } },
  { label: "Backwater", colors: { primary: "#0f766e", secondary: "#e6faf8", background: "#f0fdfa", surface: "#ffffff", text: "#102a27", muted: "#4b635f", accent: "#f97316" } },
  { label: "Turmeric", colors: { primary: "#b45309", secondary: "#fef3c7", background: "#fffbeb", surface: "#ffffff", text: "#292017", muted: "#6b5b45", accent: "#16a34a" } },
  { label: "Peacock", colors: { primary: "#155e75", secondary: "#e6f6fb", background: "#f4fbfd", surface: "#ffffff", text: "#0c2530", muted: "#4a6470", accent: "#a21caf" } },
  { label: "Lotus", colors: { primary: "#be185d", secondary: "#fce7f3", background: "#fff7fa", surface: "#ffffff", text: "#2b1220", muted: "#6e5060", accent: "#0d9488" } },
  { label: "Charcoal", colors: { primary: "#f97316", secondary: "#27272a", background: "#18181b", surface: "#27272a", text: "#fafafa", muted: "#a1a1aa", accent: "#22d3ee" } },
  { label: "Paper", colors: { primary: "#262626", secondary: "#f5f5f5", background: "#fafafa", surface: "#ffffff", text: "#171717", muted: "#525252", accent: "#dc2626" } },
];

/** Starter text for common shop pages. Merchants must review it; it is not legal advice. */
export const PAGE_TEMPLATES: { slug: string; title: string; body: string }[] = [
  { slug: "about", title: "About us", body: "Tell shoppers who you are, what you sell and why.\n\n[Your story here]" },
  { slug: "shipping", title: "Shipping policy", body: "We deliver across [states you deliver to].\n\nOrders are packed within [1–2] working days and usually arrive in [3–7] working days.\n\nDelivery charges are shown at checkout before you place the order.\n\nYou will receive your courier and tracking number once the order is shipped." },
  { slug: "refunds", title: "Returns & refund policy", body: "If an item arrives damaged or wrong, contact us within [2] days of delivery with a photo.\n\nWe will replace the item or refund the amount within [7] working days of approving the return.\n\n[Items that cannot be returned, e.g. food or opened items]" },
  { slug: "privacy", title: "Privacy policy", body: "We collect your name, phone number, email and delivery address only to deliver your order and contact you about it.\n\nWe do not sell your details. Couriers receive only what they need to deliver.\n\nTo see or delete your details, contact us at [email or phone]." },
  { slug: "terms", title: "Terms & conditions", body: "Prices are in Indian rupees and include or exclude GST as shown at checkout.\n\nPayment is cash on delivery unless stated otherwise.\n\nWe may cancel an order if an item is out of stock; you will not be charged.\n\n[Business name, address, GSTIN]" },
  { slug: "contact", title: "Contact us", body: "Phone: [number]\nEmail: [email]\nAddress: [address]\n\nWe reply within [one working day]." },
];

export function applyPalette(theme: Theme, index: number): Theme {
  const p = PALETTES[index];
  return p ? { ...theme, preset: "custom", colors: { ...p.colors } } : theme;
}

export function applyPreset(theme: Theme, key: string): Theme {
  const p = PRESETS[key];
  if (!p) return theme;
  return {
    ...theme,
    preset: key,
    templateMeta: undefined,
    photoTemplate: undefined,
    colors: { ...p.colors },
    fonts: { ...theme.fonts, heading: p.fonts.heading, body: p.fonts.body, scale: p.fonts.scale },
    radius: p.radius,
    layout: {
      ...theme.layout,
      blueprint: p.blueprint ?? key,
      sectionSpacing: p.sectionSpacing ?? "normal",
      shadow: p.shadow ?? "soft",
      animation: "none",
    },
    grid: {
      ...theme.grid,
      layout: "grid",
      cardStyle: p.cardStyle,
      hoverEffect: p.hoverEffect ?? "lift",
      buttonShape: p.buttonShape ?? "theme",
      priceStyle: "default",
      buttonStyle: "solid",
      buttonColor: "",
      imageBackground: "",
    },
    header: { ...theme.header, style: p.headerStyle },
  };
}

export function defaultTheme(): Theme {
  return { ...themeSchema.parse({}), sections: defaultSections() };
}

/** Reads any stored JSON as a valid theme; anything malformed falls back to defaults. */
export function parseTheme(value: unknown): Theme {
  if (!value || typeof value !== "object" || Object.keys(value as object).length === 0) return defaultTheme();
  const parsed = themeSchema.safeParse(value);
  return parsed.success ? parsed.data : defaultTheme();
}

/** Image paths referenced by a theme (logo + section images), for signing. */
export function themeImagePaths(theme: Theme): string[] {
  return [theme.header.logoPath, ...theme.sections.map(s => s.imagePath)].filter((p): p is string => !!p);
}

// ---------- colour contrast (WCAG 2.1) ----------
function channel(c: number) { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
export function luminance(hexColor: string) {
  const n = parseInt(hexColor.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
export function contrastRatio(a: string, b: string) {
  const la = luminance(a), lb = luminance(b);
  const l1 = Math.max(la, lb), l2 = Math.min(la, lb);
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}
/** Black or white, whichever reads better on the given colour. */
export function readableOn(hexColor: string) {
  return contrastRatio(hexColor, "#ffffff") >= contrastRatio(hexColor, "#111111") ? "#ffffff" : "#111111";
}
export type ContrastWarning = { pair: string; ratio: number };
/** Pairs below WCAG AA (4.5:1 for text, 3:1 for buttons/large text). */
export function contrastWarnings(colors: Theme["colors"]): ContrastWarning[] {
  const checks: [string, string, string, number][] = [
    ["Text on background", colors.text, colors.background, 4.5],
    ["Text on cards", colors.text, colors.surface, 4.5],
    ["Secondary text on background", colors.muted, colors.background, 4.5],
    ["Button colour on background", colors.primary, colors.background, 3],
  ];
  return checks.filter(([, a, b, min]) => contrastRatio(a, b) < min).map(([pair, a, b]) => ({ pair, ratio: contrastRatio(a, b) }));
}

export function googleFontsHref(fonts: Pick<Theme["fonts"], "heading" | "body">) {
  const specs = [...new Set([fonts.heading, fonts.body])].map((f) => {
    const meta = FONT_META_MAP[f];
    return `family=${meta ? meta.googleSpec : `${f.replace(/ /g, "+")}:wght@400;500;600;700`}`;
  });
  return `https://fonts.googleapis.com/css2?${specs.join("&")}&display=swap`;
}

/** Canonical WCAG-aware hero heading color on a hero banner background. */
export function readableHeroHeadingColor(bannerBg: string, preferredTextColor: string): string {
  try {
    if (contrastRatio(preferredTextColor, bannerBg) >= 4.5) return preferredTextColor;
    return readableOn(bannerBg);
  } catch {
    return readableOn(bannerBg);
  }
}

/** Moves an item in a list (used by drag-and-drop and keyboard reordering). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return list;
  next.splice(to, 0, item);
  return next;
}

export function presetTier(presetKey: string): TemplateTier {
  if (FREE_PRESET_KEYS.has(presetKey)) return "free";
  return PRESETS[presetKey]?.tier ?? "pro";
}

export function canUsePresetForPlan(presetKey: string, planId: string | null | undefined): boolean {
  return isTierAllowedForPlan(presetTier(presetKey), planId);
}

export type { PlanViolation };

export function themeViolationsForPlan(theme: Theme, planId: string | null | undefined): PlanViolation[] {
  return evaluateThemePlanViolations(theme, planId, (k) => PRESETS[k]?.label ?? k);
}

/** Returns gated features for the given merchant plan (Free vs ₹249+ Paid plans) from the shared source of truth. */
export function themeFeaturesForPlan(theme: Theme, planId: string | null | undefined): string[] {
  return themeViolationsForPlan(theme, planId).map((v) => v.label);
}

/** Returns Premium customization features used by a theme that require a paid subscription. */
export function premiumThemeFeaturesUsed(theme: Theme): string[] {
  return themeViolationsForPlan(theme, "free").map((v) => v.label);
}

/** Strips gated design tokens while preserving merchant content, logo, sections, pages, and products. */
export function stripPremiumThemeFeatures(theme: Theme, allowGrowth = false): Theme {
  const keepPreset = allowGrowth || FREE_PRESET_KEYS.has(theme.preset);
  if (allowGrowth) {
    return {
      ...theme,
      preset: keepPreset ? theme.preset : "classic",
      layout: {
        ...theme.layout,
        animation: "none",
      },
    };
  }
  return {
    ...theme,
    preset: keepPreset ? theme.preset : "classic",
    templateMeta: theme.templateMeta?.tier === "free" ? theme.templateMeta : undefined,
    fonts: {
      ...theme.fonts,
      heading: FONT_META_MAP[theme.fonts.heading]?.tier === "free" ? theme.fonts.heading : "Space Grotesk",
      body: FONT_META_MAP[theme.fonts.body]?.tier === "free" ? theme.fonts.body : "DM Sans",
      scale: "balanced",
      productTitleSize: "base",
      productTitleWeight: "semibold",
    },
    layout: {
      ...theme.layout,
      sectionSpacing: theme.layout.sectionSpacing === "airy" ? "normal" : theme.layout.sectionSpacing,
      shadow: theme.layout.shadow === "elevated" ? "soft" : theme.layout.shadow,
      animation: "none",
    },
    grid: {
      ...theme.grid,
      layout: "grid",
      hoverEffect: theme.grid.hoverEffect === "none" ? "none" : "lift",
      priceStyle: "default",
      buttonStyle: "solid",
      buttonShape: "theme",
      buttonColor: "",
      imageBackground: "",
    },
  };
}
