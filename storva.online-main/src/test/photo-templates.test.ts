import { describe, expect, it } from "vitest";

import {
  clonePhotoTemplate,
  extractFontFamily,
  PHOTO_TEMPLATES,
} from "@/lib/photo-templates";

describe("PHOTO_TEMPLATES registry", () => {
  it("contains all 37 unique screenshot templates with valid structure", () => {
    expect(PHOTO_TEMPLATES).toHaveLength(37);
    const ids = new Set(PHOTO_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(37);

    const tiers = PHOTO_TEMPLATES.reduce(
      (acc, t) => {
        acc[t.tier] += 1;
        return acc;
      },
      { free: 0, growth: 0, pro: 0 },
    );
    expect(tiers.free).toBe(11);
    expect(tiers.growth).toBe(15);
    expect(tiers.pro).toBe(11);
  });

  it("uses rupee pricing (no dollar signs) and valid section + crop configs", () => {
    for (const tpl of PHOTO_TEMPLATES) {
      expect(tpl.sections.length).toBeGreaterThanOrEqual(3);
      expect(tpl.sampleProducts.length).toBeGreaterThanOrEqual(2);
      expect(Object.keys(tpl.imageCrops).length).toBeGreaterThanOrEqual(2);
      for (const sec of tpl.sections) {
        expect(sec.title).not.toContain("$");
        expect(sec.subtitle ?? "").not.toContain("$");
      }
      for (const p of tpl.sampleProducts) {
        expect(p.price).toBeGreaterThan(0);
        expect(p.name).not.toContain("$");
      }
    }
  });

  it("deep-clones templates and extracts Google font family names", () => {
    const first = PHOTO_TEMPLATES[0]!;
    const clone = clonePhotoTemplate(first);
    clone.name = "Modified Brand";
    expect(first.name).not.toBe("Modified Brand");
    expect(extractFontFamily("'Playfair Display', Georgia, serif")).toBe("Playfair Display");
  });
});
