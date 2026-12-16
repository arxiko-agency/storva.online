import { getGatewayAdapter, type GatewayMode } from "../_shared/adapters/index.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { decryptSecret } from "../_shared/crypto.ts";
import { getServiceSupabase } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const body = (await req.json()) as {
      orderId?: string;
      provider?: "razorpay" | "cashfree";
      gatewayOrderId?: string;
      gatewayPaymentId?: string;
      gatewaySignature?: string;
    };

    const orderId = (body.orderId ?? "").trim();
    if (!orderId) return jsonResponse({ error: "Missing orderId." }, 400);

    const db = getServiceSupabase();
    const { data: order, error: ordErr } = await db
      .from("orders")
      .select("id, owner_id, order_number, total, payment_status, payment_provider, payment_currency, provider_order_id, razorpay_order_id, tracking_token")
      .eq("id", orderId)
      .maybeSingle();

    if (ordErr || !order) {
      return jsonResponse({ error: "Order not found." }, 404);
    }

    if (order.payment_status === "paid") {
      return jsonResponse({
        verified: true,
        status: "paid",
        orderId: order.id,
        orderNumber: order.order_number,
        total: Number(order.total),
        trackingToken: order.tracking_token ?? null,
      });
    }

    const provider = (body.provider ?? order.payment_provider ?? "razorpay") as "razorpay" | "cashfree";
    const gatewayOrderId = (body.gatewayOrderId ?? order.provider_order_id ?? order.razorpay_order_id ?? "").trim();
    if (!gatewayOrderId) {
      return jsonResponse({ error: "Missing gateway order ID." }, 400);
    }

    // Load owning merchant's encrypted gateway credentials (strict store_id match)
    const { data: gw } = await db
      .from("payment_gateways")
      .select("mode, key_id, encrypted_secret, encrypted_webhook_secret, is_active")
      .eq("store_id", order.owner_id)
      .eq("provider", provider)
      .maybeSingle();

    if (!gw?.encrypted_secret || !gw?.key_id) {
      return jsonResponse({ error: "Merchant gateway credentials missing." }, 400);
    }

    const secret = await decryptSecret(String(gw.encrypted_secret));
    const webhookSecret = await decryptSecret(String(gw.encrypted_webhook_secret ?? ""));
    const mode = (gw.mode === "live" ? "live" : "test") as GatewayMode;

    const adapter = getGatewayAdapter(provider);
    const result = await adapter.verifyPayment({
      creds: { keyId: String(gw.key_id), secret, webhookSecret },
      mode,
      gatewayOrderId,
      ...(body.gatewayPaymentId ? { gatewayPaymentId: body.gatewayPaymentId } : {}),
      ...(body.gatewaySignature ? { gatewaySignature: body.gatewaySignature } : {}),
    });

    if (!result.verified || result.status === "failed") {
      await db
        .from("payments")
        .update({ status: "failed", metadata: { failure_reason: result.failureReason ?? "Verification failed" } })
        .eq("provider", provider)
        .eq("gateway_order_id", gatewayOrderId);
      return jsonResponse(
        { verified: false, status: "failed", error: result.failureReason ?? "Payment verification failed." },
        400,
      );
    }

    if (result.status !== "paid") {
      await db
        .from("payments")
        .update({ status: "pending" })
        .eq("provider", provider)
        .eq("gateway_order_id", gatewayOrderId);
      return jsonResponse({ verified: true, status: "pending", orderId: order.id });
    }

    // Authoritative server check: amount & currency MUST match database order
    const expectedPaise = Math.round(Number(order.total) * 100);
    const expectedCurrency = String(order.payment_currency || "INR").toUpperCase();
    if (typeof result.amountPaise === "number" && result.amountPaise !== expectedPaise) {
      await db.from("payment_logs").insert({
        owner_id: order.owner_id,
        order_id: order.id,
        provider,
        event_type: "payment.amount_mismatch",
        status: "error",
        gateway_order_id: gatewayOrderId,
        gateway_payment_id: result.gatewayPaymentId ?? null,
        amount: Number(order.total),
        currency: expectedCurrency,
        message: `Tampered/mismatched amount: expected ${expectedPaise} paise, got ${result.amountPaise}`,
      });
      return jsonResponse({ verified: false, error: "Payment amount mismatch." }, 400);
    }
    if (result.currency && result.currency.toUpperCase() !== expectedCurrency) {
      return jsonResponse({ verified: false, error: "Payment currency mismatch." }, 400);
    }

    // Mark order & payment paid atomically
    await db.rpc("mark_order_payment_paid", {
      _order_id: order.id,
      _razorpay_order_id: gatewayOrderId,
      _razorpay_payment_id: result.gatewayPaymentId ?? gatewayOrderId,
      _amount_paise: expectedPaise,
      _currency: expectedCurrency,
    });

    await Promise.all([
      db
        .from("payments")
        .update({
          status: "paid",
          gateway_payment_id: result.gatewayPaymentId ?? null,
        })
        .eq("provider", provider)
        .eq("gateway_order_id", gatewayOrderId),
      db.from("payment_logs").insert({
        owner_id: order.owner_id,
        order_id: order.id,
        provider,
        event_type: "payment.verified",
        status: "success",
        gateway_order_id: gatewayOrderId,
        gateway_payment_id: result.gatewayPaymentId ?? null,
        amount: Number(order.total),
        currency: expectedCurrency,
        message: `Verified ${provider} payment cleanly.`,
      }),
    ]);

    return jsonResponse({
      verified: true,
      status: "paid",
      orderId: order.id,
      orderNumber: order.order_number,
      total: Number(order.total),
      trackingToken: order.tracking_token ?? null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not verify payment.";
    return jsonResponse({ error: msg }, 400);
  }
});
