import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { ORDER_STATUSES, dbSetupHint, friendlyDbError, resolveTrackingStage } from "./order-rules";

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const [{ data, error }, { data: events }] = await Promise.all([
      context.supabase
        .from("orders")
        .select("id, order_number, customer_id, customer_name, customer_email, customer_phone, shipping_address, notes, subtotal, total, quantity, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, paid_at, payment_error, refunded_amount, payment_reconciled_at, source, alert_sent_at, alert_error, created_at, updated_at, shipping_fee, cod_fee, tax_total, cgst, sgst, igst, gst_applied, prices_include_gst, invoice_number, invoiced_at, courier, tracking_number, tracking_url, confirmed_at, shipped_at, delivered_at, cancelled_at, order_items(id, title, quantity, unit_price, line_total, gst_rate, tax_amount), order_refunds(id, razorpay_refund_id, amount, status, reason, source, error, created_at)")
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(300),
      context.supabase
        .from("audit_log")
        .select("entity_id, action, details, created_at")
        .eq("owner_id", context.userId)
        .eq("entity", "orders")
        .in("action", ["order.stage", "order.cancelled"])
        .order("created_at", { ascending: false })
        .limit(600),
    ]);
    if (error) throw new Error(dbSetupHint(error, "Could not load your orders."));

    const stageByOrder = new Map<string, string>();
    const reasonByOrder = new Map<string, string>();
    for (const ev of events ?? []) {
      const id = ev.entity_id;
      if (!id) continue;
      const details = (ev.details ?? {}) as Record<string, unknown>;
      if (ev.action === "order.stage" && !stageByOrder.has(id) && typeof details["stage"] === "string") {
        stageByOrder.set(id, details["stage"]);
      }
      if (ev.action === "order.cancelled" && !reasonByOrder.has(id) && typeof details["reason"] === "string" && details["reason"].trim()) {
        reasonByOrder.set(id, details["reason"].trim());
      }
    }

    return (data ?? []).map((o) => {
      const subStage = stageByOrder.get(o.id) ?? null;
      return {
        ...o,
        tracking_stage: resolveTrackingStage(o.status, subStage),
        cancel_reason: reasonByOrder.get(o.id) ?? null,
      };
    });
  });

export const updateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    status: z.enum(ORDER_STATUSES),
    reason: z.string().trim().max(200).optional(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const [{ data: before }, { data: profile }] = await Promise.all([
      context.supabase
        .from("orders")
        .select("id, order_number, customer_name, customer_email, customer_phone, courier, tracking_number, tracking_url, total, refunded_amount, payment_method, payment_status, razorpay_payment_id")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("profiles")
        .select("store_name")
        .eq("id", context.userId)
        .maybeSingle(),
    ]);

    const { error } = await context.supabase.rpc("set_order_status", { _order_id: data.id, _status: data.status });
    if (error) throw new Error(friendlyDbError(error.message));

    const cancelReason = data.reason?.trim() ?? "";
    if (data.status === "cancelled" && cancelReason) {
      await context.supabase.from("audit_log").insert({
        owner_id: context.userId,
        action: "order.cancelled",
        entity: "orders",
        entity_id: data.id,
        actor: context.userId,
        details: { reason: cancelReason, by: "seller" },
      });
    }

    if (before) {
      const { notifyCustomerOrderStatus, notifyOwnerEvent, checkAndNotifyLowStock } = await import("./notifications.server");
      const stageMap: Record<string, { key: "confirmed" | "packed" | "shipped" | "delivered" | "cancelled"; label: string } | undefined> = {
        confirmed: { key: "confirmed", label: "Order Confirmed" },
        packed: { key: "packed", label: "Packed & Ready" },
        shipped: { key: "shipped", label: "Shipped" },
        delivered: { key: "delivered", label: "Delivered" },
        cancelled: { key: "cancelled", label: "Order Cancelled" },
      };
      const stage = stageMap[data.status];
      if (stage) {
        await notifyCustomerOrderStatus({
          ownerId: context.userId,
          orderId: before.id,
          orderNumber: before.order_number ?? "",
          stageKey: stage.key,
          stageLabel: stage.label,
          customerName: before.customer_name,
          customerEmail: before.customer_email,
          customerPhone: before.customer_phone,
          storeName: profile?.store_name ?? "STORVA Store",
          courier: before.courier,
          trackingNumber: before.tracking_number,
          trackingUrl: before.tracking_url,
          reason: cancelReason || null,
        });
      }
      if (data.status === "cancelled") {
        await notifyOwnerEvent({
          ownerId: context.userId,
          kind: "order_cancelled",
          title: `Order #${before.order_number} cancelled`,
          body: `${before.customer_name || "Customer"}'s order #${before.order_number} (₹${Number(before.total).toLocaleString("en-IN")}) was marked cancelled.${cancelReason ? ` Reason: ${cancelReason}` : ""}`,
          link: `/orders?order=${before.id}`,
          sendEmail: true,
        });
      }
      if (data.status === "confirmed") {
        const { data: items } = await context.supabase.from("order_items").select("product_id").eq("order_id", before.id);
        const ids = (items ?? []).map(i => i.product_id).filter((v): v is string => typeof v === "string");
        await checkAndNotifyLowStock(context.userId, ids);
      }
    }

    let autoRefundNote: string | null = null;
    if (data.status === "cancelled" && before && before.payment_method === "upi" && before.payment_status === "paid" && before.razorpay_payment_id) {
      const remaining = Math.round((Number(before.total) - Number(before.refunded_amount ?? 0)) * 100) / 100;
      if (remaining > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { razorpayKeys, createRazorpayRefund } = await import("./razorpay.server");
        const key = `cancel_${before.id}`;
        if (razorpayKeys()) {
          try {
            const refund = await createRazorpayRefund({
              paymentId: before.razorpay_payment_id,
              amountPaise: Math.round(remaining * 100),
              notes: { order_id: before.id, reason: "Order cancelled by merchant" },
            });
            await supabaseAdmin.rpc("record_order_refund", {
              _order_id: before.id,
              _amount: remaining,
              _status: refund.status === "processed" ? "processed" : "pending",
              _razorpay_refund_id: refund.id,
              _razorpay_payment_id: before.razorpay_payment_id,
              _reason: "Order cancelled by merchant",
              _idempotency_key: key,
              _source: "auto",
            });
            autoRefundNote = refund.status === "processed" ? "Full UPI refund processed." : "UPI refund initiated with Razorpay.";
          } catch (refErr) {
            const msg = refErr instanceof Error ? refErr.message : "Could not initiate Razorpay refund.";
            await supabaseAdmin.rpc("record_order_refund", {
              _order_id: before.id,
              _amount: remaining,
              _status: "failed",
              _razorpay_payment_id: before.razorpay_payment_id,
              _reason: "Order cancelled by merchant",
              _idempotency_key: key,
              _source: "auto",
              _error: msg,
            });
            autoRefundNote = `Order cancelled, but automatic refund failed (${msg}). Retry refund in the order panel.`;
          }
        }
      }
    }

    try {
      const { processOutbox } = await import("./notifications.server");
      const { requestOrigin } = await import("./order-alert.server");
      await processOutbox(5, await requestOrigin());
    } catch (e) { console.error("Customer update delivery failed; it will be retried", e); }
    return { ok: true, autoRefundNote };
  });

export const markCodCollected = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("mark_cod_collected", { _order_id: data.id });
    if (error) throw new Error(friendlyDbError(error.message));
    return { ok: true };
  });

export const refundOrder = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    amount: z.number().positive().max(10_000_000).optional(),
    reason: z.string().trim().max(200).optional().default(""),
    idempotencyKey: z.string().uuid().optional(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: order, error } = await context.supabase
      .from("orders")
      .select("id, owner_id, total, refunded_amount, payment_method, payment_status, razorpay_payment_id")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .single();
    if (error || !order) throw new Error("Order not found.");
    if (order.payment_status !== "paid") {
      throw new Error("Only paid orders can be refunded.");
    }
    const remaining = Math.round((Number(order.total) - Number(order.refunded_amount ?? 0)) * 100) / 100;
    if (remaining <= 0) throw new Error("This order is already fully refunded.");

    const amount = data.amount !== undefined ? Math.round(data.amount * 100) / 100 : remaining;
    if (amount <= 0 || amount > remaining) {
      throw new Error(`Refund amount must be between ₹0.01 and ${remaining.toFixed(2)}.`);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const idempotencyKey = data.idempotencyKey ?? crypto.randomUUID();
    const reason = data.reason || "Merchant refund";

    if (order.payment_method === "cod") {
      const { data: recorded, error: recErr } = await supabaseAdmin.rpc("record_order_refund", {
        _order_id: order.id,
        _amount: amount,
        _status: "processed",
        _reason: reason,
        _idempotency_key: idempotencyKey,
        _source: "dashboard",
      });
      if (recErr) throw new Error("Could not record COD refund.");
      return { ok: true, status: "processed", ...(recorded as Record<string, unknown>) };
    }

    if (!order.razorpay_payment_id) throw new Error("Missing Razorpay payment reference for this order.");
    const { razorpayKeys, createRazorpayRefund } = await import("./razorpay.server");
    if (!razorpayKeys()) throw new Error("Razorpay is not configured on the server.");

    const { data: existingDup } = await supabaseAdmin
      .from("order_refunds")
      .select("id, status, razorpay_refund_id")
      .eq("order_id", order.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existingDup && existingDup.status !== "failed") {
      return { ok: true, status: existingDup.status, duplicate: true };
    }

    try {
      const refund = await createRazorpayRefund({
        paymentId: order.razorpay_payment_id,
        amountPaise: Math.round(amount * 100),
        notes: { order_id: order.id, reason },
      });
      const mappedStatus = refund.status === "processed" ? "processed" : refund.status === "failed" ? "failed" : "pending";
      const { data: recorded, error: recErr } = await supabaseAdmin.rpc("record_order_refund", {
        _order_id: order.id,
        _amount: amount,
        _status: mappedStatus,
        _razorpay_refund_id: refund.id,
        _razorpay_payment_id: order.razorpay_payment_id,
        _reason: reason,
        _idempotency_key: idempotencyKey,
        _source: "dashboard",
      });
      if (recErr) throw new Error("Refund issued on Razorpay, but local ledger update failed.");
      return { ok: true, status: mappedStatus, ...(recorded as Record<string, unknown>) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Razorpay refund failed.";
      await supabaseAdmin.rpc("record_order_refund", {
        _order_id: order.id,
        _amount: amount,
        _status: "failed",
        _razorpay_payment_id: order.razorpay_payment_id,
        _reason: reason,
        _idempotency_key: idempotencyKey,
        _source: "dashboard",
        _error: msg,
      });
      throw new Error(msg);
    }
  });

async function reconcileSingleOrder(order: {
  id: string;
  total: number;
  payment_method: string;
  payment_status: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { fetchRazorpayOrderPayments, fetchRazorpayPaymentRefunds, captureRazorpayPayment } = await import("./razorpay.server");

  if (order.payment_method === "cod" || (!order.razorpay_order_id && !order.razorpay_payment_id)) {
    return { changed: false, status: order.payment_status };
  }

  let resolvedPaymentId = order.razorpay_payment_id;
  let captured = false;

  if (order.razorpay_order_id) {
    const payments = await fetchRazorpayOrderPayments(order.razorpay_order_id);
    const cap = payments.find(p => p.status === "captured" || p.status === "refunded");
    const auth = !cap ? payments.find(p => p.status === "authorized") : undefined;
    if (cap) {
      resolvedPaymentId = cap.id;
      captured = true;
    } else if (auth) {
      const res = await captureRazorpayPayment(auth.id, Math.round(Number(order.total) * 100));
      if (res.status === "captured") {
        resolvedPaymentId = res.id;
        captured = true;
      }
    } else if (order.payment_status === "pending" && payments.length > 0 && payments.every(p => p.status === "failed")) {
      const last = payments[payments.length - 1]!;
      await supabaseAdmin.rpc("mark_order_payment_failed", {
        _order_id: order.id,
        _reason: last.error_description ?? "Payment failed at Razorpay",
        _razorpay_payment_id: last.id,
      });
      return { changed: true, status: "failed" };
    }
  }

  if (captured && resolvedPaymentId && order.payment_status === "pending") {
    await supabaseAdmin.rpc("mark_order_payment_paid", {
      _order_id: order.id,
      _razorpay_payment_id: resolvedPaymentId,
      ...(order.razorpay_order_id ? { _razorpay_order_id: order.razorpay_order_id } : {}),
    });
  }

  if (resolvedPaymentId) {
    const refunds = await fetchRazorpayPaymentRefunds(resolvedPaymentId);
    for (const r of refunds) {
      await supabaseAdmin.rpc("record_order_refund", {
        _order_id: order.id,
        _amount: Number(r.amount) / 100,
        _status: r.status === "processed" ? "processed" : r.status === "failed" ? "failed" : "pending",
        _razorpay_refund_id: r.id,
        _razorpay_payment_id: resolvedPaymentId,
        _reason: r.notes?.["reason"] ?? "",
        _source: "gateway",
      });
    }
  }

  await supabaseAdmin.from("orders").update({ payment_reconciled_at: new Date().toISOString() }).eq("id", order.id);
  return { changed: true, status: captured ? "paid" : order.payment_status };
}

export const reconcileOrderPayment = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { razorpayKeys } = await import("./razorpay.server");
    if (!razorpayKeys()) throw new Error("Razorpay is not configured on the server.");
    const { data: order, error } = await context.supabase
      .from("orders")
      .select("id, total, payment_method, payment_status, razorpay_order_id, razorpay_payment_id")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .single();
    if (error || !order) throw new Error("Order not found.");
    return reconcileSingleOrder(order);
  });

export const reconcilePendingPayments = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { razorpayKeys } = await import("./razorpay.server");
    if (!razorpayKeys()) throw new Error("Razorpay is not configured on the server.");
    const { data: pending, error } = await context.supabase
      .from("orders")
      .select("id, total, payment_method, payment_status, razorpay_order_id, razorpay_payment_id")
      .eq("owner_id", context.userId)
      .in("payment_method", ["upi", "international", "paypal"])
      .in("payment_status", ["pending", "paid"])
      .not("razorpay_order_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(25);
    if (error) throw new Error("Could not load orders to reconcile.");
    let checked = 0;
    let updated = 0;
    for (const o of pending ?? []) {
      checked++;
      const res = await reconcileSingleOrder(o).catch(() => ({ changed: false }));
      if (res.changed) updated++;
    }
    return { checked, updated };
  });

export const resendOrderAlert = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    // Ownership check through RLS before any privileged work.
    const { data: order, error } = await context.supabase.from("orders").select("id, alert_sent_at").eq("id", data.id).eq("owner_id", context.userId).single();
    if (error || !order) throw new Error("Order not found.");
    if (order.alert_sent_at) return { ok: true }; // already emailed once: never send a second copy
    // Retry through the queue (one claimed sender), not by sending directly, so a retry can never double-send.
    const { requeueDelivery, requestOrigin } = await import("./order-alert.server");
    await requeueDelivery(context.userId, { dedupeKey: `${order.id}:new_order` });
    const { processOutbox } = await import("./notifications.server");
    await processOutbox(5, await requestOrigin());
    const { data: after } = await context.supabase.from("orders").select("alert_sent_at, alert_error").eq("id", order.id).single();
    if (!after?.alert_sent_at) throw new Error(after?.alert_error ?? "The alert email could not be sent yet. It stays in the retry queue.");
    return { ok: true };
  });

export const updateOrderTrackingStage = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    stage: z.enum(["processing", "out_for_delivery"]),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const [{ data: order, error }, { data: profile }] = await Promise.all([
      context.supabase
        .from("orders")
        .select("id, status, order_number, customer_name, customer_email, customer_phone, courier, tracking_number, tracking_url")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .single(),
      context.supabase
        .from("profiles")
        .select("store_name")
        .eq("id", context.userId)
        .maybeSingle(),
    ]);
    if (error || !order) throw new Error("Order not found.");
    if (data.stage === "processing" && order.status !== "confirmed") {
      throw new Error("Confirm the order before marking it Processing.");
    }
    if (data.stage === "out_for_delivery" && order.status !== "shipped") {
      throw new Error("Mark the order Shipped before setting Out for Delivery.");
    }
    await context.supabase.from("audit_log").insert({
      owner_id: context.userId,
      action: "order.stage",
      entity: "orders",
      entity_id: data.id,
      actor: context.userId,
      details: { stage: data.stage },
    });
    const { notifyCustomerOrderStatus } = await import("./notifications.server");
    await notifyCustomerOrderStatus({
      ownerId: context.userId,
      orderId: order.id,
      orderNumber: order.order_number ?? "",
      stageKey: data.stage,
      stageLabel: data.stage === "processing" ? "Order Processing" : "Out for Delivery",
      customerName: order.customer_name,
      customerEmail: order.customer_email,
      customerPhone: order.customer_phone,
      storeName: profile?.store_name ?? "STORVA Store",
      courier: order.courier,
      trackingNumber: order.tracking_number,
      trackingUrl: order.tracking_url,
    });
    return { ok: true, stage: data.stage };
  });
