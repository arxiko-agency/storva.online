import { getGatewayAdapter, type GatewayMode } from "../_shared/adapters/index.ts";
import { jsonResponse } from "../_shared/cors.ts";
import { decryptSecret } from "../_shared/crypto.ts";
import { getServiceSupabase } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  // Must read exact raw request body BEFORE parsing JSON for HMAC verification
  const rawBody = await req.text();
  const url = new URL(req.url);
  const provider = (url.searchParams.get("provider") ?? "").trim().toLowerCase() as "razorpay" | "cashfree";
  const storeSlug = (url.searchParams.get("store") ?? "").trim().toLowerCase();

  if ((provider !== "razorpay" && provider !== "cashfree") || !storeSlug) {
    return jsonResponse({ error: "Missing or invalid provider/store query parameters." }, 400);
  }

  const db = getServiceSupabase();

  const { data: profile } = await db
    .from("profiles")
    .select("id")
    .eq("store_slug", storeSlug)
    .maybeSingle();
  if (!profile?.id) return jsonResponse({ error: "Store not found." }, 404);
  const storeId = String(profile.id);

  const { data: gw } = await db
    .from("payment_gateways")
    .select("mode, key_id, encrypted_secret, encrypted_webhook_secret, is_active")
    .eq("store_id", storeId)
    .eq("provider", provider)
    .maybeSingle();
  if (!gw?.is_active || !gw?.encrypted_secret) {
    return jsonResponse({ error: "Payment gateway is not active for this store." }, 404);
  }

  const secret = await decryptSecret(String(gw.encrypted_secret));
  const webhookSecret = await decryptSecret(String(gw.encrypted_webhook_secret ?? ""));
  const mode = (gw.mode === "live" ? "live" : "test") as GatewayMode;

  const adapter = getGatewayAdapter(provider);
  const sigRes = await adapter.verifyWebhook(rawBody, req.headers, {
    keyId: String(gw.key_id),
    secret,
    webhookSecret,
  });
  if (!sigRes.valid) {
    return jsonResponse({ error: "Invalid webhook signature." }, 401);
  }

  // Deterministic webhook idempotency via unique (provider, event_key)
  const { error: dupErr } = await db.from("webhook_events").insert({
    event_id: sigRes.eventKey,
    event: sigRes.eventType,
    provider,
    store_id: storeId,
    event_key: sigRes.eventKey,
  });
  if (dupErr) {
    if (dupErr.code === "23505") {
      return jsonResponse({ received: true, duplicate: true });
    }
    return jsonResponse({ error: "Webhook idempotency check failed." }, 500);
  }

  try {
    if (!sigRes.gatewayOrderId) {
      return jsonResponse({ received: true, ignored: true });
    }

    const { data: order } = await db
      .from("orders")
      .select("id, owner_id, order_number, total, status, payment_status, payment_currency")
      .eq("owner_id", storeId)
      .or(`provider_order_id.eq.${sigRes.gatewayOrderId},razorpay_order_id.eq.${sigRes.gatewayOrderId}`)
      .maybeSingle();

    if (!order) {
      return jsonResponse({ received: true, ignored: true });
    }

    // Always re-query gateway status directly rather than trusting raw webhook body alone
    const liveStatus = await adapter.fetchStatus(sigRes.gatewayOrderId, {
      keyId: String(gw.key_id),
      secret,
      webhookSecret,
    }, mode);

    const expectedPaise = Math.round(Number(order.total) * 100);
    const expectedCurrency = String(order.payment_currency || "INR").toUpperCase();

    if (liveStatus.status === "paid" || sigRes.statusHint === "paid") {
      if (liveStatus.status !== "paid") {
        return jsonResponse({ received: true, pending: true });
      }
      if (typeof liveStatus.amountPaise === "number" && liveStatus.amountPaise !== expectedPaise) {
        await db.from("payment_logs").insert({
          owner_id: storeId,
          order_id: order.id,
          provider,
          event_type: "webhook.amount_mismatch",
          status: "error",
          gateway_order_id: sigRes.gatewayOrderId,
          gateway_payment_id: liveStatus.gatewayPaymentId ?? sigRes.gatewayPaymentId ?? null,
          amount: Number(order.total),
          currency: expectedCurrency,
          message: `Amount mismatch on webhook: expected ${expectedPaise}, got ${liveStatus.amountPaise}`,
        });
        return jsonResponse({ received: true, rejected: "amount_mismatch" });
      }
      if (liveStatus.currency && liveStatus.currency.toUpperCase() !== expectedCurrency) {
        return jsonResponse({ received: true, rejected: "currency_mismatch" });
      }

      await db.rpc("mark_order_payment_paid", {
        _order_id: order.id,
        _razorpay_order_id: sigRes.gatewayOrderId,
        _razorpay_payment_id: liveStatus.gatewayPaymentId ?? sigRes.gatewayPaymentId ?? sigRes.gatewayOrderId,
        _amount_paise: expectedPaise,
        _currency: expectedCurrency,
      });

      await Promise.all([
        db
          .from("payments")
          .update({
            status: "paid",
            gateway_payment_id: liveStatus.gatewayPaymentId ?? sigRes.gatewayPaymentId ?? null,
          })
          .eq("provider", provider)
          .eq("gateway_order_id", sigRes.gatewayOrderId),
        db.from("payment_logs").insert({
          owner_id: storeId,
          order_id: order.id,
          provider,
          event_type: `webhook.${sigRes.eventType}`,
          status: "success",
          gateway_order_id: sigRes.gatewayOrderId,
          gateway_payment_id: liveStatus.gatewayPaymentId ?? sigRes.gatewayPaymentId ?? null,
          amount: Number(order.total),
          currency: expectedCurrency,
          message: "Webhook verified and order marked paid.",
        }),
      ]);
      return jsonResponse({ received: true, status: "paid" });
    }

    if (liveStatus.status === "failed" || sigRes.statusHint === "failed") {
      await db.rpc("mark_order_payment_failed", {
        _order_id: order.id,
        _razorpay_payment_id: liveStatus.gatewayPaymentId ?? sigRes.gatewayPaymentId ?? "",
        _reason: liveStatus.failureReason ?? sigRes.failureReason ?? "Payment failed.",
      });
      await db
        .from("payments")
        .update({ status: "failed" })
        .eq("provider", provider)
        .eq("gateway_order_id", sigRes.gatewayOrderId);
      return jsonResponse({ received: true, status: "failed" });
    }

    return jsonResponse({ received: true, status: "pending" });
  } catch (err) {
    // Release webhook lock on transient internal error so provider retries succeed
    await db
      .from("webhook_events")
      .delete()
      .eq("provider", provider)
      .eq("event_key", sigRes.eventKey);
    const msg = err instanceof Error ? err.message : "Webhook processing error.";
    return jsonResponse({ error: msg }, 500);
  }
});
