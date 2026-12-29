import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { getMerchantEntitlements } from "./entitlements.server";
import { friendlyDbError } from "./order-rules";
import {
  computeCustomerLifetimeValue,
  normalizeAnalytics,
  summarizeOrdersRevenue,
} from "./report-rules";

const range = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    scope: z.enum(["overview", "advanced"]).optional(),
  })
  .refine((r) => r.from <= r.to, "The start date must be before the end date.");

export type AnalyticsReport = {
  daily: { day: string; visitors: number; orders: number; revenue: number; order_value: number }[];
  totals: {
    visitors: number;
    orders: number;
    cancelled: number;
    failed_count: number;
    pending_count: number;
    cod_pending_count: number;
    total_order_value: number;
    collected_revenue: number;
    pending_payments: number;
    cod_pending_collections: number;
    upi_pending_payments: number;
    failed_payments: number;
    cancelled_orders_value: number;
    refunded_amount: number;
    net_collected_revenue: number;
    revenue: number;
    tax: number;
    shipping: number;
    delivered_revenue: number;
    customers: number;
    repeat_customers: number;
  };
  funnel: { view: number; add_to_cart: number; checkout_start: number; order: number };
  sources: { source: string; visitors: number }[];
  status: Record<string, number>;
  top_products: { title: string; units: number; revenue: number }[];
};

export type GstReport = {
  invoices: {
    invoice_number: string;
    invoiced_at: string;
    order_number: number;
    customer: string;
    place_of_supply: string | null;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    shipping: number;
    cod_fee: number;
    total: number;
    status: string;
  }[];
  hsn: { hsn: string; rate: number; quantity: number; taxable: number; tax: number }[];
};

export type PaymentBreakdownRow = {
  method: string;
  orders: number;
  totalOrderValue: number;
  collectedRevenue: number;
  pendingAmount: number;
};

export type LowStockProductRow = {
  id: string;
  title: string;
  category: string;
  stock: number;
  price: number;
};

export type ProductPerformanceRow = {
  title: string;
  units: number;
  revenue: number;
  revenueSharePct: number;
  avgPrice: number;
};

export type AdvancedAnalyticsExtras = {
  paymentBreakdown: PaymentBreakdownRow[];
  lowStockProducts: LowStockProductRow[];
  productPerformance: ProductPerformanceRow[];
  newCustomersCount: number;
  returningCustomersCount: number;
  clv: { averageClv: number; payingCustomers: number; totalSpent: number } | null;
};

function reportError(error: { message: string; code?: string }) {
  console.error("analytics_report failed:", error.code ?? "", error.message);
  if (error.code === "PGRST203" || /best candidate function/i.test(error.message)) {
    return "Analytics is installed twice in the database (an older copy conflicts). Follow the notes at the top of database/hotfix-reapply-0004-analytics.sql.";
  }
  if (error.code === "PGRST202" || /schema cache|function public\.analytics_report/i.test(error.message)) {
    return "Analytics is not set up in the database yet. Run database/hotfix-reapply-0004-analytics.sql in the SQL editor, then reload.";
  }
  return friendlyDbError(error.message);
}

function isRpcSchemaIssue(error: { message: string; code?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    error.code === "PGRST203" ||
    error.code === "42883" ||
    /schema cache|function public\.analytics_report|best candidate function/i.test(error.message)
  );
}

function enumerateDays(from: string, to: string): string[] {
  const days: string[] = [];
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let ms = start; ms <= end && days.length <= 370; ms += 86400_000) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}

function istDayOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/**
 * Fallback real-row aggregator used only if public.analytics_report RPC is missing or duplicated in DB.
 * Uses only real database records for the authenticated merchant; never fabricates numbers.
 */
async function fallbackAnalyticsFromTables(
  supabase: SupabaseClient<Database>,
  userId: string,
  from: string,
  to: string,
): Promise<AnalyticsReport> {
  const fromIso = new Date(`${from}T00:00:00+05:30`).toISOString();
  const toIso = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400_000).toISOString();

  const [ordersFull, eventsRes, customersRes] = await Promise.all([
    supabase
      .from("orders")
      .select("id, status, payment_method, payment_status, total, refunded_amount, tax_total, shipping_fee, created_at")
      .eq("owner_id", userId)
      .gte("created_at", fromIso)
      .lt("created_at", toIso)
      .limit(5000),
    supabase
      .from("store_events")
      .select("day, visitor, event, source")
      .eq("owner_id", userId)
      .gte("day", from)
      .lte("day", to)
      .limit(10000)
      .then((r: unknown) => r, () => ({ data: [] })),
    supabase
      .from("customers")
      .select("order_count, last_order_at, erased_at")
      .eq("owner_id", userId)
      .is("erased_at", null)
      .limit(5000)
      .then((r: unknown) => r, () => ({ data: [] })),
  ]);

  let orderRows = ordersFull?.data;
  if (ordersFull?.error) {
    const coreOrders = await supabase
      .from("orders")
      .select("id, status, payment_method, payment_status, total, created_at")
      .eq("owner_id", userId)
      .gte("created_at", fromIso)
      .lt("created_at", toIso)
      .limit(5000);
    orderRows = (coreOrders?.data ?? []).map((r) => ({
      ...r,
      refunded_amount: 0,
      tax_total: 0,
      shipping_fee: 0,
    }));
  }
  const eventRows = (eventsRes as { data?: unknown[] } | null)?.data;
  const customerRows = (customersRes as { data?: { last_order_at: string | null; order_count: number }[] } | null)?.data;

  const orders = (orderRows ?? []) as Array<{
    id: string;
    status: string;
    payment_method: string;
    payment_status: string;
    total: number | string;
    refunded_amount: number | string | null;
    tax_total: number | string | null;
    shipping_fee: number | string | null;
    created_at: string;
  }>;
  const events = (eventRows ?? []) as Array<{
    day: string;
    visitor: string;
    event: string;
    source: string;
  }>;

  const dayList = enumerateDays(from, to);
  const visitorsByDay = new Map<string, Set<string>>();
  const allVisitors = new Set<string>();
  const funnelView = new Set<string>();
  const funnelCart = new Set<string>();
  const funnelCheckout = new Set<string>();
  const sourceVisitors = new Map<string, Set<string>>();

  for (const ev of events) {
    const d = String(ev.day).slice(0, 10);
    allVisitors.add(ev.visitor);
    if (!visitorsByDay.has(d)) visitorsByDay.set(d, new Set());
    visitorsByDay.get(d)!.add(ev.visitor);
    if (ev.event === "view") funnelView.add(ev.visitor);
    if (ev.event === "add_to_cart") funnelCart.add(ev.visitor);
    if (ev.event === "checkout_start") funnelCheckout.add(ev.visitor);
    const src = ev.source || "direct";
    if (!sourceVisitors.has(src)) sourceVisitors.set(src, new Set());
    sourceVisitors.get(src)!.add(ev.visitor);
  }

  const ordersByDay = new Map<string, typeof orders>();
  const statusMap: Record<string, number> = {};
  let nonFailedOrders = 0;
  let cancelledCnt = 0;
  let failedCnt = 0;
  let pendingCnt = 0;
  let codPendingCnt = 0;
  let upiPendingSum = 0;
  let taxSum = 0;
  let shippingSum = 0;
  let deliveredRev = 0;

  for (const o of orders) {
    const d = istDayOf(o.created_at);
    if (!ordersByDay.has(d)) ordersByDay.set(d, []);
    ordersByDay.get(d)!.push(o);

    if (o.payment_status !== "failed") {
      nonFailedOrders += 1;
      statusMap[o.status] = (statusMap[o.status] ?? 0) + 1;
    } else {
      failedCnt += 1;
    }
    if (o.status === "cancelled" && o.payment_status !== "failed") cancelledCnt += 1;
    if (o.payment_status === "pending" && o.status !== "cancelled") {
      pendingCnt += 1;
      if (o.payment_method === "cod") codPendingCnt += 1;
      if (o.payment_method === "upi") upiPendingSum += Number(o.total) || 0;
    }
    if (o.status !== "cancelled" && o.payment_status !== "failed") {
      taxSum += Number(o.tax_total) || 0;
      shippingSum += Number(o.shipping_fee) || 0;
    }
    if (o.status === "delivered" && (o.payment_status === "paid" || o.payment_status === "refunded")) {
      const tot = Number(o.total) || 0;
      const ref = Math.min(tot, Math.max(Number(o.refunded_amount ?? 0) || 0, o.payment_status === "refunded" ? tot : 0));
      deliveredRev += Math.max(0, tot - ref);
    }
  }

  const summary = summarizeOrdersRevenue(orders);
  const daily = dayList.map((d) => {
    const dayOrders = ordersByDay.get(d) ?? [];
    const dayRev = summarizeOrdersRevenue(dayOrders);
    return {
      day: d,
      visitors: visitorsByDay.get(d)?.size ?? 0,
      orders: dayOrders.filter((o) => o.payment_status !== "failed").length,
      revenue: dayRev.netCollectedRevenue,
      order_value: dayRev.totalOrderValue,
    };
  });

  const activeCustomers = (customerRows ?? []).filter((c: { last_order_at: string | null }) => {
    if (!c.last_order_at) return false;
    const d = istDayOf(c.last_order_at);
    return d >= from && d <= to;
  });

  const validOrderIds = orders
    .filter((o) => o.status !== "cancelled" && o.payment_status !== "failed" && !(o.payment_method === "upi" && o.payment_status === "pending"))
    .map((o) => o.id);

  const topProductsMap = new Map<string, { title: string; units: number; revenue: number }>();
  if (validOrderIds.length > 0) {
    const { data: items } = await supabase
      .from("order_items")
      .select("title, quantity, line_total")
      .in("order_id", validOrderIds.slice(0, 500));
    for (const item of items ?? []) {
      const prev = topProductsMap.get(item.title) ?? { title: item.title, units: 0, revenue: 0 };
      prev.units += Number(item.quantity) || 0;
      prev.revenue += Number(item.line_total) || 0;
      topProductsMap.set(item.title, prev);
    }
  }

  return normalizeAnalytics({
    daily,
    totals: {
      visitors: allVisitors.size,
      orders: nonFailedOrders,
      cancelled: cancelledCnt,
      failed_count: failedCnt,
      pending_count: pendingCnt,
      cod_pending_count: codPendingCnt,
      total_order_value: summary.totalOrderValue,
      collected_revenue: summary.collectedRevenue,
      pending_payments: summary.pendingPayments,
      cod_pending_collections: summary.codPendingCollections,
      upi_pending_payments: Math.round(upiPendingSum * 100) / 100,
      failed_payments: summary.failedPayments,
      cancelled_orders_value: summary.cancelledOrdersValue,
      refunded_amount: summary.refundedAmount,
      net_collected_revenue: summary.netCollectedRevenue,
      revenue: summary.netCollectedRevenue,
      tax: Math.round(taxSum * 100) / 100,
      shipping: Math.round(shippingSum * 100) / 100,
      delivered_revenue: Math.round(deliveredRev * 100) / 100,
      customers: activeCustomers.length,
      repeat_customers: activeCustomers.filter((c: { order_count: number }) => c.order_count >= 2).length,
    },
    funnel: {
      view: funnelView.size,
      add_to_cart: funnelCart.size,
      checkout_start: funnelCheckout.size,
      order: nonFailedOrders,
    },
    sources: Array.from(sourceVisitors.entries())
      .map(([source, set]) => ({ source, visitors: set.size }))
      .sort((a, b) => b.visitors - a.visitors),
    status: statusMap,
    top_products: Array.from(topProductsMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10),
  });
}

export const getAnalytics = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }) => {
    if (data.scope === "advanced") {
      const ent = await getMerchantEntitlements(context.userId);
      if (!ent.advancedAnalyticsAllowed) {
        throw new Error("PREMIUM_REQUIRED: Advanced analytics & conversion funnel require the Premium plan (₹899/mo).");
      }
    }
    const { data: report, error } = await context.supabase.rpc("analytics_report", { _from: data.from, _to: data.to });
    if (error) {
      if (isRpcSchemaIssue(error)) {
        return await fallbackAnalyticsFromTables(context.supabase, context.userId, data.from, data.to);
      }
      throw new Error(reportError(error));
    }
    return normalizeAnalytics(report);
  });

/** Real-time cookie-less active visitors in the last 15 minutes from store_events. */
export const getLiveVisitors = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { data: rows, error } = await context.supabase
      .from("store_events")
      .select("visitor")
      .eq("owner_id", context.userId)
      .gte("created_at", since)
      .limit(2000);

    if (error) {
      return { count: 0, checkedAt: new Date().toISOString() };
    }
    const distinct = new Set((rows ?? []).map((r) => r.visitor).filter(Boolean));
    return { count: distinct.size, checkedAt: new Date().toISOString() };
  });

/** Detailed payment method breakdown, low-stock alerts, product performance, and customer CLV from real DB rows. */
export const getAdvancedAnalyticsExtras = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }): Promise<AdvancedAnalyticsExtras> => {
    const ent = await getMerchantEntitlements(context.userId);
    if (!ent.advancedAnalyticsAllowed) {
      throw new Error("PREMIUM_REQUIRED: Advanced analytics & product insights require the Premium plan (₹899/mo).");
    }

    const fromIso = new Date(`${data.from}T00:00:00+05:30`).toISOString();
    const toIso = new Date(new Date(`${data.to}T00:00:00+05:30`).getTime() + 86400_000).toISOString();

    const [{ data: orders }, { data: products }, { data: customers }] = await Promise.all([
      context.supabase
        .from("orders")
        .select("id, status, payment_method, payment_status, total, refunded_amount")
        .eq("owner_id", context.userId)
        .gte("created_at", fromIso)
        .lt("created_at", toIso)
        .limit(5000),
      context.supabase
        .from("products")
        .select("id, title, category, stock, price")
        .eq("owner_id", context.userId)
        .order("stock", { ascending: true })
        .limit(500),
      context.supabase
        .from("customers")
        .select("id, order_count, total_spent, last_order_at, erased_at")
        .eq("owner_id", context.userId)
        .is("erased_at", null)
        .limit(5000),
    ]);

    const methodMap = new Map<string, PaymentBreakdownRow>();
    const validOrderIds: string[] = [];

    for (const o of orders ?? []) {
      const method = (o.payment_method || "cod").toLowerCase();
      const row = methodMap.get(method) ?? {
        method,
        orders: 0,
        totalOrderValue: 0,
        collectedRevenue: 0,
        pendingAmount: 0,
      };

      const total = Math.max(0, Number(o.total) || 0);
      const ref = Math.min(
        total,
        Math.max(Number(o.refunded_amount ?? 0) || 0, o.payment_status === "refunded" ? total : 0),
      );

      if (o.payment_status !== "failed") {
        row.orders += 1;
      }
      if (o.status !== "cancelled" && o.payment_status !== "failed") {
        row.totalOrderValue += total;
      }
      if (o.payment_status === "paid" || o.payment_status === "refunded") {
        row.collectedRevenue += Math.max(0, total - ref);
      }
      if (o.payment_status === "pending" && o.status !== "cancelled") {
        row.pendingAmount += total;
      }
      methodMap.set(method, row);

      if (
        o.status !== "cancelled" &&
        o.payment_status !== "failed" &&
        !(o.payment_method === "upi" && o.payment_status === "pending")
      ) {
        validOrderIds.push(o.id);
      }
    }

    const perfMap = new Map<string, { title: string; units: number; revenue: number }>();
    if (validOrderIds.length > 0) {
      const { data: items } = await context.supabase
        .from("order_items")
        .select("title, quantity, line_total")
        .in("order_id", validOrderIds.slice(0, 500));
      for (const item of items ?? []) {
        const prev = perfMap.get(item.title) ?? { title: item.title, units: 0, revenue: 0 };
        prev.units += Number(item.quantity) || 0;
        prev.revenue += Number(item.line_total) || 0;
        perfMap.set(item.title, prev);
      }
    }

    const perfList = Array.from(perfMap.values()).sort((a, b) => b.revenue - a.revenue);
    const totalProdRev = perfList.reduce((sum, p) => sum + p.revenue, 0);
    const productPerformance: ProductPerformanceRow[] = perfList.slice(0, 12).map((p) => ({
      title: p.title,
      units: p.units,
      revenue: Math.round(p.revenue * 100) / 100,
      revenueSharePct: totalProdRev > 0 ? Math.round((p.revenue / totalProdRev) * 1000) / 10 : 0,
      avgPrice: p.units > 0 ? Math.round((p.revenue / p.units) * 100) / 100 : 0,
    }));

    const lowStockProducts: LowStockProductRow[] = (products ?? [])
      .filter((p) => Number(p.stock) <= 5)
      .slice(0, 12)
      .map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category ?? "",
        stock: Number(p.stock) || 0,
        price: Number(p.price) || 0,
      }));

    const scopedCustomers = (customers ?? []).filter((c) => {
      if (!c.last_order_at) return false;
      const d = istDayOf(c.last_order_at);
      return d >= data.from && d <= data.to;
    });
    const returningCustomersCount = scopedCustomers.filter((c) => Number(c.order_count) >= 2).length;
    const newCustomersCount = Math.max(0, scopedCustomers.length - returningCustomersCount);

    return {
      paymentBreakdown: Array.from(methodMap.values()).sort((a, b) => b.totalOrderValue - a.totalOrderValue),
      lowStockProducts,
      productPerformance,
      newCustomersCount,
      returningCustomersCount,
      clv: computeCustomerLifetimeValue(customers ?? []),
    };
  });

export const getGstReport = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }) => {
    const ent = await getMerchantEntitlements(context.userId);
    if (!ent.advancedAnalyticsAllowed) {
      throw new Error("PREMIUM_REQUIRED: Advanced GST & HSN analytics exports require the Premium plan (₹899/mo).");
    }
    const { data: report, error } = await context.supabase.rpc("gst_report", { _from: data.from, _to: data.to });
    if (error) throw new Error(friendlyDbError(error.message));
    return report as unknown as GstReport;
  });

/** Orders (with tax breakdown) for the sales CSV export. */
export const getSalesExport = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }) => {
    const ent = await getMerchantEntitlements(context.userId);
    if (!ent.advancedAnalyticsAllowed) {
      throw new Error("PREMIUM_REQUIRED: Advanced sales CSV exports require the Premium plan (₹899/mo).");
    }
    const from = new Date(`${data.from}T00:00:00+05:30`).toISOString();
    const to = new Date(new Date(`${data.to}T00:00:00+05:30`).getTime() + 86400000).toISOString();
    const { data: rows, error } = await context.supabase
      .from("orders")
      .select(
        "order_number, created_at, status, customer_name, customer_phone, shipping_address, subtotal, shipping_fee, cod_fee, tax_total, cgst, sgst, igst, total, payment_method, payment_status, refunded_amount, invoice_number, source",
      )
      .eq("owner_id", context.userId)
      .gte("created_at", from)
      .lt("created_at", to)
      .order("created_at")
      .limit(5000);
    if (error) throw new Error("Could not export orders.");
    return rows;
  });
