// Baseline security headers for every response. Active only on Render (RENDER=true) or when
// SECURITY_HEADERS=on, so the Lovable editor preview (which frames the app) keeps working.
// SECURITY_HEADERS=off disables it. A full CSP needs browser testing with Razorpay checkout: add it later.
const BASE: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(self)",
  "cross-origin-opener-policy": "same-origin-allow-popups",
  "x-permitted-cross-domain-policies": "none",
  "content-security-policy":
    "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https:; upgrade-insecure-requests",
};

function enabled(): boolean {
  const env = typeof process !== "undefined" ? process.env : undefined;
  if (!env) return true;
  if (env["SECURITY_HEADERS"] === "off") return false;
  return (
    env["SECURITY_HEADERS"] === "on" ||
    env["RENDER"] === "true" ||
    env["VERCEL"] === "1" ||
    env["NODE_ENV"] === "production"
  );
}

export function withSecurityHeaders(request: Request, response: Response): Response {
  if (!enabled()) return response;
  try {
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(BASE)) if (!headers.has(name)) headers.set(name, value);
    const path = new URL(request.url).pathname;
    if (/^\/(admin|api\/public|invoice)/.test(path) && !headers.has("cache-control")) {
      headers.set("cache-control", "no-store");
    }
    const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
    if (proto === "https" && !headers.has("strict-transport-security")) {
      headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch {
    return response; // header decoration must never break a page
  }
}
