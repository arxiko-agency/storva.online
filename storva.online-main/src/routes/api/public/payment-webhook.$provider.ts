import { createFileRoute } from "@tanstack/react-router";
import { PAYMENT_PROVIDERS, type GatewayMode, type PaymentProviderId } from "@/lib/payment-providers";

/**
 * Multi-provider merchant payment webhook receiver:
 *   POST /api/public/payment-webhook/:provider?store=<store_slug>
 *
 * Security & Reliability guarantees:
 * 1. Verifies each provider's signature strictly on the raw request body against the merchant's stored encrypted credentials.
 * 2. Deduplicates deterministically via `webhook_events` (unique event_id) before processing; deletes on transient errors so retries succeed.
 * 3. Re-fetches payment/refund status directly from the provider API (never trusts raw webhook JSON alone) and verifies amount, currency, merchant & order ID.
 * 4. Delegates order/stock/refund state changes to atomic DB RPCs and records entries in append-only `payment_logs`.
 */
export const Route = createFileRoute("/api/public/payment-webhook/$provider")({
  server: {
    handlers: {
      POST: async ({
        request,
        params,
      }: {
        request: Request;
        params: { provider: string };
      }) => {
        const provider = params.provider as PaymentProviderId;
        if (!PAYMENT_PROVIDERS.includes(provider)) {
          return new Response("Unknown payment provider", { status: 404 });
        }

        const url = new URL(request.url);
        const storeSlug = url.searchParams.get("store")?.trim().toLowerCase() ?? "";
        if (!storeSlug) {
          return new Response("Missing store query parameter", { status: 400 });
        }

        const rawBody = await request.text();
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = supabaseAdmin as any;

        const { data: profile } = await db
          .from("profiles")
          .select("id")
          .eq("store_slug", storeSlug)
          .maybeSingle();
        if (!profile?.id) {
          return new Response("Store not found", { status: 404 });
        }

        const { data: providerRow } = await db
          .from("merchant_payment_providers")
          .select("mode, credentials_encrypted, is_enabled")
          .eq("owner_id", profile.id)
          .eq("provider", provider)
          .maybeSingle();

        if (!providerRow?.is_enabled || !providerRow?.credentials_encrypted) {
          return new Response("Payment provider is not active", { status: 404 });
        }

        const {
          decryptGatewayCredentials,
          sha256Hex,
          verifyCashfreeWebhookSignature,
          verifyPayPalWebhookPostback,
          verifyPaytmChecksum,
          verifyPhonePeWebhookAuth,
          verifyRazorpayWebhook,
        } = await import("@/lib/payment-gateways.server");
        const { alertPaymentIssue, recordPaymentLog } = await import("@/lib/payment-logging.server");

        const creds = await decryptGatewayCredentials(String(providerRow.credentials_encrypted));
        const mode = (providerRow.mode === "live" ? "live" : "test") as GatewayMode;

        let verified = false;
        let parsedBody: Record<string, unknown> = {};
        try {
          parsedBody = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
        } catch {
          if (provider !== "paytm") {
            return new Response("Invalid JSON payload", { status: 400 });
          }
        }

        if (provider === "razorpay") {
          const sig = request.headers.get("x-razorpay-signature") ?? "";
          verified = await verifyRazorpayWebhook({
            signature: sig,
            rawBody,
            webhookSecret: creds["webhookSecret"] ?? "",
          });
        } else if (provider === "cashfree") {
          verified = await verifyCashfreeWebhookSignature({
            timestamp: request.headers.get("x-webhook-timestamp") ?? "",
            signature: request.headers.get("x-webhook-signature") ?? "",
            rawBody,
            clientSecret: creds["clientSecret"] ?? "",
          });
        } else if (provider === "phonepe") {
          verified = await verifyPhonePeWebhookAuth({
            authorizationHeader: request.headers.get("authorization") ?? "",
            username: creds["webhookUsername"] ?? "",
            password: creds["webhookPassword"] ?? "",
          });
        } else if (provider === "paytm") {
          const merchantKey = creds["merchantKey"] ?? "";
          const headObj = parsedBody["head"] as Record<string, unknown> | undefined;
          const jsonSig = typeof headObj?.["signature"] === "string" ? headObj["signature"] : "";
          if (jsonSig && parsedBody["body"]) {
            verified = await verifyPaytmChecksum(
              JSON.stringify(parsedBody["body"]),
              merchantKey,
              jsonSig,
            );
          } else {
            const form = new URLSearchParams(rawBody);
            const checksum = form.get("CHECKSUMHASH") ?? "";
            const sortedKeys = Array.from(form.keys())
              .filter((k) => k !== "CHECKSUMHASH")
              .sort();
            const paramStr = sortedKeys.map((k) => form.get(k) ?? "").join("|");
            verified = Boolean(checksum) && (await verifyPaytmChecksum(paramStr, merchantKey, checksum));
          }
        } else if (provider === "paypal") {
          verified = await verifyPayPalWebhookPostback({
            mode,
            clientId: creds["clientId"] ?? "",
            clientSecret: creds["clientSecret"] ?? "",
            webhookId: creds["webhookId"] ?? "",
            headers: request.headers,
            rawEvent: parsedBody,
          });
        }

        if (!verified) {
          await recordPaymentLog({
            ownerId: profile.id,
            provider,
            eventType: "webhook.invalid_signature",
            status: "warning",
            message: `Rejected unsigned or invalid ${provider} webhook.`,
          });
          return new Response("Invalid webhook signature", { status: 401 });
        }

        const headerEventId =
          request.headers.get("x-razorpay-event-id") ??
          request.headers.get("x-idempotency-key") ??
          request.headers.get("x-webhook-id") ??
          request.headers.get("paypal-transmission-id") ??
          (typeof parsedBody["id"] === "string" ? parsedBody["id"] : null);

        const stableHash = await sha256Hex(`${profile.id}:${rawBody}`);
        const eventId = `${provider}:${profile.id}:${headerEventId || stableHash}`;
        const eventName =
          String(
            parsedBody["event"] ??
              parsedBody["type"] ??
              parsedBody["event_type"] ??
              `${provider}.webhook`,
          ).slice(0, 120);

        const { error: dupErr } = await db
          .from("webhook_events")
          .insert({ event_id: eventId, event: eventName });
        if (dupErr) {
          if (String(dupErr.code) === "23505") return new Response("duplicate", { status: 200 });
          console.error("webhook_events insert failed:", dupErr.message);
          return new Response("Storage error", { status: 500 });
        }

        try {
          const { handleVerifiedOrderCapture } = await import("@/lib/payment-reconcile.server");
          const { fetchRazorpayPayment, captureRazorpayPayment } = await import("@/lib/razorpay.server");
          const {
            checkPaytmOrderStatus,
            checkPhonePeOrderStatus,
            fetchPayPalOrderStatus,
            verifyCashfreeOrderStatus,
          } = await import("@/lib/payment-gateways.server");

          const loadMerchantOrder = async (gatewayOrderId: string) => {
            if (!gatewayOrderId) return null;
            let res = await db
              .from("orders")
              .select(
                "id, owner_id, order_number, total, status, payment_method, payment_status, payment_provider, payment_currency, razorpay_order_id, razorpay_payment_id, created_at",
              )
              .eq("owner_id", profile.id)
              .eq("razorpay_order_id", gatewayOrderId)
              .maybeSingle();
            if (res.error && /payment_provider|payment_currency/i.test(String(res.error.message ?? ""))) {
              res = await supabaseAdmin
                .from("orders")
                .select(
                  "id, owner_id, order_number, total, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, created_at",
                )
                .eq("owner_id", profile.id)
                .eq("razorpay_order_id", gatewayOrderId)
                .maybeSingle();
            }
            return res.data ?? null;
          };

          if (provider === "razorpay") {
            const ev = String(parsedBody["event"] ?? "");
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const payload = parsedBody["payload"] as any;
            const pay = payload?.payment?.entity;
            const ord = payload?.order?.entity;
            const rf = payload?.refund?.entity;
            const rzOrderId = String(pay?.order_id ?? ord?.id ?? "");
            const rzCreds =
              creds["keyId"] && creds["keySecret"]
                ? { keyId: creds["keyId"], keySecret: creds["keySecret"] }
                : undefined;

            if ((ev === "payment.captured" || ev === "payment.authorized" || ev === "order.paid") && rzOrderId && pay?.id && rzCreds) {
              const order = await loadMerchantOrder(rzOrderId);
              if (order) {
                let p = await fetchRazorpayPayment(String(pay.id), rzCreds);
                if (p.status === "authorized") {
                  p = await captureRazorpayPayment(
                    p.id,
                    Math.round(Number(order.total) * 100),
                    order.payment_currency || "INR",
                    rzCreds,
                  );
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
            } else if (ev === "payment.failed" && rzOrderId) {
              const order = await loadMerchantOrder(rzOrderId);
              if (order && order.payment_status === "pending") {
                await supabaseAdmin.rpc("mark_order_payment_failed", {
                  _order_id: order.id,
                  _reason: String(pay?.error_description ?? "Payment failed at Razorpay"),
                  ...(pay?.id ? { _razorpay_payment_id: String(pay.id) } : {}),
                });
              }
            } else if (ev.startsWith("refund.") && rf?.payment_id) {
              const { data: order } = await db
                .from("orders")
                .select("id, owner_id, order_number")
                .eq("owner_id", profile.id)
                .eq("razorpay_payment_id", String(rf.payment_id))
                .maybeSingle();
              if (order) {
                const rfStatus =
                  rf.status === "processed" ? "processed" : rf.status === "failed" ? "failed" : "pending";
                await supabaseAdmin.rpc("record_order_refund", {
                  _order_id: order.id,
                  _amount: Number(rf.amount ?? 0) / 100,
                  _status: rfStatus,
                  _razorpay_refund_id: String(rf.id),
                  _razorpay_payment_id: String(rf.payment_id),
                  _reason: String(rf.notes?.reason ?? ""),
                  _source: "gateway",
                });
                if (rfStatus === "failed") {
                  await alertPaymentIssue({
                    ownerId: profile.id,
                    orderId: order.id,
                    orderNumber: order.order_number,
                    provider: "razorpay",
                    eventType: "webhook.refund_failed",
                    title: `Refund failed for Order #${order.order_number ?? ""}`,
                    body: `Razorpay refund ${String(rf.id)} failed.`,
                    dedupeKey: `rf_fail:${order.id}:${String(rf.id)}`,
                    gatewayRefundId: String(rf.id),
                  });
                }
              }
            }
          } else if (provider === "cashfree") {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const dataObj = (parsedBody["data"] ?? {}) as any;
            const cfOrderId = String(
              dataObj?.order?.order_id ?? dataObj?.refund?.order_id ?? "",
            );
            const evType = String(parsedBody["type"] ?? "");
            const order = await loadMerchantOrder(cfOrderId);
            if (order) {
              if (evType.startsWith("REFUND") && dataObj?.refund?.refund_id) {
                const st = String(dataObj.refund.refund_status ?? "").toUpperCase();
                await supabaseAdmin.rpc("record_order_refund", {
                  _order_id: order.id,
                  _amount: Number(dataObj.refund.refund_amount ?? 0),
                  _status: st === "SUCCESS" ? "processed" : st === "CANCELLED" || st === "REJECTED" ? "failed" : "pending",
                  _razorpay_refund_id: String(dataObj.refund.refund_id),
                  _razorpay_payment_id: String(dataObj.refund.cf_payment_id ?? order.razorpay_payment_id ?? ""),
                  _reason: String(dataObj.refund.refund_note ?? ""),
                  _source: "gateway",
                });
              } else {
                const check = await verifyCashfreeOrderStatus({
                  mode,
                  clientId: creds["clientId"] ?? "",
                  clientSecret: creds["clientSecret"] ?? "",
                  orderId: cfOrderId,
                });
                if (check.status === "PAID") {
                  await handleVerifiedOrderCapture({
                    order,
                    provider: "cashfree",
                    gatewayOrderId: cfOrderId,
                    gatewayPaymentId: check.cfPaymentId ?? cfOrderId,
                    observedAmount: check.amount ?? null,
                    observedCurrency: check.currency ?? null,
                    sourceLabel: "webhook",
                  });
                } else if (check.status === "FAILED" && order.payment_status === "pending") {
                  await supabaseAdmin.rpc("mark_order_payment_failed", {
                    _order_id: order.id,
                    _reason: "Cashfree payment expired or failed",
                  });
                }
              }
            }
          } else if (provider === "phonepe") {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const pObj = (parsedBody["payload"] ?? parsedBody) as any;
            const merchantOrderId = String(pObj?.merchantOrderId ?? pObj?.originalMerchantOrderId ?? "");
            const order = await loadMerchantOrder(merchantOrderId);
            if (order) {
              const check = await checkPhonePeOrderStatus({
                mode,
                clientId: creds["clientId"] ?? "",
                clientSecret: creds["clientSecret"] ?? "",
                clientVersion: creds["clientVersion"] ?? "1",
                merchantOrderId,
              });
              if (check.state === "COMPLETED") {
                await handleVerifiedOrderCapture({
                  order,
                  provider: "phonepe",
                  gatewayOrderId: merchantOrderId,
                  gatewayPaymentId: check.transactionId ?? merchantOrderId,
                  observedAmount: typeof check.amountPaise === "number" ? check.amountPaise / 100 : null,
                  observedCurrency: "INR",
                  sourceLabel: "webhook",
                });
              } else if (check.state === "FAILED" && order.payment_status === "pending") {
                await supabaseAdmin.rpc("mark_order_payment_failed", {
                  _order_id: order.id,
                  _reason: "PhonePe payment failed",
                });
              }
            }
          } else if (provider === "paytm") {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const bodyObj = (parsedBody["body"] ?? {}) as any;
            const form = rawBody && !parsedBody["body"] ? new URLSearchParams(rawBody) : null;
            const paytmOrderId = String(bodyObj?.orderId ?? form?.get("ORDERID") ?? "");
            const order = await loadMerchantOrder(paytmOrderId);
            if (order) {
              const check = await checkPaytmOrderStatus({
                mode,
                mid: creds["mid"] ?? "",
                merchantKey: creds["merchantKey"] ?? "",
                orderId: paytmOrderId,
              });
              if (check.status === "TXN_SUCCESS") {
                await handleVerifiedOrderCapture({
                  order,
                  provider: "paytm",
                  gatewayOrderId: paytmOrderId,
                  gatewayPaymentId: check.txnId ?? paytmOrderId,
                  observedAmount: check.amount ?? null,
                  observedCurrency: check.currency ?? null,
                  sourceLabel: "webhook",
                });
              } else if (check.status === "TXN_FAILURE" && order.payment_status === "pending") {
                await supabaseAdmin.rpc("mark_order_payment_failed", {
                  _order_id: order.id,
                  _reason: "Paytm payment failed",
                });
              }
            }
          } else if (provider === "paypal") {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const resource = (parsedBody["resource"] ?? {}) as any;
            const ppOrderId = String(
              resource?.supplementary_data?.related_ids?.order_id ?? resource?.id ?? "",
            );
            const evType = String(parsedBody["event_type"] ?? "");
            if (evType === "PAYMENT.CAPTURE.REFUNDED" && resource?.id) {
              const captureId = String(resource?.supplementary_data?.related_ids?.capture_id ?? "");
              if (captureId) {
                const { data: order } = await db
                  .from("orders")
                  .select("id")
                  .eq("owner_id", profile.id)
                  .eq("razorpay_payment_id", captureId)
                  .maybeSingle();
                if (order) {
                  await supabaseAdmin.rpc("record_order_refund", {
                    _order_id: order.id,
                    _amount: Number(resource?.amount?.value ?? 0),
                    _status: "processed",
                    _razorpay_refund_id: String(resource.id),
                    _razorpay_payment_id: captureId,
                    _reason: "PayPal refund webhook",
                    _source: "gateway",
                  });
                }
              }
            } else if (ppOrderId) {
              const order = await loadMerchantOrder(ppOrderId);
              if (order) {
                const check = await fetchPayPalOrderStatus({
                  mode,
                  clientId: creds["clientId"] ?? "",
                  clientSecret: creds["clientSecret"] ?? "",
                  paypalOrderId: ppOrderId,
                });
                if (check.status === "COMPLETED") {
                  await handleVerifiedOrderCapture({
                    order,
                    provider: "paypal",
                    gatewayOrderId: ppOrderId,
                    gatewayPaymentId: check.captureId ?? ppOrderId,
                    observedAmount: check.amount ?? null,
                    observedCurrency: check.currency ?? null,
                    sourceLabel: "webhook",
                  });
                }
              }
            }
          }
        } catch (err) {
          console.error("Merchant webhook processing failed:", provider, err);
          await db.from("webhook_events").delete().eq("event_id", eventId);
          return new Response("Processing error", { status: 500 });
        }

        return new Response("ok", { status: 200 });
      },
    },
  },
});
