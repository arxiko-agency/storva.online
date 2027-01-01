import { createFileRoute } from "@tanstack/react-router";
import { getStorefrontBaseDomain, isPlaceholderSlug, isValidStoreSlug, storefrontHost } from "@/lib/domain-rules";

// Lists every live store so search engines can find <store>.storva.online.
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const urls = [`https://${getStorefrontBaseDomain()}/`];
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { publicDb } = await import("@/lib/public-db.server");
          const { data } = await supabaseAdmin.from("profiles").select("store_slug").not("store_slug", "is", null).limit(500);
          const slugs = (data ?? []).map((r) => String(r.store_slug)).filter((s) => !isPlaceholderSlug(s) && isValidStoreSlug(s).ok);
          const live = await Promise.all(
            slugs.map(async (slug) => ((await publicDb().rpc("storefront", { _slug: slug })).data ? slug : null)),
          );
          for (const slug of live) if (slug) urls.push(`https://${storefrontHost(slug)}/shop/${slug}`);
        } catch (error) {
          console.error("sitemap", error);
        }
        const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;
        return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      },
    },
  },
});
