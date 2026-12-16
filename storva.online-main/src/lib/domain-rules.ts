/** URL-safe store slug helpers, reserved-slug protection, and subdomain routing rules. */

export const STORE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;

export const RESERVED_STORE_SLUGS = new Set([
  "www",
  "api",
  "app",
  "admin",
  "auth",
  "billing",
  "catalog",
  "customers",
  "design",
  "login",
  "signup",
  "mail",
  "onboarding",
  "orders",
  "settings",
  "shop",
  "static",
  "assets",
  "analytics",
  "notifications",
  "invoice",
  "invoices",
  "storva",
  "support",
  "help",
  "docs",
  "status",
  "health",
  "cdn",
  "media",
  "webhook",
  "webhooks",
]);

/** The database fills a temporary link like "store-ab12cd34" at signup. It is never a merchant's real domain. */
export function isPlaceholderSlug(slug: string | null | undefined): boolean {
  return /^store-[0-9a-f]{8}$/.test(slug ?? "");
}

export function isValidStoreSlug(slug: string): { ok: true } | { ok: false; reason: string } {
  const clean = slug.trim().toLowerCase();
  if (!STORE_SLUG_RE.test(clean)) {
    return { ok: false, reason: "Use 3–30 lowercase letters, numbers, or hyphens (no leading/trailing hyphen)." };
  }
  if (RESERVED_STORE_SLUGS.has(clean)) {
    return { ok: false, reason: `"${clean}" is a reserved address. Choose another store address.` };
  }
  return { ok: true };
}

export function slugifyStoreName(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  let base = ascii.slice(0, 30).replace(/-+$/g, "");
  if (!base) base = "my-store";
  if (base.length < 3) base = `${base}-shop`.slice(0, 30);
  if (RESERVED_STORE_SLUGS.has(base)) base = `${base.slice(0, 24)}-store`;
  return base.replace(/^-+|-+$/g, "") || "my-store";
}

export function normalizeBaseDomain(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^\*\./, "")
    .replace(/^\.+|\.+$/g, "")
    .replace(/:\d+$/, "");
  if (!cleaned || !cleaned.includes(".") || /\s/.test(cleaned) || cleaned.includes("your_")) {
    return null;
  }
  return cleaned;
}

/** Every merchant gets <store-name>.storva.online unless VITE_STOREFRONT_BASE_DOMAIN says otherwise ("off" disables it). */
export const DEFAULT_STOREFRONT_BASE_DOMAIN = "storva.online";

function readConfiguredBaseDomain(override?: string | null): string | null {
  if (override !== undefined) {
    const rawOverride = override?.trim().toLowerCase();
    if (!rawOverride || rawOverride === "off" || rawOverride === "none") return null;
    return normalizeBaseDomain(override);
  }
  const viteEnv =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.["VITE_STOREFRONT_BASE_DOMAIN"]
      : undefined;
  const procEnv =
    typeof process !== "undefined"
      ? process.env["STOREFRONT_BASE_DOMAIN"] ?? process.env["VITE_STOREFRONT_BASE_DOMAIN"]
      : undefined;
  const raw = (viteEnv ?? procEnv)?.trim().toLowerCase();
  if (!raw) return DEFAULT_STOREFRONT_BASE_DOMAIN;
  if (raw === "off" || raw === "none") return null;
  return normalizeBaseDomain(raw) ?? DEFAULT_STOREFRONT_BASE_DOMAIN;
}

/** The base domain shown to merchants, e.g. "storva.online". */
export function getStorefrontBaseDomain(): string {
  return readConfiguredBaseDomain() ?? DEFAULT_STOREFRONT_BASE_DOMAIN;
}

/** Public host for a store, e.g. "ashrafstore.storva.online" (no protocol, never a deployment URL). */
export function storefrontHost(slug: string, baseDomain?: string | null): string {
  return `${slug}.${baseDomain ?? getStorefrontBaseDomain()}`;
}

/** Turns anything a merchant types into a valid slug candidate: lowercase letters, numbers and hyphens only. */
export function sanitizeSlugInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, 30);
}

const CUSTOM_DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Validates and normalizes a merchant's purchased custom domain (e.g. "shop.brand.in" or "brand.com"). */
export function normalizeCustomDomain(
  raw: string,
): { ok: true; domain: string } | { ok: false; error: string } {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/^\.+|\.+$/g, "");
  if (!cleaned) return { ok: true, domain: "" };
  if (!CUSTOM_DOMAIN_RE.test(cleaned)) {
    return {
      ok: false,
      error: "Enter a valid domain like yourbrand.com or shop.yourbrand.com (no spaces or paths).",
    };
  }
  const base = getStorefrontBaseDomain();
  if (
    cleaned === base ||
    cleaned.endsWith(`.${base}`) ||
    cleaned.endsWith(".storva.online") ||
    cleaned.endsWith(".vercel.app") ||
    cleaned === "localhost"
  ) {
    return {
      ok: false,
      error: `Enter your own purchased domain here (free .${base} links are edited in Store link slug above).`,
    };
  }
  return { ok: true, domain: cleaned };
}

export function resolveStorefrontUrls(input: {
  slug: string;
  origin?: string | null;
  baseDomain?: string | null;
  customDomain?: string | null;
}) {
  const cleanOrigin = input.origin ? input.origin.replace(/\/+$/, "") : "";
  const pathUrl = `${cleanOrigin}/shop/${input.slug}`;
  const configuredDomain = readConfiguredBaseDomain(input.baseDomain);
  const subdomainUrl = configuredDomain ? `https://${input.slug}.${configuredDomain}` : null;
  const cleanCustom = (input.customDomain ?? "").trim().toLowerCase();
  const customDomainUrl = cleanCustom ? `https://${cleanCustom}` : null;
  return {
    pathUrl,
    subdomainUrl,
    customDomainUrl,
    primaryUrl: customDomainUrl ?? subdomainUrl ?? pathUrl,
    configuredDomain,
  };
}

export function getConfiguredStorefrontBaseDomain(override?: string | null): string | null {
  return readConfiguredBaseDomain(override);
}

export function extractSubdomainSlug(hostHeader: string | null | undefined, baseDomain?: string | null): string | null {
  if (!hostHeader) return null;
  const domain = normalizeBaseDomain(baseDomain);
  if (!domain) return null;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  if (!host || host === domain || host === `www.${domain}`) return null;
  const suffix = `.${domain}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  if (!label || label.includes(".")) return null;
  return isValidStoreSlug(label).ok ? label : null;
}

export function isAdminSubdomainHost(hostHeader: string | null | undefined, baseDomain?: string | null): boolean {
  if (!hostHeader) return false;
  const domain = normalizeBaseDomain(baseDomain);
  if (!domain) return false;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  return host === `admin.${domain}`;
}

/** Rewrites `<slug>.storva.online/` and `/orders` into internal `/shop/<slug>` routes (and `admin.storva.online/` to `/admin/login`). */
export function rewriteSubdomainInputUrl(
  url: URL,
  baseDomain?: string | null,
  hostOverride?: string | null,
): URL | undefined {
  const domain = baseDomain === undefined ? readConfiguredBaseDomain() : normalizeBaseDomain(baseDomain);
  const effectiveHost = hostOverride ?? url.host;
  const cleanPath = url.pathname.replace(/\/+$/, "") || "/";
  if (isAdminSubdomainHost(effectiveHost, domain)) {
    if (cleanPath === "/") {
      return new URL(`/admin/login${url.search}${url.hash}`, url);
    }
    return undefined;
  }
  const slug = extractSubdomainSlug(effectiveHost, domain);
  if (!slug) return undefined;
  if (cleanPath === "/") {
    return new URL(`/shop/${slug}${url.search}${url.hash}`, url);
  }
  if (cleanPath === "/orders") {
    return new URL(`/shop/${slug}/orders${url.search}${url.hash}`, url);
  }
  return undefined;
}

/** Checks whether an incoming Host header looks like a candidate custom domain (not STORVA, Vercel, or localhost). */
export function extractCustomDomainHost(
  hostHeader: string | null | undefined,
  baseDomain?: string | null,
): string | null {
  if (!hostHeader) return null;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  if (!host || !host.includes(".")) return null;
  const domain = normalizeBaseDomain(baseDomain) ?? DEFAULT_STOREFRONT_BASE_DOMAIN;
  if (
    host === domain ||
    host === `www.${domain}` ||
    host.endsWith(`.${domain}`) ||
    host.endsWith(".vercel.app") ||
    host === "127.0.0.1"
  ) {
    return null;
  }
  return CUSTOM_DOMAIN_RE.test(host) ? host : null;
}

/** Maps internal `/shop/<slug>` URLs back to clean `/` and `/orders` URLs when on `<slug>.storva.online`. */
export function rewriteSubdomainOutputUrl(
  url: URL,
  baseDomain?: string | null,
  hostOverride?: string | null,
): URL | undefined {
  const domain = baseDomain === undefined ? readConfiguredBaseDomain() : normalizeBaseDomain(baseDomain);
  const slug = extractSubdomainSlug(hostOverride ?? url.host, domain);
  if (!slug) return undefined;
  const cleanPath = url.pathname.replace(/\/+$/, "") || "/";
  if (cleanPath === `/shop/${slug}`) {
    return new URL(`/${url.search}${url.hash}`, url);
  }
  if (cleanPath === `/shop/${slug}/orders`) {
    return new URL(`/orders${url.search}${url.hash}`, url);
  }
  return undefined;
}
