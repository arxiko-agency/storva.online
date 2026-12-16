import { createFileRoute } from "@tanstack/react-router";

async function authorizeCronOrVercel(request: Request): Promise<Response | null> {
  const { timingSafeEqualStr } = await import("@/lib/razorpay.server");
  const { sha256Hex } = await import("@/lib/payment-gateways.server");

  const authHeader = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s,]+)$/i.exec(authHeader);
  const token = match?.[1] ?? "";
  const vercelCronSecret = process.env["CRON_SECRET"]?.trim();
  if (vercelCronSecret && token) {
    const [providedHash, expectedHash] = await Promise.all([
      sha256Hex(token),
      sha256Hex(vercelCronSecret),
    ]);
    if (timingSafeEqualStr(providedHash, expectedHash)) {
      return null;
    }
  }

  const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
  return authenticateCronRequest(request);
}

async function handleReconcile(request: Request): Promise<Response> {
  const denied = await authorizeCronOrVercel(request);
  if (denied) return denied;

  const { runScheduledPaymentReconciliation } = await import("@/lib/payment-reconcile.server");
  try {
    const summary = await runScheduledPaymentReconciliation();
    return Response.json({ ok: true, ...summary, runAt: new Date().toISOString() });
  } catch (err) {
    // Surface failures as HTTP 500 so the cron provider (Vercel / Render / GitHub Actions) flags the run as failed.
    console.error("[reconcile-payments] failed", err instanceof Error ? err.message : "unknown error");
    return Response.json({ ok: false, error: "Payment reconciliation failed. Check server logs." }, { status: 500 });
  }
}

/**
 * Scheduled Payment Reconciliation Endpoint:
 * - GET (used by Vercel Cron Jobs with CRON_SECRET)
 * - POST (used by GitHub Actions / Supabase pg_cron / Render cron with CRON_SECRET or LOVABLE_CRON_SECRET)
 */
export const Route = createFileRoute("/api/public/hooks/reconcile-payments")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handleReconcile(request),
      POST: ({ request }: { request: Request }) => handleReconcile(request),
    },
  },
});
