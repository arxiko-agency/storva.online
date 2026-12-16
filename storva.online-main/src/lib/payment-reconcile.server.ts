import type { PaymentProviderId } from "./payment-providers";

export type ReconcilableOrderRow = {
  id: string;
  owner_id?: string | null;
  order_number?: number | null;
  total: number;
  status?: string | null;
  payment_method: string;
  payment_status: string;
  payment_provider?: string | null;
  payment_currency?: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  created_at?: string | null;
};

export async function handleVerifiedOrderCapture(opts: {
  order: ReconcilableOrderRow;
  provider: PaymentProviderId;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  observedAmount?: number | null;
  observedCurrency?: string | null;
  sourceLabel: "webhook" | "reconcile" | "checkout";
}): Promise<{ status: "paid" | "duplicate_refunded" | "late_refunded" | "mismatch" }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { alertPaymentIssue, recordPaymentLog } = await import("./payment-logging.server");
  const { issueGatewayRefund } = await import("./refund-flow.server");

  const expectedAmount = Number(opts.order.total);
  const expectedCurrency = (
    opts.order.payment_currency ||
    (opts.order.payment_method === "paypal" ? "USD" : "INR")
  ).toUpperCase();

  if (
    typeof opts.observedAmount === "number" &&
    !Number.isNaN(opts.observedAmount) &&
    Math.abs(opts.observedAmount - expectedAmount) > 0.05
  ) {
    await alertPaymentIssue({
      ownerId: opts.order.owner_id ?? null,
      orderId: opts.order.id,
      orderNumber: opts.order.order_number ?? null,
      provider: opts.provider,
      eventType: `${opts.sourceLabel}.amount_mismatch`,
      title: `Payment amount mismatch on Order #${opts.order.order_number ?? ""}`,
      body: `Expected ${expectedAmount.toFixed(2)} ${expectedCurrency}, ${opts.provider} reported ${opts.observedAmount.toFixed(2)}.`,
      dedupeKey: `mismatch_amt:${opts.order.id}:${opts.gatewayPaymentId}`,
      amount: opts.observedAmount,
      currency: opts.observedCurrency ?? expectedCurrency,
      gatewayOrderId: opts.gatewayOrderId,
      gatewayPaymentId: opts.gatewayPaymentId,
    });
    return { status: "mismatch" };
  }

  if (
    opts.observedCurrency &&
    opts.observedCurrency.trim().toUpperCase() !== expectedCurrency
  ) {
    await alertPaymentIssue({
      ownerId: opts.order.owner_id ?? null,
      orderId: opts.order.id,
      orderNumber: opts.order.order_number ?? null,
      provider: opts.provider,
      eventType: `${opts.sourceLabel}.currency_mismatch`,
      title: `Payment currency mismatch on Order #${opts.order.order_number ?? ""}`,
      body: `Expected ${expectedCurrency}, ${opts.provider} reported ${opts.observedCurrency.toUpperCase()}.`,
      dedupeKey: `mismatch_cur:${opts.order.id}:${opts.gatewayPaymentId}`,
      amount: expectedAmount,
      currency: opts.observedCurrency,
      gatewayOrderId: opts.gatewayOrderId,
      gatewayPaymentId: opts.gatewayPaymentId,
    });
    return { status: "mismatch" };
  }

  const { data: marked, error: markErr } = await supabaseAdmin.rpc("mark_order_payment_paid", {
    _order_id: opts.order.id,
    _razorpay_payment_id: opts.gatewayPaymentId,
    _razorpay_order_id: opts.gatewayOrderId,
  });
  if (markErr) throw new Error(markErr.message || "Could not record payment confirmation.");

  const res = (marked ?? {}) as {
    already_paid?: boolean;
    needs_refund?: boolean;
    duplicate_payment?: boolean;
    refund_payment_id?: string | null;
  };

  if (res.duplicate_payment && res.refund_payment_id) {
    try {
      await issueGatewayRefund({
        orderId: opts.order.id,
        amount: expectedAmount,
        paymentId: res.refund_payment_id,
        provider: opts.provider,
        reason: "Auto refund: duplicate payment on already paid order",
        gatewayReason: "Order was already paid",
        idempotencyKey: `dup_${res.refund_payment_id}`,
        source: "auto",
      });
    } catch (e) {
      console.error("Duplicate payment refund failed:", e);
    }
    await alertPaymentIssue({
      ownerId: opts.order.owner_id ?? null,
      orderId: opts.order.id,
      orderNumber: opts.order.order_number ?? null,
      provider: opts.provider,
      eventType: `${opts.sourceLabel}.duplicate_payment`,
      title: `Duplicate payment refunded on Order #${opts.order.order_number ?? ""}`,
      body: `A second ${opts.provider} payment (${res.refund_payment_id}) succeeded for an already paid order and was queued for refund.`,
      dedupeKey: `dup:${opts.order.id}:${res.refund_payment_id}`,
      amount: expectedAmount,
      currency: expectedCurrency,
      gatewayOrderId: opts.gatewayOrderId,
      gatewayPaymentId: res.refund_payment_id,
    });
    return { status: "duplicate_refunded" };
  }

  if (res.needs_refund) {
    try {
      await issueGatewayRefund({
        orderId: opts.order.id,
        amount: expectedAmount,
        paymentId: opts.gatewayPaymentId,
        provider: opts.provider,
        reason: "Auto refund: late payment on cancelled/expired order",
        gatewayReason: "Order cancelled or expired before payment completed",
        idempotencyKey: `late_${opts.gatewayPaymentId}`,
        source: "auto",
      });
    } catch (e) {
      console.error("Late payment refund failed:", e);
    }
    await alertPaymentIssue({
      ownerId: opts.order.owner_id ?? null,
      orderId: opts.order.id,
      orderNumber: opts.order.order_number ?? null,
      provider: opts.provider,
      eventType: `${opts.sourceLabel}.late_payment_refunded`,
      title: `Late payment auto-refunded on Order #${opts.order.order_number ?? ""}`,
      body: `Payment ${opts.gatewayPaymentId} via ${opts.provider} completed after Order #${opts.order.order_number ?? ""} expired/cancelled; automatic refund started.`,
      dedupeKey: `late:${opts.order.id}:${opts.gatewayPaymentId}`,
      amount: expectedAmount,
      currency: expectedCurrency,
      gatewayOrderId: opts.gatewayOrderId,
      gatewayPaymentId: opts.gatewayPaymentId,
    });
    return { status: "late_refunded" };
  }

  if (!res.already_paid) {
    await recordPaymentLog({
      ownerId: opts.order.owner_id ?? null,
      orderId: opts.order.id,
      provider: opts.provider,
      eventType: `${opts.sourceLabel}.payment_verified`,
      status: "success",
      gatewayOrderId: opts.gatewayOrderId,
      gatewayPaymentId: opts.gatewayPaymentId,
      amount: expectedAmount,
      currency: expectedCurrency,
      message: `Order #${opts.order.order_number ?? ""} payment confirmed via ${opts.provider} (${opts.sourceLabel}).`,
    });
    if (opts.order.owner_id) {
      const { notifyOwnerEvent } = await import("./notifications.server");
      await notifyOwnerEvent({
        ownerId: opts.order.owner_id,
        kind: "payment_update",
        title: `Payment received for Order #${opts.order.order_number ?? ""}`,
        body: `₹${expectedAmount.toLocaleString("en-IN")} via ${opts.provider.toUpperCase()} verified (${opts.gatewayPaymentId}).`,
        link: `/orders?order=${opts.order.id}`,
        sendEmail: true,
        dedupeKey: `pay:${opts.order.id}:${opts.gatewayPaymentId}`,
      }).catch(() => undefined);
    }
  }

  return { status: "paid" };
}

export async function reconcileSingleOrderWithProvider(
  order: ReconcilableOrderRow,
  opts: { timeoutMinutes?: number } = {},
): Promise<{ changed: boolean; status: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const {
    captureRazorpayPayment,
    fetchRazorpayOrderPayments,
    fetchRazorpayPaymentRefunds,
    razorpayKeys,
  } = await import("./razorpay.server");
  const {
    checkPaytmOrderStatus,
    checkPhonePeOrderStatus,
    fetchCashfreeRefundStatus,
    fetchPayPalOrderStatus,
    fetchPayPalRefundStatus,
    fetchPaytmRefundStatus,
    fetchPhonePeRefundStatus,
    getMerchantProviderConfig,
    verifyCashfreeOrderStatus,
  } = await import("./payment-gateways.server");
  const { alertPaymentIssue, recordPaymentLog } = await import("./payment-logging.server");

  if (order.payment_method === "cod" || (!order.razorpay_order_id && !order.razorpay_payment_id)) {
    return { changed: false, status: order.payment_status };
  }

  const provider: PaymentProviderId =
    (order.payment_provider as PaymentProviderId | undefined) ??
    (order.payment_method === "paypal" ? "paypal" : "razorpay");

  const merchantCfg = order.owner_id
    ? await getMerchantProviderConfig(order.owner_id, provider).catch(() => null)
    : null;

  let changed = false;
  let nextStatus = order.payment_status;

  if (order.payment_status === "pending" && order.razorpay_order_id) {
    if (provider === "razorpay") {
      const rzCreds =
        merchantCfg?.credentials["keyId"] && merchantCfg?.credentials["keySecret"]
          ? {
              keyId: merchantCfg.credentials["keyId"],
              keySecret: merchantCfg.credentials["keySecret"],
            }
          : razorpayKeys() ?? undefined;
      if (rzCreds) {
        const payments = await fetchRazorpayOrderPayments(order.razorpay_order_id, rzCreds);
        let cap = payments.find((p) => p.status === "captured" || p.status === "refunded");
        const auth = !cap ? payments.find((p) => p.status === "authorized") : undefined;
        if (!cap && auth) {
          const capturedRes = await captureRazorpayPayment(
            auth.id,
            Math.round(Number(order.total) * 100),
            order.payment_currency || "INR",
            rzCreds,
          );
          if (capturedRes.status === "captured") cap = capturedRes;
        }
        if (cap) {
          const out = await handleVerifiedOrderCapture({
            order,
            provider: "razorpay",
            gatewayOrderId: order.razorpay_order_id,
            gatewayPaymentId: cap.id,
            observedAmount: Number(cap.amount) / 100,
            observedCurrency: cap.currency,
            sourceLabel: "reconcile",
          });
          changed = true;
          nextStatus = out.status === "mismatch" ? order.payment_status : "paid";
        } else if (
          payments.length > 0 &&
          payments.every((p) => p.status === "failed") &&
          !payments.some((p) => p.status === "created" || p.status === "authorized")
        ) {
          const last = payments[payments.length - 1]!;
          await supabaseAdmin.rpc("mark_order_payment_failed", {
            _order_id: order.id,
            _reason: last.error_description ?? "Payment failed at Razorpay",
            _razorpay_payment_id: last.id,
          });
          return { changed: true, status: "failed" };
        }
      }
    } else if (provider === "phonepe" && merchantCfg) {
      const check = await checkPhonePeOrderStatus({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        clientVersion: merchantCfg.credentials["clientVersion"] ?? "1",
        merchantOrderId: order.razorpay_order_id,
      });
      if (check.state === "COMPLETED") {
        const out = await handleVerifiedOrderCapture({
          order,
          provider: "phonepe",
          gatewayOrderId: order.razorpay_order_id,
          gatewayPaymentId: check.transactionId ?? order.razorpay_order_id,
          observedAmount: typeof check.amountPaise === "number" ? check.amountPaise / 100 : null,
          observedCurrency: "INR",
          sourceLabel: "reconcile",
        });
        changed = true;
        nextStatus = out.status === "mismatch" ? order.payment_status : "paid";
      } else if (check.state === "FAILED") {
        await supabaseAdmin.rpc("mark_order_payment_failed", {
          _order_id: order.id,
          _reason: "Payment failed at PhonePe",
        });
        return { changed: true, status: "failed" };
      }
    } else if (provider === "cashfree" && merchantCfg) {
      const check = await verifyCashfreeOrderStatus({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        orderId: order.razorpay_order_id,
      });
      if (check.status === "PAID") {
        const out = await handleVerifiedOrderCapture({
          order,
          provider: "cashfree",
          gatewayOrderId: order.razorpay_order_id,
          gatewayPaymentId: check.cfPaymentId ?? order.razorpay_order_id,
          observedAmount: check.amount ?? null,
          observedCurrency: check.currency ?? null,
          sourceLabel: "reconcile",
        });
        changed = true;
        nextStatus = out.status === "mismatch" ? order.payment_status : "paid";
      } else if (check.status === "FAILED") {
        await supabaseAdmin.rpc("mark_order_payment_failed", {
          _order_id: order.id,
          _reason: "Payment expired or cancelled at Cashfree",
        });
        return { changed: true, status: "failed" };
      }
    } else if (provider === "paypal" && merchantCfg) {
      const check = await fetchPayPalOrderStatus({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        paypalOrderId: order.razorpay_order_id,
      });
      if (check.status === "COMPLETED") {
        const out = await handleVerifiedOrderCapture({
          order,
          provider: "paypal",
          gatewayOrderId: order.razorpay_order_id,
          gatewayPaymentId: check.captureId ?? order.razorpay_order_id,
          observedAmount: check.amount ?? null,
          observedCurrency: check.currency ?? null,
          sourceLabel: "reconcile",
        });
        changed = true;
        nextStatus = out.status === "mismatch" ? order.payment_status : "paid";
      } else if (check.status === "FAILED") {
        await supabaseAdmin.rpc("mark_order_payment_failed", {
          _order_id: order.id,
          _reason: "PayPal order voided or cancelled",
        });
        return { changed: true, status: "failed" };
      }
    } else if (provider === "paytm" && merchantCfg) {
      const check = await checkPaytmOrderStatus({
        mode: merchantCfg.mode,
        mid: merchantCfg.credentials["mid"] ?? "",
        merchantKey: merchantCfg.credentials["merchantKey"] ?? "",
        orderId: order.razorpay_order_id,
      });
      if (check.status === "TXN_SUCCESS") {
        const out = await handleVerifiedOrderCapture({
          order,
          provider: "paytm",
          gatewayOrderId: order.razorpay_order_id,
          gatewayPaymentId: check.txnId ?? order.razorpay_order_id,
          observedAmount: check.amount ?? null,
          observedCurrency: check.currency ?? null,
          sourceLabel: "reconcile",
        });
        changed = true;
        nextStatus = out.status === "mismatch" ? order.payment_status : "paid";
      } else if (check.status === "TXN_FAILURE") {
        await supabaseAdmin.rpc("mark_order_payment_failed", {
          _order_id: order.id,
          _reason: "Payment failed at Paytm",
        });
        return { changed: true, status: "failed" };
      }
    }

    // Expire timed-out pending gateway checkouts if provider confirmed payment did not complete
    if (
      !changed &&
      nextStatus === "pending" &&
      typeof opts.timeoutMinutes === "number" &&
      order.created_at &&
      Date.now() - Date.parse(order.created_at) >= opts.timeoutMinutes * 60_000
    ) {
      await supabaseAdmin.rpc("mark_order_payment_failed", {
        _order_id: order.id,
        _reason: "Payment not completed within checkout timeout.",
      });
      return { changed: true, status: "failed" };
    }
  }

  // Sync refunds for paid/refunded Razorpay payments or pending refunds across all providers
  if (order.razorpay_payment_id && provider === "razorpay") {
    const rzCreds =
      merchantCfg?.credentials["keyId"] && merchantCfg?.credentials["keySecret"]
        ? {
            keyId: merchantCfg.credentials["keyId"],
            keySecret: merchantCfg.credentials["keySecret"],
          }
        : razorpayKeys() ?? undefined;
    if (rzCreds) {
      const refunds = await fetchRazorpayPaymentRefunds(order.razorpay_payment_id, rzCreds).catch(
        () => [],
      );
      for (const r of refunds) {
        await supabaseAdmin.rpc("record_order_refund", {
          _order_id: order.id,
          _amount: Number(r.amount) / 100,
          _status: r.status === "processed" ? "processed" : r.status === "failed" ? "failed" : "pending",
          _razorpay_refund_id: r.id,
          _razorpay_payment_id: order.razorpay_payment_id,
          _reason: r.notes?.["reason"] ?? "",
          _source: "gateway",
        });
      }
    }
  }

  // Track any pending refunds on this order for non-Razorpay providers until processed or failed
  const { data: pendingRefunds } = await supabaseAdmin
    .from("order_refunds")
    .select("id, razorpay_refund_id, razorpay_payment_id, amount, reason")
    .eq("order_id", order.id)
    .eq("status", "pending")
    .not("razorpay_refund_id", "is", null);

  for (const pr of pendingRefunds ?? []) {
    if (!pr.razorpay_refund_id) continue;
    let resolved: "pending" | "processed" | "failed" = "pending";
    if (provider === "cashfree" && merchantCfg && order.razorpay_order_id) {
      const rf = await fetchCashfreeRefundStatus({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        orderId: order.razorpay_order_id,
        refundId: pr.razorpay_refund_id,
      });
      resolved = rf.status;
    } else if (provider === "phonepe" && merchantCfg) {
      const rf = await fetchPhonePeRefundStatus({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        clientVersion: merchantCfg.credentials["clientVersion"] ?? "1",
        merchantRefundId: pr.razorpay_refund_id,
      });
      resolved = rf.status;
    } else if (provider === "paypal" && merchantCfg) {
      const rf = await fetchPayPalRefundStatus({
        mode: merchantCfg.mode,
        clientId: merchantCfg.credentials["clientId"] ?? "",
        clientSecret: merchantCfg.credentials["clientSecret"] ?? "",
        refundId: pr.razorpay_refund_id,
      });
      resolved = rf.status;
    } else if (provider === "paytm" && merchantCfg && order.razorpay_order_id) {
      const rf = await fetchPaytmRefundStatus({
        mode: merchantCfg.mode,
        mid: merchantCfg.credentials["mid"] ?? "",
        merchantKey: merchantCfg.credentials["merchantKey"] ?? "",
        orderId: order.razorpay_order_id,
        refId: pr.razorpay_refund_id,
      });
      resolved = rf.status;
    }

    if (resolved !== "pending") {
      changed = true;
      await supabaseAdmin.rpc("record_order_refund", {
        _order_id: order.id,
        _amount: Number(pr.amount),
        _status: resolved,
        _razorpay_refund_id: pr.razorpay_refund_id,
        _razorpay_payment_id: pr.razorpay_payment_id ?? order.razorpay_payment_id ?? "",
        _reason: pr.reason ?? "",
        _source: "gateway",
      });
      if (resolved === "failed") {
        await alertPaymentIssue({
          ownerId: order.owner_id ?? null,
          orderId: order.id,
          orderNumber: order.order_number ?? null,
          provider,
          eventType: "refund.reconcile_failed",
          title: `Refund failed for Order #${order.order_number ?? ""}`,
          body: `Refund ${pr.razorpay_refund_id} for ₹${Number(pr.amount).toFixed(2)} via ${provider} failed at the provider.`,
          dedupeKey: `rf_fail:${order.id}:${pr.razorpay_refund_id}`,
          amount: Number(pr.amount),
          gatewayRefundId: pr.razorpay_refund_id,
        });
      } else {
        await recordPaymentLog({
          ownerId: order.owner_id ?? null,
          orderId: order.id,
          provider,
          eventType: "refund.processed",
          status: "success",
          gatewayRefundId: pr.razorpay_refund_id,
          amount: Number(pr.amount),
          message: `Refund ${pr.razorpay_refund_id} completed via ${provider}.`,
        });
      }
    }
  }

  await supabaseAdmin
    .from("orders")
    .update({ payment_reconciled_at: new Date().toISOString() })
    .eq("id", order.id);

  return { changed, status: nextStatus };
}

export async function runScheduledPaymentReconciliation(): Promise<{
  checkedOrders: number;
  updatedOrders: number;
  expiredOrders: number;
  checkedRefunds: number;
  updatedRefunds: number;
  checkedSubscriptions: number;
  updatedSubscriptions: number;
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;

  const oldestCutoff = new Date(Date.now() - 48 * 60 * 60_000).toISOString();
  let orderQuery = await db
    .from("orders")
    .select(
      "id, owner_id, order_number, total, status, payment_method, payment_status, payment_provider, payment_currency, razorpay_order_id, razorpay_payment_id, created_at",
    )
    .eq("payment_status", "pending")
    .in("payment_method", ["upi", "international", "paypal"])
    .not("razorpay_order_id", "is", null)
    .gte("created_at", oldestCutoff)
    .order("created_at", { ascending: true })
    .limit(100);

  if (orderQuery.error && /payment_provider|payment_currency/i.test(String(orderQuery.error.message ?? ""))) {
    orderQuery = await supabaseAdmin
      .from("orders")
      .select(
        "id, owner_id, order_number, total, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, created_at",
      )
      .eq("payment_status", "pending")
      .in("payment_method", ["upi", "international", "paypal"])
      .not("razorpay_order_id", "is", null)
      .gte("created_at", oldestCutoff)
      .order("created_at", { ascending: true })
      .limit(100);
  }

  const pendingOrders = (orderQuery.data ?? []) as ReconcilableOrderRow[];
  const ownerIds = [
    ...new Set(pendingOrders.map((r) => r.owner_id).filter((v): v is string => typeof v === "string")),
  ];
  const timeoutByOwner = new Map<string, number>();
  if (ownerIds.length > 0) {
    const { data: commerceRows } = await db
      .from("store_commerce_settings")
      .select("owner_id, payment_timeout_minutes")
      .in("owner_id", ownerIds);
    for (const cr of (commerceRows ?? []) as {
      owner_id: string;
      payment_timeout_minutes?: number | null;
    }[]) {
      timeoutByOwner.set(cr.owner_id, Number(cr.payment_timeout_minutes ?? 30) || 30);
    }
  }

  let checkedOrders = 0;
  let updatedOrders = 0;
  let expiredOrders = 0;

  for (const o of pendingOrders) {
    checkedOrders++;
    try {
      const timeoutMinutes = o.owner_id ? timeoutByOwner.get(o.owner_id) ?? 30 : 30;
      const res = await reconcileSingleOrderWithProvider(o, { timeoutMinutes });
      if (res.changed) {
        updatedOrders++;
        if (res.status === "failed") expiredOrders++;
      }
    } catch (e) {
      console.error("Scheduled order reconcile failed for", o.id, e);
    }
  }

  // Track every pending refund on paid orders until completion/failure
  const { data: pendingRefundOrders } = await supabaseAdmin
    .from("order_refunds")
    .select("order_id")
    .eq("status", "pending")
    .not("razorpay_refund_id", "is", null)
    .limit(50);

  const uniqueRefundOrderIds = [
    ...new Set(
      (pendingRefundOrders ?? [])
        .map((r) => r.order_id)
        .filter((id): id is string => typeof id === "string"),
    ),
  ];

  let checkedRefunds = 0;
  let updatedRefunds = 0;
  for (const oid of uniqueRefundOrderIds) {
    checkedRefunds++;
    try {
      let rowRes = await db
        .from("orders")
        .select(
          "id, owner_id, order_number, total, status, payment_method, payment_status, payment_provider, payment_currency, razorpay_order_id, razorpay_payment_id, created_at",
        )
        .eq("id", oid)
        .maybeSingle();
      if (rowRes.error && /payment_provider|payment_currency/i.test(String(rowRes.error.message ?? ""))) {
        rowRes = await supabaseAdmin
          .from("orders")
          .select(
            "id, owner_id, order_number, total, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, created_at",
          )
          .eq("id", oid)
          .maybeSingle();
      }
      if (rowRes.data) {
        const res = await reconcileSingleOrderWithProvider(rowRes.data as ReconcilableOrderRow);
        if (res.changed) updatedRefunds++;
      }
    } catch (e) {
      console.error("Scheduled refund reconcile failed for order", oid, e);
    }
  }

  // Sync past_due / pending subscriptions with Razorpay
  let checkedSubscriptions = 0;
  let updatedSubscriptions = 0;
  const { razorpayKeys, rz, unixToIso } = await import("./razorpay.server");
  if (razorpayKeys()) {
    const { data: subs } = await supabaseAdmin
      .from("subscriptions")
      .select("owner_id, razorpay_subscription_id, status, pending_plan_id, pending_interval, plan_id, billing_interval")
      .or("status.in.(past_due,trialing,created),pending_plan_id.not.is.null")
      .not("razorpay_subscription_id", "is", null)
      .limit(30);

    for (const s of subs ?? []) {
      if (!s.razorpay_subscription_id) continue;
      checkedSubscriptions++;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const remote = await rz<any>(`/subscriptions/${encodeURIComponent(s.razorpay_subscription_id)}`);
        if (remote?.status === "active" && s.status !== "active") {
          const periodEnd = unixToIso(remote.current_end);
          await supabaseAdmin
            .from("subscriptions")
            .update({
              plan_id: remote.notes?.app_plan ?? s.pending_plan_id ?? s.plan_id,
              billing_interval: remote.notes?.interval ?? s.pending_interval ?? s.billing_interval,
              status: "active",
              current_period_start: unixToIso(remote.current_start) ?? new Date().toISOString(),
              ...(periodEnd ? { current_period_end: periodEnd } : {}),
              pending_plan_id: null,
              pending_interval: null,
              last_payment_error: null,
              updated_at: new Date().toISOString(),
            })
            .eq("owner_id", s.owner_id);
          updatedSubscriptions++;
        } else if ((remote?.status === "halted" || remote?.status === "cancelled") && s.status !== "cancelled") {
          await supabaseAdmin
            .from("subscriptions")
            .update({
              status: remote.status === "cancelled" ? "cancelled" : "past_due",
              updated_at: new Date().toISOString(),
            })
            .eq("owner_id", s.owner_id);
          updatedSubscriptions++;
        }
      } catch (e) {
        console.error("Subscription reconcile failed for", s.razorpay_subscription_id, e);
      }
    }
  }

  return {
    checkedOrders,
    updatedOrders,
    expiredOrders,
    checkedRefunds,
    updatedRefunds,
    checkedSubscriptions,
    updatedSubscriptions,
  };
}
