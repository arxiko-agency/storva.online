import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LANDING_COPY } from "../lib/landing-i18n";
import { plans } from "../lib/plans";

describe("Part D — Shopify-style Landing Page i18n, Plans & SEO", () => {
  it("provides full English and Malayalam translations for every landing section", () => {
    for (const locale of ["en", "ml"] as const) {
      const c = LANDING_COPY[locale];
      expect(c.hero.titleLine1.length).toBeGreaterThan(5);
      expect(c.hero.trustLine.length).toBeGreaterThan(5);
      expect(c.trust.items.length).toBe(4);
      expect(c.features.cards.length).toBe(8);
      expect(c.howItWorks.steps.length).toBe(3);
      expect(c.payments.highlights.length).toBe(4);
      expect(c.testimonials.items.length).toBe(3);
      expect(c.faq.items.length).toBeGreaterThanOrEqual(6);
      expect(c.footer.rights).toContain("STORVA");
    }
    expect(LANDING_COPY.ml.hero.primaryCta).not.toBe(LANDING_COPY.en.hero.primaryCta);
    expect(LANDING_COPY.ml.howItWorks.steps.length).toBe(LANDING_COPY.en.howItWorks.steps.length);
  });

  it("keeps canonical plans from plans.ts and includes sitemap, robots.txt, and OG image", () => {
    expect(plans.map((p) => p.id)).toEqual(["free", "growth", "pro", "enterprise"]);

    const root = process.cwd();
    const robots = readFileSync(path.join(root, "public/robots.txt"), "utf8");
    const sitemap = readFileSync(path.join(root, "public/sitemap.xml"), "utf8");
    const ogSvg = readFileSync(path.join(root, "public/og-storva.svg"), "utf8");
    const indexSrc = readFileSync(path.join(root, "src/routes/index.tsx"), "utf8");

    expect(robots).toContain("Sitemap: https://storva.online/sitemap.xml");
    expect(robots).toContain("Disallow: /admin");
    expect(sitemap).toContain("https://storva.online/pricing");
    expect(ogSvg).toContain("viewBox=\"0 0 1200 630\"");
    expect(indexSrc).toContain("application/ld+json");
    expect(indexSrc).toContain("og:image");
    expect(indexSrc.match(/<h1\b/g)?.length ?? 0).toBe(1);
  });
});
