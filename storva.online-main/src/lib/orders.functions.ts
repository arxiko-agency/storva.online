import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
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
        .select("id, order_number, customer_id, customer_name, customer_email, customer_phone, shipping_address, notes, subtotal, total, quantity, status, payment_method, payment_status, payment_provider, payment_currency, utr_reference, razorpay_order_id, razorpay_payment_id, paid_at, payment_error, refunded_amount, payment_reconciled_at, source, alert_sent_at, alert_error, created_at, updated_at, shipping_fee, cod_fee, tax_total, cgst, sgst, igst, gst_applied, prices_include_gst, invoice_number, invoiced_at, courier, tracking_number, tracking_url, confirmed_at, shipped_at, delivered_at, cancelled_at, order_items(id, title, quantity, unit_price, line_total, gst_rate, tax_amount), order_refunds(id, razorpay_refund_id, amount, status, reason, source, error, created_at)")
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
            (a, b) => Date.parse(String(b.created_at ?? "")) - Date.parse(String(a.created_at ?? "")),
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
        payment_provider: null,
        payment_currency: null,
        utr_reference: null,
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
        upi_reference: o.utr_reference ?? upiRefByOrder.get(String(o.id)) ?? null,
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
  shipping_address: unknown;
  notes: string | null;
  subtotal: number;
  total: number;
  quantity: number;
  status: string;
  payment_method: string;
  payment_status: string;
  payment_provider: string | null;
  payment_currency: string | null;
  utr_reference: string | null;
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
      const { error: auditErr } = await context.supabase.from("audit_log").insert({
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
    if (data.status === "cancelled" && before && before.payment_method === "upi" && before.payment_status === "paid" && before.razorpay_payment_id) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { razorpayKeys } = await import("./razorpay.server");
      // Refund what is not already refunded or in flight; record_order_refund re-checks this atomically.
      const { data: pendingRows } = await supabaseAdmin.from("order_refunds").select("amount").eq("order_id", before.id).eq("status", "pending");
      const pendingSum = (pendingRows ?? []).reduce((a, r) => a + Number(r.amount), 0);
      const remaining = Math.round((Number(before.total) - Number(before.refunded_amount ?? 0) - pendingSum) * 100) / 100;
      if (remaining > 0 && razorpayKeys()) {
        try {
          const { issueGatewayRefund } = await import("./refund-flow.server");
          const out = await issueGatewayRefund({
            orderId: before.id,
            amount: remaining,
            paymentId: before.razorpay_payment_id,
            reason: "Order cancelled by merchant",
            idempotencyKey: `cancel_${before.id}`,
            source: "auto",
          });
          autoRefundNote = out.duplicate
            ? "A refund for this cancellation was already started. Check the order's refund history."
            : out.status === "processed" ? "Full UPI refund processed." : "UPI refund initiated with Razorpay.";
        } catch (refErr) {
          const msg = refErr instanceof Error ? refErr.message : "Could not initiate Razorpay refund.";
          autoRefundNote = `Order cancelled, but automatic refund failed (${msg}). Retry refund in the order panel.`;
        }
      } else if (remaining <= 0 && pendingSum > 0) {
        autoRefundNote = "Order cancelled. A refund is already pending for this order.";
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
    // Friendly pre-check only. The authoritative limit is enforced atomically inside record_order_refund
    // (pending + processed refunds count), so a stale read here can no longer cause an over-refund.
    const { data: pendingRows } = await context.supabase.from("order_refunds").select("amount").eq("order_id", order.id).eq("status", "pending");
    const pendingSum = (pendingRows ?? []).reduce((a, r) => a + Number(r.amount), 0);
    const remaining = Math.round((Number(order.total) - Number(order.refunded_amount ?? 0) - pendingSum) * 100) / 100;
    if (remaining <= 0) {
      throw new Error(pendingSum > 0 ? "A refund is still pending for this order. Wait for it to complete." : "This order is already fully refunded.");
    }
    const amount = data.amount !== undefined ? Math.round(data.amount * 100) / 100 : remaining;
    if (amount <= 0 || amount > remaining) {
      throw new Error(`Refund amount must be between ₹0.01 and ${remaining.toFixed(2)}.`);
    }

    const idempotencyKey = data.idempotencyKey ?? crypto.randomUUID();
    const reason = data.reason || "Merchant refund";

    if (order.payment_method === "cod") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: recorded, error: recErr } = await supabaseAdmin.rpc("record_order_refund", {
        _order_id: order.id,
        _amount: amount,
        _status: "processed",
        _reason: reason,
        _idempotency_key: idempotencyKey,
        _source: "dashboard",
      });
      if (recErr) {
        if (recErr.code === "P0001" && recErr.message) throw new Error(friendlyDbError(recErr.message));
        throw new Error("Could not record COD refund.");
      }
      const rec = recorded as { created?: boolean; refund_status?: string } & Record<string, unknown>;
      return { ok: true, status: "processed", ...(rec.created === false ? { duplicate: true } : {}), ...rec };
    }

    if (!order.razorpay_payment_id) throw new Error("Missing gateway payment reference for this order.");

    // Reserve -> gateway refund -> finalize (see refund-flow.server.ts). Reservation happens before any gateway call.
    const { issueGatewayRefund } = await import("./refund-flow.server");
    const out = await issueGatewayRefund({
      orderId: order.id,
      amount,
      paymentId: order.razorpay_payment_id,
      reason,
      idempotencyKey,
      source: "dashboard",
    });
    if (out.duplicate) return { ok: true, status: out.status, duplicate: true };
    return { ok: true, status: out.status, ...(out.ledger ?? {}) };
  });

export const reconcileOrderPayment = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { reconcileSingleOrderWithProvider } = await import("./payment-reconcile.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let res = await (context.supabase as any)
      .from("orders")
      .select("id, owner_id, order_number, total, status, payment_method, payment_status, payment_provider, payment_currency, razorpay_order_id, razorpay_payment_id, created_at")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .single();
    if (res.error && isSchemaDriftError(res.error)) {
      res = await context.supabase
        .from("orders")
        .select("id, owner_id, order_number, total, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, created_at")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .single();
    }
    if (res.error || !res.data) throw new Error("Order not found.");
    return reconcileSingleOrderWithProvider(res.data);
  });

export const reconcilePendingPayments = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { reconcileSingleOrderWithProvider } = await import("./payment-reconcile.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let res = await (context.supabase as any)
      .from("orders")
      .select("id, owner_id, order_number, total, status, payment_method, payment_status, payment_provider, payment_currency, razorpay_order_id, razorpay_payment_id, created_at")
      .eq("owner_id", context.userId)
      .in("payment_method", ["upi", "international", "paypal"])
      .in("payment_status", ["pending", "paid"])
      .not("razorpay_order_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(25);
    if (res.error && isSchemaDriftError(res.error)) {
      res = await context.supabase
        .from("orders")
        .select("id, owner_id, order_number, total, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, created_at")
        .eq("owner_id", context.userId)
        .in("payment_method", ["upi", "international", "paypal"])
        .in("payment_status", ["pending", "paid"])
        .not("razorpay_order_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(25);
    }
    if (res.error) throw new Error("Could not load orders to reconcile.");
    let checked = 0;
    let updated = 0;
    for (const o of (res.data ?? []) as Array<Parameters<typeof reconcileSingleOrderWithProvider>[0]>) {
      checked++;
      const out = await reconcileSingleOrderWithProvider(o).catch(() => ({ changed: false }));
      if (out.changed) updated++;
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
    const { error: stageAuditErr } = await context.supabase.from("audit_log").insert({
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
    const cleanUtr = data.utr.trim().toUpperCase();
    if (cleanUtr) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: dupUtr } = await (supabaseAdmin as any)
        .from("orders")
        .select("id, order_number")
        .eq("owner_id", context.userId)
        .ilike("utr_reference", cleanUtr)
        .neq("id", order.id)
        .neq("status", "cancelled")
        .limit(1);
      if (Array.isArray(dupUtr) && dupUtr.length > 0) {
        throw new Error(
          `This UTR / transaction reference is already linked to Order #${dupUtr[0]?.order_number ?? ""}.`,
        );
      }
    }

    const patch: Record<string, unknown> = {
      payment_status: "paid",
      paid_at: now,
      updated_at: now,
    };
    if (cleanUtr) patch["utr_reference"] = cleanUtr;

    const { error: updErr } = await supabaseAdmin
      .from("orders")
      .update(patch as never)
      .eq("id", order.id)
      .eq("owner_id", context.userId);
    if (updErr) {
      if (updErr.code === "23505" || updErr.message?.includes("orders_owner_utr_unique")) {
        throw new Error("This UTR / transaction reference has already been used for another order.");
      }
      if (isSchemaDriftError(updErr)) {
        const { error: baseUpdErr } = await supabaseAdmin
          .from("orders")
          .update({ payment_status: "paid" })
          .eq("id", order.id)
          .eq("owner_id", context.userId);
        if (baseUpdErr) throw new Error("Could not mark payment as received.");
      } else {
        throw new Error("Could not mark payment as received.");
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
      details: { order_number: order.order_number, utr: cleanUtr || null },
    }).then(() => undefined, () => undefined);

    return { ok: true, alreadyPaid: false };
  });
