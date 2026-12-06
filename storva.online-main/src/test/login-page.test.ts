import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeroStorefrontPreview } from "@/components/storva/hero-storefront-preview";
import {
  BOX_PAUSE_MS,
  BOX_SEQUENCE_MS,
  BOX_SLOT_MS,
  BOX_TRAVEL_MS,
  BOX_VARIANTS,
  HeroVisual,
  computeCoinState,
  computePackageState,
} from "@/components/storva/hero-visual";

describe("STORVA Hero section order & animations", () => {
  it("shows HeroStorefrontPreview in the hero and no longer renders the 3D store illustration (HeroVisual) or StoreShowcase", () => {
    const indexSrc = readFileSync(resolve(process.cwd(), "src/routes/index.tsx"), "utf8");

    expect(indexSrc.indexOf("<HeroStorefrontPreview")).toBeGreaterThan(-1);
    expect(indexSrc).not.toContain("<HeroVisual");
    expect(indexSrc).not.toContain("hero-visual");
    expect(indexSrc).not.toContain("<StoreShowcase");
  });

  it("renders a realistic scrolling storefront preview frame", () => {
    const html = renderToStaticMarkup(<HeroStorefrontPreview storePreviewName="Aroma House" />);
    expect(html).toContain("Aroma House");
    expect(html).toContain("Amber Soy Wax Candle");
    expect(html).toContain("Sage Stoneware Vase");
    expect(html).toContain("animate-store-scroll");
    expect(html).toContain("storva.online/shop/aroma-house");
  });

  it("sequences package boxes strictly one at a time with a pause between boxes and no stray box at the top of the store", () => {
    expect(BOX_VARIANTS).toBe(3);
    expect(BOX_PAUSE_MS).toBeGreaterThan(0);

    const seenVariants: number[] = [];
    for (let t = 0; t
