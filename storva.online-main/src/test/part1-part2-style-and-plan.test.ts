import { describe, expect, it } from "vitest";

import {
  designToTheme,
  photoTemplateToDesign,
  themeToDesign,
} from "@/lib/design-adapter";
import {
  clonePhotoTemplate,
  PHOTO_TEMPLATES,
} from "@/lib/photo-templates";
import { I18N_MESSAGES, tEditor } from "@/lib/i18n";
import {
  hydratePhotoTemplate,
  isProductSample,
} from "@/lib/photo-templates-types";
import {
  FONT_CATALOG,
  FONT_GROUPS,
  FREE_PRESET_KEYS,
  matchingSizePreset,
  revertThemeViolation,
  STYLE_COLOR_PRESETS,
  TEXT_SIZE_PRESETS,
  TITLE_SIZE_PRESETS,
} from "@/lib/plan-features";
import {
  applyPreset,
  contrastRatio,
  contrastWarnings,
  defaultTheme,
  googleFontsHref,
  parseTheme,
  PRESETS,
  presetTier,
  readableHeroHeadingColor,
  themeFeaturesForPlan,
  themeViolationsForPlan,
} from "@/lib/theme-rules";

describe("PART 1 — Plan validation (Free plan & Free templates)", () => {
  it("allows every preset marked Free to validate with zero violations on the Free plan", () => {
    for (const key of FREE_PRESET_KEYS) {
      if (key === "custom") continue;
      expect(presetTier(key)).toBe("free");
      const applied = applyPreset(defaultTheme(), key);
      expect(themeViolationsForPlan(applied, "free")).toEqual([]);
      expect(themeFeaturesForPlan(applied, "free")).toEqual([]);
    }
  });

  it("allows every Photo Template marked Free (including BODRIN) to publish with zero plan violations", () => {
    const freeTemplates = PHOTO_TEMPLATES.filter((t) => t.tier === "free");
    expect(freeTemplates.length).toBeGreaterThan(0);

    for (const tpl of freeTemplates) {
      // Simulate user previously having Spice market + custom card styling active before picking Free template
      const dirtyState = themeToDesign(applyPreset(defaultTheme(), "spice"));
      const nextDesign = photoTemplateToDesign(tpl, dirtyState);
      const nextTheme = designToTheme(nextDesign);

      expect(nextTheme.preset).toBe("classic");
      expect(nextTheme.templateMeta?.id).toBe(tpl.id);
      expect(nextTheme.templateMeta?.tier).toBe("free");
      expect(themeViolationsForPlan(nextTheme, "free")).toEqual([]);
    }
  });

  it("flags only the specific changed Premium option and supports 1-click revert back to Free default", () => {
    const freeTpl = PHOTO_TEMPLATES.find((t) => t.tier === "free")!;
    const baseDesign = photoTemplateToDesign(freeTpl, themeToDesign(defaultTheme()));

    // User previews ONE premium option: switches title font to Poppins (growth font)
    const modifiedTheme = designToTheme({
      ...baseDesign,
      headingFont: "'Poppins', sans-serif",
    });

    const violations = themeViolationsForPlan(modifiedTheme, "free");
    expect(violations).toHaveLength(1);
    expect(violations[0]?.id).toBe("headingFont");
    expect(violations[0]?.label).toContain("Poppins");
    expect(violations[0]?.revertLabel).toBe("Change to free option");

    const reverted = revertThemeViolation(modifiedTheme, violations[0]!.revertKey);
    expect(themeViolationsForPlan(reverted, "free")).toEqual([]);
  });

  it("blocks a Premium template on Free plan with a clear revert path, and allows it on paid plans", () => {
    const paidTpl = PHOTO_TEMPLATES.find((t) => t.tier !== "free")!;
    expect(paidTpl).toBeDefined();

    const design = photoTemplateToDesign(paidTpl, themeToDesign(defaultTheme()));
    const theme = designToTheme(design);

    // Free plan sees violation for templateMeta
    const freeViolations = themeViolationsForPlan(theme, "free");
    expect(freeViolations.some((v) => v.id === "templateMeta")).toBe(true);

    // Paid Growth & Pro plans allow paid templates
    expect(themeViolationsForPlan(theme, "growth")).toEqual([]);
    expect(themeViolationsForPlan(theme, "pro")).toEqual([]);

    // Reverting templateMeta cleanly removes the block on Free
    const templateViolation = freeViolations.find((v) => v.id === "templateMeta")!;
    const reverted = revertThemeViolation(theme, templateViolation.revertKey);
    expect(reverted.templateMeta).toBeUndefined();
    expect(themeViolationsForPlan(reverted, "free")).toEqual([]);
  });

  it("flags Spice market preset on Free plan and reverts to classic", () => {
    expect(PRESETS["spice"]?.tier).toBe("pro");
    const spiced = applyPreset(defaultTheme(), "spice");
    const violations = themeViolationsForPlan(spiced, "free");
    expect(violations.some((v) => v.id === "preset")).toBe(true);
    expect(violations.some((v) => v.label.includes("Spice market"))).toBe(true);

    let repaired = spiced;
    for (const v of violations) {
      repaired = revertThemeViolation(repaired, v.revertKey);
    }
    expect(themeViolationsForPlan(repaired, "free")).toEqual([]);
  });
});

describe("PART 2 — Style tab improvements (fonts, sizes, colors & hero contrast)", () => {
  it("groups all catalog fonts cleanly across Modern, Elegant, Playful, Classic, Bold with live samples", () => {
    const groups = new Set(FONT_CATALOG.map((f) => f.group));
    for (const g of FONT_GROUPS) {
      expect(groups.has(g)).toBe(true);
    }
    for (const f of FONT_CATALOG) {
      expect(f.sample).toBe("Aa — Fresh coffee & snacks");
      expect(f.googleSpec.length).toBeGreaterThan(3);
    }
    const href = googleFontsHref({ heading: "Playfair Display", body: "Poppins" });
    expect(href).toContain("Playfair+Display");
    expect(href).toContain("Poppins");
  });

  it("persists titleSizePx and textSizePx cleanly with defaults and backward compatibility", () => {
    const legacy = parseTheme({});
    expect(legacy.fonts.titleSizePx).toBe(28);
    expect(legacy.fonts.textSizePx).toBe(15);
    expect(matchingSizePreset(28, TITLE_SIZE_PRESETS)).toBe("medium");
    expect(matchingSizePreset(15, TEXT_SIZE_PRESETS)).toBe("medium");
    expect(matchingSizePreset(31, TITLE_SIZE_PRESETS)).toBe("custom");

    const updated = designToTheme({
      ...themeToDesign(defaultTheme()),
      titleSizePx: TITLE_SIZE_PRESETS.xlarge.px,
      textSizePx: TEXT_SIZE_PRESETS.large.px,
    });
    expect(updated.fonts.titleSizePx).toBe(40);
    expect(updated.fonts.textSizePx).toBe(17);
  });

  it("ships 5 contrast-safe quick color presets (Coffee, Fresh green, Ocean, Sunset, Dark mode)", () => {
    expect(STYLE_COLOR_PRESETS.map((p) => p.label)).toEqual([
      "Coffee",
      "Fresh green",
      "Ocean",
      "Sunset",
      "Dark mode",
    ]);
    for (const p of STYLE_COLOR_PRESETS) {
      expect(contrastRatio(p.text, p.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.text, p.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("auto-selects readable hero heading ink to avoid dark green on dark brown", () => {
    // Dark green (#14532d) on dark brown banner (#423026) has very poor contrast (< 2:1)
    expect(contrastRatio("#14532d", "#423026")).toBeLessThan(4.5);
    const fixed = readableHeroHeadingColor("#423026", "#14532d");
    expect(fixed).toBe("#ffffff");
    expect(contrastRatio(fixed, "#423026")).toBeGreaterThanOrEqual(4.5);

    // Light cream text (#f3ede6) on dark brown banner (#423026) already passes and is preserved
    expect(readableHeroHeadingColor("#423026", "#f3ede6")).toBe("#f3ede6");
  });

  it("flags low contrast pairs below 4.5:1", () => {
    const warnings = contrastWarnings({
      primary: "#14532d",
      secondary: "#e7f3ec",
      background: "#ffffff",
      surface: "#ffffff",
      text: "#bbbbbb",
      muted: "#cccccc",
      accent: "#14532d",
    });
    expect(warnings.length).toBeGreaterThan(0);
  });

  it("provides complete English and Malayalam labels for all new Style and template editing controls", () => {
    const enKeys = Object.keys(I18N_MESSAGES.en);
    const mlKeys = Object.keys(I18N_MESSAGES.ml);
    expect(enKeys).toEqual(mlKeys);
    for (const k of enKeys) {
      const key = k as keyof typeof I18N_MESSAGES.en;
      expect(tEditor("en", key).trim().length).toBeGreaterThan(0);
      expect(tEditor("ml", key).trim().length).toBeGreaterThan(0);
    }
    expect(tEditor("en", "featuredBestSellers")).toBe("Featured / Best sellers");
    expect(tEditor("en", "clearAllSampleProducts")).toBe("Clear all sample products");
  });
});

describe("PART 3 — Full template editability, Featured toggle & persistence", () => {
  it("tracks sample products cleanly and clears sample marker when edited or replaced from catalog", () => {
    const freeTpl = clonePhotoTemplate(PHOTO_TEMPLATES.find((t) => t.tier === "free")!);
    const first = freeTpl.sampleProducts[0]!;
    expect(isProductSample(first)).toBe(true);

    const edited = { ...first, name: "Single Origin Brew", isSample: false, featured: true };
    expect(isProductSample(edited)).toBe(false);

    const fromCatalog = { ...first, fromCatalogId: "real-prod-1" };
    expect(isProductSample(fromCatalog)).toBe(false);
  });

  it("persists edited products, featured flags, custom text/gallery/contact sections, and empty product states in themeSchema", () => {
    const tpl = clonePhotoTemplate(PHOTO_TEMPLATES.find((t) => t.id === "bodrin") ?? PHOTO_TEMPLATES.find((t) => t.tier === "free")!);
    tpl.sampleProducts[0] = {
      ...tpl.sampleProducts[0]!,
      name: "Artisan Filter Coffee",
      price: 399,
      compareAt: 499,
      description: "Medium dark roast",
      category: "Coffee",
      stock: 14,
      badge: "20% OFF",
      featured: true,
      isSample: false,
    };
    tpl.sections.push(
      { id: "txt-1", kind: "text", title: "Roastery Note", subtitle: "Small batch roasted.", visible: true },
      { id: "gal-1", kind: "gallery", title: "Roast Gallery", items: [{ label: "Bean lot", imageSlot: "hero" }], visible: true },
      { id: "cnt-1", kind: "contact", title: "Contact", visible: false },
    );
    tpl.contact = { email: "cafe@bodrin.in", phone: "+91 9876543210", address: "Kochi" };

    const design = photoTemplateToDesign(tpl, themeToDesign(defaultTheme()));
    const theme = designToTheme(design);
    const reparsed = parseTheme(JSON.parse(JSON.stringify(theme)));

    expect(themeViolationsForPlan(reparsed, "free")).toEqual([]);

    const hydrated = hydratePhotoTemplate(reparsed.photoTemplate, PHOTO_TEMPLATES)!;
    expect(hydrated).not.toBeNull();
    expect(hydrated.sampleProducts[0]?.name).toBe("Artisan Filter Coffee");
    expect(hydrated.sampleProducts[0]?.featured).toBe(true);
    expect(hydrated.sampleProducts[0]?.description).toBe("Medium dark roast");
    expect(hydrated.sampleProducts[0]?.stock).toBe(14);
    expect(hydrated.sampleProducts[0]?.badge).toBe("20% OFF");
    expect(hydrated.sections.some((s) => s.kind === "text" && s.title === "Roastery Note")).toBe(true);
    expect(hydrated.sections.some((s) => s.kind === "gallery")).toBe(true);
    expect(hydrated.sections.find((s) => s.kind === "contact")?.visible).toBe(false);
    expect(hydrated.contact?.email).toBe("cafe@bodrin.in");

    // Clearing all products persists cleanly with 0 products and zero schema errors
    tpl.sampleProducts = [];
    const emptyTheme = parseTheme(designToTheme(photoTemplateToDesign(tpl, themeToDesign(defaultTheme()))));
    const emptyHydrated = hydratePhotoTemplate(emptyTheme.photoTemplate, PHOTO_TEMPLATES)!;
    expect(emptyHydrated.sampleProducts).toEqual([]);
  });
});
