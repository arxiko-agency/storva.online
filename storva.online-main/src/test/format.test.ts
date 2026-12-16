import { describe, expect, it } from "vitest";

import { inr, num } from "@/lib/format";

describe("money formatting", () => {
  it("shows rupees with Indian digit grouping and never a dollar sign", () => {
    expect(inr(128000)).toBe("₹1,28,000");
    expect(inr(2499)).toBe("₹2,499");
    expect(inr(128000)).not.toContain("$");
  });

  it("groups plain counts the Indian way", () => {
    expect(num(1250000)).toBe("12,50,000");
  });
});
