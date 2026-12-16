import type { TemplateTier, Theme } from "./theme-rules";

export type FontGroup = "Modern" | "Elegant" | "Playful" | "Classic" | "Bold";

export const FONT_GROUPS: readonly FontGroup[] = [
  "Modern",
  "Elegant",
  "Playful",
  "Classic",
  "Bold",
];

export type FontMeta = {
  name: (typeof ALL_FONT_NAMES)[number];
  stack: string;
  group: FontGroup;
  tier: "free" | "growth";
  googleSpec: string;
  sample: string;
};

export const ALL_FONT_NAMES = [
  "DM Sans",
  "Space Grotesk",
  "Work Sans",
  "Inter",
  "Plus Jakarta Sans",
  "Manrope",
  "Outfit",
  "Playfair Display",
  "Cormorant Garamond",
  "Lora",
  "Fraunces",
  "Rubik",
  "Nunito Sans",
  "Poppins",
  "Merriweather",
  "Manjari",
  "Noto Sans Malayalam",
  "Syne",
  "Montserrat",
] as const;

export type FontName = (typeof ALL_FONT_NAMES)[number];

/** Single source of truth for all fonts, groupings, Google specs, and Free vs Premium gating. */
export const FONT_CATALOG: FontMeta[] = [
  // Modern
  { name: "DM Sans", stack: "'DM Sans', sans-serif", group: "Modern", tier: "free", googleSpec: "DM+Sans:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Inter", stack: "'Inter', sans-serif", group: "Modern", tier: "free", googleSpec: "Inter:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Plus Jakarta Sans", stack: "'Plus Jakarta Sans', sans-serif", group: "Modern", tier: "free", googleSpec: "Plus+Jakarta+Sans:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Work Sans", stack: "'Work Sans', sans-serif", group: "Modern", tier: "free", googleSpec: "Work+Sans:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Space Grotesk", stack: "'Space Grotesk', sans-serif", group: "Modern", tier: "free", googleSpec: "Space+Grotesk:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Manrope", stack: "'Manrope', sans-serif", group: "Modern", tier: "growth", googleSpec: "Manrope:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Outfit", stack: "'Outfit', sans-serif", group: "Modern", tier: "growth", googleSpec: "Outfit:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },

  // Elegant
  { name: "Playfair Display", stack: "'Playfair Display', Georgia, serif", group: "Elegant", tier: "free", googleSpec: "Playfair+Display:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Cormorant Garamond", stack: "'Cormorant Garamond', Georgia, serif", group: "Elegant", tier: "free", googleSpec: "Cormorant+Garamond:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Lora", stack: "'Lora', Georgia, serif", group: "Elegant", tier: "free", googleSpec: "Lora:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Fraunces", stack: "'Fraunces', Georgia, serif", group: "Elegant", tier: "growth", googleSpec: "Fraunces:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },

  // Playful
  { name: "Rubik", stack: "'Rubik', sans-serif", group: "Playful", tier: "free", googleSpec: "Rubik:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Nunito Sans", stack: "'Nunito Sans', sans-serif", group: "Playful", tier: "free", googleSpec: "Nunito+Sans:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Poppins", stack: "'Poppins', sans-serif", group: "Playful", tier: "growth", googleSpec: "Poppins:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },

  // Classic
  { name: "Merriweather", stack: "'Merriweather', Georgia, serif", group: "Classic", tier: "free", googleSpec: "Merriweather:wght@400;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Manjari", stack: "'Manjari', sans-serif", group: "Classic", tier: "free", googleSpec: "Manjari:wght@400;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Noto Sans Malayalam", stack: "'Noto Sans Malayalam', sans-serif", group: "Classic", tier: "free", googleSpec: "Noto+Sans+Malayalam:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },

  // Bold
  { name: "Syne", stack: "'Syne', sans-serif", group: "Bold", tier: "free", googleSpec: "Syne:wght@500;600;700", sample: "Aa — Fresh coffee & snacks" },
  { name: "Montserrat", stack: "'Montserrat', sans-serif", group: "Bold", tier: "free", googleSpec: "Montserrat:wght@400;500;600;700", sample: "Aa — Fresh coffee & snacks" },
];

export const FONT_META_MAP: Record<FontName, FontMeta> = Object.fromEntries(
  FONT_CATALOG.map((f) => [f.name, f]),
) as Record<FontName, FontMeta>;

export function extractFontFamilyName(stackOrName: string): string {
  const first = stackOrName.split(",")[0]?.trim() ?? "";
  return first.replace(/^['"]|['"]$/g, "");
}

export function isFontPremium(stackOrName: string): boolean {
  const name = extractFontFamilyName(stackOrName) as FontName;
  const meta = FONT_META_MAP[name];
  return Boolean(meta && meta.tier !== "free");
}

export type FontSizePresetKey = "small" | "medium" | "large" | "xlarge";

export const TITLE_SIZE_PRESETS: Record<FontSizePresetKey, { label: string; px: number }> = {
  small: { label: "Small", px: 22 },
  medium: { label: "Medium", px: 28 },
  large: { label: "Large", px: 34 },
  xlarge: { label: "Extra large", px: 40 },
};

export const TEXT_SIZE_PRESETS: Record<FontSizePresetKey, { label: string; px: number }> = {
  small: { label: "Small", px: 13 },
  medium: { label: "Medium", px: 15 },
  large: { label: "Large", px: 17 },
  xlarge: { label: "Extra large", px: 19 },
};

export function matchingSizePreset(
  px: number,
  presets: Record<FontSizePresetKey, { label: string; px: number }>,
): FontSizePresetKey | "custom" {
  for (const k of ["small", "medium", "large", "xlarge"] as const) {
    if (presets[k].px === px) return k;
  }
  return "custom";
}

export type StyleColorPreset = {
  id: "coffee" | "fresh_green" | "ocean" | "sunset" | "dark_mode";
  label: string;
  description: string;
  accent: string;
  accentSoft: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
};

/** One-tap contrast-verified color presets for the Style tab & Look tab. */
export const STYLE_COLOR_PRESETS: StyleColorPreset[] = [
  {
    id: "coffee",
    label: "Coffee",
    description: "Warm espresso & roasted cream",
    accent: "#6f4e37",
    accentSoft: "#423026",
    background: "#f9f5f0",
    surface: "#ffffff",
    text: "#241914",
    muted: "#6b5549",
  },
  {
    id: "fresh_green",
    label: "Fresh green",
    description: "Crisp leaf green & clean white",
    accent: "#14532d",
    accentSoft: "#e7f3ec",
    background: "#f7faf7",
    surface: "#ffffff",
    text: "#111c14",
    muted: "#48604f",
  },
  {
    id: "ocean",
    label: "Ocean",
    description: "Calm coastal blue & bright surf",
    accent: "#0369a1",
    accentSoft: "#e0f2fe",
    background: "#f5faff",
    surface: "#ffffff",
    text: "#0c1b2a",
    muted: "#475d72",
  },
  {
    id: "sunset",
    label: "Sunset",
    description: "Warm terracotta & golden peach",
    accent: "#c2410c",
    accentSoft: "#ffedd5",
    background: "#fffaf5",
    surface: "#ffffff",
    text: "#29150c",
    muted: "#704d3d",
  },
  {
    id: "dark_mode",
    label: "Dark mode",
    description: "Sleek obsidian dark theme",
    accent: "#10b981",
    accentSoft: "#1f2937",
    background: "#111827",
    surface: "#1f2937",
    text: "#f9fafb",
    muted: "#cbd5e1",
  },
];

/** Single source of truth for Free-allowed theme presets. */
export const FREE_PRESET_KEYS = new Set([
  "classic",
  "minimal_premium",
  "general_retail",
  "nord_stone",
  "fresh_harvest",
  "purelis_botanical",
  "simply_living",
  "custom",
]);

export function isPaidPlan(planId: string | null | undefined): boolean {
  return Boolean(planId && planId !== "free");
}

export function isProPlan(planId: string | null | undefined): boolean {
  return planId === "pro" || planId === "enterprise";
}

export function isTierAllowedForPlan(
  tier: TemplateTier,
  planId: string | null | undefined,
): boolean {
  if (tier === "free") return true;
  if (tier === "growth") return isPaidPlan(planId);
  return isPaidPlan(planId); // Paid Growth (₹249+) & Pro (₹899+) unlock paid storefront templates
}

export type PlanViolationRevertKey =
  | "preset"
  | "templateMeta"
  | "headingFont"
  | "bodyFont"
  | "animation"
  | "shadow"
  | "sectionSpacing"
  | "typographyScale"
  | "productTitleWeight"
  | "productTitleSize"
  | "gridLayout"
  | "hoverEffect"
  | "priceStyle"
  | "buttonStyle"
  | "buttonShape"
  | "buttonColor"
  | "imageBackground";

export type PlanViolation = {
  id: string;
  label: string;
  requiredTier: "Growth" | "Pro";
  revertKey: PlanViolationRevertKey;
  revertLabel: string;
};

/**
 * Evaluates a theme against the user's subscription plan from ONE canonical set of rules.
 * Flags ONLY options that actually hold non-free values so untouched Free defaults never trigger errors.
 */
export function evaluateThemePlanViolations(
  theme: Theme,
  planId: string | null | undefined,
  presetLabelLookup?: (key: string) => string,
): PlanViolation[] {
  if (isProPlan(planId)) return [];
  const isGrowth = planId === "growth" || planId === "starter";
  const violations: PlanViolation[] = [];

  if (isGrowth) {
    if (theme.layout.animation !== "none") {
      violations.push({
        id: "animation",
        label: "Storefront animations",
        requiredTier: "Pro",
        revertKey: "animation",
        revertLabel: "Change to free option",
      });
    }
    return violations;
  }

  // Free plan checks
  if (!FREE_PRESET_KEYS.has(theme.preset)) {
    const label = presetLabelLookup?.(theme.preset) ?? theme.preset;
    violations.push({
      id: "preset",
      label: `Premium theme (${label})`,
      requiredTier: "Growth",
      revertKey: "preset",
      revertLabel: "Change to free option",
    });
  }

  if (theme.templateMeta && theme.templateMeta.tier !== "free") {
    violations.push({
      id: "templateMeta",
      label: `Premium template (${theme.templateMeta.name})`,
      requiredTier: theme.templateMeta.tier === "pro" ? "Pro" : "Growth",
      revertKey: "templateMeta",
      revertLabel: "Change to free option",
    });
  }

  if (isFontPremium(theme.fonts.heading)) {
    violations.push({
      id: "headingFont",
      label: `Premium title font (${theme.fonts.heading})`,
      requiredTier: "Growth",
      revertKey: "headingFont",
      revertLabel: "Change to free option",
    });
  }

  if (isFontPremium(theme.fonts.body)) {
    violations.push({
      id: "bodyFont",
      label: `Premium text font (${theme.fonts.body})`,
      requiredTier: "Growth",
      revertKey: "bodyFont",
      revertLabel: "Change to free option",
    });
  }

  if (theme.layout.animation !== "none") {
    violations.push({
      id: "animation",
      label: "Storefront animations",
      requiredTier: "Pro",
      revertKey: "animation",
      revertLabel: "Change to free option",
    });
  }

  if (theme.layout.shadow === "elevated") {
    violations.push({
      id: "shadow",
      label: "Elevated card shadows",
      requiredTier: "Growth",
      revertKey: "shadow",
      revertLabel: "Change to free option",
    });
  }

  if (theme.layout.sectionSpacing === "airy") {
    violations.push({
      id: "sectionSpacing",
      label: "Editorial section spacing",
      requiredTier: "Growth",
      revertKey: "sectionSpacing",
      revertLabel: "Change to free option",
    });
  }

  if (theme.fonts.scale !== "balanced") {
    violations.push({
      id: "typographyScale",
      label: `Typography scale (${theme.fonts.scale})`,
      requiredTier: "Growth",
      revertKey: "typographyScale",
      revertLabel: "Change to free option",
    });
  }

  if (theme.fonts.productTitleSize !== "base") {
    violations.push({
      id: "productTitleSize",
      label: `Product title card size (${theme.fonts.productTitleSize})`,
      requiredTier: "Growth",
      revertKey: "productTitleSize",
      revertLabel: "Change to free option",
    });
  }

  if (theme.fonts.productTitleWeight !== "semibold") {
    violations.push({
      id: "productTitleWeight",
      label: `Product title weight (${theme.fonts.productTitleWeight})`,
      requiredTier: "Growth",
      revertKey: "productTitleWeight",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.layout === "list") {
    violations.push({
      id: "gridLayout",
      label: "List product view",
      requiredTier: "Growth",
      revertKey: "gridLayout",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.hoverEffect === "zoom" || theme.grid.hoverEffect === "glow") {
    violations.push({
      id: "hoverEffect",
      label: `Card hover effect (${theme.grid.hoverEffect})`,
      requiredTier: "Growth",
      revertKey: "hoverEffect",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.priceStyle !== "default") {
    violations.push({
      id: "priceStyle",
      label: `Custom price badge style (${theme.grid.priceStyle})`,
      requiredTier: "Growth",
      revertKey: "priceStyle",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.buttonStyle !== "solid") {
    violations.push({
      id: "buttonStyle",
      label: `Custom card button style (${theme.grid.buttonStyle})`,
      requiredTier: "Growth",
      revertKey: "buttonStyle",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.buttonShape !== "theme") {
    violations.push({
      id: "buttonShape",
      label: `Custom button shape (${theme.grid.buttonShape})`,
      requiredTier: "Growth",
      revertKey: "buttonShape",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.buttonColor) {
    violations.push({
      id: "buttonColor",
      label: "Custom product card button colour",
      requiredTier: "Growth",
      revertKey: "buttonColor",
      revertLabel: "Change to free option",
    });
  }

  if (theme.grid.imageBackground) {
    violations.push({
      id: "imageBackground",
      label: "Custom product image background",
      requiredTier: "Growth",
      revertKey: "imageBackground",
      revertLabel: "Change to free option",
    });
  }

  return violations;
}

/** Reverts a single plan violation back to its exact Free-tier default cleanly. */
export function revertThemeViolation(theme: Theme, key: PlanViolationRevertKey): Theme {
  switch (key) {
    case "preset":
      return { ...theme, preset: "classic" };
    case "templateMeta":
      return { ...theme, templateMeta: undefined, photoTemplate: undefined };
    case "headingFont":
      return { ...theme, fonts: { ...theme.fonts, heading: "Space Grotesk" } };
    case "bodyFont":
      return { ...theme, fonts: { ...theme.fonts, body: "DM Sans" } };
    case "animation":
      return { ...theme, layout: { ...theme.layout, animation: "none" } };
    case "shadow":
      return { ...theme, layout: { ...theme.layout, shadow: "soft" } };
    case "sectionSpacing":
      return { ...theme, layout: { ...theme.layout, sectionSpacing: "normal" } };
    case "typographyScale":
      return { ...theme, fonts: { ...theme.fonts, scale: "balanced" } };
    case "productTitleSize":
      return { ...theme, fonts: { ...theme.fonts, productTitleSize: "base" } };
    case "productTitleWeight":
      return { ...theme, fonts: { ...theme.fonts, productTitleWeight: "semibold" } };
    case "gridLayout":
      return { ...theme, grid: { ...theme.grid, layout: "grid" } };
    case "hoverEffect":
      return { ...theme, grid: { ...theme.grid, hoverEffect: "lift" } };
    case "priceStyle":
      return { ...theme, grid: { ...theme.grid, priceStyle: "default" } };
    case "buttonStyle":
      return { ...theme, grid: { ...theme.grid, buttonStyle: "solid" } };
    case "buttonShape":
      return { ...theme, grid: { ...theme.grid, buttonShape: "theme" } };
    case "buttonColor":
      return { ...theme, grid: { ...theme.grid, buttonColor: "" } };
    case "imageBackground":
      return { ...theme, grid: { ...theme.grid, imageBackground: "" } };
  }
}
