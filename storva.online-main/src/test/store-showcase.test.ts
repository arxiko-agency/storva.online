import { describe, expect, it } from "vitest";

import { SHOWCASE_INTERVAL_MS, showcaseSlides } from "@/components/storva/store-showcase";

describe("Home page photo slider", () => {
  it("moves to the next photo every 3 seconds", () => {
    expect(SHOWCASE_INTERVAL_MS).toBe(3000);
  });

  it("shows 8 curated store photos", () => {
    expect(showcaseSlides).toHaveLength(8);
  });
});
