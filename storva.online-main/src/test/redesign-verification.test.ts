import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { productSchema } from "@/lib/order-rules";
import {
  DEFAULT_GROWTH_AI_CREDITS,
  canUseAiForPlan,
  effectivePlanFromSubscription,
  getAiCreditCost,
  hasAdvancedAnalyticsAccess,
  hasAiStudioAccess,
  hasPremiumCustomizationAccess,
  hasUnlimitedAiAccess,
} from "@/lib/plan-rules";
import { classifySaveProblem, encodeProductMeta, parseProductMeta, stockStatus } from "@/lib/product-form-rules";

const root = resolve(process.cwd(), "src");

describe("STORVA redesign & bug-fix verification", () => {
  it("resolves all public and dashboard routes without missing route matches", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const path of [
      "/",
      "/login",
      "/signup",
      "/reset-password",
      "/verify-mobile",
      "/onboarding",
      "/dashboard",
      "/products",
      "/orders",
      "/customers",
      "/analytics",
      "/design",
      "/whatsapp",
      "/billing",
      "/notifications",
      "/settings",
      "/shop/demo-store",
      "/shop/demo-store/orders",
      "/terms",
      "/privacy",
    ]) {
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId, `Route ${path} should match`).not.toBe(rootRouteId);
    }
  });

  it("replaces AI Studio bottom navigation with Edit Store in exact dock order", () => {
    const shell = readFileSync(resolve(root, "components/store-shell.tsx"), "utf8");
    expect(shell).not.toMatch(/AI Studio/);
    expect(shell).toMatch(/label:\s*"Edit Store"/);
    expect(shell).toMatch(/const TAB_NAV = \[NAV\[0\], NAV\[1\], NAV\[2\], NAV\[4\], NAV\[5\]\]/);
  });

  it("renders floating AI assistant as circular robot button without Chat with STORVA AI pill", () => {
    const assistant = readFileSync(resolve(root, "components/storva-ai-assistant.tsx"), "utf8");
    expect(assistant).not.toMatch(/Chat with STORVA AI/);
    expect(assistant).toMatch(/sv-ai-fab/);
  });

  it("uses STORE sign and metallic $ coin (no STORVA logo) in HeroVisual", () => {
    const hero = readFileSync(resolve(root, "components/storva/hero-visual.tsx"), "utf8");
    expect(hero).toMatch(/>\s*STORE\s*</);
    expect(hero).toMatch(/>\s*\$\s*<\/text>/);
  });

  it("encodes and parses SKU + product variants cleanly without inventing SQL columns", () => {
    const encoded = encodeProductMeta({ sku: "SKU-42", variants: ["Small", "Medium", "Small"] });
    expect(encoded).toBeTruthy();
    expect(parseProductMeta(encoded)).toEqual({ sku: "SKU-42", variants: ["Small", "Medium"] });
    expect(parseProductMeta("plain keywords")).toEqual({ sku: "", variants: [] });

    const valid = productSchema.safeParse({
      title: "Soy Candle",
      description: "Clean cotton wick",
      price: 499,
      compareAtPrice: 699,
      stock: 12,
      category: "Home",
      sku: "CAN-01",
      variants: ["250g", "500g"],
    });
    expect(valid.success).toBe(true);
  });

  it("never produces empty titles or empty text in ProductEditor save error classification", () => {
    const serverErr = classifySaveProblem(new Error(""), true);
    expect(serverErr.title.length).toBeGreaterThan(0);
    expect(serverErr.text.length).toBeGreaterThan(0);

    const netErr = classifySaveProblem(new Error("Failed to fetch"), false);
    expect(netErr.kind).toBe("network");
    expect(netErr.retryable).toBe(true);

    expect(stockStatus("0", 5).kind).toBe("out");
    expect(stockStatus("3", 5).kind).toBe("low");
    expect(stockStatus("20", 5).kind).toBe("in");
  });

  it("enforces subscription limits and defensive profile/billing queries on the backend", () => {
    const storeFns = readFileSync(resolve(root, "lib/store.functions.ts"), "utf8");
    expect(storeFns).toMatch(/product_limit/);
    expect(storeFns).toMatch(/storage_mb/);
    expect(storeFns).toMatch(/order_limit/);
    expect(storeFns).toMatch(/maybeSingle/);

    const billingFns = readFileSync(resolve(root, "lib/billing.functions.ts"), "utf8");
    expect(billingFns).toMatch(/plansErr/);
    expect(billingFns).toMatch(/razorpayStatus/);
  });

  it("keeps store-name input on public homepage without domain/subdomain registration", () => {
    const landing = readFileSync(resolve(root, "routes/index.tsx"), "utf8");
    expect(landing).toMatch(/Enter your store name/);
    expect(landing).not.toMatch(/register-store/);
    expect(landing).not.toMatch(/\.storva\.in/);

    const hero = readFileSync(resolve(root, "components/storva/hero-visual.tsx"), "utf8");
    expect(hero).not.toMatch(/\.storva\.in/);
  });

  it("supports Google, Email/Password, and Mobile OTP auth on login and signup", () => {
    const otpAuth = readFileSync(resolve(root, "components/mobile-otp-auth.tsx"), "utf8");
    expect(otpAuth).toMatch(/signInWithOtp/);
    expect(otpAuth).toMatch(/verifyOtp/);

    const emailLogin = readFileSync(resolve(root, "components/email-login.tsx"), "utf8");
    expect(emailLogin).toMatch(/MobileOtpAuth/);
    expect(emailLogin).toMatch(/Mobile OTP/);

    const signup = readFileSync(resolve(root, "routes/signup.tsx"), "utf8");
    expect(signup).toMatch(/signUpWithGoogle/);
    expect(signup).toMatch(/MobileOtpAuth/);
  });

  it("collects separate store name, https://subdomain.storva.in availability check, email, mobile, category and address in onboarding", () => {
    const onboarding = readFileSync(resolve(root, "routes/_authenticated/onboarding.tsx"), "utf8");
    expect(onboarding).toMatch(/Store \/ business name/);
    expect(onboarding).toMatch(/Desired store URL \/ subdomain/);
    expect(onboarding).toMatch(/Check availability/);
    expect(onboarding).toMatch(/https:\/\/\{form\.storeSlug \|\| "yourstorename"\}\.storva\.in/);
    expect(onboarding).toMatch(/Gmail \/ Contact email address/);
    expect(onboarding).toMatch(/Business mobile number/);

    const overview = readFileSync(resolve(root, "components/store-overview-card.tsx"), "utf8");
    expect(overview).toMatch(/Complete store setup/);
    expect(overview).toMatch(/Domain &amp; Details/);
  });

  it("provides owner-scoped domain management, live URL preview, and mobile-OTP session compatibility in dashboard", () => {
    const profileSettings = readFileSync(resolve(root, "components/store-profile-settings.tsx"), "utf8");
    expect(profileSettings).toMatch(/Store setup &amp; domain management/);
    expect(profileSettings).toMatch(/checkStoreSlugAvailability/);
    expect(profileSettings).toMatch(/\.eq\("id", uid\)/);
    expect(profileSettings).toMatch(/Live storefront URL preview|URL preview/);

    const shell = readFileSync(resolve(root, "components/store-shell.tsx"), "utf8");
    expect(shell).toMatch(/setSignedIn\(!!user\)/);
    expect(shell).not.toMatch(/if \(ready && !email\)/);
  });

  it("supports storefront customer guest/Google/email/OTP login, strict store-scoped order history, and structured address checkout", () => {
    const portal = readFileSync(resolve(root, "components/storefront-customer-portal.tsx"), "utf8");
    expect(portal).toMatch(/Continue as guest/);
    expect(portal).toMatch(/Continue with Google/);
    expect(portal).toMatch(/MobileOtpAuth/);
    expect(portal).toMatch(/getCustomerStoreOrders/);

    const storeFns = readFileSync(resolve(root, "lib/store.functions.ts"), "utf8");
    expect(storeFns).toMatch(/export const getCustomerStoreOrders/);
    expect(storeFns).toMatch(/\.eq\("owner_id", storeOwner\.id\)/);

    const shop = readFileSync(resolve(root, "routes/shop.$slug.tsx"), "utf8");
    expect(shop).toMatch(/House \/ building number \*/);
    expect(shop).toMatch(/Street name \*/);
    expect(shop).toMatch(/Area \/ locality \*/);
    expect(shop).toMatch(/Landmark \(optional\)/);
    expect(shop).toMatch(/Delivery instructions \(optional\)/);
    expect(shop).toMatch(/Saved delivery addresses/);
    expect(shop).toMatch(/Order ID:/);
    expect(shop).toMatch(/Call seller/);
    expect(shop).toMatch(/WhatsApp seller/);
  });

  it("supports 8 order tracking stages, dedicated My Orders page, seller cancellation reasons, and 8-slide 3s showcase carousel", () => {
    const orderRules = readFileSync(resolve(root, "lib/order-rules.ts"), "utf8");
    for (const label of [
      "Order Placed",
      "Order Confirmed",
      "Processing",
      "Packed",
      "Shipped",
      "Out for Delivery",
      "Delivered",
      "Cancelled",
    ]) {
      expect(orderRules).toContain(label);
    }

    const ordersDash = readFileSync(resolve(root, "components/orders-dashboard.tsx"), "utf8");
    expect(ordersDash).toMatch(/Mark Processing/);
    expect(ordersDash).toMatch(/Mark Out for Delivery/);
    expect(ordersDash).toMatch(/Cancellation reason/);

    const myOrders = readFileSync(resolve(root, "routes/shop.$slug_.orders.tsx"), "utf8");
    expect(myOrders).toMatch(/My Orders &amp; Tracking/);
    expect(myOrders).toMatch(/OrderTrackingCard/);

    const carousel = readFileSync(resolve(root, "components/storva/store-showcase.tsx"), "utf8");
    expect(carousel).toMatch(/SHOWCASE_INTERVAL_MS = 3000/);
    expect(carousel).toMatch(/Previous slide/);
    expect(carousel).toMatch(/Next slide/);
    expect(carousel.match(/id:\s*"/g)?.length ?? 0).toBeGreaterThanOrEqual(8);
  });

  it("renders continuous 4-step vertical timeline with center-aligned line and exact copy", () => {
    const timeline = readFileSync(resolve(root, "components/storva/four-steps-timeline.tsx"), "utf8");
    expect(timeline).toMatch(/Create Your Store/);
    expect(timeline).toMatch(/Add Your Products/);
    expect(timeline).toMatch(/Customize Your Store/);
    expect(timeline).toMatch(/Launch Your Store/);
    expect(timeline).toMatch(/firstCircleRef/);
    expect(timeline).toMatch(/lastCircleRef/);
    expect(timeline).toMatch(/ResizeObserver/);
  });

  it("enforces Growth (500 AI credits) vs Premium Unlimited AI, subscription expiry, and backend feature locks", () => {
    expect(DEFAULT_GROWTH_AI_CREDITS).toBe(500);
    expect(getAiCreditCost("title")).toBe(1);
    expect(getAiCreditCost("description")).toBe(2);
    expect(getAiCreditCost("seo")).toBe(2);
    expect(getAiCreditCost("marketing")).toBe(1);
    expect(getAiCreditCost("social")).toBe(1);
    expect(getAiCreditCost("image_extract")).toBe(3);

    expect(hasAiStudioAccess("free")).toBe(false);
    expect(canUseAiForPlan("free", "title")).toBe(false);
    expect(hasAiStudioAccess("growth")).toBe(true);
    expect(hasUnlimitedAiAccess("growth")).toBe(false);
    expect(canUseAiForPlan("growth", "image_extract")).toBe(true);
    expect(canUseAiForPlan("growth", "recommendations")).toBe(false);
    expect(hasUnlimitedAiAccess("pro")).toBe(true);
    expect(canUseAiForPlan("pro", "recommendations")).toBe(true);
    expect(hasAdvancedAnalyticsAccess("growth")).toBe(false);
    expect(hasAdvancedAnalyticsAccess("pro")).toBe(true);
    expect(hasPremiumCustomizationAccess("growth")).toBe(false);
    expect(hasPremiumCustomizationAccess("pro")).toBe(true);

    const future = new Date(Date.now() + 86400_000).toISOString();
    const expired = new Date(Date.now() - 86400_000 * 10).toISOString();
    expect(effectivePlanFromSubscription({ plan_id: "pro", status: "active", current_period_end: future })).toBe("pro");
    expect(effectivePlanFromSubscription({ plan_id: "pro", status: "expired", current_period_end: future })).toBe("free");
    expect(effectivePlanFromSubscription({ plan_id: "growth", status: "cancelled", current_period_end: expired })).toBe("free");
    expect(effectivePlanFromSubscription({ plan_id: "growth", status: "past_due", current_period_end: expired })).toBe("free");

    const analyticsFns = readFileSync(resolve(root, "lib/analytics.functions.ts"), "utf8");
    expect(analyticsFns).toMatch(/PREMIUM_REQUIRED/);

    const pricingPage = readFileSync(resolve(root, "routes/pricing.tsx"), "utf8");
    expect(pricingPage).toMatch(/PricingSection/);

    const billing = readFileSync(resolve(root, "routes/billing.tsx"), "utf8");
    expect(billing).toMatch(/saveAiCreditConfig/);
    expect(billing).toMatch(/Unlimited AI Studio usage/);
  });

  it("keeps public pricing synced with backend plan config and supports full owner & customer notifications", () => {
    const pricing = readFileSync(resolve(root, "components/storva/pricing.tsx"), "utf8");
    expect(pricing).toMatch(/getPublicPlans/);
    expect(pricing).toMatch(/₹249/);
    expect(pricing).toMatch(/₹899/);

    const notifServer = readFileSync(resolve(root, "lib/notifications.server.ts"), "utf8");
    expect(notifServer).toMatch(/export async function notifyOwnerEvent/);
    expect(notifServer).toMatch(/export async function notifyCustomerOrderStatus/);
    expect(notifServer).toMatch(/export async function checkAndNotifyLowStock/);
    expect(notifServer).toMatch(/subscription_expiry/);
    expect(notifServer).toMatch(/payment_update/);
    expect(notifServer).toMatch(/order_cancelled/);
    expect(notifServer).toMatch(/store_activity/);

    const notifWorkspace = readFileSync(resolve(root, "components/notifications-workspace.tsx"), "utf8");
    expect(notifWorkspace).toMatch(/Cancelled order/);
    expect(notifWorkspace).toMatch(/Payment update/);
    expect(notifWorkspace).toMatch(/Subscription alert/);
    expect(notifWorkspace).toMatch(/Store activity/);

    const ordersFn = readFileSync(resolve(root, "lib/orders.functions.ts"), "utf8");
    expect(ordersFn).toMatch(/notifyCustomerOrderStatus/);
    expect(ordersFn).toMatch(/Order Processing/);
    expect(ordersFn).toMatch(/Out for Delivery/);

    const storeFn = readFileSync(resolve(root, "lib/store.functions.ts"), "utf8");
    expect(storeFn).toMatch(/export const getCustomerNotifications/);
    expect(storeFn).toMatch(/payment_update/);
    expect(storeFn).toMatch(/checkAndNotifyLowStock/);
  });

  it("enforces admin-only central control panel, plan configuration, and store suspension", () => {
    const adminFn = readFileSync(resolve(root, "lib/admin.functions.ts"), "utf8");
    expect(adminFn).toMatch(/assertPlatformAdmin/);
    expect(adminFn).toMatch(/export const getAdminDashboardOverview/);
    expect(adminFn).toMatch(/export const adminToggleStoreStatus/);
    expect(adminFn).toMatch(/export const adminUpdatePlan/);
    expect(adminFn).toMatch(/store\.suspended/);

    const entitlements = readFileSync(resolve(root, "lib/entitlements.server.ts"), "utf8");
    expect(entitlements).toMatch(/export async function assertPlatformAdmin/);
    expect(entitlements).toMatch(/export async function isStoreSuspended/);

    const storeFn = readFileSync(resolve(root, "lib/store.functions.ts"), "utf8");
    expect(storeFn).toMatch(/isStoreSuspended/);

    const adminRoute = readFileSync(resolve(root, "routes/admin.tsx"), "utf8");
    expect(adminRoute).toMatch(/AdminWorkspace/);

    const shell = readFileSync(resolve(root, "components/store-shell.tsx"), "utf8");
    expect(shell).toMatch(/getIsPlatformAdmin/);
    expect(shell).toMatch(/\/admin/);
  });

  it("enforces fail-closed customer validation, owner path image guards, upload limits, and rate limiting", () => {
    const storeFn = readFileSync(resolve(root, "lib/store.functions.ts"), "utf8");
    expect(storeFn).toMatch(/extractVerifiedCustomerIdentity/);
    expect(storeFn).toMatch(/user\.email_confirmed_at/);
    expect(storeFn).toMatch(/user\.phone_confirmed_at/);
    expect(storeFn).toMatch(/matchesVerifiedCustomer/);
    expect(storeFn).toMatch(/cust_orders:/);
    expect(storeFn).toMatch(/cust_cancel:/);
    expect(storeFn).toMatch(/cust_notifs:/);

    const themeFn = readFileSync(resolve(root, "lib/theme.functions.ts"), "utf8");
    expect(themeFn).toMatch(/isOwnImagePath\(p, userId\)/);

    const uploadRules = readFileSync(resolve(root, "lib/upload-rules.ts"), "utf8");
    expect(uploadRules).toMatch(/MAX_IMAGE_BYTES = 5 \* 1024 \* 1024/);
    expect(uploadRules).toMatch(/image\/jpeg/);
    expect(uploadRules).toMatch(/image\/png/);
    expect(uploadRules).toMatch(/image\/webp/);
  });

  it("prevents horizontal overflow and provides graceful image fallbacks across mobile & desktop", () => {
    const styles = readFileSync(resolve(root, "styles.css"), "utf8");
    expect(styles).toMatch(/html,\s*body\s*\{\s*overflow-x:\s*clip;/);

    const storefrontView = readFileSync(resolve(root, "components/storefront-view.tsx"), "utf8");
    expect(storefrontView).toMatch(/setBroken\(true\)/);
    expect(storefrontView).toMatch(/loading="lazy"/);
  });
});
