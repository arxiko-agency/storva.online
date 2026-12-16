import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, beforeEach } from "vitest";
import {
  extractSubdomainSlug,
  rewriteSubdomainInputUrl,
  rewriteSubdomainOutputUrl,
} from "@/lib/domain-rules";
import {
  authCallbackUrl,
  forgetRememberedRedirect,
  readRememberedRedirect,
  rememberRedirect,
  safeRedirect,
} from "@/lib/auth-redirect";
import {
  buildOpenInChromeUrl,
  detectInAppBrowser,
  isGoogleDisallowedUserAgentError,
} from "@/lib/in-app-browser";

describe("Subdomain storefront routing", () => {
  it("extracts valid store slugs from subdomains and ignores root/www", () => {
    expect(extractSubdomainSlug("myshop.storva.online", "storva.online")).toBe("myshop");
    expect(extractSubdomainSlug("asha-boutique.storva.online:443", "storva.online")).toBe("asha-boutique");
    expect(extractSubdomainSlug("storva.online", "storva.online")).toBeNull();
    expect(extractSubdomainSlug("www.storva.online", "storva.online")).toBeNull();
    expect(extractSubdomainSlug("admin.storva.online", "storva.online")).toBeNull();
  });

  it("rewrites subdomain / and /orders to /shop/<slug> and back", () => {
    const home = rewriteSubdomainInputUrl(new URL("https://myshop.storva.online/?utm_source=ig"), "storva.online");
    expect(home?.pathname).toBe("/shop/myshop");
    expect(home?.search).toBe("?utm_source=ig");

    const orders = rewriteSubdomainInputUrl(new URL("https://myshop.storva.online/orders"), "storva.online");
    expect(orders?.pathname).toBe("/shop/myshop/orders");

    const outHome = rewriteSubdomainOutputUrl(new URL("https://myshop.storva.online/shop/myshop"), "storva.online");
    expect(outHome?.pathname).toBe("/");

    const outOrders = rewriteSubdomainOutputUrl(new URL("https://myshop.storva.online/shop/myshop/orders"), "storva.online");
    expect(outOrders?.pathname).toBe("/orders");

    expect(rewriteSubdomainInputUrl(new URL("https://storva.online/"), "storva.online")).toBeUndefined();
    expect(rewriteSubdomainInputUrl(new URL("https://myshop.storva.online/api/public/health"), "storva.online")).toBeUndefined();
  });
});

describe("OAuth callback and redirect preservation", () => {
  beforeEach(() => {
    forgetRememberedRedirect();
  });

  it("builds /auth/callback and blocks redirect loops", () => {
    expect(authCallbackUrl("https://storva.online/")).toBe("https://storva.online/auth/callback");
    expect(safeRedirect("/products")).toBe("/products");
    expect(safeRedirect("/login")).toBe("/dashboard");
    expect(safeRedirect("/auth/callback")).toBe("/dashboard");
    expect(safeRedirect("https://evil.example")).toBe("/dashboard");
    expect(safeRedirect("//evil.example")).toBe("/dashboard");
  });

  it("remembers and forgets intended destination across session/local storage", () => {
    rememberRedirect("/orders?status=pending");
    expect(readRememberedRedirect()).toBe("/orders?status=pending");
    forgetRememberedRedirect();
    expect(readRememberedRedirect()).toBeNull();
  });
});

describe("In-app browser detection and Chrome handoff", () => {
  it("detects common mobile in-app browsers without false positives on Chrome/Safari", () => {
    const igAndroid =
      "Mozilla/5.0 (Linux; Android 13; SM-G991B Build/TP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/114.0.0.0 Mobile Safari/537.36 Instagram 290.0";
    expect(detectInAppBrowser(igAndroid)).toEqual({
      isInApp: true,
      appName: "Instagram",
      platform: "android",
    });

    const waIos =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21A329 WhatsApp/23.20.0";
    expect(detectInAppBrowser(waIos)).toEqual({
      isInApp: true,
      appName: "WhatsApp",
      platform: "ios",
    });

    const androidChrome =
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    expect(detectInAppBrowser(androidChrome).isInApp).toBe(false);

    const iosSafari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
    expect(detectInAppBrowser(iosSafari).isInApp).toBe(false);
  });

  it("builds Android intent:// and iOS googlechromes:// URLs", () => {
    const androidUa = "Mozilla/5.0 (Linux; Android 13) Instagram";
    const intentUrl = buildOpenInChromeUrl("https://storva.online/login?redirect=/products", androidUa);
    expect(intentUrl.startsWith("intent://storva.online/login?redirect=/products#Intent;scheme=https;package=com.android.chrome;")).toBe(true);

    const iosUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram";
    expect(buildOpenInChromeUrl("https://storva.online/login", iosUa)).toBe("googlechromes://storva.online/login");
    expect(isGoogleDisallowedUserAgentError("error=disallowed_useragent")).toBe(true);
  });
});

describe("Database verification & migration coverage", () => {
  it("includes 0023 and 0027 migrations and checks them in verify-schema.sql", () => {
    const root = process.cwd();
    const verifySql = fs.readFileSync(path.join(root, "database", "verify-schema.sql"), "utf8");
    expect(verifySql).toContain("products.is_active");
    expect(verifySql).toContain("profiles.onboarding_completed");
    expect(verifySql).toContain("profiles own profile insert");
    expect(verifySql).toContain("storefront: logged-out visitors (anon) may run it");
    expect(fs.existsSync(path.join(root, "drizzle", "migrations", "0023_products_is_active.sql"))).toBe(true);
    expect(fs.existsSync(path.join(root, "drizzle", "migrations", "0027_profiles_onboarding_and_storefront_repair.sql"))).toBe(true);
  });

  it("provides idempotent database/apply-missing.sql with Part 0 featured, sort, sample, theme sizes & indexes", () => {
    const root = process.cwd();
    const applySql = fs.readFileSync(path.join(root, "database", "apply-missing.sql"), "utf8");
    const verifySql = fs.readFileSync(path.join(root, "database", "verify-schema.sql"), "utf8");

    expect(applySql).toContain("add column if not exists is_featured boolean not null default false");
    expect(applySql).toContain("add column if not exists sort_order integer not null default 0");
    expect(applySql).toContain("add column if not exists is_sample boolean not null default false");
    expect(applySql).toContain("add column if not exists title_size text not null default 'base'");
    expect(applySql).toContain("add column if not exists text_size text not null default 'balanced'");
    expect(applySql).toContain("products_owner_created_idx");
    expect(applySql).toContain("products_created_at_idx");
    expect(applySql).toContain("products_is_featured_idx");
    expect(applySql).toContain("products_owner_featured_sort_idx");
    expect(applySql).toContain("notify pgrst, 'reload schema'");
    expect(applySql).not.toMatch(/\bdrop\s+table\b/i);

    expect(verifySql).toContain("products.is_featured");
    expect(verifySql).toContain("products.sort_order");
    expect(verifySql).toContain("products.is_sample");
    expect(verifySql).toContain("store_themes.title_size");
    expect(verifySql).toContain("store_themes.text_size");
  });
});
