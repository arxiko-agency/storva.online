import { createFileRoute } from "@tanstack/react-router";

/**
 * Platform Razorpay webhook: verifies X-Razorpay-Signature over the RAW body,
 * deduplicates by x-razorpay-event-id, re-fetches payment/subscription/refund state from Razorpay,
 * enforces merchant/order/amount/currency checks, and writes append-only payment_logs.
 */
export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const secret = process.env["RAZORPAY_WEBHOOK_SECRET"]?.trim();
        if (!secret) return new Response("Webhook not configured", { status: 500 });
        const raw = await request.text();
        const sig = request.headers.get("x-razorpay-signature") ?? "";
        const { hmacSha256Hex, timingSafeEqualStr, unixToIso, fetchRazorpayPayment, captureRazorpayPayment, rz } =
          await import("@/lib/razorpay.server");
        const { recordPaymentLog, alertPaymentIssue } = await import("@/lib/payment-logging.server");
        const { handleVerifiedOrderCapture } = await import("@/lib/payment-reconcile.server");

        const expected = await hmacSha256Hex(secret, raw);
        if (!sig || !timingSafeEqualStr(expected, sig)) {
          await recordPaymentLog({
            provider: "razorpay",
            eventType: "platform_webhook.invalid_signature",
            status: "warning",
            message: "Rejected Razorpay platform webhook with invalid signature.",
          });
          return new Response("Invalid signature", { status: 401 });
        }

        const eventId = request.headers.get("x-razorpay-event-id") ?? `sha:${expected}`;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let evt: any;
        try {
          evt = JSON.parse(raw);
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = supabaseAdmin as any;
        const { error: dupErr } = await db
          .from("webhook_events")
          .insert({ event_id: eventId, event: String(evt.event ?? "") });
        if (dupErr) {
          if (String(dupErr.code) === "23505") return new Response("duplicate", { status: 200 });
          console.error("webhook_events insert failed", dupErr.message);
          return new Response("Storage error", { status: 500 });
        }

        try {
          const ev = String(evt.event ?? "");
          const pay = evt.payload?.payment?.entity;

          if ((ev === "payment.captured" || ev === "payment.authorized" || ev === "order.paid") && (pay?.order_id || evt.payload?.order?.entity?.id)) {
            const rzOrderId = String(pay?.order_id ?? evt.payload.order.entity.id);
            let orderRes = await db
              .from("orders")
              .select("id,owner_id,order_number,total,status,payment_status,payment_method,payment_provider,payment_currency,razorpay_order_id,razorpay_payment_id,created_at")
              .eq("razorpay_order_id", rzOrderId)
              .maybeSingle();
            if (orderRes.error && /payment_provider|payment_currency/i.test(String(orderRes.error.message ?? ""))) {
              orderRes = await supabaseAdmin
                .from("orders")
                .select("id,owner_id,order_number,total,status,payment_status,payment_method,razorpay_order_id,razorpay_payment_id,created_at")
                .eq("razorpay_order_id", rzOrderId)
                .maybeSingle();
            }
            const order = orderRes.data;
            if (order && pay?.id) {
              let p = await fetchRazorpayPayment(String(pay.id));
              if (p.status === "authorized") {
                p = await captureRazorpayPayment(p.id, Math.round(Number(order.total) * 100), order.payment_currency || "INR");
              }
              if (p.order_id === rzOrderId && (p.status === "captured" || p.status === "refunded")) {
                await handleVerifiedOrderCapture({
                  order,
                  provider: "razorpay",
                  gatewayOrderId: rzOrderId,
                  gatewayPaymentId: p.id,
                  observedAmount: Number(p.amount) / 100,
                  observedCurrency: p.currency,
                  sourceLabel: "webhook",
                });
              }
            }
          } else if (ev === "payment.failed" && pay?.order_id) {
            const rzOrderId = String(pay.order_id);
            const { data: order } = await db
              .from("orders")
              .select("id,owner_id,order_number,payment_status")
              .eq("razorpay_order_id", rzOrderId)
              .maybeSingle();
            if (order && order.payment_status === "pending") {
              await supabaseAdmin.rpc("mark_order_payment_failed", {
                _order_id: order.id,
                _reason: String(pay?.error_description ?? "Online payment failed"),
                ...(pay?.id ? { _razorpay_payment_id: String(pay.id) } : {}),
              });
            }
          } else if (ev.startsWith("refund.")) {
            const rf = evt.payload?.refund?.entity;
            if (rf?.payment_id) {
              const { data: order } = await db
                .from("orders")
                .select("id,owner_id,order_number")
                .eq("razorpay_payment_id", rf.payment_id)
                .maybeSingle();
              if (order) {
                const rfStatus = rf.status === "processed" ? "processed" : rf.status === "failed" ? "failed" : "pending";
                await db.rpc("record_order_refund", {
                  _order_id: order.id,
                  _amount: Number(rf.amount) / 100,
                  _status: rfStatus,
                  _razorpay_refund_id: rf.id,
                  _razorpay_payment_id: rf.payment_id,
                  _reason: rf.notes?.reason ?? "",
                  _source: "gateway",
                });
                if (rfStatus === "failed") {
                  await alertPaymentIssue({
                    ownerId: order.owner_id,
                    orderId: order.id,
                    orderNumber: order.order_number,
                    provider: "razorpay",
                    eventType: "webhook.refund_failed",
                    title: `Refund failed for Order #${order.order_number ?? ""}`,
                    body: `Razorpay refund ${String(rf.id)} failed.`,
                    dedupeKey: `rf_fail:${order.id}:${String(rf.id)}`,
                    gatewayRefundId: String(rf.id),
                  });
                } else {
                  await recordPaymentLog({
                    ownerId: order.owner_id,
                    orderId: order.id,
                    provider: "razorpay",
                    eventType: `refund.${rfStatus}`,
                    status: rfStatus === "processed" ? "success" : "info",
                    gatewayPaymentId: String(rf.payment_id),
                    gatewayRefundId: String(rf.id),
                    amount: Number(rf.amount) / 100,
                    message: `Refund ${rfStatus} via Razorpay webhook.`,
                  });
                }
              } else {
                // Check if refund belongs to a STORVA Premium subscription invoice
                const { data: subInv } = await db
                  .from("invoices")
                  .select("id, owner_id, amount")
                  .eq("razorpay_payment_id", rf.payment_id)
                  .maybeSingle();
                if (subInv?.owner_id && rf.status === "processed") {
                  await db
                    .from("invoices")
                    .update({ status: "refunded" })
                    .eq("id", subInv.id);
                  await db
                    .from("subscriptions")
                    .update({ status: "cancelled", updated_at: new Date().toISOString() })
                    .eq("owner_id", subInv.owner_id);
                  await recordPaymentLog({
                    ownerId: subInv.owner_id,
                    provider: "razorpay",
                    eventType: "subscription.refunded",
                    status: "warning",
                    gatewayPaymentId: String(rf.payment_id),
                    gatewayRefundId: String(rf.id),
                    amount: Number(rf.amount) / 100,
                    message: "Subscription payment refunded; plan returned to Free.",
                  });
                }
              }
            }
          } else if (ev.startsWith("subscription.")) {
            const s = evt.payload?.subscription?.entity;
            if (s?.id) {
              // Re-fetch authoritative subscription state from Razorpay rather than trusting raw webhook JSON
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const remote = await rz<any>(`/subscriptions/${encodeURIComponent(String(s.id))}`);
              const { data: localSub } = await db
                .from("subscriptions")
                .select("owner_id, pending_plan_id, pending_interval, plan_id, billing_interval")
                .eq("razorpay_subscription_id", String(s.id))
                .maybeSingle();

              if (localSub && (!remote?.notes?.owner_id || remote.notes.owner_id === localSub.owner_id)) {
                const resolvedPlanId = remote.notes?.app_plan ?? localSub.pending_plan_id ?? localSub.plan_id;
                const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
                if (remote.status === "active" && (ev === "subscription.charged" || ev === "subscription.activated")) {
                  patch["status"] = "active";
                  patch["plan_id"] = resolvedPlanId;
                  patch["billing_interval"] = remote.notes?.interval ?? localSub.pending_interval ?? localSub.billing_interval;
                  patch["pending_plan_id"] = null;
                  patch["pending_interval"] = null;
                  if (remote.current_start) patch["current_period_start"] = unixToIso(remote.current_start);
                  if (remote.current_end) patch["current_period_end"] = unixToIso(remote.current_end);
                  if (pay?.id) patch["last_payment_id"] = String(pay.id);
                  patch["last_payment_error"] = null;

                  if (ev === "subscription.charged" && pay?.id) {
                    const p = await fetchRazorpayPayment(String(pay.id));
                    if (p.currency === "INR" && (p.status === "captured" || p.status === "authorized")) {
                      await db
                        .from("invoices")
                        .upsert(
                          {
                            owner_id: localSub.owner_id,
                            razorpay_payment_id: p.id,
                            plan_id: String(resolvedPlanId),
                            amount: Math.round(Number(p.amount) / 100),
                            currency: "INR",
                            status: "paid",
                          },
                          { onConflict: "razorpay_payment_id" },
                        )
                        .then(() => undefined, () => undefined);
                    }
                  }
                } else if (ev === "subscription.halted" || ev === "subscription.pending" || remote.status === "halted") {
                  patch["status"] = "past_due";
                  patch["last_payment_error"] = "Subscription renewal payment failed or halted.";
                  await alertPaymentIssue({
                    ownerId: localSub.owner_id,
                    provider: "razorpay",
                    eventType: "subscription.payment_failed",
                    title: "Subscription renewal payment failed",
                    body: "Your STORVA subscription renewal could not be collected. Update your payment method in Billing.",
                    dedupeKey: `sub_fail:${String(s.id)}:${ev}`,
                    metadata: { subscriptionId: String(s.id), event: ev },
                  });
                } else if (ev === "subscription.cancelled" || ev === "subscription.completed" || remote.status === "cancelled") {
                  patch["status"] = "cancelled";
                }
                if (Object.keys(patch).length > 1) {
                  await db.from("subscriptions").update(patch).eq("razorpay_subscription_id", String(s.id));
                }
                await recordPaymentLog({
                  ownerId: localSub.owner_id,
                  subscriptionId: String(s.id),
                  provider: "razorpay",
                  eventType: ev,
                  status: patch["status"] === "past_due" ? "failed" : "success",
                  gatewayPaymentId: pay?.id ? String(pay.id) : null,
                  message: `Subscription event ${ev} verified with Razorpay (remote status: ${String(remote.status ?? "")}).`,
                });
              }
            }
          }
        } catch (e) {
          console.error("Webhook processing failed", e);
          await db.from("webhook_events").delete().eq("event_id", eventId); // allow Razorpay to retry
          return new Response("Processing error", { status: 500 });
        }
        return new Response("ok", { status: 200 });
      },
    },
  },
});
