import { sanitizePaymentMetadata } from "./payment-log-rules";
import { redactPII } from "./redact";

export { sanitizePaymentMetadata };

export async function recordPaymentLog(entry: {
  ownerId?: string | null;
  orderId?: string | null;
  subscriptionId?: string | null;
  provider: string;
  eventType: string;
  status: "info" | "success" | "warning" | "failed";
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  gatewayRefundId?: string | null;
  amount?: number | null;
  currency?: string | null;
  message: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cleanMeta = sanitizePaymentMetadata(entry.metadata ?? {});
    const cleanMsg = redactPII(entry.message, 300);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any).from("payment_logs").insert({
      owner_id: entry.ownerId ?? null,
      order_id: entry.orderId ?? null,
      subscription_id: entry.subscriptionId ?? null,
      provider: entry.provider || "system",
      event_type: entry.eventType,
      status: entry.status,
      gateway_order_id: entry.gatewayOrderId ?? null,
      gateway_payment_id: entry.gatewayPaymentId ?? null,
      gateway_refund_id: entry.gatewayRefundId ?? null,
      amount: typeof entry.amount === "number" ? entry.amount : null,
      currency: entry.currency ?? null,
      message: cleanMsg,
      metadata: cleanMeta,
    });

    if (error && entry.ownerId) {
      // Graceful fallback before migration 0030 runs
      await supabaseAdmin.from("audit_log").insert({
        owner_id: entry.ownerId,
        action: `payment_log.${entry.eventType}`,
        entity: entry.orderId ? "orders" : "payment",
        entity_id: entry.orderId ?? null,
        details: {
          provider: entry.provider,
          status: entry.status,
          message: cleanMsg,
          ...cleanMeta,
        },
      });
    }
  } catch (e) {
    console.error("Failed to append payment log:", e instanceof Error ? e.message : e);
  }
}

export async function alertPaymentIssue(opts: {
  ownerId?: string | null;
  orderId?: string | null;
  orderNumber?: number | null;
  provider: string;
  eventType: string;
  title: string;
  body: string;
  dedupeKey: string;
  amount?: number | null;
  currency?: string | null;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  gatewayRefundId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  await recordPaymentLog({
    ownerId: opts.ownerId ?? null,
    orderId: opts.orderId ?? null,
    provider: opts.provider,
    eventType: opts.eventType,
    status: "failed",
    gatewayOrderId: opts.gatewayOrderId ?? null,
    gatewayPaymentId: opts.gatewayPaymentId ?? null,
    gatewayRefundId: opts.gatewayRefundId ?? null,
    amount: opts.amount ?? null,
    currency: opts.currency ?? null,
    message: opts.body,
    metadata: opts.metadata ?? {},
  });

  if (!opts.ownerId) return;
  try {
    const { notifyOwnerEvent } = await import("./notifications.server");
    await notifyOwnerEvent({
      ownerId: opts.ownerId,
      kind: "payment_update",
      title: opts.title,
      body: redactPII(opts.body, 400),
      link: opts.orderId ? `/orders?order=${opts.orderId}` : "/payments",
      sendEmail: true,
      dedupeKey: opts.dedupeKey,
    });
  } catch (e) {
    console.error("Failed to notify owner of payment issue:", e instanceof Error ? e.message : e);
  }
}
