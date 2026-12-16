import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { getMerchantEntitlements } from "./entitlements.server";
import { friendlyDbError } from "./order-rules";
import {
  buildOverviewSeries,
  toIstDateKey,
  type OverviewPeriod,
  type OverviewSeriesPoint,
} from "./overview";
import {
  computeCustomerLifetimeValue,
  normalizeAnalytics,
  pct,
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
  supabase: Parameters<Parameters<typeof createServerFn>[0]>[0] extends never ? any : any,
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
    orderRows = (coreOrders?.data ?? []).map((r: Record<string, unknown>) => ({
      ...r,
      refunded_amount: 0,
      tax_total: 0,
      shipping_fee: 0,
    }));
  }
  const eventRows = (eventsRes as { data?: unknown[] } | null)?.data;
  const customerRows = (customersRes as { data?: unknown[] } | null)?.data;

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

export type DashboardOverviewData = {
  period: OverviewPeriod;
  totals: {
    revenue: number;
    collectedRevenue: number;
    pendingPayments: number;
    orders: number;
    cancelledOrders: number;
    refundedAmount: number;
    visitors: number;
    conversionRate: number;
    avgOrderValue: number;
    pendingOrders: number;
    liveVisitors: number | null;
    liveCarts: number | null;
    liveCheckouts: number | null;
  };
  series: OverviewSeriesPoint[];
  store: {
    name: string;
    slug: string | null;
    logoUrl: string | null;
    published: boolean;
    announcement: string;
    productCount: number;
    productLimit: number | null;
    planName: string;
    planId: string;
    subscriptionStatus: string;
    aiCreditsRemaining: number | null;
    aiCreditsMonthly: number | null;
    isUnlimitedAi: boolean;
    aiStudioAllowed: boolean;
    categories: string[];
  };
  recentOrders: {
    id: string;
    orderNumber: string;
    customerName: string;
    itemsSummary: string;
    paymentMethod: string;
    paymentStatus: string;
    status: string;
    total: number;
    createdAt: string;
  }[];
  topProducts: {
    id: string | null;
    title: string;
    units: number;
    revenue: number;
    imageUrl: string | null;
    price: number;
  }[];
  fulfillment: {
    total: number;
    segments: { label: string; count: number; pct: number; color: string; dot: string }[];
  };
  lowStockProducts: { id: string; title: string; stock: number }[];
  customerStats: { total: number; returningCount: number; returningPct: number };
  setupSteps: {
    label: string;
    to: "/onboarding" | "/products/new" | "/payments" | "/design" | "/settings";
    done: boolean;
  }[];
  recentActivity: { id: string; title: string; body: string; createdAt: string; kind: string }[];
};

const overviewInput = z.object({
  period: z.enum(["7d", "30d", "12m"]).default("30d"),
});

/** Real merchant dashboard overview using Supabase orders, products, customers, events, and entitlements. */
export const getDashboardOverview = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => overviewInput.parse(input ?? {}))
  .handler(async ({ context, data }): Promise<DashboardOverviewData> => {
    const { supabase, userId } = context;
    const period = data.period;
    const now = new Date();
    const daysBack = period === "7d" ? 7 : period === "30d" ? 30 : 365;
    const fromIso = new Date(now.getTime() - daysBack * 86_400_000).toISOString();
    const fromDayIst = toIstDateKey(new Date(now.getTime() - daysBack * 86_400_000));
    const liveSinceIso = new Date(now.getTime() - 15 * 60_000).toISOString();

    const [
      profileRes,
      themeRes,
      commerceRes,
      ordersRes,
      recentOrdersRes,
      productsRes,
      eventsRes,
      liveEventsRes,
      customersRes,
      notificationsRes,
      usageRes,
      entitlements,
    ] = await Promise.all([
      supabase.from("profiles").select("store_name, store_slug").eq("id", userId).maybeSingle(),
      supabase.from("store_themes").select("draft, published, published_at").eq("owner_id", userId).maybeSingle(),
      supabase.from("store_commerce_settings").select("*").eq("owner_id", userId).maybeSingle(),
      supabase
        .from("orders")
        .select("id, status, payment_method, payment_status, total, refunded_amount, created_at")
        .eq("owner_id", userId)
        .gte("created_at", fromIso)
        .limit(5000),
      supabase
        .from("orders")
        .select("id, order_number, status, customer_name, payment_method, payment_status, total, created_at, order_items(title, quantity)")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("products")
        .select("id, title, category, stock, price, image_path")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("store_events")
        .select("day, visitor, created_at")
        .eq("owner_id", userId)
        .gte("day", fromDayIst)
        .limit(10000),
      supabase
        .from("store_events")
        .select("visitor, event")
        .eq("owner_id", userId)
        .gte("created_at", liveSinceIso)
        .limit(2000),
      supabase
        .from("customers")
        .select("id, order_count")
        .eq("owner_id", userId)
        .is("erased_at", null)
        .limit(5000),
      supabase
        .from("notifications")
        .select("id, kind, title, body, created_at")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(6),
      supabase.rpc("my_usage"),
      getMerchantEntitlements(userId),
    ]);

    const orderRows = ordersRes.data ?? [];
    const productRows = productsRes.data ?? [];
    const eventRows = eventsRes.data ?? [];
    const customerRows = customersRes.data ?? [];

    const validOrderIds = orderRows
      .filter((o) => o.status !== "cancelled" && o.payment_status !== "failed")
      .map((o) => o.id);

    const topProductAgg = new Map<string, { title: string; units: number; revenue: number }>();
    if (validOrderIds.length > 0) {
      const { data: orderItems } = await supabase
        .from("order_items")
        .select("title, quantity, line_total")
        .in("order_id", validOrderIds.slice(0, 500));
      for (const item of orderItems ?? []) {
        const prev = topProductAgg.get(item.title) ?? { title: item.title, units: 0, revenue: 0 };
        prev.units += Number(item.quantity ?? 0);
        prev.revenue += Number(item.line_total ?? 0);
        topProductAgg.set(item.title, prev);
      }
    }

    const series = buildOverviewSeries(period, orderRows, eventRows, now);
    const activeOrders = orderRows.filter(
      (o) => o.status !== "cancelled" && o.payment_status !== "failed",
    );
    const revSummary = summarizeOrdersRevenue(activeOrders);
    const cancelledOrders = orderRows.filter((o) => o.status === "cancelled").length;
    const pendingOrders = orderRows.filter((o) => o.status === "pending").length;
    const uniqueVisitors = new Set(eventRows.map((e) => e.visitor).filter(Boolean)).size;

    const liveVisitors = liveEventsRes.error
      ? null
      : new Set((liveEventsRes.data ?? []).map((e) => e.visitor).filter(Boolean)).size;
    const liveCarts = liveEventsRes.error
      ? null
      : new Set(
          (liveEventsRes.data ?? [])
            .filter((e) => e.event === "add_to_cart")
            .map((e) => e.visitor)
            .filter(Boolean),
        ).size;
    const liveCheckouts = liveEventsRes.error
      ? null
      : new Set(
          (liveEventsRes.data ?? [])
            .filter((e) => e.event === "checkout_start")
            .map((e) => e.visitor)
            .filter(Boolean),
        ).size;

    const totalRevenue = Math.max(0, revSummary.totalOrderValue - revSummary.refundedAmount);
    const conversionRate = uniqueVisitors > 0 ? Math.round((activeOrders.length / uniqueVisitors) * 1000) / 10 : 0;
    const avgOrderValue = activeOrders.length > 0 ? Math.round(totalRevenue / activeOrders.length) : 0;

    const productByTitle = new Map(productRows.map((p) => [p.title, p]));
    const supabaseUrl = process.env["VITE_SUPABASE_URL"] ?? "";
    const toPublicImage = (path: string | null | undefined) =>
      path && supabaseUrl ? `${supabaseUrl}/storage/v1/object/public/product-images/${path}` : null;

    const topProducts = Array.from(topProductAgg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 4)
      .map((item) => {
        const prod = productByTitle.get(item.title);
        return {
          id: prod?.id ?? null,
          title: item.title,
          units: item.units,
          revenue: item.revenue,
          imageUrl: toPublicImage(prod?.image_path),
          price: Number(prod?.price ?? 0),
        };
      });

    const totalOrdersForMix = orderRows.length;
    const countBy = (statuses: string[]) => orderRows.filter((o) => statuses.includes(o.status)).length;
    const segmentDefs = [
      { label: "New", count: countBy(["pending"]), color: "bg-warning", dot: "bg-warning" },
      { label: "Packed", count: countBy(["confirmed", "packed"]), color: "bg-info", dot: "bg-info" },
      { label: "Shipped", count: countBy(["shipped"]), color: "bg-chart-4", dot: "bg-chart-4" },
      { label: "Delivered", count: countBy(["delivered"]), color: "bg-forest", dot: "bg-forest" },
      { label: "Cancelled", count: countBy(["cancelled"]), color: "bg-danger", dot: "bg-danger" },
    ].map((s) => ({
      ...s,
      pct: Math.round(pct(s.count, totalOrdersForMix)),
    }));

    const lowStockProducts = productRows
      .filter((p) => Number(p.stock ?? 0) <= 5)
      .sort((a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0))
      .slice(0, 5)
      .map((p) => ({ id: p.id, title: p.title, stock: Number(p.stock ?? 0) }));

    const returningCount = customerRows.filter((c) => Number(c.order_count ?? 0) >= 2).length;
    const returningPct = Math.round(pct(returningCount, customerRows.length));

    const themeObj = (themeRes.data?.published ?? themeRes.data?.draft) as Record<string, unknown> | null;
    const announcement =
      typeof themeObj?.["announcement"] === "string" ? themeObj["announcement"] : "";
    const logoUrl =
      typeof themeObj?.["logoUrl"] === "string"
        ? themeObj["logoUrl"]
        : typeof themeObj?.["logo_url"] === "string"
          ? themeObj["logo_url"]
          : null;

    const usageRow = (Array.isArray(usageRes.data) ? usageRes.data[0] : usageRes.data) as {
      plan_id?: string;
    } | null;
    const planIdForLimit = typeof usageRow?.plan_id === "string" ? usageRow.plan_id : entitlements.planId;
    const { data: planRow } = await supabase
      .from("plans")
      .select("product_limit")
      .eq("id", planIdForLimit)
      .maybeSingle();

    const commerce = commerceRes.data as Record<string, unknown> | null;
    const hasPaymentsConfigured = Boolean(
      commerce?.["upi_vpa"] || commerce?.["razorpay_enabled"] || commerce?.["cod_enabled"] !== false,
    );
    const hasGstOrShipping = Boolean(
      commerce?.["gstin"] || commerce?.["business_state"] || commerce?.["shipping_mode"],
    );

    const setupSteps: DashboardOverviewData["setupSteps"] = [
      {
        label: "Add store details",
        to: "/onboarding",
        done: Boolean(profileRes.data?.store_name && profileRes.data?.store_slug),
      },
      {
        label: "Add your first product",
        to: "/products/new",
        done: productRows.length > 0,
      },
      {
        label: "Set up UPI & payments",
        to: "/payments",
        done: hasPaymentsConfigured,
      },
      {
        label: "Customize theme",
        to: "/design",
        done: Boolean(themeRes.data?.published),
      },
      {
        label: "Configure shipping & GST",
        to: "/settings",
        done: hasGstOrShipping,
      },
    ];

    const categories = Array.from(
      new Set(productRows.map((p) => p.category).filter((c): c is string => Boolean(c))),
    ).slice(0, 6);

    const recentOrders = (recentOrdersRes.data ?? []).map((o) => {
      const items = Array.isArray(o.order_items)
        ? (o.order_items as { title?: string; quantity?: number }[])
        : [];
      const itemsSummary = items.length
        ? items.map((it) => `${it.title ?? "Item"} × ${it.quantity ?? 1}`).join(", ")
        : "Order items";
      return {
        id: o.id,
        orderNumber: String(o.order_number ?? o.id.slice(0, 8)),
        customerName: o.customer_name || "Customer",
        itemsSummary,
        paymentMethod: (o.payment_method || "upi").toUpperCase(),
        paymentStatus: o.payment_status || "pending",
        status: o.status || "pending",
        total: Number(o.total ?? 0),
        createdAt: o.created_at,
      };
    });

    const recentActivity = (notificationsRes.data ?? []).map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      createdAt: n.created_at,
      kind: n.kind,
    }));

    return {
      period,
      totals: {
        revenue: totalRevenue,
        collectedRevenue: revSummary.netCollectedRevenue,
        pendingPayments: revSummary.pendingPayments,
        orders: activeOrders.length,
        cancelledOrders,
        refundedAmount: revSummary.refundedAmount,
        visitors: uniqueVisitors,
        conversionRate,
        avgOrderValue,
        pendingOrders,
        liveVisitors,
        liveCarts,
        liveCheckouts,
      },
      series,
      store: {
        name: profileRes.data?.store_name || "My Store",
        slug: profileRes.data?.store_slug || null,
        logoUrl,
        published: Boolean(themeRes.data?.published),
        announcement,
        productCount: productRows.length,
        productLimit: planRow?.product_limit ?? null,
        planName: entitlements.planName,
        planId: entitlements.planId,
        subscriptionStatus: entitlements.subscriptionStatus,
        aiCreditsRemaining: entitlements.aiCreditsRemaining,
        aiCreditsMonthly: entitlements.aiCreditsMonthly,
        isUnlimitedAi: entitlements.isUnlimitedAi,
        aiStudioAllowed: entitlements.aiStudioAllowed,
        categories,
      },
      recentOrders,
      topProducts,
      fulfillment: {
        total: totalOrdersForMix,
        segments: segmentDefs,
      },
      lowStockProducts,
      customerStats: {
        total: customerRows.length,
        returningCount,
        returningPct,
      },
      setupSteps,
      recentActivity,
    };
  });
