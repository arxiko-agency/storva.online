/**
 * Maps the Store Editor's working state to the real storefront `Theme` (the JSON stored in
 * `store_themes.draft` / `published` and read by the public shop) and back.
 *
 * The editor never invents fields the shop cannot render: everything it edits is a field of
 * `Theme`. Fields the editor does not expose (header logo, section images, product pickers,
 * footer columns…) are carried through untouched in `base`, so saving never wipes them.
 */
import { FONT_CATALOG } from "./plan-features";
import {
  PRESETS,
  SECTION_LABELS,
  defaultTheme,
  newId,
  parseTheme,
  safeHref,
  type FontName,
  type SectionType,
  type Theme,
  type ThemeSection,
} from "./theme-rules";
import { toPhotoTemplateSnapshot, type PhotoTemplate } from "./photo-templates-types";

export type Density = "Compact" | "Balanced" | "Airy";
export type TypographyScale = "Compact" | "Balanced" | "Editorial";
export type ShadowDepth = "None" | "Subtle" | "Elevated";
export type AnimationPreset = "None" | "Fade" | "Slide";
export type HeaderLayout = "Left" | "Centered" | "Minimal";
export type GridCardStyle = "Clean" | "Bordered" | "Elevated";
export type HoverEffect = "Zoom" | "Lift" | "None";
export type ImageFit = "Cover" | "Contain";
export type LinkType = "Page" | "Collection" | "External";

export type NavLinkItem = { id: string; placement: "menu" | "footer"; label: string; type: LinkType; href: string };

export type StorefrontSection = {
  id: string;
  type: SectionType;
  /** Human label shown in the editor (derived from `type`). */
  kind: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  visible: boolean;
  /** The stored section, so fields the editor does not show (image, body, items…) survive a save. */
  raw: ThemeSection;
};

export type CustomPage = { id: string; title: string; slug: string; body: string; showInFooter: boolean };

export type DesignState = {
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
  titleSizePx: number;
  textSizePx: number;
  radius: number;
  density: Density;
  typographyScale: TypographyScale;
  shadowDepth: ShadowDepth;
  animationPreset: AnimationPreset;
  animations: boolean;
  links: NavLinkItem[];
  headerLayout: HeaderLayout;
  logoHeight: number;
  stickyHeader: boolean;
  announcementEnabled: boolean;
  announcementText: string;
  sections: StorefrontSection[];
  gridLayout: "Grid" | "List";
  gridColumns: 2 | 3 | 4;
  cardStyle: GridCardStyle;
  hoverEffect: HoverEffect;
  imageFit: ImageFit;
  pages: CustomPage[];
  footerBio: string;
  instagramUrl: string;
  whatsappPhone: string;
  contactEmail: string;
  copyrightText: string;
  /** The full stored theme this state was loaded from; unexposed fields are preserved from it. */
  base: Theme;
};

// ---------- fonts ----------
export const FONT_STACKS: Record<FontName, string> = Object.fromEntries(
  FONT_CATALOG.map((f) => [f.name, f.stack]),
) as Record<FontName, string>;

/** Only fonts the storefront can load are offered, so a saved theme always validates. */
export const FONT_CHOICES = FONT_CATALOG.map((f) => ({ label: f.name, value: f.stack }));

export function fontNameFromStack(stack: string, fallback: FontName): FontName {
  const first = stack.split(",")[0]?.trim().replace(/^['"]|['"]$/g, "") ?? "";
  return FONT_CATALOG.some((f) => f.name === first) ? (first as FontName) : fallback;
}

// ---------- small enum maps ----------
const RADIUS_PX = { none: 0, small: 6, large: 14 } as const;
export function radiusToPx(r: Theme["radius"]): number { return RADIUS_PX[r]; }
export function pxToRadius(px: number): Theme["radius"] { return px <= 2 ? "none" : px <= 9 ? "small" : "large"; }

const LOGO_PX = { sm: 22, md: 32, lg: 46 } as const;
export function logoSizeToPx(s: Theme["header"]["logoSize"]): number { return LOGO_PX[s]; }
export function pxToLogoSize(px: number): Theme["header"]["logoSize"] { return px <= 26 ? "sm" : px <= 38 ? "md" : "lg"; }

const DENSITY_TO: Record<Density, Theme["layout"]["sectionSpacing"]> = { Compact: "compact", Balanced: "normal", Airy: "airy" };
const DENSITY_FROM: Record<Theme["layout"]["sectionSpacing"], Density> = { compact: "Compact", normal: "Balanced", airy: "Airy" };
const SCALE_TO: Record<TypographyScale, Theme["fonts"]["scale"]> = { Compact: "compact", Balanced: "balanced", Editorial: "editorial" };
const SCALE_FROM: Record<Theme["fonts"]["scale"], TypographyScale> = { compact: "Compact", balanced: "Balanced", editorial: "Editorial" };
const SHADOW_TO: Record<ShadowDepth, Theme["layout"]["shadow"]> = { None: "none", Subtle: "soft", Elevated: "elevated" };
const SHADOW_FROM: Record<Theme["layout"]["shadow"], ShadowDepth> = { none: "None", soft: "Subtle", elevated: "Elevated" };
const ANIM_TO: Record<AnimationPreset, Theme["layout"]["animation"]> = { None: "none", Fade: "fade", Slide: "slide" };
const ANIM_FROM: Record<Theme["layout"]["animation"], AnimationPreset> = { none: "None", fade: "Fade", slide: "Slide" };
const HEADER_TO: Record<HeaderLayout, Theme["header"]["style"]> = { Left: "classic", Centered: "centered", Minimal: "minimal" };
const HEADER_FROM: Record<Theme["header"]["style"], HeaderLayout> = { classic: "Left", centered: "Centered", minimal: "Minimal" };
const CARD_TO: Record<GridCardStyle, Theme["grid"]["cardStyle"]> = { Clean: "flat", Bordered: "bordered", Elevated: "shadow" };
const CARD_FROM: Record<Theme["grid"]["cardStyle"], GridCardStyle> = { flat: "Clean", bordered: "Bordered", shadow: "Elevated" };
const HOVER_TO: Record<HoverEffect, Theme["grid"]["hoverEffect"]> = { Zoom: "zoom", Lift: "lift", None: "none" };
const HOVER_FROM: Record<Theme["grid"]["hoverEffect"], HoverEffect> = { zoom: "Zoom", lift: "Lift", none: "None", glow: "Lift" };

// ---------- links ----------
const LINK_TYPE_TO: Record<LinkType, Theme["nav"]["links"][number]["type"]> = { Page: "page", Collection: "category", External: "external" };

function menuLinkFromTheme(l: Theme["nav"]["links"][number]): NavLinkItem {
  const type: LinkType = l.type === "external" ? "External" : l.type === "category" ? "Collection" : "Page";
  return { id: l.id, placement: "menu", label: l.label, type, href: l.type === "page" ? `/${l.target}` : l.target };
}

function footerLinkFromTheme(l: Theme["footer"]["links"][number]): NavLinkItem {
  const external = /^https?:/i.test(l.url);
  return { id: l.id, placement: "footer", label: l.label, type: external ? "External" : "Page", href: l.url };
}

const slugOf = (href: string) => href.trim().replace(/^\/+/, "").toLowerCase();

// ---------- sections ----------
function sectionFromTheme(s: ThemeSection): StorefrontSection {
  return { id: s.id, type: s.type, kind: SECTION_LABELS[s.type], title: s.title, subtitle: s.subtitle, ctaLabel: s.ctaLabel, visible: s.enabled, raw: s };
}

export function newSection(type: SectionType = "banner"): StorefrontSection {
  const raw: ThemeSection = {
    id: newId("s"), type, enabled: true, title: "", subtitle: "", body: "", imagePath: "", ctaLabel: "", ctaHref: "",
    category: "", limit: 8, productIds: [], items: [],
  };
  return sectionFromTheme(raw);
}

// ---------- theme <-> design ----------
export function themeToDesign(input: unknown): DesignState {
  const t = parseTheme(input);
  const preset = PRESETS[t.preset];
  const columns = Math.min(4, Math.max(2, t.grid.columnsDesktop)) as 2 | 3 | 4;
  return {
    presetName: preset?.label ?? "Custom",
    brandColor: t.colors.primary,
    secondaryColor: t.colors.secondary,
    accentColor: t.colors.accent,
    bgColor: t.colors.background,
    surfaceColor: t.colors.surface,
    textColor: t.colors.text,
    mutedTextColor: t.colors.muted,
    buttonColor: t.grid.buttonColor || t.colors.primary,
    imageBgColor: t.grid.imageBackground || t.colors.secondary,
    headingFont: FONT_STACKS[t.fonts.heading],
    bodyFont: FONT_STACKS[t.fonts.body],
    titleSizePx: t.fonts.titleSizePx ?? 28,
    textSizePx: t.fonts.textSizePx ?? 15,
    radius: radiusToPx(t.radius),
    density: DENSITY_FROM[t.layout.sectionSpacing],
    typographyScale: SCALE_FROM[t.fonts.scale],
    shadowDepth: SHADOW_FROM[t.layout.shadow],
    animationPreset: ANIM_FROM[t.layout.animation],
    animations: t.layout.animation !== "none",
    links: [...t.nav.links.map(menuLinkFromTheme), ...t.footer.links.map(footerLinkFromTheme)],
    headerLayout: HEADER_FROM[t.header.style],
    logoHeight: logoSizeToPx(t.header.logoSize),
    stickyHeader: t.header.sticky,
    announcementEnabled: t.header.announcement.enabled,
    announcementText: t.header.announcement.text,
    sections: t.sections.map(sectionFromTheme),
    gridLayout: t.grid.layout === "list" ? "List" : "Grid",
    gridColumns: columns,
    cardStyle: CARD_FROM[t.grid.cardStyle],
    hoverEffect: HOVER_FROM[t.grid.hoverEffect],
    imageFit: t.grid.imageFit === "contain" ? "Contain" : "Cover",
    pages: t.pages.map((p) => ({ id: p.id, title: p.title, slug: `/${p.slug}`, body: p.body, showInFooter: p.showInFooter })),
    footerBio: t.footer.about,
    instagramUrl: t.footer.socials.instagram,
    whatsappPhone: t.footer.socials.whatsapp,
    contactEmail: t.footer.email,
    copyrightText: t.footer.copyright,
    base: t,
  };
}

/** Builds the stored theme from the editor state. The result is NOT yet validated: run it through `validateDesign`. */
export function designToTheme(d: DesignState): Theme {
  const b = d.base;
  const menu = d.links.filter((l) => l.placement === "menu");
  const footer = d.links.filter((l) => l.placement === "footer");
  const baseColumns = Math.min(4, Math.max(2, b.grid.columnsDesktop));
  const presetKey = Object.entries(PRESETS).find(([, p]) => p.label === d.presetName)?.[0];
  return {
    ...b,
    preset: presetKey ?? (d.presetName === "Custom" ? b.preset : "custom"),
    colors: {
      primary: d.brandColor, secondary: d.secondaryColor, background: d.bgColor, surface: d.surfaceColor,
      text: d.textColor, muted: d.mutedTextColor, accent: d.accentColor,
    },
    fonts: {
      ...b.fonts,
      heading: fontNameFromStack(d.headingFont, b.fonts.heading),
      body: fontNameFromStack(d.bodyFont, b.fonts.body),
      titleSizePx: d.titleSizePx,
      textSizePx: d.textSizePx,
      scale: SCALE_TO[d.typographyScale],
    },
    radius: pxToRadius(d.radius),
    layout: {
      ...b.layout,
      sectionSpacing: DENSITY_TO[d.density],
      shadow: SHADOW_TO[d.shadowDepth],
      animation: d.animations ? (d.animationPreset === "None" ? "fade" : ANIM_TO[d.animationPreset]) : "none",
    },
    header: {
      ...b.header,
      style: HEADER_TO[d.headerLayout],
      logoSize: pxToLogoSize(d.logoHeight),
      sticky: d.stickyHeader,
      announcement: { ...b.header.announcement, enabled: d.announcementEnabled, text: d.announcementText.trim() },
    },
    nav: {
      ...b.nav,
      links: menu.map((l) => ({
        id: l.id.replace(/[^a-z0-9-]/gi, "-").toLowerCase().slice(0, 40) || newId("l"),
        label: l.label.trim(),
        type: LINK_TYPE_TO[l.type],
        target: l.type === "Page" ? slugOf(l.href) : l.href.trim(),
      })),
    },
    sections: d.sections.map((s) => ({ ...s.raw, id: s.id, type: s.type, enabled: s.visible, title: s.title, subtitle: s.subtitle, ctaLabel: s.ctaLabel })),
    grid: {
      ...b.grid,
      layout: d.gridLayout === "List" ? "list" : b.grid.layout === "list" ? "grid" : b.grid.layout,
      columnsDesktop: d.gridColumns === baseColumns ? b.grid.columnsDesktop : d.gridColumns,
      cardStyle: CARD_TO[d.cardStyle],
      hoverEffect: HOVER_FROM[b.grid.hoverEffect] === d.hoverEffect ? b.grid.hoverEffect : HOVER_TO[d.hoverEffect],
      imageFit: d.imageFit === "Contain" ? "contain" : "cover",
      // An empty value means "follow the theme colour"; only store a real override.
      buttonColor: d.buttonColor.toLowerCase() === d.brandColor.toLowerCase() ? "" : d.buttonColor,
      imageBackground: d.imageBgColor.toLowerCase() === d.secondaryColor.toLowerCase() ? "" : d.imageBgColor,
    },
    footer: {
      ...b.footer,
      about: d.footerBio.trim(),
      email: d.contactEmail.trim(),
      copyright: d.copyrightText.trim(),
      socials: { ...b.footer.socials, instagram: d.instagramUrl.trim(), whatsapp: d.whatsappPhone.replace(/\D/g, "").slice(0, 15) },
      links: footer.map((l) => ({
        id: l.id.replace(/[^a-z0-9-]/gi, "-").toLowerCase().slice(0, 40) || newId("f"),
        label: l.label.trim(),
        url: l.type === "Page" ? `/${slugOf(l.href)}` : l.href.trim(),
      })),
    },
    pages: d.pages.map((p) => ({ id: p.id, slug: slugOf(p.slug), title: p.title.trim(), body: p.body, showInFooter: p.showInFooter })),
  };
}

export type DesignIssue = { path: string; message: string };

/** Friendly pre-save checks that mirror the server's schema, so errors show next to the edit, not after a failed save. */
export function designIssues(d: DesignState): DesignIssue[] {
  const issues: DesignIssue[] = [];
  const slugRe = /^[a-z0-9-]{1,40}$/;
  const seen = new Set<string>();
  for (const p of d.pages) {
    const slug = slugOf(p.slug);
    if (!p.title.trim()) issues.push({ path: "pages", message: "Every page needs a title." });
    if (!slugRe.test(slug)) issues.push({ path: "pages", message: `Page address "${p.slug}" must use lowercase letters, numbers and dashes.` });
    if (seen.has(slug)) issues.push({ path: "pages", message: `Two pages use the address "/${slug}".` });
    seen.add(slug);
  }
  for (const l of d.links) {
    if (!l.label.trim()) issues.push({ path: "links", message: "Every menu or footer link needs a label." });
    if (l.type === "External" && safeHref(l.href) === null) issues.push({ path: "links", message: `"${l.label || "Link"}" must start with https://.` });
    if (l.placement === "menu" && l.type === "Page" && !seen.has(slugOf(l.href))) issues.push({ path: "links", message: `Menu link "${l.label}" points to a page that does not exist.` });
  }
  for (const sec of d.sections) {
    if (sec.raw.ctaHref && safeHref(sec.raw.ctaHref) === null) issues.push({ path: "sections", message: `"${sec.kind}" button link must start with https://, / or #.` });
  }
  if (d.instagramUrl.trim() && safeHref(d.instagramUrl) === null) issues.push({ path: "social", message: "Instagram link must start with https://." });
  if (d.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contactEmail.trim())) issues.push({ path: "social", message: "Support email looks invalid." });
  if (d.whatsappPhone.replace(/\D/g, "").length > 15) issues.push({ path: "social", message: "WhatsApp number is too long." });
  return issues;
}

// ---------- photo template -> theme ----------
const SECTION_FROM_PHOTO: Partial<Record<PhotoTemplate["sections"][number]["kind"], SectionType>> = {
  hero: "hero", products: "featured", categories: "categories", "split-banner": "banner", editorial: "text",
  testimonials: "testimonials", journal: "text", trust: "text", newsletter: "banner", text: "text", gallery: "categories", contact: "contact",
};

function nearestFont(stack: string, fallback: FontName): FontName {
  return fontNameFromStack(stack, fallback);
}

/**
 * Applies a Photo Template's look to the stored theme. The live shop renders `Theme`, so the
 * template's palette, fonts, header, announcement text and section copy are carried over; its
 * screenshot imagery is not (no image is uploaded on the merchant's behalf).
 */
export function photoTemplateToDesign(tpl: PhotoTemplate, current: DesignState): DesignState {
  const s = tpl.style;
  const hexOr = (v: string | undefined, fb: string) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fb);
  const radius = s.radius <= 2 ? 0 : s.radius <= 9 ? 6 : 14;
  const announcement = tpl.sections.find((x) => x.kind === "announcement" && x.visible);
  const header = tpl.sections.find((x) => x.kind === "header");
  const sections: StorefrontSection[] = [];
  for (const sec of tpl.sections) {
    const type = SECTION_FROM_PHOTO[sec.kind];
    if (!type || !sec.visible) continue;
    const base = newSection(type);
    sections.push({
      ...base,
      title: (sec.title || "").slice(0, 120),
      subtitle: (sec.subtitle ?? "").slice(0, 240),
      ctaLabel: (sec.ctaLabel ?? "").slice(0, 40),
      raw: { ...base.raw, title: (sec.title || "").slice(0, 120), subtitle: (sec.subtitle ?? "").slice(0, 240), ctaLabel: (sec.ctaLabel ?? "").slice(0, 40) },
    });
  }
  const keepSections = sections.length ? sections : current.sections;
  const cleanDefaults = defaultTheme();
  const nextBrand = hexOr(s.accent, current.brandColor);
  const nextSecondary = hexOr(s.accentSoft, current.secondaryColor);

  // Never leak prior paid presets/card styling (such as "spice" or custom hover/button tokens) when applying a Photo Template.
  const cleanBase: Theme = {
    ...current.base,
    preset: "classic",
    templateMeta: { id: tpl.id, name: tpl.name, tier: tpl.tier },
    photoTemplate: toPhotoTemplateSnapshot(tpl),
    fonts: {
      ...cleanDefaults.fonts,
      heading: nearestFont(s.headingFont, "Space Grotesk"),
      body: nearestFont(s.bodyFont, "DM Sans"),
      titleSizePx: s.titleSizePx ?? 28,
      textSizePx: s.textSizePx ?? 15,
    },
    layout: {
      ...cleanDefaults.layout,
      sectionSpacing: "normal",
      shadow: current.base.layout.shadow === "elevated" ? "soft" : current.base.layout.shadow,
      animation: "none",
    },
    grid: {
      ...cleanDefaults.grid,
      cardStyle: current.base.grid.cardStyle,
    },
  };

  return {
    ...current,
    presetName: "STORVA Signature",
    brandColor: nextBrand,
    secondaryColor: nextSecondary,
    accentColor: nextBrand,
    bgColor: hexOr(s.background, current.bgColor),
    surfaceColor: hexOr(s.surface, current.surfaceColor),
    textColor: hexOr(s.text, current.textColor),
    mutedTextColor: hexOr(s.mutedText, current.mutedTextColor),
    buttonColor: nextBrand,
    imageBgColor: nextSecondary,
    headingFont: FONT_STACKS[nearestFont(s.headingFont, "Space Grotesk")],
    bodyFont: FONT_STACKS[nearestFont(s.bodyFont, "DM Sans")],
    titleSizePx: s.titleSizePx ?? 28,
    textSizePx: s.textSizePx ?? 15,
    radius,
    density: "Balanced",
    typographyScale: "Balanced",
    shadowDepth: cleanBase.layout.shadow === "none" ? "None" : "Subtle",
    animationPreset: "None",
    animations: false,
    gridLayout: "Grid",
    hoverEffect: "Lift",
    announcementEnabled: !!announcement,
    announcementText: announcement ? (announcement.title || announcement.subtitle || "").slice(0, 140) : current.announcementText,
    headerLayout: header?.layout === "centered" ? "Centered" : header?.layout === "minimal" ? "Minimal" : current.headerLayout,
    sections: keepSections,
    base: cleanBase,
  };
}
