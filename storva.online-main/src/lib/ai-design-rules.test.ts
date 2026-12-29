import { describe, expect, it } from "vitest";
import {
  aiDesignPatchSchema,
  aiDesignRequestSchema,
  aiDesignResponseSchema,
  applyAiDesignPatch,
  extractJsonPayload,
} from "./ai-design-rules";
import { defaultTheme } from "./theme-rules";

const OWNER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

describe("Part 5 — AI Website Designer safe schema & patcher", () => {
  it("extracts JSON payloads from fenced or raw AI replies", () => {
    const raw = '```json\n{"summary":"Updated theme","changes":["Dark green palette"],"patch":{"colors":{"primary":"#0f3d2e"}}}\n```';
    const parsed = aiDesignResponseSchema.parse(extractJsonPayload(raw));
    expect(parsed.summary).toBe("Updated theme");
    expect(parsed.patch.colors?.primary).toBe("#0f3d2e");
    expect(() => extractJsonPayload("just plain text without json")).toThrow();
  });

  it("rejects unsafe links, invalid colors, unknown fonts, and non-image uploads", () => {
    expect(aiDesignPatchSchema.safeParse({ colors: { primary: "not-hex" } }).success).toBe(false);
    expect(aiDesignPatchSchema.safeParse({ fonts: { heading: "Comic Papyrus" } }).success).toBe(false);
    expect(
      aiDesignPatchSchema.safeParse({
        sections: { hero: { ctaHref: "javascript:alert(1)" } },
      }).success,
    ).toBe(false);
    expect(
      aiDesignRequestSchema.safeParse({
        message: "Match this",
        currentTheme: defaultTheme(),
        referenceImage: "data:image/svg+xml;base64,PHN2Zz4=",
      }).success,
    ).toBe(false);
  });

  it("applies multi-faceted AI customizations while preserving existing content and pages", () => {
    const base = {
      ...defaultTheme(),
      pages: [{ id: "p-about", slug: "about", title: "About us", body: "Story", showInFooter: true }],
      nav: { style: "bar" as const, links: [{ id: "n-1", label: "About", type: "page" as const, target: "about" }] },
    };

    const next = applyAiDesignPatch(base, {
      preset: "luxury_boutique",
      colors: { primary: "#0f3d2e", background: "#ffffff" },
      layout: { animation: "slide", shadow: "elevated", sectionSpacing: "airy" },
      header: { style: "minimal", logoSize: "sm" },
      grid: { columnsDesktop: 4, hoverEffect: "lift", buttonShape: "pill" },
      sections: {
        hero: { title: "Curated Autumn Edit", subtitle: "Handcrafted essentials" },
        addSections: [{ type: "featured", title: "Editor's Picks" }],
      },
    });

    expect(next.colors.primary).toBe("#0f3d2e");
    expect(next.colors.background).toBe("#ffffff");
    expect(next.layout.animation).toBe("slide");
    expect(next.header.style).toBe("minimal");
    expect(next.header.logoSize).toBe("sm");
    expect(next.grid.columnsDesktop).toBe(4);
    expect(next.grid.hoverEffect).toBe("lift");
    expect(next.grid.buttonShape).toBe("pill");
    expect(next.sections.find((s) => s.type === "hero")?.title).toBe("Curated Autumn Edit");
    expect(next.sections.some((s) => s.type === "featured" && s.title === "Editor's Picks")).toBe(true);
    // Preserves existing pages & nav
    expect(next.pages).toEqual(base.pages);
    expect(next.nav).toEqual(base.nav);
  });

  it("enforces merchant ownership when applying uploaded store assets", () => {
    const base = defaultTheme();
    const ok = applyAiDesignPatch(
      base,
      {},
      { ownerId: OWNER, uploadedAsset: { path: `${OWNER}/hero-1.webp`, target: "hero" } },
    );
    expect(ok.sections.find((s) => s.type === "hero")?.imagePath).toBe(`${OWNER}/hero-1.webp`);

    expect(() =>
      applyAiDesignPatch(
        base,
        {},
        { ownerId: OWNER, uploadedAsset: { path: `${OTHER}/stolen.webp`, target: "logo" } },
      ),
    ).toThrow(/does not belong/);
  });

  it("reorders and toggles section visibility without dropping sections", () => {
    const base = defaultTheme(); // hero, products, contact
    const next = applyAiDesignPatch(base, {
      sections: {
        sectionOrder: ["products", "hero"],
        sectionVisibility: { contact: false },
      },
    });
    expect(next.sections.map((s) => s.type)).toEqual(["products", "hero", "contact"]);
    expect(next.sections.find((s) => s.type === "contact")?.enabled).toBe(false);
  });
});
