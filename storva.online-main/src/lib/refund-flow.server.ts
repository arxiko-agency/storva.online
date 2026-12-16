import { friendlyDbError } from "./order-rules";
import type { PaymentProviderId } from "./payment-providers";

export type RefundSource = "dashboard" | "auto";
export type RefundOutcome = {
  /** true when this key was already reserved/recorded: nothing was sent to the provider by this call. */
  duplicate: boolean;
  status: "pending" | "processed" | "failed";
  razorpayRefundId: string | null;
  /** The record_order_refund result when this call finalized the ledger. */
  ledger: Record<string, unknown> | null;
};

/** `limit` = would exceed the order total, `reserve` = could not reserve, `gateway` = provider refused, `ledger` = money moved but ledger update failed. */
export class RefundError extends Error {
  constructor(message: string, public kind: "limit" | "reserve" | "gateway" | "ledger") {
    super(message);
    this.name = "RefundError";
  }
}

/**
 * Issues a safe, idempotent, multi-provider gateway refund:
 *   1. Reserve atomically under the per-order DB lock (`record_order_refund(pending)`) BEFORE calling any gateway.
 *   2. Call the exact provider used for the order (merchant credentials first, platform Razorpay fallback).
 *   3. Finalize (`finalize_order_refund`) or release (`release_order_refund_reservation`) idempotently,
 *      append an entry to `payment_logs`, and alert the merchant if anything fails.
 */
export async function issueGatewayRefund(opts: {
  orderId: string;
  amount: number;
  paymentId: string;
  reason: string;
  idempotencyKey: string;
  source: RefundSource;
  provider?: PaymentProviderId;
  gatewayReason?: string;
}): Promise<RefundOutcome> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { createRazorpayRefund, razorpayKeys } = await import("./razorpay.server");
  const {
    getMerchantProviderConfig,
    createCashfreeRefund,
    createPhonePeRefund,
    createPayPalRefund,
    createPaytmRefund,
  } = await import("./payment-gateways.server");
  const { alertPaymentIssue, recordPaymentLog } = await import("./payment-logging.server");

  // Look up order metadata cleanly to resolve owner, provider, currency, and gateway order ID.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  let { data: orderRow } = await db
    .from("orders")
    .select("id, owner_id, order_number, payment_method, razorpay_order_id, payment_provider, payment_currency")
    .eq("id", opts.orderId)
    .maybeSingle();
  if (!orderRow) {
    const core = await supabaseAdmin
      .from("orders")
      .select("id, owner_id, order_number, payment_method, razorpay_order_id")
      .eq("id", opts.orderId)
      .maybeSingle();
    orderRow = core.data;
  }

  const provider: PaymentProviderId =
    opts.provider ??
    (orderRow?.payment_provider as PaymentProviderId | undefined) ??
    (orderRow?.payment_method === "paypal" ? "paypal" : "razorpay");
  const currency =
    typeof orderRow?.payment_currency === "string" && orderRow.payment_currency
      ? orderRow.payment_currency
      : provider === "paypal"
        ? "USD"
        : "INR";

  const amount = Math.round(opts.amount * 100) / 100;
  const base = {
    _order_id: opts.orderId,
    _amount: amount,
    _razorpay_payment_id: opts.paymentId,
    _reason: opts.reason,
    _idempotency_key: opts.idempotencyKey,
    _source: opts.source,
  };

  // 1. Reserve under per-order DB lock.
  const { data: reserved, error: reserveErr } = await supabaseAdmin.rpc("record_order_refund", {
    ...base,
    _status: "pending",
  });
  if (reserveErr) {
    const dbMsg = reserveErr.message ?? "";
    if (reserveErr.code === "P0001" && dbMsg) {
      throw new RefundError(
        friendlyDbError(dbMsg) ?? dbMsg,
        dbMsg.startsWith("REFUND_LIMIT") ? "limit" : "reserve",
      );
    }
    console.error("Refund reservation failed:", reserveErr.code ?? "", dbMsg);
    throw new RefundError("Could not start the refund. Please try again.", "reserve");
  }
  const res = (reserved ?? {}) as {
    created?: boolean;
    refund_status?: string;
    razorpay_refund_id?: string | null;
  };
  if (!res.created) {
    return {
      duplicate: true,
      status: (res.refund_status as RefundOutcome["status"]) ?? "pending",
      razorpayRefundId: res.razorpay_refund_id ?? null,
      ledger: null,
    };
  }

  // Record provider & gateway_order_id onto the refund row when 0030 columns exist.
  await db
    .from("order_refunds")
    .update({ provider, gateway_order_id: orderRow?.razorpay_order_id ?? null })
    .eq("order_id", opts.orderId)
    .eq("idempotency_key", opts.idempotencyKey)
    .then(() => undefined, () => undefined);

  // 2. Call provider API cleanly.
  let gatewayRefundId = "";
  let status: RefundOutcome["status"] = "pending";
  try {
    const merchantCfg = orderRow?.owner_id
      ? await getMerchantProviderConfig(orderRow.owner_id, provider).catch(() => null)
      : null;

    if (provider === "cashfree") {
      if (!merchantCfg) throw new Error("Cashfree merchant credentials are missing for refund.");
      if (!orderRow?.razorpay_order_id) throw new Error("Missing Cashfree order ID for refund.");
      const cf = await createCashfreeRefund({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        orderId: orderRow.razorpay_order_id,
        refundId: `rf_${opts.idempotencyKey.slice(0, 24)}`,
        amount,
        note: opts.gatewayReason ?? opts.reason,
      });
      gatewayRefundId = cf.id;
      status = cf.status;
    } else if (provider === "phonepe") {
      if (!merchantCfg) throw new Error("PhonePe merchant credentials are missing for refund.");
      if (!orderRow?.razorpay_order_id) throw new Error("Missing PhonePe order reference for refund.");
      const pp = await createPhonePeRefund({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        clientVersion: merchantCfg.credentials["clientVersion"] ?? "1",
        merchantRefundId: `rf_${opts.idempotencyKey.slice(0, 32)}`,
        originalMerchantOrderId: orderRow.razorpay_order_id,
        amountPaise: Math.round(amount * 100),
      });
      gatewayRefundId = pp.id;
      status = pp.status;
    } else if (provider === "paypal") {
      if (!merchantCfg) throw new Error("PayPal merchant credentials are missing for refund.");
      const pp = await createPayPalRefund({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        captureId: opts.paymentId,
        amount,
        currency,
        idempotencyKey: opts.idempotencyKey,
        note: opts.gatewayReason ?? opts.reason,
      });
      gatewayRefundId = pp.id;
      status = pp.status;
    } else if (provider === "paytm") {
      if (!merchantCfg) throw new Error("Paytm merchant credentials are missing for refund.");
      if (!orderRow?.razorpay_order_id) throw new Error("Missing Paytm order reference for refund.");
      const pt = await createPaytmRefund({
        mode: merchantCfg.mode,
        mid: merchantCfg.credentials["mid"] ?? "",
        merchantKey: merchantCfg.credentials["merchantKey"] ?? "",
        orderId: orderRow.razorpay_order_id,
        txnId: opts.paymentId,
        refId: `rf_${opts.idempotencyKey.slice(0, 28)}`,
        amount,
        reason: opts.gatewayReason ?? opts.reason,
      });
      gatewayRefundId = pt.id;
      status = pt.status;
    } else {
      const rzCreds =
        merchantCfg?.credentials["keyId"] && merchantCfg?.credentials["keySecret"]
          ? {
              keyId: merchantCfg.credentials["keyId"],
              keySecret: merchantCfg.credentials["keySecret"],
            }
          : razorpayKeys() ?? undefined;
      if (!rzCreds) throw new Error("Razorpay is not configured to issue this refund.");
      const refund = await createRazorpayRefund({
        paymentId: opts.paymentId,
        amountPaise: Math.round(amount * 100),
        notes: { order_id: opts.orderId, reason: opts.gatewayReason ?? opts.reason },
        creds: rzCreds,
      });
      gatewayRefundId = refund.id;
      status =
        refund.status === "processed"
          ? "processed"
          : refund.status === "failed"
            ? "failed"
            : "pending";
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : `${provider} refund failed.`;
    const { error: failErr } = await supabaseAdmin.rpc("release_order_refund_reservation", {
      _order_id: opts.orderId,
      _idempotency_key: opts.idempotencyKey,
      _error: msg,
    });
    if (failErr) {
      console.error("Could not release refund reservation:", failErr.code ?? "", failErr.message ?? "");
    }
    await alertPaymentIssue({
      ownerId: orderRow?.owner_id ?? null,
      orderId: opts.orderId,
      orderNumber: orderRow?.order_number ?? null,
      provider,
      eventType: "refund.failed",
      title: `Refund failed for Order #${orderRow?.order_number ?? opts.orderId.slice(0, 8)}`,
      body: `Automatic/manual ₹${amount.toFixed(2)} refund via ${provider} failed: ${msg}`,
      dedupeKey: `refund_fail:${opts.orderId}:${opts.idempotencyKey}`,
      amount,
      currency,
      gatewayPaymentId: opts.paymentId,
    });
    throw new RefundError(msg, "gateway");
  }

  // 3. Finalize ledger with the provider refund ID.
  const { data: recorded, error: recErr } = await supabaseAdmin.rpc("finalize_order_refund", {
    _order_id: opts.orderId,
    _idempotency_key: opts.idempotencyKey,
    _status: status,
    _razorpay_refund_id: gatewayRefundId,
    _razorpay_payment_id: opts.paymentId,
  });
  if (recErr) {
    console.error("Refund issued but ledger update failed:", recErr.code ?? "", recErr.message ?? "");
    throw new RefundError(
      `Refund was issued on ${provider} (ID ${gatewayRefundId}); the ledger will sync automatically. Do not retry.`,
      "ledger",
    );
  }

  await recordPaymentLog({
    ownerId: orderRow?.owner_id ?? null,
    orderId: opts.orderId,
    provider,
    eventType: status === "processed" ? "refund.processed" : "refund.initiated",
    status: status === "processed" ? "success" : "info",
    gatewayOrderId: orderRow?.razorpay_order_id ?? null,
    gatewayPaymentId: opts.paymentId,
    gatewayRefundId,
    amount,
    currency,
    message: `Refund ${status} via ${provider}: ${opts.reason}`,
    metadata: { source: opts.source, idempotencyKey: opts.idempotencyKey },
  });

  return {
    duplicate: false,
    status,
    razorpayRefundId: gatewayRefundId,
    ledger: (recorded ?? null) as Record<string, unknown> | null,
  };
}
