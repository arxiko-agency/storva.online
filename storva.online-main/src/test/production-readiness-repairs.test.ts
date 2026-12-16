import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  clearAdminLoginPending,
  markAdminLoginPending,
  safeRedirect,
  takeAdminLoginPending,
} from "../lib/auth-redirect";
import { buildUpiDeepLinks, buildUpiPaymentUri, validateUpiUtr } from "../lib/bank-account-rules";
import {
  extractCustomDomainHost,
  normalizeCustomDomain,
  resolveStorefrontUrls,
} from "../lib/domain-rules";
import {
  evaluateCouponEligibility,
  formatCouponOffer,
  getCouponPlanBenefits,
} from "../lib/coupon-rules";
import { checkoutSchema, friendlyDbError, parseSchemaError } from "../lib/order-rules";

const root = path.resolve(__dirname, "../..");

describe("Production readiness repairs (coupons, admin, DB schema, Google Pay/UPI)", () => {
  it("removes hardcoded DEMO_GIFT_CODES from shared dialogs and computes coupon benefits accurately", () => {
    const sharedDialogsSrc = readFileSync(path.join(root, "src/components/shared-dialogs.tsx"), "utf8");
    expect(sharedDialogsSrc).not.toContain("DEMO_GIFT_CODES");
    expect(sharedDialogsSrc).toContain("validateSubscriptionCoupon");
    expect(sharedDialogsSrc).toContain("redeemSubscriptionCoupon");

    const proBenefits = getCouponPlanBenefits("pro", {
      product_limit: 1000,
      order_limit: 5000,
      storage_mb: 10240,
      ai_limit: 1000,
    });
    expect(proBenefits[0]).toContain("Premium storefront unlocked");
    expect(proBenefits[1]).toContain("1,000");

    const expired = evaluateCouponEligibility(
      {
        isActive: true,
        expiresAt: "2020-01-01T00:00:00.000Z",
        usedCount: 0,
        maxUses: 5,
        isSingleUse: false,
        planId: "growth",
        billingInterval: "monthly",
      },
      "growth",
      "monthly",
      Date.parse("2026-01-01T00:00:00.000Z"),
    );
    expect(expired.ok).toBe(false);
    expect(formatCouponOffer({ discountType: "free_plan", discountValue: 100, durationDays: 60 })).toContain("60d");
    expect(friendlyDbError("COUPON_ALREADY_REDEEMED: You have already redeemed this coupon.")).toContain(
      "already redeemed",
    );
  });

  it("isolates /admin/login from safeRedirect and preserves admin OAuth pending marker", () => {
    expect(safeRedirect("/admin/login", "/dashboard")).toBe("/dashboard");
    expect(safeRedirect("/admin", "/dashboard")).toBe("/admin");
    clearAdminLoginPending();
    expect(takeAdminLoginPending()).toBe(false);
    markAdminLoginPending();
    expect(takeAdminLoginPending()).toBe(true);
    expect(takeAdminLoginPending()).toBe(false);

    const adminLoginSrc = readFileSync(path.join(root, "src/routes/admin_.login.tsx"), "utf8");
    expect(adminLoginSrc).toContain('signOut("/admin/login")');
    expect(adminLoginSrc).toContain("markAdminLoginPending");

    const appShellSrc = readFileSync(path.join(root, "src/components/app-shell.tsx"), "utf8");
    expect(appShellSrc).toContain("isAdminRoute");
  });

  it("includes all missing DB structures (online_upi_enabled, merchant_payment_providers, place_order, redeem_subscription_coupon) in apply-missing.sql and parses errors cleanly", () => {
    const applySql = readFileSync(path.join(root, "database/apply-missing.sql"), "utf8");
    expect(applySql).toContain("online_upi_enabled");
    expect(applySql).toContain("merchant_upi_id");
    expect(applySql).toContain("public.merchant_payment_providers");
    expect(applySql).toContain("public.place_order");
    expect(applySql).toContain("public.redeem_subscription_coupon");
    expect(applySql).not.toContain("v_coupon.id::text");
    expect(applySql).toContain("not valid;");
    expect(applySql).toContain("notify pgrst, 'reload schema';");

    const migration0022 = readFileSync(
      path.join(root, "drizzle/migrations/0022_analytics_admin_pin_coupons.sql"),
      "utf8",
    );
    expect(migration0022).not.toContain("v_coupon.id::text");

    const colErr = parseSchemaError({
      code: "PGRST204",
      message: "Could not find the 'online_upi_enabled' column of 'store_commerce_settings' in the schema cache",
    });
    expect(colErr.isSchemaError).toBe(true);
    expect(colErr.missingObject).toBe("store_commerce_settings.online_upi_enabled");

    const tblErr = parseSchemaError({
      code: "PGRST205",
      message: "Could not find the table 'public.merchant_payment_providers' in the schema cache",
    });
    expect(tblErr.isSchemaError).toBe(true);
    expect(tblErr.missingObject).toBe("public.merchant_payment_providers");

    const fnErr = parseSchemaError({
      code: "PGRST202",
      message:
        "Could not find the function public.place_order(_checkout_key, _customer, _items, _notes, _payment_method, _slug) in the schema cache",
    });
    expect(fnErr.isSchemaError).toBe(true);
    expect(fnErr.missingObject).toContain("public.place_order");
  });

  it("generates NPCI UPI & Google Pay deep links cleanly without PIN/OTP collection", () => {
    const links = buildUpiDeepLinks({
      upiId: "storvastore@okaxis",
      payeeName: "Storva Store",
      amount: 499.5,
      note: "Order #1024",
    });
    expect(links.upiUri).toContain("upi://pay?");
    expect(links.upiUri).toContain("pa=storvastore%40okaxis");
    expect(links.upiUri).toContain("am=499.50");
    expect(links.upiUri).toContain("cu=INR");
    expect(links.googlePayUri).toContain("tez://upi/pay?");

    const paymentsSrc = readFileSync(path.join(root, "src/routes/_dashboard/payments.tsx"), "utf8");
    expect(paymentsSrc).toContain("saveDirectUpiSettings");

    const shopSrc = readFileSync(path.join(root, "src/routes/shop.$slug.tsx"), "utf8");
    expect(shopSrc).toContain("Pay via Google Pay");
    expect(shopSrc).toContain("STORVA never asks for your UPI PIN or OTP");
  });

  it("includes authoritative place_order server fallback, redesigned Store Card sections, and removes Payments EN/ML switcher", () => {
    const storeFnSrc = readFileSync(path.join(root, "src/lib/store.functions.ts"), "utf8");
    expect(storeFnSrc).toContain("executePlaceOrderServerFallback");
    expect(storeFnSrc).toContain('eq("checkout_key", input.checkoutKey)');

    const dashboardSrc = readFileSync(path.join(root, "src/routes/_dashboard/dashboard.tsx"), "utf8");
    expect(dashboardSrc).toContain("Setup Progress");
    expect(dashboardSrc).toContain("Visit Store");
    expect(dashboardSrc).toContain("Domain &amp; Details");
    expect(dashboardSrc).toContain("Customize Theme");
    expect(dashboardSrc).not.toContain('className="h-1.5 rounded-full bg-secondary"');

    const paymentsSrc = readFileSync(path.join(root, "src/routes/_dashboard/payments.tsx"), "utf8");
    expect(paymentsSrc).not.toContain("മലയാളം");
    expect(paymentsSrc).not.toContain("paymentLanguageLabel");
    expect(paymentsSrc).not.toContain("bg-[#FFFBEB]");
    expect(paymentsSrc).toContain("Payment configuration attention needed");

    const dialogSrc = readFileSync(path.join(root, "src/components/ui/dialog.tsx"), "utf8");
    expect(dialogSrc).toContain("w-[calc(100vw-1.5rem)]");
    expect(dialogSrc).toContain("max-h-[90dvh] overflow-y-auto");

    const appShellSrc = readFileSync(path.join(root, "src/components/app-shell.tsx"), "utf8");
    expect(appShellSrc).toContain("overflow-x-clip");

    const productsSrc = readFileSync(path.join(root, "src/routes/_dashboard/products.tsx"), "utf8");
    expect(productsSrc).toContain("sm:flex-1");
  });

  it("removes dummy/mock data and placeholders from Admin Panel and merchant dashboard pages", () => {
    const adminSrc = readFileSync(path.join(root, "src/routes/_dashboard/admin.tsx"), "utf8");
    expect(adminSrc).not.toContain('placeholder="STORVA30"');
    expect(adminSrc).toContain("couponsSchemaReady");
    expect(adminSrc).toContain("No orders yet");

    const adminLoginSrc = readFileSync(path.join(root, "src/routes/admin_.login.tsx"), "utf8");
    expect(adminLoginSrc).not.toContain("admin@storva.online");

    for (const rel of [
      "src/routes/_dashboard/discounts.tsx",
      "src/routes/_dashboard/marketing.tsx",
      "src/routes/_dashboard/shipping.tsx",
      "src/routes/_dashboard/whatsapp.tsx",
    ]) {
      const src = readFileSync(path.join(root, rel), "utf8");
      expect(src).not.toContain("Mock data");
      expect(src).not.toContain("Field & Hearth");
      expect(src).not.toContain("Ananya Iyer");
      expect(src).not.toContain("WELCOME150");
      expect(src).not.toMatch(/\bdemo\(/);
    }
  });

  it("places Profile with person icon in Settings slot at bottom of sidebar and persists Settings/Payments Google Pay & UPI without PGRST204 blocks", () => {
    const appShellSrc = readFileSync(path.join(root, "src/components/app-shell.tsx"), "utf8");
    expect(appShellSrc).toContain('{ to: "/settings", icon: User, label: "Profile" }');
    expect(appShellSrc.indexOf("Store Operations")).toBeLessThan(appShellSrc.indexOf("Account & Plans"));

    const settingsSrc = readFileSync(path.join(root, "src/routes/_dashboard/settings.tsx"), "utf8");
    expect(settingsSrc).toContain("getCommerceSettings");
    expect(settingsSrc).toContain("saveCommerceSettings");
    expect(settingsSrc).toContain("Save Payments & UPI");

    const storeFnSrc = readFileSync(path.join(root, "src/lib/store.functions.ts"), "utf8");
    expect(storeFnSrc).toContain('.neq("id", context.userId)');

    const commerceFnSrc = readFileSync(path.join(root, "src/lib/commerce.functions.ts"), "utf8");
    expect(commerceFnSrc).toContain("return { ok: true, schemaWarning };");
  });

  it("removes Malayalam toggle from Home page, fixes Footer without STORVA ↗, and adds Contact us on Login", () => {
    const headerSrc = readFileSync(path.join(root, "src/components/storva/site-header.tsx"), "utf8");
    expect(headerSrc).not.toContain("മലയാളം");
    expect(headerSrc).not.toContain("useEditorLocale");

    const indexSrc = readFileSync(path.join(root, "src/routes/index.tsx"), "utf8");
    expect(indexSrc).not.toContain("useEditorLocale");

    const footerSrc = readFileSync(path.join(root, "src/components/storva/site-footer.tsx"), "utf8");
    expect(footerSrc).not.toContain("STORVA ↗");
    expect(footerSrc).not.toContain("useEditorLocale");
    expect(footerSrc).toContain("© 2026 STORVA. All rights reserved.");
    expect(footerSrc).toContain("mailto:storvaonline@gmail.com");
    expect(footerSrc).toContain("tel:+918129161124");
    expect(footerSrc).toContain("8129161124");

    const loginSrc = readFileSync(path.join(root, "src/routes/login.tsx"), "utf8");
    expect(loginSrc).toContain("Contact us");
    expect(loginSrc).toContain("mailto:storvaonline@gmail.com");
    expect(loginSrc).toContain("tel:+918129161124");
    expect(loginSrc).toContain("8129161124");
  });

  it("encodes UPI links with %20 (no '+'), relaxes short delivery house numbers, and exposes merchant UPI guidance", () => {
    const links = buildUpiDeepLinks({
      upiId: "arxiko@okicici",
      payeeName: "ARXIKO Store",
      amount: 1299,
      note: "Order at ARXIKO",
    });
    expect(links.upiUri).toContain("tn=Order%20at%20ARXIKO");
    expect(links.upiUri).toContain("pn=ARXIKO%20Store");
    expect(links.upiUri).not.toContain("+");
    expect(links.googlePayUri).toContain("tn=Order%20at%20ARXIKO");
    expect(links.googlePayUri).not.toContain("+");
    expect(
      buildUpiPaymentUri({
        upiId: "arxiko@okicici",
        payeeName: "ARXIKO Store",
        amountInr: 1299,
        note: "Order at ARXIKO",
      }),
    ).toBe(links.upiUri);

    const parsedShortHouse = checkoutSchema.safeParse({
      slug: "arxiko",
      checkoutKey: "22222222-2222-4222-8222-222222222222",
      customer: {
        name: "Asha Menon",
        phone: "9876543210",
        email: "",
        line1: "12B",
        line2: "",
        city: "Kochi",
        state: "Kerala",
        pincode: "682001",
      },
      notes: "",
      paymentMethod: "upi",
      items: [{ productId: "11111111-1111-4111-8111-111111111111", quantity: 1 }],
    });
    expect(parsedShortHouse.success).toBe(true);

    const shopSrc = readFileSync(path.join(root, "src/routes/shop.$slug.tsx"), "utf8");
    expect(shopSrc).toContain("storva_checkout_draft_");
    expect(shopSrc).toContain("directUpiLinks");
    expect(shopSrc).toContain('import("qrcode")');

    const settingsSrc = readFileSync(path.join(root, "src/routes/_dashboard/settings.tsx"), "utf8");
    expect(settingsSrc).toContain("Google Pay for Business, PhonePe Business, or Paytm for Business");
    expect(settingsSrc).toContain("Account holder / Business name");

    const paymentsSrc = readFileSync(path.join(root, "src/routes/_dashboard/payments.tsx"), "utf8");
    expect(paymentsSrc).toContain("Google Pay for Business, PhonePe Business, or Paytm for Business");
  });

  it("requires delivery address before payment, persists cart/address/UTR across switches, enforces 12-digit UTR & pending verification, and provides fallback options", () => {
    expect(validateUpiUtr("")).toEqual({
      ok: false,
      error: expect.stringContaining("12-digit UTR"),
    });
    expect(validateUpiUtr("123456")).toEqual({
      ok: false,
      error: expect.stringContaining("12 digits"),
    });
    expect(validateUpiUtr("UTR123456789")).toEqual({
      ok: false,
      error: expect.stringContaining("12 digits"),
    });
    expect(validateUpiUtr("4123 4567 8901")).toEqual({
      ok: true,
      clean: "412345678901",
    });

    const shopSrc = readFileSync(path.join(root, "src/routes/shop.$slug.tsx"), "utf8");
    expect(shopSrc).toContain('"address" | "payment"');
    expect(shopSrc).toContain("Continue to delivery address");
    expect(shopSrc).toContain("Continue to payment");
    expect(shopSrc).toContain("window.localStorage.setItem(draftStorageKey");
    expect(shopSrc).toContain("window.sessionStorage.setItem(draftStorageKey");
    expect(shopSrc).toContain("Switch to Cash on Delivery");
    expect(shopSrc).toContain("Copy UPI ID");
    expect(shopSrc).toContain("Payment pending verification");
    expect(shopSrc).toContain("error={fieldErrors.house}");
    expect(shopSrc).toContain("fieldErrors.utr");

    const ordersSrc = readFileSync(path.join(root, "src/routes/_dashboard/orders.tsx"), "utf8");
    expect(ordersSrc).toContain("Payment pending verification");
    expect(ordersSrc).toContain("Verify bank receipt &amp; mark paid");
  });

  it("shows live .storva.online link below store slug, supports custom domains, puts Profile first in sidebar, and fixes Admin PIN audit UUID bug", () => {
    expect(normalizeCustomDomain("https://Shop.MyBrand.in/")).toEqual({
      ok: true,
      domain: "shop.mybrand.in",
    });
    expect(normalizeCustomDomain("mystore.storva.online")).toMatchObject({ ok: false });
    expect(extractCustomDomainHost("shop.mybrand.in", "storva.online")).toBe("shop.mybrand.in");
    expect(extractCustomDomainHost("uhhjg.storva.online", "storva.online")).toBeNull();
    expect(
      resolveStorefrontUrls({
        slug: "uhhjg",
        origin: "https://storva.online",
        customDomain: "shop.mybrand.in",
      }),
    ).toMatchObject({
      subdomainUrl: "https://uhhjg.storva.online",
      customDomainUrl: "https://shop.mybrand.in",
      primaryUrl: "https://shop.mybrand.in",
    });

    const onboardingSrc = readFileSync(path.join(root, "src/routes/_authenticated/onboarding.tsx"), "utf8");
    expect(onboardingSrc).toContain("Free store link preview:");

    const settingsSrc = readFileSync(path.join(root, "src/routes/_dashboard/settings.tsx"), "utf8");
    expect(settingsSrc).toContain("Free store domain (.${baseDomain})");
    expect(settingsSrc).toContain("Live store link:");
    expect(settingsSrc).toContain("Custom domain (use your own purchased domain)");
    expect(settingsSrc).toContain("saveCustomDomain");

    const appShellSrc = readFileSync(path.join(root, "src/components/app-shell.tsx"), "utf8");
    expect(appShellSrc.indexOf("profileNavItem")).toBeLessThan(appShellSrc.indexOf("visibleGroups.map"));

    const adminPinSrc = readFileSync(path.join(root, "src/lib/admin-pin.server.ts"), "utf8");
    expect(adminPinSrc).not.toContain('entity_id: "default"');

    const entitlementsSrc = readFileSync(path.join(root, "src/lib/entitlements.server.ts"), "utf8");
    expect(entitlementsSrc).not.toContain('entity_id: "ai_credits"');

    const adminSrc = readFileSync(path.join(root, "src/routes/_dashboard/admin.tsx"), "utf8");
    expect(adminSrc).toContain("adminStatusQuery.isError");
    expect(adminSrc).toContain("Copy Admin SQL");

    const sqlSrc = readFileSync(path.join(root, "database/apply-missing.sql"), "utf8");
    expect(sqlSrc).toContain("custom_domain text");
    expect(sqlSrc).toContain("profiles_custom_domain_unique");
  });
});
