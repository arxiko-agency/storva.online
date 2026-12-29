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
  if (override !== undefined) return normalizeBaseDomain(override);
  const viteEnv =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.["VITE_STOREFRONT_BASE_DOMAIN"]
      : undefined;
  const raw = viteEnv?.trim().toLowerCase();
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

export function resolveStorefrontUrls(input: {
  slug: string;
  origin?: string | null;
  baseDomain?: string | null;
}) {
  const cleanOrigin = input.origin ? input.origin.replace(/\/+$/, "") : "";
  const pathUrl = `${cleanOrigin}/shop/${input.slug}`;
  const configuredDomain = readConfiguredBaseDomain(input.baseDomain);
  const subdomainUrl = configuredDomain ? `https://${input.slug}.${configuredDomain}` : null;
  return {
    pathUrl,
    subdomainUrl,
    primaryUrl: subdomainUrl ?? pathUrl,
    configuredDomain,
  };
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
