import { describe, expect, it } from "vitest";
import { isUpgrade, withinLimit, hasFeature, formatINR, isPremiumPlan, isBasicPreset } from "./plan-rules";
import { applyPreset, defaultTheme, premiumThemeFeaturesUsed, stripPremiumThemeFeatures } from "./theme-rules";
import { plans } from "./plans";

const growth = { price_monthly: 24900, price_yearly: 298800 };
const pro = { price_monthly: 89900, price_yearly: 1078800 };
const enterprise = { price_monthly: 249900, price_yearly: 2499000 };

describe("plan rules", () => {
  it("Growth -> Pro is an upgrade", () => expect(isUpgrade(growth, "monthly", pro, "monthly")).toBe(true));
  it("Pro -> Enterprise is an upgrade", () => expect(isUpgrade(pro, "monthly", enterprise, "monthly")).toBe(true));
  it("Pro -> Growth is a downgrade", () => expect(isUpgrade(pro, "monthly", growth, "monthly")).toBe(false));
  it("monthly -> yearly on same plan is not an upgrade", () =>
    expect(isUpgrade(growth, "monthly", growth, "yearly")).toBe(false));
  it("unlimited limit always allows", () => expect(withinLimit(null, 99999)).toBe(true));
  it("Free allows 25 products: 25th used blocks the 26th", () => {
    expect(withinLimit(25, 24)).toBe(true);
    expect(withinLimit(25, 25)).toBe(false);
  });
  it("Free plan has no image AI", () => expect(hasFeature({ features: ["basic_ai"] }, "image_ai")).toBe(false));
  it("Growth monthly price is Rs 249", () => expect(formatINR(growth.price_monthly)).toBe("₹249"));
  it("Pro monthly price is Rs 899", () => expect(formatINR(pro.price_monthly)).toBe("₹899"));
  it("Enterprise monthly price is Rs 2,499", () => expect(formatINR(enterprise.price_monthly)).toBe("₹2,499"));
  it("keeps the published plan identifiers", () =>
    expect(plans.map((p) => p.id)).toEqual(["free", "growth", "pro", "enterprise"]));
  it("treats only paid tiers as premium", () => {
    expect(isPremiumPlan("free")).toBe(false);
    expect(isPremiumPlan(null)).toBe(false);
    expect(isPremiumPlan("growth")).toBe(true);
    expect(isPremiumPlan("pro")).toBe(true);
    expect(isPremiumPlan("enterprise")).toBe(true);
  });
  it("restricts advanced themes & animations on free plan while preserving content when stripped", () => {
    expect(isBasicPreset("classic")).toBe(true);
    expect(isBasicPreset("minimal_premium")).toBe(true);
    expect(isBasicPreset("luxury_boutique")).toBe(false);
    const basic = defaultTheme();
    expect(premiumThemeFeaturesUsed(basic)).toEqual([]);
    const luxe = applyPreset(basic, "luxury_boutique");
    const locked = premiumThemeFeaturesUsed(luxe);
    expect(locked.length).toBeGreaterThan(0);
    const stripped = stripPremiumThemeFeatures(luxe);
    expect(premiumThemeFeaturesUsed(stripped)).toEqual([]);
    expect(stripped.sections).toEqual(luxe.sections);
    expect(stripped.header.logoPath).toBe(luxe.header.logoPath);
  });
});
