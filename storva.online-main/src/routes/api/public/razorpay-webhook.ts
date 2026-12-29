import { createFileRoute } from "@tanstack/react-router";

// Razorpay subscription webhook. Every request is verified with HMAC-SHA256
// over the raw body using RAZORPAY_WEBHOOK_SECRET before anything is processed.
export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["RAZORPAY_WEBHOOK_SECRET"];
        if (!secret) return new Response("Webhook not configured", { status: 503 });
        const { hmacSha256Hex, timingSafeEqualStr, unixToIso, rz } = await import("@/lib/razorpay.server");
        const raw = await request.text();
        const signature = request.headers.get("x-razorpay-signature") ?? "";
        const expected = await hmacSha256Hex(secret, raw);
        if (!signature || !timingSafeEqualStr(expected, signature)) return new Response("Invalid signature", { status: 401 });

        let event: any;
        try { event = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
        const eventId = request.headers.get("x-razorpay-event-id") ?? `${event.event}:${event.created_at}:${event.payload?.payment?.entity?.id ?? event.payload?.subscription?.entity?.id}`;

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { error: dupErr } = await db.from("payment_events").insert({ event_id: eventId, event_type: String(event.event), payload: event });
        if (dupErr) {
          // Only a unique-violation means "already received". Any other database error must NOT be
          // answered with 200, otherwise Razorpay would never retry and the event would be lost.
          if ((dupErr as { code?: string }).code === "23505") return new Response("duplicate", { status: 200 });
          return new Response("Could not record event", { status: 500 });
        }

        // If handling fails half-way, forget the event id so Razorpay's automatic retry is processed again
        // (previously the id stayed saved and the retry was dropped as a "duplicate").
        const must = <T extends { error?: unknown } | null | undefined>(r: T): T => {
          if (r && (r as { error?: unknown }).error) throw new Error("webhook database write failed");
          return r;
        };
        try {

        const s = event.payload?.subscription?.entity;
        const pay = event.payload?.payment?.entity;
        const ord = event.payload?.order?.entity;
        const ref = event.payload?.refund?.entity;
        const subId: string | undefined = s?.id ?? pay?.subscription_id ?? event.payload?.invoice?.entity?.subscription_id;
        if (!subId) {
          // Handle storefront order payments and refunds (UPI / Razorpay Checkout)
          const { createRazorpayRefund, fetchRazorpayOrderPayments } = await import("@/lib/razorpay.server");
          if (event.event === "order.paid" || event.event === "payment.captured") {
            const rzOrderId: string | undefined = pay?.order_id ?? ord?.id;
            const paymentId: string | undefined = pay?.id;
            if (!rzOrderId && !paymentId) return new Response("ignored");

            const { data: orderRow, error: ordErr } = rzOrderId
              ? await db.from("orders").select("id, owner_id, order_number, total, payment_method, payment_status, status").eq("razorpay_order_id", rzOrderId).maybeSingle()
              : await db.from("orders").select("id, owner_id, order_number, total, payment_method, payment_status, status").eq("razorpay_payment_id", paymentId!).maybeSingle();
            if (ordErr) throw ordErr;
            if (!orderRow) return new Response("unknown order");

            if (pay && pay.currency && pay.currency !== "INR") return new Response("currency mismatch");
            if (pay && typeof pay.amount === "number" && pay.amount !== Math.round(Number(orderRow.total) * 100)) {
              return new Response("amount mismatch");
            }

            let resolvedPayId = paymentId;
            if (!resolvedPayId && rzOrderId) {
              const payments = await fetchRazorpayOrderPayments(rzOrderId);
              resolvedPayId = payments.find((p) => p.status === "captured")?.id;
            }
            if (!resolvedPayId) return new Response("no captured payment");

            const { data: marked, error: markErr } = await db.rpc("mark_order_payment_paid", {
              _order_id: orderRow.id,
              _razorpay_payment_id: resolvedPayId,
              ...(rzOrderId ? { _razorpay_order_id: rzOrderId } : {}),
            });
            if (markErr) throw markErr;
            const res = (marked ?? {}) as { already_paid?: boolean; needs_refund?: boolean };
            if (res.needs_refund && !res.already_paid) {
              const amountPaise = Math.round(Number(orderRow.total) * 100);
              try {
                const refund = await createRazorpayRefund({ paymentId: resolvedPayId, amountPaise, notes: { reason: "late_payment_cancelled_order", order_id: orderRow.id } });
                must(await db.rpc("record_order_refund", {
                  _order_id: orderRow.id,
                  _amount: Number(orderRow.total),
                  _status: refund.status === "processed" ? "processed" : "pending",
                  _razorpay_refund_id: refund.id,
                  _razorpay_payment_id: resolvedPayId,
                  _reason: "Automatic refund for payment captured after order cancellation",
                  _idempotency_key: `auto_${resolvedPayId}`,
                  _source: "auto",
                }));
              } catch (refErr) {
                must(await db.rpc("record_order_refund", {
                  _order_id: orderRow.id,
                  _amount: Number(orderRow.total),
                  _status: "failed",
                  _razorpay_payment_id: resolvedPayId,
                  _reason: "Automatic refund for late payment failed",
                  _idempotency_key: `auto_${resolvedPayId}`,
                  _source: "auto",
                  _error: refErr instanceof Error ? refErr.message : "Refund failed",
                }));
              }
            } else if (!res.already_paid) {
              try {
                const { processOutbox } = await import("@/lib/notifications.server");
                const { resolveOrigin } = await import("@/lib/order-alert.server");
                await processOutbox(5, resolveOrigin(new URL(request.url).origin));
              } catch (e) { console.error("Webhook order alert delivery failed; will retry", e); }
            }
            return new Response("ok");
          }

          if (event.event === "payment.failed" && pay?.order_id) {
            const { data: orderRow, error: ordErr } = await db.from("orders").select("id, payment_status").eq("razorpay_order_id", pay.order_id).maybeSingle();
            if (ordErr) throw ordErr;
            if (!orderRow) return new Response("unknown order");
            if (orderRow.payment_status === "pending") {
              // Never mark failed if another payment attempt on the same Razorpay order already captured.
              let alreadyCaptured = false;
              try {
                const payments = await fetchRazorpayOrderPayments(pay.order_id);
                alreadyCaptured = payments.some((p) => p.status === "captured");
              } catch { /* fallback to marking failed on explicit gateway failure event */ }
              if (!alreadyCaptured) {
                must(await db.rpc("mark_order_payment_failed", {
                  _order_id: orderRow.id,
                  _reason: pay.error_description ?? pay.error_reason ?? "UPI payment failed",
                  ...(pay.id ? { _razorpay_payment_id: pay.id } : {}),
                }));
              }
            }
            return new Response("ok");
          }

          if ((event.event === "refund.created" || event.event === "refund.processed" || event.event === "refund.failed") && ref?.payment_id) {
            const { data: orderRow, error: ordErr } = await db.from("orders").select("id").eq("razorpay_payment_id", ref.payment_id).maybeSingle();
            if (ordErr) throw ordErr;
            if (!orderRow) return new Response("unknown refund order");
            const rStatus = event.event === "refund.processed" || ref.status === "processed"
              ? "processed"
              : event.event === "refund.failed" || ref.status === "failed"
                ? "failed"
                : "pending";
            must(await db.rpc("record_order_refund", {
              _order_id: orderRow.id,
              _amount: Number(ref.amount ?? 0) / 100,
              _status: rStatus,
              _razorpay_refund_id: ref.id,
              _razorpay_payment_id: ref.payment_id,
              _reason: ref.notes?.reason ?? "",
              _source: "gateway",
              _error: ref.status === "failed" ? "Gateway refund failed" : "",
            }));
            return new Response("ok");
          }

          return new Response("ignored");
        }
        const { data: row, error: rowErr } = await db.from("subscriptions").select("*").eq("razorpay_subscription_id", subId).maybeSingle();
        if (rowErr) throw rowErr;
        const ownerId = row?.owner_id ?? s?.notes?.owner_id;
        if (!ownerId) return new Response("unknown subscription");

        // Map Razorpay plan id back to our plan + interval
        let mapped: { id: string; interval: string } | null = null;
        if (s?.plan_id) {
          const { data: plans, error: plansErr } = await db.from("plans").select("id,razorpay_plan_monthly,razorpay_plan_yearly");
          if (plansErr) throw plansErr;
          for (const p of plans ?? []) {
            if (p.razorpay_plan_monthly === s.plan_id) mapped = { id: p.id, interval: "monthly" };
            if (p.razorpay_plan_yearly === s.plan_id) mapped = { id: p.id, interval: "yearly" };
          }
        }
        const now = new Date().toISOString();
        const rzStart = unixToIso(s?.current_start);
        const rzEnd = unixToIso(s?.current_end);
        const period = s
          ? {
              ...(rzStart ? { current_period_start: rzStart } : {}),
              ...(rzEnd ? { current_period_end: rzEnd } : {}),
            }
          : {};
        const fallbackPlanId = mapped?.id ?? row?.pending_plan_id ?? null;
        const fallbackInterval = mapped?.interval ?? row?.pending_interval ?? null;
        const planFields = fallbackPlanId
          ? {
              plan_id: fallbackPlanId,
              ...(fallbackInterval ? { billing_interval: fallbackInterval } : {}),
            }
          : {};
        const clearPending = fallbackPlanId && row?.pending_plan_id === fallbackPlanId ? { pending_plan_id: null, pending_interval: null } : {};

        switch (event.event) {
          case "subscription.authenticated":
            break;
          case "subscription.activated":
          case "subscription.resumed":
          case "subscription.charged":
            must(await db.from("subscriptions").update({ ...planFields, ...period, ...clearPending, status: "active", last_payment_error: null, updated_at: now }).eq("owner_id", ownerId));
            if (event.event === "subscription.charged" && pay) {
              let invoiceUrl: string | null = null;
              if (pay.invoice_id) {
                try { invoiceUrl = (await rz<any>(`/invoices/${pay.invoice_id}`)).short_url ?? null; } catch { /* optional */ }
              }
              must(await db.from("invoices").upsert({
                owner_id: ownerId, razorpay_payment_id: pay.id, razorpay_invoice_id: pay.invoice_id ?? null,
                plan_id: mapped?.id ?? row?.plan_id ?? null, amount: pay.amount, currency: pay.currency ?? "INR",
                status: "paid", invoice_url: invoiceUrl,
              }, { onConflict: "razorpay_payment_id" }));
            }
            break;
          case "subscription.updated":
            must(await db.from("subscriptions").update({ ...planFields, ...period, ...clearPending, updated_at: now }).eq("owner_id", ownerId));
            break;
          case "subscription.pending":
            must(await db.from("subscriptions").update({ status: "past_due", last_payment_error: "Renewal payment failed. Razorpay will retry automatically.", updated_at: now }).eq("owner_id", ownerId));
            break;
          case "subscription.halted":
          case "subscription.completed":
          case "subscription.expired":
            must(await db.from("subscriptions").update({ status: "expired", updated_at: now }).eq("owner_id", ownerId));
            break;
          case "subscription.cancelled":
            must(await db.from("subscriptions").update({ ...period, status: "cancelled", cancel_at_period_end: true, updated_at: now }).eq("owner_id", ownerId));
            break;
          case "payment.failed":
            if (pay) {
              must(await db.from("invoices").upsert({
                owner_id: ownerId, razorpay_payment_id: pay.id, amount: pay.amount, currency: pay.currency ?? "INR",
                status: "failed", failure_reason: pay.error_description ?? "Payment failed", plan_id: row?.plan_id ?? null,
              }, { onConflict: "razorpay_payment_id" }));
              must(await db.from("subscriptions").update({ last_payment_error: pay.error_description ?? "Payment failed", updated_at: now }).eq("owner_id", ownerId));
            }
            break;
        }
        } catch (err) {
          console.error("razorpay webhook handling failed", err);
          await db.from("payment_events").delete().eq("event_id", eventId);
          return new Response("Processing failed; please retry", { status: 500 });
        }
        return new Response("ok");
      },
    },
  },
});
