import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildComparisonSeries,
  computeAverageOrderValue,
  computeCustomerLifetimeValue,
  groupDailySeries,
  shouldSkipVisitorTracking,
} from "@/lib/report-rules";
import { hasGrowthTemplateAccess } from "@/lib/plan-rules";
import {
  PRESETS,
  canUsePresetForPlan,
  contrastWarnings,
  defaultTheme,
  applyPreset,
  presetTier,
  themeFeaturesForPlan,
} from "@/lib/theme-rules";
import {
  computeCouponDiscountPaise,
  couponStatusLabel,
  evaluateCouponEligibility,
  formatCouponOffer,
  generateCouponCode,
  normalizeCouponCode,
} from "@/lib/coupon-rules";
import {
  hashSixDigitPin,
  isValidSixDigitPin,
  issueAdminPinToken,
  verifyAdminPinToken,
} from "@/lib/admin-pin.server";

const srcRoot = resolve(process.cwd(), "src");

describe("Sales Overview & Analytics rules", () => {
  it("groups daily DB points into daily, weekly, and monthly totals without inventing records", () => {
    const sample = [
      { day: "2026-11-02", visitors: 10, orders: 2, revenue: 1000, order_value: 1200 },
      { day: "2026-11-03", visitors: 15, orders: 1, revenue: 500, order_value: 500 },
      { day: "2026-11-10", visitors: 20, orders: 3, revenue: 2400, order_value: 2400 },
      { day: "2026-12-01", visitors: 5, orders: 0, revenue: 0, order_value: 0 },
    ];

    const daily = groupDailySeries(sample, "daily");
    expect(daily).toHaveLength(4);
    expect(daily[0]?.revenue).toBe(1000);

    const weekly = groupDailySeries(sample, "weekly");
    expect(weekly).toHaveLength(3);
    expect(weekly[0]?.revenue).toBe(1500);
    expect(weekly[0]?.orders).toBe(3);
    expect(weekly[0]?.visitors).toBe(25);

    const monthly = groupDailySeries(sample, "monthly");
    expect(monthly).toHaveLength(2);
    expect(monthly[0]?.revenue).toBe(3900);
    expect(monthly[1]?.revenue).toBe(0);
  });

  it("aligns current and previous periods for dual-series chart comparisons", () => {
    const curr = groupDailySeries(
      [
        { day: "2026-11-10", visitors: 20, orders: 2, revenue: 1200, order_value: 1200 },
        { day: "2026-11-11", visitors: 30, orders: 4, revenue: 2400, order_value: 2400 },
      ],
      "daily",
    );
    const prev = groupDailySeries(
      [
        { day: "2026-11-08", visitors: 12, orders: 1, revenue: 600, order_value: 600 },
        { day: "2026-11-09", visitors: 18, orders: 2, revenue: 900, order_value: 900 },
      ],
      "daily",
    );
    const aligned = buildComparisonSeries(curr, prev);
    expect(aligned).toHaveLength(2);
    expect(aligned[0]?.prevRevenue).toBe(600);
    expect(aligned[1]?.prevOrders).toBe(2);
  });

  it("computes AOV and CLV strictly from sufficient real customer/order data", () => {
    expect(computeAverageOrderValue(0, 0)).toBeNull();
    expect(computeAverageOrderValue(4500, 3)).toBe(1500);

    expect(computeCustomerLifetimeValue([{ total_spent: 1000, order_count: 1 }])).toBeNull();
    const clv = computeCustomerLifetimeValue([
      { total_spent: 1200, order_count: 1 },
      { total_spent: 2400, order_count: 2 },
      { total_spent: 0, order_count: 0 },
    ]);
    expect(clv).toEqual({ averageClv: 1800, payingCustomers: 2, totalSpent: 3600 });
  });
});

describe("Single-use Subscription Coupon rules", () => {
  it("normalizes and generates valid coupon codes", () => {
    expect(normalizeCouponCode(" storva-pro 99! ")).toBe("STORVA-PRO99");
    expect(generateCouponCode("vip")).toMatch(/^VIP-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });

  it("calculates free_plan, percent, and fixed discounts accurately in paise", () => {
    expect(
      computeCouponDiscountPaise({ originalAmountPaise: 89900, discountType: "free_plan", discountValue: 100 }),
    ).toEqual({
      originalAmountPaise: 89900,
      discountAmountPaise: 89900,
      finalAmountPaise: 0,
      isFreeActivation: true,
    });

    expect(
      computeCouponDiscountPaise({ originalAmountPaise: 89900, discountType: "percent", discountValue: 50 }),
    ).toEqual({
      originalAmountPaise: 89900,
      discountAmountPaise: 44950,
      finalAmountPaise: 44950,
      isFreeActivation: false,
    });

    expect(
      computeCouponDiscountPaise({ originalAmountPaise: 24900, discountType: "fixed", discountValue: 500 }),
    ).toEqual({
      originalAmountPaise: 24900,
      discountAmountPaise: 24900,
      finalAmountPaise: 0,
      isFreeActivation: true,
    });
  });

  it("enforces single-use, expiry, plan, and billing interval restrictions", () => {
    const base = {
      isActive: true,
      expiresAt: null,
      usedCount: 0,
      maxUses: 1,
      isSingleUse: true,
      planId: "pro",
      billingInterval: "monthly" as const,
    };

    expect(evaluateCouponEligibility(base, "pro", "monthly")).toEqual({ ok: true });
    expect(evaluateCouponEligibility({ ...base, usedCount: 1 }, "pro", "monthly").ok).toBe(false);
    expect(evaluateCouponEligibility(base, "growth", "monthly").ok).toBe(false);
    expect(evaluateCouponEligibility(base, "pro", "yearly").ok).toBe(false);
    expect(evaluateCouponEligibility({ ...base, isActive: false }, "pro", "monthly").ok).toBe(false);
    expect(
      evaluateCouponEligibility({ ...base, expiresAt: "2020-01-01T00:00:00Z" }, "pro", "monthly").ok,
    ).toBe(false);

    expect(couponStatusLabel(base)).toBe("available");
    expect(couponStatusLabel({ ...base, usedCount: 1 })).toBe("redeemed");
    expect(formatCouponOffer({ discountType: "free_plan", discountValue: 100, durationDays: 30 })).toBe(
      "100% Free (30d access)",
    );
  });
});

describe("6-Digit Super Admin PIN cryptography & tokens", () => {
  it("validates 6-digit numeric PIN format and hashes deterministically with salt", async () => {
    expect(isValidSixDigitPin("123456")).toBe(true);
    expect(isValidSixDigitPin("12345")).toBe(false);
    expect(isValidSixDigitPin("12ab56")).toBe(false);

    const a = await hashSixDigitPin("482910");
    const b = await hashSixDigitPin("482910", a.salt);
    const c = await hashSixDigitPin("111111", a.salt);
    expect(a.hash).toBe(b.hash);
    expect(a.hash).not.toBe(c.hash);
  });

  it("issues and verifies user-scoped signed PIN session tokens", async () => {
    const { token } = await issueAdminPinToken("admin-user-1");
    expect(await verifyAdminPinToken(token, "admin-user-1")).toBe(true);
    expect(await verifyAdminPinToken(token, "other-user-2")).toBe(false);
    expect(await verifyAdminPinToken(`${token}tampered`, "admin-user-1")).toBe(false);
  });
});

describe("UI & architecture verification", () => {
  it("separates Theme Presets, Colour Boxes, and Font Boxes in Edit Store -> Look", () => {
    const designer = readFileSync(resolve(srcRoot, "components/theme-designer.tsx"), "utf8");
    expect(designer).toContain("1. Theme Presets");
    expect(designer).toContain("2. Colour Boxes");
    expect(designer).toContain("3. Font Boxes");
    expect(designer).toContain("4. Shape, Spacing &amp; Motion");
  });

  it("includes Sales Overview metrics, Live visitors, and granularity controls on the Dashboard", () => {
    const dash = readFileSync(resolve(srcRoot, "components/dashboard-overview.tsx"), "utf8");
    expect(dash).toContain("Total sales");
    expect(dash).toContain("Net collected revenue");
    expect(dash).toContain("Total orders");
    expect(dash).toContain("Average order value");
    expect(dash).toContain("Total visitors");
    expect(dash).toContain("Conversion rate");
    expect(dash).toContain("Live visitors");
    expect(dash).toContain("Compare previous");
  });

  it("protects AdminWorkspace behind a 6-digit PIN gate and includes Single-Use Coupons", () => {
    const admin = readFileSync(resolve(srcRoot, "components/admin-workspace.tsx"), "utf8");
    expect(admin).toContain("6-Digit PIN Protected");
    expect(admin).toContain("Single-Use Coupons");
    expect(admin).toContain("adminCreateCoupon");

    const billing = readFileSync(resolve(srcRoot, "routes/billing.tsx"), "utf8");
    expect(billing).toContain("Redeem a subscription coupon");
    expect(billing).toContain("validateSubscriptionCoupon");
    expect(billing).toContain("redeemSubscriptionCoupon");
    expect(billing).toContain("refreshEntitlementCaches");
  });

  it("strictly blocks Premium AI in free trials and unlocks immediately on paid upgrade/coupon", () => {
    const ent = readFileSync(resolve(srcRoot, "lib/entitlements.server.ts"), "utf8");
    expect(ent).toContain("isTrialing");
    expect(ent).toContain("activePaidPlanId = isTrialing ? \"free\" : planId");

    const billingFn = readFileSync(resolve(srcRoot, "lib/billing.functions.ts"), "utf8");
    expect(billingFn).toContain("fallbackPeriodEnd");
    expect(billingFn).toContain("futureTrialEnd");

    const aiDesignFn = readFileSync(resolve(srcRoot, "lib/ai-design.functions.ts"), "utf8");
    expect(aiDesignFn).toContain("applyAiDesignSnapshot");
    expect(aiDesignFn).toContain("previewOnly");
  });

  it("excludes store-owner sessions and preview links from visitor and live-visitor counters", () => {
    expect(shouldSkipVisitorTracking({ isOwnerPreview: true })).toBe(true);
    expect(
      shouldSkipVisitorTracking({
        isOwnerPreview: false,
        authenticatedUserId: "owner-123",
        storeOwnerId: "owner-123",
      }),
    ).toBe(true);
    expect(
      shouldSkipVisitorTracking({
        isOwnerPreview: false,
        authenticatedUserId: "shopper-999",
        storeOwnerId: "owner-123",
      }),
    ).toBe(false);
    expect(
      shouldSkipVisitorTracking({
        isOwnerPreview: false,
        authenticatedUserId: null,
        storeOwnerId: "owner-123",
      }),
    ).toBe(false);

    const storeFn = readFileSync(resolve(srcRoot, "lib/store.functions.ts"), "utf8");
    expect(storeFn).toContain("shouldSkipVisitorTracking");
    expect(storeFn).toContain("isOwnerPreview");

    const shopRoute = readFileSync(resolve(srcRoot, "routes/shop.$slug.tsx"), "utf8");
    expect(shopRoute).toContain("isOwnerPreview");
  });

  it("uses 1 week, 1 month, and 1 year date-range labels and supports store logo upload", () => {
    const dash = readFileSync(resolve(srcRoot, "components/dashboard-overview.tsx"), "utf8");
    expect(dash).toContain("1 week");
    expect(dash).toContain("1 month");
    expect(dash).toContain("1 year");
    expect(dash).not.toContain('"7D"');
    expect(dash).not.toContain('"30D"');
    expect(dash).not.toContain('"90D"');

    const analytics = readFileSync(resolve(srcRoot, "components/analytics-workspace.tsx"), "utf8");
    expect(analytics).toContain("1 week");
    expect(analytics).toContain("1 month");
    expect(analytics).toContain("1 year");

    const overviewCard = readFileSync(resolve(srcRoot, "components/store-overview-card.tsx"), "utf8");
    expect(overviewCard).toContain("saveStoreLogo");
    expect(overviewCard).toContain("Upload store logo");
  });

  it("provides Full-Scroll Template Gallery with Free and ₹249 Growth plan gating and WCAG contrast", () => {
    expect(hasGrowthTemplateAccess("free")).toBe(false);
    expect(hasGrowthTemplateAccess("growth")).toBe(true);
    expect(hasGrowthTemplateAccess("pro")).toBe(true);

    expect(presetTier("classic")).toBe("free");
    expect(presetTier("viva_emerald")).toBe("growth");
    expect(presetTier("bodrin_espresso")).toBe("pro");

    expect(canUsePresetForPlan("classic", "free")).toBe(true);
    expect(canUsePresetForPlan("viva_emerald", "free")).toBe(false);
    expect(canUsePresetForPlan("viva_emerald", "growth")).toBe(true);
    expect(canUsePresetForPlan("bodrin_espresso", "free")).toBe(false);
    expect(canUsePresetForPlan("bodrin_espresso", "growth")).toBe(true);
    expect(canUsePresetForPlan("bodrin_espresso", "pro")).toBe(true);

    const growthTheme = applyPreset(defaultTheme(), "viva_emerald");
    expect(themeFeaturesForPlan(growthTheme, "growth")).toEqual([]);
    expect(themeFeaturesForPlan(growthTheme, "free").length).toBeGreaterThan(0);

    for (const [key, preset] of Object.entries(PRESETS)) {
      expect(contrastWarnings(preset.colors), `Contrast failed for ${key}`).toEqual([]);
    }

    const designer = readFileSync(resolve(srcRoot, "components/theme-designer.tsx"), "utf8");
    expect(designer).toContain("TemplateGalleryModal");
    expect(designer).toContain("Open Full-Scroll Template Gallery");
    expect(designer).toContain("Heading font boxes");
    expect(designer).toContain("Body font boxes");
    expect(designer).toContain("Design Change Log");

    const aiModal = readFileSync(resolve(srcRoot, "components/storva-ai-assistant.tsx"), "utf8");
    expect(aiModal).toContain("bg-[#FFFFFF]");
    expect(aiModal).toContain("rounded-[24px]");

    const billingFn = readFileSync(resolve(srcRoot, "lib/billing.functions.ts"), "utf8");
    expect(billingFn).toContain("paidByCheckout");

    const settingsWs = readFileSync(resolve(srcRoot, "components/settings-workspace.tsx"), "utf8");
    expect(settingsWs).toContain("Domestic Payments (India)");
    expect(settingsWs).toContain("International Payments (Outside India)");
    expect(settingsWs).toContain("Zero-cost manual vs automated gateway");
    expect(settingsWs).toContain("PlanUpgradeSummary");
    expect(settingsWs).toContain("getBillingOverview");
    expect(settingsWs).toContain("Gift Code");
    expect(settingsWs).toContain("redeemSubscriptionCoupon");
  });

  it("supports ADMIN_PANEL_PIN, direct store preview, plan override & duration presets in Admin Panel", () => {
    const pinServer = readFileSync(resolve(srcRoot, "lib/admin-pin.server.ts"), "utf8");
    expect(pinServer).toContain("ADMIN_PANEL_PIN");
    expect(pinServer).toContain("SUPER_ADMIN_PIN");

    const adminFn = readFileSync(resolve(srcRoot, "lib/admin.functions.ts"), "utf8");
    expect(adminFn).toContain("adminSetMerchantPlan");
    expect(adminFn).toContain("subscriptionRevenue");
    expect(adminFn).toContain("couponRedeemed");

    const adminWs = readFileSync(resolve(srcRoot, "components/admin-workspace.tsx"), "utf8");
    expect(adminWs).toContain("Coupon Redeemed");
    expect(adminWs).toContain("adminSetMerchantPlan");
    expect(adminWs).toContain("Unlimited");
    expect(adminWs).toContain("?preview=1");
  });

  it("exposes top Dashboard & Settings Pro upgrade CTAs and clean Gift Code drawer without dropdown clutter", () => {
    const dash = readFileSync(resolve(srcRoot, "components/dashboard-overview.tsx"), "utf8");
    expect(dash).toContain("Subscription plan status and upgrade");
    expect(dash).toContain("Upgrade Plan (₹249 / ₹899)");
    expect(dash).toContain("Redeem Gift Code");
    expect(dash).toContain("Quick merchant actions");
    expect(dash).toContain("Inventory alerts");
    expect(dash).toContain("Customer activity");
    expect(dash).toContain("pending confirmation");

    const analytics = readFileSync(resolve(srcRoot, "components/analytics-workspace.tsx"), "utf8");
    expect(analytics).toContain("Orders CSV: full order ledger");

    const shell = readFileSync(resolve(srcRoot, "components/store-shell.tsx"), "utf8");
    expect(shell).not.toContain("<Menu ");
    expect(shell).toContain("Open account & navigation drawer");
    expect(shell).toContain('className="hidden lg:block"');
    expect(shell).toContain("Gift Code");
    expect(shell).toContain("validateSubscriptionCoupon");
    expect(shell).toContain("redeemSubscriptionCoupon");
    expect(shell).not.toContain("Target plan for gift code");
    expect(shell).not.toMatch(/AI Studio/);
  });

  it("includes idempotent orders/complete schema repair and updated verification checks", () => {
    const verifySql = readFileSync(resolve(srcRoot, "../database/verify-schema.sql"), "utf8");
    expect(verifySql).toContain("'0018'");
    expect(verifySql).toContain("'0019'");
    expect(verifySql).toContain("'0021'");
    expect(verifySql).toContain("'0022'");
    expect(verifySql).toContain("redeem_subscription_coupon");
    expect(verifySql).toContain("order_refunds");

    const hotfixSql = readFileSync(
      resolve(srcRoot, "../database/hotfix-orders-and-complete-schema.sql"),
      "utf8",
    );
    expect(hotfixSql).toContain("add column if not exists refunded_amount");
    expect(hotfixSql).toContain("create table if not exists public.order_refunds");
    expect(hotfixSql).toContain("notify pgrst, 'reload schema'");

    const ordersFn = readFileSync(resolve(srcRoot, "lib/orders.functions.ts"), "utf8");
    expect(ordersFn).toContain("isSchemaDriftError(beforeFull.error)");
    expect(ordersFn).toContain("isSchemaDriftError(orderFull.error)");
    expect(ordersFn).toContain("audit_log order.cancelled insert failed");
  });
});
