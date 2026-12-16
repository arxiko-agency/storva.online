import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { getConfiguredStorefrontBaseDomain, rewriteSubdomainInputUrl } from "./lib/domain-rules";
import { withSecurityHeaders } from "./lib/security-headers";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      const baseDomain = getConfiguredStorefrontBaseDomain();
      const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      const reqUrl = new URL(request.url);
      let rewrittenUrl = baseDomain
        ? rewriteSubdomainInputUrl(reqUrl, baseDomain, hostHeader)
        : undefined;
      if (!rewrittenUrl) {
        const cleanPath = reqUrl.pathname.replace(/\/+$/, "") || "/";
        if (cleanPath === "/" || cleanPath === "/orders") {
          const { resolveSlugByCustomDomain } = await import("./lib/custom-domain.server");
          const customSlug = await resolveSlugByCustomDomain(hostHeader, baseDomain);
          if (customSlug) {
            rewrittenUrl = new URL(
              cleanPath === "/orders"
                ? `/shop/${customSlug}/orders${reqUrl.search}${reqUrl.hash}`
                : `/shop/${customSlug}${reqUrl.search}${reqUrl.hash}`,
              reqUrl,
            );
          }
        }
      }
      const routedRequest = rewrittenUrl ? new Request(rewrittenUrl.toString(), request) : request;
      const response = await handler.fetch(routedRequest, env, ctx);
      if (response.status === 404) {
        const reqUrl = new URL(request.url);
        if (!/\.(js|css|png|jpe?g|svg|webp|ico|woff2?|map)$/i.test(reqUrl.pathname)) {
          console.warn("[404:ssr]", {
            method: request.method,
            host: hostHeader ?? reqUrl.host,
            path: reqUrl.pathname,
            rewrittenPath: rewrittenUrl?.pathname ?? null,
          });
        }
      }
      return withSecurityHeaders(request, await normalizeCatastrophicSsrResponse(response));
    } catch (error) {
      console.error(error);
      return withSecurityHeaders(
        request,
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
    }
  },
};
