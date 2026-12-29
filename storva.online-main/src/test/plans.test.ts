import { describe, expect, it } from "vitest";

import { plans } from "@/lib/plans";

describe("subscription plans", () => {
  it("offers Free, Growth, Pro, and Enterprise plans", () => {
    expect(plans).toHaveLength(4);
  });

  it("keeps the confirmed prices", () => {
    expect(plans.map((p) => p.price)).toEqual(["₹0", "₹249", "₹899", "₹2,499"]);
  });

  it("limits the Free plan to 25 products", () => {
    expect(plans[0]?.id).toBe("free");
    expect(plans[0]?.productLimit).toBe(25);
  });

  it("configures Growth and Pro product limits", () => {
    expect(plans[1]?.productLimit).toBe(100);
    expect(plans[2]?.productLimit).toBe(1000);
  });

  it("maps the ₹249 subscription to the Growth plan identifier", () => {
    expect(plans.find((plan) => plan.priceNumber === 249)?.id).toBe("growth");
  });
});
