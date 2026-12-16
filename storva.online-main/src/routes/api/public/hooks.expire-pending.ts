import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron (Authorization: Bearer LOVABLE_CRON_SECRET):
 * Runs full scheduled reconciliation across pending orders, pending refunds, timed-out checkouts, and subscriptions.
 */
export const Route = createFileRoute("/api/public/hooks/expire-pending")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const { runScheduledPaymentReconciliation } = await import("@/lib/payment-reconcile.server");
        const summary = await runScheduledPaymentReconciliation();
        return Response.json({ ok: true, ...summary, checked: summary.checkedOrders, expired: summary.expiredOrders });
      },
    },
  },
});
