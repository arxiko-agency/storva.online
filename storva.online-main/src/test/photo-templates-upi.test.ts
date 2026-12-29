import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PHOTO_TEMPLATES, applyPhotoTemplateToTheme } from "@/lib/template-catalog";
import { PRESETS, applyPalette, applyPreset, canUsePresetForPlan, defaultTheme, presetTier, themeSchema } from "@/lib/theme-rules";
import { commerceSchema } from "@/lib/pricing-rules";
import { buildUpiPaymentUri } from "@/lib/bank-account-rules";
import { isValidSixDigitPin } from "@/lib/admin-pin.server";
import { evaluateCouponEligibility } from "@/lib/coupon-rules";
import { STATUS_LABELS, TRACKING_STAGE_LABELS, canOneTapShip } from "@/lib/order-rules";

const root = process.cwd();
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("Mandatory Photo-Based Storefront Templates", () => {
  it("stores all 20 template reference images in src/assets/templates", () => {
    const dir = resolve(root, "src/assets/templates");
    expect(existsSync(dir)).toBe(true);
    const files = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    expect(files.length).toBe(20);
  });

  it("maps all 20 photo templates to valid presets, blueprints, and schema-valid sections", () => {
    const entries = Object.values(PHOTO_TEMPLATES);
    expect(entries.length).toBe(20);

    const presetKeys = new Set(Object.keys(PRESETS));
    const blueprints = new Set<string>();
    const base = defaultTheme();

    for (const meta of entries) {
      expect(presetKeys.has(meta.presetKey)).toBe(true);
      expect(Boolean(meta.photoUrl)).toBe(true);
      expect(meta.structureNotes.length).toBeGreaterThanOrEqual(2);
      blueprints.add(meta.blueprint);

      const applied = applyPhotoTemplateToTheme(base, meta.presetKey, applyPreset);
      const parsed = themeSchema.safeParse(applied);
      expect(parsed.success, `Template ${meta.presetKey} failed schema validation`).toBe(true);
      expect(applied.layout.blueprint).toBe(meta.blueprint);
      expect(applied.sections.length).toBeGreaterThanOrEqual(5);
      expect(applied.header.announcement.text.length).toBeGreaterThan(0);
    }

    expect(blueprints.size).toBe(20);
  });
});

describe("Merchant UPI Payment Setup & Storefront URI", () => {
  it("validates merchantUpiId in commerceSchema and rejects malformed VPAs", () => {
    const base = {
      legalName: "Kochi Craft Studio",
      gstin: "",
      businessAddress: "",
      businessState: "",
      gstEnabled: false,
      pricesIncludeGst: true,
      defaultGstRate: 18,
      invoicePrefix: "INV-",
      shippingFlatRate: 49,
      freeShippingAbove: 999,
      codEnabled: true,
      onlineUpiEnabled: true,
      merchantUpiId: "kochicraft@okaxis",
      merchantUpiName: "Kochi Craft Studio",
      merchantUpiNote: "Scan & pay via GPay or PhonePe",
      codFee: 0,
      codMaxOrder: null,
      regions: [],
    };

    const valid = commerceSchema.safeParse(base);
    expect(valid.success).toBe(true);

    const invalid = commerceSchema.safeParse({ ...base, merchantUpiId: "not-a-upi-id" });
    expect(invalid.success).toBe(false);
  });

  it("builds standard NPCI upi://pay deep links with amount and note", () => {
    const uri = buildUpiPaymentUri({
      upiId: "storva@okicici",
      payeeName: "Atelier Store",
      amountInr: 1499.5,
      note: "Order #42",
    });
    expect(uri.startsWith("upi://pay?")).toBe(true);
    const params = new URLSearchParams(uri.split("?")[1]);
    expect(params.get("pa")).toBe("storva@okicici");
    expect(params.get("pn")).toBe("Atelier Store");
    expect(params.get("cu")).toBe("INR");
    expect(params.get("am")).toBe("1499.50");
    expect(params.get("tn")).toBe("Order #42");
  });
});

describe("Dark Emerald-Black SaaS UI & Store Logo Shell", () => {
  it("applies the dark emerald palette (#051F20, #0B2B26, #163832) across dashboard shell & overview", () => {
    const css = read("src/components/storva-dashboard.css");
    const dash = read("src/components/dashboard-overview.tsx");
    expect(css).toContain("#051F20");
    expect(css).toContain("#0B2B26");
    expect(css).toContain("#163832");
    expect(dash).toContain("#0B2B26");
    expect(dash).toContain("#163832");
  });

  it("displays uploaded storeLogoUrl in StoreShell navigation badges and avoids AI Studio regression", () => {
    const shell = read("src/components/store-shell.tsx");
    expect(shell).toContain("storeLogoUrl");
    expect(shell).toContain("getStoreSettings");
    expect(shell).not.toContain("<Menu ");
  });

  it("places Sales Overview at the very top of DashboardOverview and hardens owner/customizer preview detection", () => {
    const dash = read("src/components/dashboard-overview.tsx");
    expect(dash.indexOf("SALES OVERVIEW – MOST IMPORTANT SECTION")).toBeLessThan(
      dash.indexOf("<StoreOverviewCard"),
    );

    const shop = read("src/routes/shop.$slug.tsx");
    expect(shop).toContain("isEmbeddedOrDashboardPreview");
    expect(shop).toContain("window.self !== window.top");

    const analytics = read("src/components/analytics-workspace.tsx");
    expect(analytics).toContain("1 week");
    expect(analytics).toContain("1 month");
    expect(analytics).toContain("1 year");
    expect(analytics).toContain("Custom");
    expect(analytics).toContain("Avg price");
  });

  it("keeps Colour Boxes and Font Boxes independent and rounds AI Studio controls generously", () => {
    const base = defaultTheme();
    const customFonts = { ...base, fonts: { ...base.fonts, heading: "Lora" as const, body: "Rubik" as const } };
    const recolored = applyPalette(customFonts, 0);
    expect(recolored.fonts.heading).toBe("Lora");
    expect(recolored.fonts.body).toBe("Rubik");
    expect(recolored.colors.primary).not.toBe(customFonts.colors.primary);

    const aiPanel = read("src/components/ai-design-panel.tsx");
    expect(aiPanel).toContain("rounded-[20px]");
    expect(aiPanel).toContain("rounded-[22px]");
    expect(aiPanel).toContain("Make my storefront look like this");

    const aiStudio = read("src/components/ai-studio.tsx");
    expect(aiStudio).toContain("refetchOnMount: \"always\"");
  });

  it("ensures Orders/Schema resilience, Store Settings UPI/Bank/International payments, Onboarding UPI, and Top Plan Strip", () => {
    const ordersFn = read("src/lib/orders.functions.ts");
    expect(ordersFn).toContain('.select("*")');
    expect(ordersFn).toContain("mark_cod_collected");
    expect(ordersFn).toContain("markOrderUpiPaid");

    const commerceFn = read("src/lib/commerce.functions.ts");
    expect(commerceFn).toContain("writeMerchantUpiConfig");
    expect(commerceFn).toContain("PGRST204");

    const settings = read("src/components/settings-workspace.tsx");
    expect(settings).toContain("Payments, Shipping &amp; GST");
    expect(settings).toContain("Bank &amp; Payouts");
    expect(settings).toContain("Enter your Merchant UPI ID");

    const onboarding = read("src/routes/_authenticated/onboarding.tsx");
    expect(onboarding).toContain("saveOnboardingUpi");
    expect(onboarding).toContain("Merchant UPI ID");

    const dash = read("src/components/dashboard-overview.tsx");
    expect(dash.indexOf("Top Plan & Pro Upgrade Strip")).toBeLessThan(dash.indexOf("SALES OVERVIEW"));
    expect(dash.match(/aria-label="Subscription plan status and upgrade"/g)?.length).toBe(1);
    expect(dash).toContain("Recent orders");
    expect(dash).toContain("Recent activity");
    expect(dash).toContain("Inventory alerts");
    expect(dash).toContain("Customer activity");
    expect(dash).toContain("Top products &amp; fulfillment");

    const catalog = read("src/components/catalog-workspace.tsx");
    expect(catalog).toContain("saveQuickPrice");
    expect(catalog).toContain("In Stock");
    expect(catalog).toContain("Low Stock");
    expect(catalog).toContain("Out of stock");

    const shell = read("src/components/store-shell.tsx");
    expect(shell).toContain("Gift Code");
    expect(shell).toContain("Open account & navigation drawer");
    expect(shell).toContain("Plans &amp; Upgrade");
    expect(shell).toContain("isPlatformAdmin");
    expect(shell).not.toContain("ADMIN_PANEL_PIN");
  });

  it("enforces 6-digit PIN gate, single-use coupon expiration, and last-active tracking in Super Admin", () => {
    expect(isValidSixDigitPin("123456")).toBe(true);
    expect(isValidSixDigitPin("12345")).toBe(false);
    expect(isValidSixDigitPin("12ab56")).toBe(false);

    const unusedCoupon = {
      code: "STORVA-GIFT1",
      discountType: "free_plan" as const,
      discountValue: 100,
      planId: "growth" as const,
      billingInterval: "monthly" as const,
      isSingleUse: true,
      maxUses: 1,
      usedCount: 0,
      isActive: true,
      expiresAt: null,
    };

    expect(
      evaluateCouponEligibility(unusedCoupon, "growth", "monthly").ok,
    ).toBe(true);

    const usedOnceCoupon = { ...unusedCoupon, usedCount: 1, isActive: false };
    expect(
      evaluateCouponEligibility(usedOnceCoupon, "growth", "monthly").ok,
    ).toBe(false);

    const verifySql = read("database/verify-schema.sql");
    expect(verifySql).toContain("subscription_coupon_redemptions");
    expect(verifySql).not.toContain("public.coupon_redemptions");

    const adminWs = read("src/components/admin-workspace.tsx");
    expect(adminWs).toContain("6-Digit PIN Protected");
    expect(adminWs).toContain("Enter 6-Digit Admin PIN");
    expect(adminWs).toContain("Used & Expired");
    expect(adminWs).toContain("lastActiveAt");

    const settingsWs = read("src/components/settings-workspace.tsx");
    expect(settingsWs).toContain('queryKey: ["analytics"]');
  });

  it("supports customer Buy Now, product variants, immediate Processing status, public Order Tracking, and one-tap Mark as Sent", () => {
    expect(STATUS_LABELS.pending).toBe("Processing");
    expect(STATUS_LABELS.shipped).toBe("Shipped / Sent");
    expect(TRACKING_STAGE_LABELS.placed.label).toContain("Processing");
    expect(TRACKING_STAGE_LABELS.shipped.label).toBe("Shipped / Sent");
    expect(canOneTapShip("pending")).toBe(true);
    expect(canOneTapShip("confirmed")).toBe(true);
    expect(canOneTapShip("packed")).toBe(true);
    expect(canOneTapShip("shipped")).toBe(false);
    expect(canOneTapShip("delivered")).toBe(false);

    const storefrontView = read("src/components/storefront-view.tsx");
    expect(storefrontView).toContain("Buy Now");
    expect(storefrontView).toContain("Add to Cart");
    expect(storefrontView).toContain("trackOrderAction");

    const shopRoute = read("src/routes/shop.$slug.tsx");
    expect(shopRoute).toContain("Track Order");
    expect(shopRoute).toContain("handleBuyNow");

    const trackingRoute = read("src/routes/shop.$slug_.orders.tsx");
    expect(trackingRoute).toContain("lookupStorefrontOrder");
    expect(trackingRoute).toContain("refreshGuestOrders");

    const storeFn = read("src/lib/store.functions.ts");
    expect(storeFn).toContain("lookupStorefrontOrder");
    expect(storeFn).toContain("refreshGuestOrders");

    const ordersDash = read("src/components/orders-dashboard.tsx");
    expect(ordersDash).toContain("Mark as Sent");

    const dashOverview = read("src/components/dashboard-overview.tsx");
    expect(dashOverview).toContain("Mark as Sent");
  });

  it("ensures mobile preview framing, banner contrast, store photo upload, and 5 free vs ₹249 template unlock", () => {
    const freeTemplates = Object.keys(PHOTO_TEMPLATES).filter((k) => presetTier(k) === "free");
    const paidTemplates = Object.keys(PHOTO_TEMPLATES).filter((k) => presetTier(k) !== "free");
    expect(freeTemplates.length).toBeGreaterThanOrEqual(4);
    expect(freeTemplates.length).toBeLessThanOrEqual(6);
    expect(paidTemplates.length).toBeGreaterThan(0);

    for (const k of paidTemplates) {
      expect(canUsePresetForPlan(k, "free")).toBe(false);
      expect(canUsePresetForPlan(k, "growth")).toBe(true);
    }

    const designer = read("src/components/theme-designer.tsx");
    expect(designer).toContain("max-w-[360px]");
    expect(designer).toContain("Store Logo or Custom Photo");

    const sfView = read("src/components/storefront-view.tsx");
    expect(sfView).toContain("readableOn(t.colors.secondary || t.colors.surface)");

    const overviewCard = read("src/components/store-overview-card.tsx");
    expect(overviewCard).toContain("Upload logo or photo");

    const ordersDash = read("src/components/orders-dashboard.tsx");
    expect(ordersDash).not.toContain("text-red-700");
  });
});
