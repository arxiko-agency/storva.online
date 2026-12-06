import { describe, expect, it } from "vitest";
import {
  DEFAULT_STOREFRONT_BASE_DOMAIN,
  isPlaceholderSlug,
  extractSubdomainSlug,
  isValidStoreSlug,
  normalizeBaseDomain,
  resolveStorefrontUrls,
  sanitizeSlugInput,
  storefrontHost,
  slugifyStoreName,
} from "./domain-rules";

describe("isValidStoreSlug", () => {
  it("accepts clean 3-30 char lowercase hyphenated slugs", () => {
    expect(isValidStoreSlug("green-leaf-co")).toEqual({ ok: true });
    expect(isValidStoreSlug("a1b")).toEqual({ ok: true });
  });

  it("rejects reserved route/infrastructure slugs and invalid patterns", () => {
    expect(isValidStoreSlug("admin").ok).toBe(false);
    expect(isValidStoreSlug("shop").ok).toBe(false);
    expect(isValidStoreSlug("api").ok).toBe(false);
    expect(isValidStoreSlug("-bad").ok).toBe(false);
    expect(isValidStoreSlug("ab").ok).toBe(false);
  });
});

describe("slugifyStoreName", () => {
  it("turns arbitrary store names into clean URL-safe slugs", () => {
    expect(slugifyStoreName("Green Leaf Botanicals!")).toBe("green-leaf-botanicals");
    expect(slugifyStoreName("Café Aroma & Co.")).toBe("cafe-aroma-co");
  });

  it("pads short or reserved store names safely", () => {
    expect(slugifyStoreName("A")).toBe("a-shop");
    expect(slugifyStoreName("Admin")).toBe("admin-store");
    expect(slugifyStoreName("   ")).toBe("my-store");
  });
});

describe("resolveStorefrontUrls & extractSubdomainSlug", () => {
  it("falls back to /shop/<slug> when no base domain is configured", () => {
    expect(resolveStorefrontUrls({ slug: "green-leaf", origin: "https://storva.example.com", baseDomain: "" })).toEqual({
      pathUrl: "https://storva.example.com/shop/green-leaf",
      subdomainUrl: null,
      primaryUrl: "https://storva.example.com/shop/green-leaf",
      configuredDomain: null,
    });
  });

  it("builds https://<slug>.<domain> when baseDomain is configured", () => {
    expect(normalizeBaseDomain("https://STORVA.app/")).toBe("storva.app");
    expect(resolveStorefrontUrls({ slug: "green-leaf", origin: "https://storva.app", baseDomain: "storva.app" })).toEqual({
      pathUrl: "https://storva.app/shop/green-leaf",
      subdomainUrl: "https://green-leaf.storva.app",
      primaryUrl: "https://green-leaf.storva.app",
      configuredDomain: "storva.app",
    });
  });

  it("extracts valid store subdomains and ignores root/www/reserved hosts", () => {
    expect(extractSubdomainSlug("green-leaf.storva.app", "storva.app")).toBe("green-leaf");
    expect(extractSubdomainSlug("green-leaf.storva.app:3000", "storva.app")).toBe("green-leaf");
    expect(extractSubdomainSlug("www.storva.app", "storva.app")).toBeNull();
    expect(extractSubdomainSlug("api.storva.app", "storva.app")).toBeNull();
    expect(extractSubdomainSlug("storva.app", "storva.app")).toBeNull();
    expect(extractSubdomainSlug("a.b.storva.app", "storva.app")).toBeNull();
  });
});

describe("storename.storva.online domains", () => {
  it("defaults the public base domain to storva.online", () => {
    expect(DEFAULT_STOREFRONT_BASE_DOMAIN).toBe("storva.online");
    expect(storefrontHost("ashrafstore", DEFAULT_STOREFRONT_BASE_DOMAIN)).toBe("ashrafstore.storva.online");
  });

  it("routes <store>.storva.online hosts to the store slug", () => {
    expect(extractSubdomainSlug("ashrafstore.storva.online", "storva.online")).toBe("ashrafstore");
    expect(extractSubdomainSlug("storva.online", "storva.online")).toBeNull();
    expect(extractSubdomainSlug("www.storva.online", "storva.online")).toBeNull();
    expect(extractSubdomainSlug("storva-2-0-abc.vercel.app", "storva.online")).toBeNull();
  });

  it("never lets spaces or invalid characters through when typing a store name", () => {
    expect(sanitizeSlugInput("My Bakery!")).toBe("mybakery");
    expect(sanitizeSlugInput("Trendy_Shop 99")).toBe("trendyshop99");
    expect(sanitizeSlugInput("--fashion--hub")).toBe("fashion-hub");
    expect(sanitizeSlugInput("a".repeat(50))).toHaveLength(30);
  });
});

describe("placeholder store addresses", () => {
  it("recognises the database-generated temporary slug so it is never shown as a real domain", () => {
    expect(isPlaceholderSlug("store-ca4b0a94")).toBe(true);
    expect(isPlaceholderSlug("ashrafstore")).toBe(false);
    expect(isPlaceholderSlug(null)).toBe(false);
  });
});
