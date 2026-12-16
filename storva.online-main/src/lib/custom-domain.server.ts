import { extractCustomDomainHost } from "./domain-rules";

const domainCache = new Map<string, { slug: string | null; expiresAt: number }>();
const CACHE_TTL_MS = 30_000;

export function invalidateCustomDomainCache(domain?: string | null) {
  if (!domain) {
    domainCache.clear();
    return;
  }
  const clean = domain.trim().toLowerCase();
  domainCache.delete(clean);
  if (clean.startsWith("www.")) domainCache.delete(clean.slice(4));
  else domainCache.delete(`www.${clean}`);
}

/** Resolves a verified/connected custom domain host to a merchant store slug for SSR storefront routing. */
export async function resolveSlugByCustomDomain(
  hostHeader: string | null | undefined,
  baseDomain?: string | null,
): Promise<string | null> {
  const host = extractCustomDomainHost(hostHeader, baseDomain);
  if (!host) return null;

  const now = Date.now();
  const cached = domainCache.get(host);
  if (cached && cached.expiresAt > now) {
    return cached.slug;
  }

  const altHost = host.startsWith("www.") ? host.slice(4) : `www.${host}`;
  let resolvedSlug: string | null = null;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // 1. Primary lookup on profiles.custom_domain (when column is migrated)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profRes = await (supabaseAdmin as any)
      .from("profiles")
      .select("store_slug")
      .in("custom_domain", [host, altHost])
      .limit(1)
      .maybeSingle();

    if (!profRes.error && typeof profRes.data?.store_slug === "string" && profRes.data.store_slug) {
      resolvedSlug = profRes.data.store_slug;
    } else {
      // 2. Fallback lookup via audit_log for immediate operation prior to running SQL migration
      const auditRes = await supabaseAdmin
        .from("audit_log")
        .select("owner_id, details")
        .eq("entity", "store_custom_domain")
        .eq("action", "custom_domain.updated")
        .order("created_at", { ascending: false })
        .limit(100);
      if (!auditRes.error && Array.isArray(auditRes.data)) {
        const seenOwners = new Set<string>();
        for (const row of auditRes.data) {
          if (seenOwners.has(row.owner_id)) continue;
          seenOwners.add(row.owner_id);
          const det = (row.details ?? {}) as Record<string, unknown>;
          const d = typeof det["customDomain"] === "string" ? det["customDomain"].trim().toLowerCase() : "";
          if (d === host || d === altHost) {
            const p = await supabaseAdmin
              .from("profiles")
              .select("store_slug")
              .eq("id", row.owner_id)
              .maybeSingle();
            if (typeof p.data?.store_slug === "string" && p.data.store_slug) {
              resolvedSlug = p.data.store_slug;
            }
            break;
          }
        }
      }
    }
  } catch {
    return null;
  }

  domainCache.set(host, { slug: resolvedSlug, expiresAt: now + CACHE_TTL_MS });
  return resolvedSlug;
}
