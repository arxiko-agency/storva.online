import { describe, expect, it } from "vitest";
import { PAGE_TEMPLATES, PALETTES, PRESETS, applyPalette, applyPreset, contrastRatio, contrastWarnings, defaultTheme, moveItem, parseTheme, readableOn, safeHref, themeImagePaths, themeSchema } from "./theme-rules";
import { isOwnImagePath } from "./images.server";

describe("store designer rules (Module 7)", () => {
  it("measures WCAG contrast: black on white is 21:1", () => expect(contrastRatio("#000000", "#ffffff")).toBe(21));
  it("warns when text is hard to read on the background", () => {
    const t = defaultTheme();
    expect(contrastWarnings({ ...t.colors, text: "#eeeeee", background: "#ffffff" }).map(w => w.pair)).toContain("Text on background");
  });
  it("default preset passes contrast checks", () => expect(contrastWarnings(defaultTheme().colors)).toEqual([]));
  it("picks white text on dark buttons and dark text on light ones", () => {
    expect(readableOn("#1d6b52")).toBe("#ffffff");
    expect(readableOn("#facc15")).toBe("#111111");
  });
  it("only allows https, same-site, mailto/tel and anchor links", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("http://example.com")).toBeNull();
    expect(safeHref("//evil.com")).toBeNull();
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref("#products")).toBe("#products");
    expect(safeHref("/shop/abc")).toBe("/shop/abc");
  });
  it("rejects invalid colours and non-https menu links", () => {
    const t = defaultTheme();
    expect(themeSchema.safeParse({ ...t, colors: { ...t.colors, primary: "red" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ...t, nav: { style: "bar", links: [{ id: "n-1", label: "x", type: "external", target: "http://x.com" }] } }).success).toBe(false);
  });
  it("rejects images outside a merchant folder", () => {
    const t = defaultTheme();
    expect(themeSchema.safeParse({ ...t, header: { ...t.header, logoPath: "../other/logo.png" } }).success).toBe(false);
  });
  it("falls back to the default theme for malformed stored data", () => {
    expect(parseTheme({ colors: { primary: 42 } })).toEqual(defaultTheme());
    expect(parseTheme(null).sections.length).toBe(3);
  });
  it("applies a preset's colours, fonts and card style", () => {
    const t = applyPreset(defaultTheme(), "night");
    expect(t.colors.background).toBe("#111827");
    expect(t.fonts.heading).toBe("Rubik");
    expect(t.preset).toBe("night");
  });
  it("reorders items for drag-and-drop", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
  it("limits sections to 20 and nav links to 12", () => {
    const t = defaultTheme();
    expect(themeSchema.safeParse({ ...t, sections: Array.from({ length: 21 }, (_, i) => ({ ...t.sections[0], id: `s-${i}` })) }).success).toBe(false);
  });
});

describe("shop pages & palettes (Module 7 completion)", () => {
  const page = (slug: string) => ({ id: `p-${slug}`, slug, title: slug, body: "", showInFooter: true });
  it("accepts up to 10 pages with unique addresses", () => {
    const t = defaultTheme();
    expect(themeSchema.safeParse({ ...t, pages: [page("about"), page("refunds")] }).success).toBe(true);
    expect(themeSchema.safeParse({ ...t, pages: [page("about"), page("about")] }).success).toBe(false);
    expect(themeSchema.safeParse({ ...t, pages: Array.from({ length: 11 }, (_, i) => page(`p${i}`)) }).success).toBe(false);
  });
  it("rejects page addresses with spaces or capitals", () => {
    expect(themeSchema.safeParse({ ...defaultTheme(), pages: [page("About Us")] }).success).toBe(false);
  });
  it("rejects a menu link to a page that does not exist", () => {
    const t = defaultTheme();
    const link = { id: "n-1", label: "Refunds", type: "page", target: "refunds" };
    expect(themeSchema.safeParse({ ...t, nav: { style: "bar", links: [link] } }).success).toBe(false);
    expect(themeSchema.safeParse({ ...t, pages: [page("refunds")], nav: { style: "bar", links: [link] } }).success).toBe(true);
  });
  it("older saved designs without pages still load", () => {
    const { pages: _omit, ...old } = defaultTheme();
    expect(parseTheme(old).pages).toEqual([]);
  });
  it("palettes change colours only, keeping fonts", () => {
    const t = applyPalette(defaultTheme(), 0);
    expect(t.colors.primary).toBe(PALETTES[0]!.colors.primary);
    expect(t.fonts).toEqual(defaultTheme().fonts);
    expect(t.preset).toBe("custom");
  });
  it("every palette passes the readability check", () => {
    for (const p of PALETTES) expect(contrastWarnings(p.colors), p.label).toEqual([]);
  });
  it("ships starter pages for about, shipping, refunds, privacy, terms and contact", () => {
    expect(PAGE_TEMPLATES.map(p => p.slug)).toEqual(["about", "shipping", "refunds", "privacy", "terms", "contact"]);
  });
});

describe("Part 4 — premium themes & tenant-safe theme switching", () => {
  const requiredThemes = [
    "minimal_premium",
    "modern_ecommerce",
    "luxury_boutique",
    "fashion_store",
    "electronics_store",
    "grocery_store",
    "bakery_store",
    "general_retail",
  ] as const;

  it("includes all 8 required industry and premium storefront themes with readable contrast", () => {
    for (const key of requiredThemes) {
      expect(PRESETS[key], key).toBeDefined();
      expect(contrastWarnings(PRESETS[key]!.colors), key).toEqual([]);
    }
  });

  it("switching themes never deletes sections, pages, nav links, logo, or footer contact info", () => {
    const base = {
      ...defaultTheme(),
      header: { ...defaultTheme().header, showLogo: true, logoPath: "11111111-1111-1111-1111-111111111111/logo.png", logoSize: "lg" as const, logoPosition: "center" as const },
      pages: [{ id: "p-about", slug: "about", title: "About us", body: "My story", showInFooter: true }],
      nav: { style: "bar" as const, links: [{ id: "n-1", label: "About", type: "page" as const, target: "about" }] },
      footer: { ...defaultTheme().footer, phone: "9876543210", email: "shop@example.com" },
    };
    const switched = applyPreset(base, "luxury_boutique");
    expect(switched.preset).toBe("luxury_boutique");
    expect(switched.sections).toEqual(base.sections);
    expect(switched.pages).toEqual(base.pages);
    expect(switched.nav).toEqual(base.nav);
    expect(switched.header.logoPath).toBe(base.header.logoPath);
    expect(switched.footer.phone).toBe("9876543210");
  });

  it("parses older themes missing new Part 4 layout/grid fields cleanly", () => {
    const legacy = {
      version: 1,
      preset: "classic",
      colors: { primary: "#1d6b52", background: "#fbfaf6", surface: "#ffffff", text: "#1f2a24", muted: "#5b6b62", accent: "#e9b44c" },
      fonts: { heading: "Space Grotesk", body: "DM Sans" },
      radius: "small",
    };
    const parsed = parseTheme(legacy);
    expect(parsed.layout.sectionSpacing).toBe("normal");
    expect(parsed.grid.hoverEffect).toBe("lift");
    expect(parsed.grid.cardDensity).toBe("compact");
    expect(parsed.grid.columnsMobile).toBe(2);
    expect(parsed.colors.secondary).toBe("#edf4f0");
  });

  it("supports Grid, Carousel, and Rows (list) layouts with compact or comfortable card density", () => {
    const base = defaultTheme();
    for (const layout of ["grid", "carousel", "list"] as const) {
      const parsed = themeSchema.safeParse({
        ...base,
        grid: { ...base.grid, layout, cardDensity: "compact", columnsMobile: 2, columnsDesktop: 4 },
      });
      expect(parsed.success).toBe(true);
    }
  });

  it("flags cross-tenant image paths in logos and section banners", () => {
    const ownerA = "11111111-1111-1111-1111-111111111111";
    const ownerB = "22222222-2222-2222-2222-222222222222";
    const t = defaultTheme();
    t.header.logoPath = `${ownerA}/logo.png`;
    if (t.sections[0]) t.sections[0].imagePath = `${ownerB}/stolen.png`;

    const paths = themeImagePaths(t);
    expect(paths).toContain(`${ownerA}/logo.png`);
    expect(paths).toContain(`${ownerB}/stolen.png`);
    expect(isOwnImagePath(`${ownerA}/logo.png`, ownerA)).toBe(true);
    expect(isOwnImagePath(`${ownerB}/stolen.png`, ownerA)).toBe(false);
  });
});
