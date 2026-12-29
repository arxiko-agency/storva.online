import { canDispatch, isGatewayPaymentId, UNPAID_DISPATCH_MESSAGE } from "./order-rules";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { ORDER_STATUSES, dbSetupHint, friendlyDbError, resolveTrackingStage } from "./order-rules";

function isSchemaDriftError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  if (["42P01", "42703", "42883", "PGRST200", "PGRST202", "PGRST204", "PGRST205"].includes(code)) return true;
  return /column .* does not exist|function .* does not exist|could not find|relationship|schema cache/i.test(err.message ?? "");
}

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const [fullRes, eventsRes] = await Promise.all([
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
        .in("action", ["order.stage", "order.cancelled", "order.upi_submitted"])
        .order("created_at", { ascending: false })
        .limit(600)
        .then((r) => r, () => ({ data: [], error: null })),
    ]);

    let rows: Record<string, unknown>[] = (fullRes.data ?? []) as unknown as Record<string, unknown>[];
    if (fullRes.error) {
      if (!isSchemaDriftError(fullRes.error)) {
        throw new Error(dbSetupHint(fullRes.error, "Could not load your orders."));
      }
      // Resilient fallback when later optional migrations (e.g., order_refunds / tracking columns) are not yet applied.
      const midRes = await context.supabase
        .from("orders")
        .select("id, order_number, customer_id, customer_name, customer_email, customer_phone, shipping_address, notes, subtotal, total, quantity, status, payment_method, payment_status, created_at, updated_at, order_items(id, title, quantity, unit_price, line_total)")
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(300);
      if (!midRes.error) {
        rows = (midRes.data ?? []) as unknown as Record<string, unknown>[];
      } else if (isSchemaDriftError(midRes.error)) {
        const coreRes = await context.supabase
          .from("orders")
          .select("id, order_number, customer_id, customer_name, customer_email, customer_phone, shipping_address, notes, subtotal, total, quantity, status, payment_method, payment_status, created_at, updated_at")
          .eq("owner_id", context.userId)
          .order("created_at", { ascending: false })
          .limit(300);
        if (!coreRes.error) {
          rows = (coreRes.data ?? []) as unknown as Record<string, unknown>[];
        } else if (isSchemaDriftError(coreRes.error) && coreRes.error.code !== "42P01") {
          const minimalRes = await context.supabase
            .from("orders")
            .select("*")
            .eq("owner_id", context.userId)
            .limit(300);
          if (minimalRes.error) throw new Error(dbSetupHint(minimalRes.error, "Could not load your orders."));
          rows = ((minimalRes.data ?? []) as unknown as Record<string, unknown>[]).sort(
            (a, b) => Date.parse(String(b['created_at'] ?? "")) - Date.parse(String(a['created_at'] ?? "")),
          );
        } else {
          throw new Error(dbSetupHint(coreRes.error, "Could not load your orders."));
        }
      } else {
        throw new Error(dbSetupHint(midRes.error, "Could not load your orders."));
      }
    }

    const events = eventsRes?.data ?? [];
    const stageByOrder = new Map<string, string>();
    const reasonByOrder = new Map<string, string>();
    const upiRefByOrder = new Map<string, string>();
    for (const ev of events) {
      const id = ev.entity_id;
      if (!id) continue;
      const details = (ev.details ?? {}) as Record<string, unknown>;
      if (ev.action === "order.stage" && !stageByOrder.has(id) && typeof details["stage"] === "string") {
        stageByOrder.set(id, details["stage"]);
      }
      if (ev.action === "order.cancelled" && !reasonByOrder.has(id) && typeof details["reason"] === "string" && details["reason"].trim()) {
        reasonByOrder.set(id, details["reason"].trim());
      }
      if (ev.action === "order.upi_submitted" && !upiRefByOrder.has(id) && typeof details["upiReference"] === "string" && details["upiReference"].trim()) {
        upiRefByOrder.set(id, details["upiReference"].trim());
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return rows.map((o: any) => {
      const subStage = stageByOrder.get(String(o.id)) ?? null;
      return {
        razorpay_order_id: null,
        razorpay_payment_id: null,
        paid_at: null,
        payment_error: null,
        refunded_amount: 0,
        payment_reconciled_at: null,
        source: "storefront",
        alert_sent_at: null,
        alert_error: null,
        shipping_fee: 0,
        cod_fee: 0,
        tax_total: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        gst_applied: false,
        prices_include_gst: true,
        invoice_number: null,
        invoiced_at: null,
        courier: null,
        tracking_number: null,
        tracking_url: null,
        confirmed_at: null,
        shipped_at: null,
        delivered_at: null,
        cancelled_at: null,
        order_items: [],
        order_refunds: [],
        ...o,
        tracking_stage: resolveTrackingStage(String(o.status ?? "pending"), subStage),
        cancel_reason: reasonByOrder.get(String(o.id)) ?? null,
        upi_reference: upiRefByOrder.get(String(o.id)) ?? null,
      };
    }) as Awaited<ReturnType<typeof listOrdersFullShape>>;
  });

// Type helper preserving the full listOrders return shape for downstream UI components
type FullOrderRow = {
  id: string;
  order_number: number | null;
  customer_id: string | null;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  shipping_address: Json;
  notes: string | null;
  subtotal: number;
  total: number;
  quantity: number;
  status: string;
  payment_method: string;
  payment_status: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  paid_at: string | null;
  payment_error: string | null;
  refunded_amount: number;
  payment_reconciled_at: string | null;
  source: string;
  alert_sent_at: string | null;
  alert_error: string | null;
  created_at: string;
  updated_at: string;
  shipping_fee: number;
  cod_fee: number;
  tax_total: number;
  cgst: number;
  sgst: number;
  igst: number;
  gst_applied: boolean;
  prices_include_gst: boolean;
  invoice_number: string | null;
  invoiced_at: string | null;
  courier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  order_items: { id: string; title: string; quantity: number; unit_price: number; line_total: number; gst_rate?: number | null; tax_amount?: number | null }[];
  order_refunds: { id: string; razorpay_refund_id: string | null; amount: number; status: string; reason: string | null; source: string; error: string | null; created_at: string }[];
  tracking_stage: ReturnType<typeof resolveTrackingStage>;
  cancel_reason: string | null;
  upi_reference: string | null;
};
declare function listOrdersFullShape(): Promise<FullOrderRow[]>;

export const updateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    status: z.enum(ORDER_STATUSES),
    reason: z.string().trim().max(200).optional(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const [beforeFull, profileRes] = await Promise.all([
      context.supabase
        .from("orders")
        .select("id, order_number, status, customer_name, customer_email, customer_phone, courier, tracking_number, tracking_url, total, refunded_amount, payment_method, payment_status, razorpay_payment_id")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("profiles")
        .select("store_name")
        .eq("id", context.userId)
        .maybeSingle(),
    ]);
    const profile = profileRes.data;
    let before = beforeFull.data;
    if (!before && beforeFull.error && isSchemaDriftError(beforeFull.error)) {
      const { data: beforeCore } = await context.supabase
        .from("orders")
        .select("id, order_number, status, customer_name, customer_email, customer_phone, total, payment_method, payment_status")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .maybeSingle();
      if (beforeCore) {
        before = {
          ...beforeCore,
          courier: null,
          tracking_number: null,
          tracking_url: null,
          refunded_amount: 0,
          razorpay_payment_id: null,
        };
      }
    }

    // Server-side dispatch gate. Also covers the direct-update fallback below, which bypasses the database function.
    if (data.status === "confirmed" || data.status === "packed" || data.status === "shipped") {
      if (!before) throw new Error("Order not found.");
      if (!canDispatch(before.payment_method, before.payment_status)) throw new Error(UNPAID_DISPATCH_MESSAGE);
    }

    const currentStatus = (before as { status?: string } | null)?.status ?? "";
    const stepChain: Array<"confirmed" | "packed" | "shipped"> =
      data.status === "shipped" && currentStatus === "pending"
        ? ["confirmed", "packed", "shipped"]
        : data.status === "shipped" && currentStatus === "confirmed"
          ? ["packed", "shipped"]
          : data.status === "packed" && currentStatus === "pending"
            ? ["confirmed", "packed"]
            : [data.status as "confirmed" | "packed" | "shipped"];

    if (stepChain.length > 1 && (data.status === "shipped" || data.status === "packed")) {
      for (const nextStep of stepChain) {
        const { error: stepErr } = await context.supabase.rpc("set_order_status", { _order_id: data.id, _status: nextStep });
        if (stepErr) {
          if (isSchemaDriftError(stepErr)) {
            const nowIso = new Date().toISOString();
            const { error: directErr } = await context.supabase
              .from("orders")
              .update({
                status: data.status,
                updated_at: nowIso,
                ...(data.status === "shipped" ? { shipped_at: nowIso } : {}),
              })
              .eq("id", data.id)
              .eq("owner_id", context.userId);
            if (directErr) throw new Error(friendlyDbError(directErr.message));
            break;
          }
          throw new Error(friendlyDbError(stepErr.message));
        }
      }
    } else {
      const { error } = await context.supabase.rpc("set_order_status", { _order_id: data.id, _status: data.status });
      if (error) {
        if (isSchemaDriftError(error)) {
          const nowIso = new Date().toISOString();
          const { error: directErr } = await context.supabase
            .from("orders")
            .update({
              status: data.status,
              updated_at: nowIso,
              ...(data.status === "confirmed" ? { confirmed_at: nowIso } : {}),
              ...(data.status === "shipped" ? { shipped_at: nowIso } : {}),
              ...(data.status === "delivered" ? { delivered_at: nowIso } : {}),
              ...(data.status === "cancelled" ? { cancelled_at: nowIso } : {}),
            })
            .eq("id", data.id)
            .eq("owner_id", context.userId);
          if (directErr) throw new Error(friendlyDbError(directErr.message));
        } else {
          throw new Error(friendlyDbError(error.message));
        }
      }
    }

    const cancelReason = data.reason?.trim() ?? "";
    if (data.status === "cancelled" && cancelReason) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: auditErr } = await supabaseAdmin.from("audit_log").insert({
        owner_id: context.userId,
        action: "order.cancelled",
        entity: "orders",
        entity_id: data.id,
        actor: context.userId,
        details: { reason: cancelReason, by: "seller" },
      });
      if (auditErr && !isSchemaDriftError(auditErr)) {
        console.warn("audit_log order.cancelled insert failed:", auditErr.message);
      }
    }

    if (before) {
      const { notifyCustomerOrderStatus, notifyOwnerEvent, checkAndNotifyLowStock } = await import("./notifications.server");
      const stageMap: Record<string, { key: "confirmed" | "packed" | "shipped" | "delivered" | "cancelled"; label: string } | undefined> = {
        confirmed: { key: "confirmed", label: "Order Confirmed" },
        packed: { key: "packed", label: "Packed & Ready" },
        shipped: { key: "shipped", label: "Shipped / Sent" },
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
    if (data.status === "cancelled" && before && before.payment_method !== "cod" && before.payment_status === "paid" && !isGatewayPaymentId(before.razorpay_payment_id)) {
      autoRefundNote = "No automatic refund for direct UPI. Refund the customer from your bank or UPI app.";
    }
    if (data.status === "cancelled" && before && before.payment_method === "upi" && before.payment_status === "paid" && before.razorpay_payment_id && isGatewayPaymentId(before.razorpay_payment_id)) {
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
    if (error) {
      if (isSchemaDriftError(error)) {
        const { data: order, error: ownErr } = await context.supabase
          .from("orders")
          .select("id, payment_method, status")
          .eq("id", data.id)
          .eq("owner_id", context.userId)
          .single();
        if (ownErr || !order) throw new Error("Order not found.");
        if (order.payment_method !== "cod" || order.status === "cancelled") {
          throw new Error("Only active COD orders can be marked collected.");
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const now = new Date().toISOString();
        const { error: updErr } = await supabaseAdmin
          .from("orders")
          .update({ payment_status: "paid", paid_at: now, updated_at: now })
          .eq("id", order.id)
          .eq("owner_id", context.userId);
        if (updErr && isSchemaDriftError(updErr)) {
          const { error: baseUpdErr } = await supabaseAdmin
            .from("orders")
            .update({ payment_status: "paid" })
            .eq("id", order.id)
            .eq("owner_id", context.userId);
          if (baseUpdErr) throw new Error("Could not mark COD payment as collected.");
        } else if (updErr) {
          throw new Error("Could not mark COD payment as collected.");
        }
        return { ok: true };
      }
      throw new Error(friendlyDbError(error.message));
    }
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

    if (!order.razorpay_payment_id || !isGatewayPaymentId(order.razorpay_payment_id)) {
      throw new Error("This order was not paid through Razorpay. Refund the customer from your bank or UPI app.");
    }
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

  if (order.payment_method === "cod" || (!order.razorpay_order_id && !isGatewayPaymentId(order.razorpay_payment_id))) {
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
    const [orderFull, profileRes] = await Promise.all([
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
    const profile = profileRes.data;
    let order = orderFull.data;
    if (!order && orderFull.error && isSchemaDriftError(orderFull.error)) {
      const coreOrder = await context.supabase
        .from("orders")
        .select("id, status, order_number, customer_name, customer_email, customer_phone")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .single();
      if (coreOrder.data) {
        order = {
          ...coreOrder.data,
          courier: null,
          tracking_number: null,
          tracking_url: null,
        };
      }
    }
    if (!order) throw new Error("Order not found.");
    if (data.stage === "processing" && order.status !== "confirmed") {
      throw new Error("Confirm the order before marking it Processing.");
    }
    if (data.stage === "out_for_delivery" && order.status !== "shipped") {
      throw new Error("Mark the order Shipped before setting Out for Delivery.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: stageAuditErr } = await supabaseAdmin.from("audit_log").insert({
      owner_id: context.userId,
      action: "order.stage",
      entity: "orders",
      entity_id: data.id,
      actor: context.userId,
      details: { stage: data.stage },
    });
    if (stageAuditErr && !isSchemaDriftError(stageAuditErr)) {
      console.warn("audit_log order.stage insert failed:", stageAuditErr.message);
    }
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

export const markOrderUpiPaid = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    utr: z.string().trim().max(60).optional().default(""),
    // The merchant must state that the money is visible in their own bank/UPI app. A UTR alone is not proof.
    bankConfirmed: z.literal(true),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: order, error } = await context.supabase
      .from("orders")
      .select("id, owner_id, order_number, customer_id, customer_name, customer_email, customer_phone, total, status, payment_method, payment_status")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .single();
    if (error || !order) throw new Error("Order not found.");
    if (order.payment_method === "cod") throw new Error("Use 'Mark COD collected' for Cash on Delivery orders.");
    if (order.status === "cancelled") throw new Error("Cannot mark a cancelled order as paid.");
    if (order.payment_status === "paid") return { ok: true, alreadyPaid: true };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const cleanUtr = data.utr.trim();
    const { error: updErr } = await supabaseAdmin
      .from("orders")
      .update({
        payment_status: "paid",
        paid_at: now,
        updated_at: now,
      })
      .eq("id", order.id)
      .eq("owner_id", context.userId);
    if (updErr) {
      if (isSchemaDriftError(updErr)) {
        const { error: baseUpdErr } = await supabaseAdmin
          .from("orders")
          .update({ payment_status: "paid" })
          .eq("id", order.id)
          .eq("owner_id", context.userId);
        if (baseUpdErr) throw new Error("Could not mark UPI payment as received.");
      } else {
        throw new Error("Could not mark UPI payment as received.");
      }
    }

    if (order.customer_id) {
      const { data: cust } = await supabaseAdmin
        .from("customers")
        .select("order_count, total_spent, first_order_at")
        .eq("id", order.customer_id)
        .maybeSingle();
      if (cust) {
        await supabaseAdmin
          .from("customers")
          .update({
            order_count: Number(cust.order_count ?? 0) + 1,
            total_spent: Number(cust.total_spent ?? 0) + Number(order.total ?? 0),
            first_order_at: cust.first_order_at ?? now,
            last_order_at: now,
            updated_at: now,
          })
          .eq("id", order.customer_id);
      }
    }

    await supabaseAdmin.from("audit_log").insert({
      owner_id: context.userId,
      action: "order.upi_verified",
      entity: "orders",
      entity_id: order.id,
      actor: context.userId,
      details: { order_number: order.order_number, utr: cleanUtr || null, bankConfirmed: true },
    }).then(() => undefined, () => undefined);

    return { ok: true, alreadyPaid: false };
  });
