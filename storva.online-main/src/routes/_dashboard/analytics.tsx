import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Download, LockKeyhole, Package } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import {
  Chips,
  EmptyState,
  ErrorState,
  PageHeader,
  panel,
  Stat,
  StatusBadge,
} from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const LazyAnalyticsSeriesChart = lazy(() =>
  import("@/components/charts/analytics-charts").then((m) => ({
    default: m.AnalyticsSeriesChart,
  })),
);
const LazyAnalyticsPaymentPie = lazy(() =>
  import("@/components/charts/analytics-charts").then((m) => ({
    default: m.AnalyticsPaymentPie,
  })),
);
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { getAiCreditsSummary } from "@/lib/ai.functions";
import {
  getAdvancedAnalyticsExtras,
  getAnalytics,
  getGstReport,
  getSalesExport,
} from "@/lib/analytics.functions";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { toIstDateKey } from "@/lib/overview";
import { groupDailySeries, pct, type ChartGranularity } from "@/lib/report-rules";
import { cn } from "@/lib/utils";

const ranges = ["7d", "30d", "1y", "Custom"] as const;
type RangeOption = (typeof ranges)[number];
type Metric = "Revenue" | "Orders" | "Visitors";
type Grain = "Daily" | "Weekly" | "Monthly";
type ChartType = "Bar" | "Smooth area";

const PAYMENT_COLORS: Record<string, string> = {
  upi: "var(--forest)",
  cod: "var(--chart-4)",
  razorpay: "var(--chart-3)",
  card: "var(--chart-2)",
};

function offsetIstDate(daysAgo: number): string {
  return toIstDateKey(new Date(Date.now() - daysAgo * 86_400_000));
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const Route = createFileRoute("/_dashboard/analytics")({
  head: () =>
    pageHead(
      "Analytics",
      "Store performance, conversion funnel, payment breakdown, customer lifetime value, and GST reports.",
    ),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const { user } = useAccount();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );

  const [range, setRange] = useState<RangeOption>("30d");
  const [start, setStart] = useState(() => offsetIstDate(29));
  const [end, setEnd] = useState(() => offsetIstDate(0));
  const [grain, setGrain] = useState<Grain>("Daily");
  const [metric, setMetric] = useState<Metric>("Revenue");
  const [chartType, setChartType] = useState<ChartType>("Smooth area");

  const { from, to } = useMemo(() => {
    const today = offsetIstDate(0);
    if (range === "7d") return { from: offsetIstDate(6), to: today };
    if (range === "30d") return { from: offsetIstDate(29), to: today };
    if (range === "1y") return { from: offsetIstDate(364), to: today };
    const safeFrom = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : offsetIstDate(29);
    const safeTo = /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : today;
    return safeFrom <= safeTo ? { from: safeFrom, to: safeTo } : { from: safeTo, to: safeFrom };
  }, [range, start, end]);

  const entQuery = useQuery({
    queryKey: ["ai-credits-summary"],
    queryFn: () => getAiCreditsSummary(),
    enabled: Boolean(user && hasSupabaseEnv),
    retry: false,
  });

  const advancedAllowed = Boolean(entQuery.data?.advancedAnalyticsAllowed);

  const analyticsQuery = useQuery({
    queryKey: ["analytics-report", from, to],
    queryFn: () => getAnalytics({ data: { from, to, scope: "advanced" } }),
    enabled: Boolean(user && hasSupabaseEnv && advancedAllowed),
    retry: false,
  });

  const extrasQuery = useQuery({
    queryKey: ["analytics-extras", from, to],
    queryFn: () => getAdvancedAnalyticsExtras({ data: { from, to } }),
    enabled: Boolean(user && hasSupabaseEnv && advancedAllowed),
    retry: false,
  });

  const gstQuery = useQuery({
    queryKey: ["gst-report", from, to],
    queryFn: () => getGstReport({ data: { from, to } }),
    enabled: Boolean(user && hasSupabaseEnv && advancedAllowed),
    retry: false,
  });

  const report = analyticsQuery.data;
  const extras = extrasQuery.data;
  const gst = gstQuery.data;

  const granularity: ChartGranularity =
    grain === "Weekly" ? "weekly" : grain === "Monthly" ? "monthly" : "daily";

  const chartSeries = useMemo(() => {
    const grouped = groupDailySeries(report?.daily ?? [], granularity);
    return grouped.map((pt) => ({
      label: pt.label,
      Revenue: Math.max(0, pt.order_value || pt.revenue),
      Orders: pt.orders,
      Visitors: pt.visitors,
    }));
  }, [report?.daily, granularity]);

  const totalRevenue = report?.totals.total_order_value ?? 0;
  const netCollected = report?.totals.net_collected_revenue ?? 0;
  const pendingPayments = report?.totals.pending_payments ?? 0;
  const codPending = report?.totals.cod_pending_collections ?? 0;
  const refundedAmount = report?.totals.refunded_amount ?? 0;
  const totalOrders = report?.totals.orders ?? 0;
  const totalVisitors = report?.totals.visitors ?? 0;
  const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
  const avgConversion = pct(totalOrders, totalVisitors);

  const paymentMix = useMemo(() => {
    const rows = extras?.paymentBreakdown ?? [];
    const totalValue = rows.reduce((s, r) => s + r.totalOrderValue, 0);
    return rows.map((r) => ({
      name: r.method.toUpperCase(),
      value: totalValue > 0 ? Math.round((r.totalOrderValue / totalValue) * 100) : 0,
      amount: r.totalOrderValue,
      orders: r.orders,
      color: PAYMENT_COLORS[r.method.toLowerCase()] ?? "var(--muted-foreground)",
    }));
  }, [extras?.paymentBreakdown]);

  const prepaidShare = useMemo(() => {
    const total = paymentMix.reduce((s, p) => s + p.amount, 0);
    if (!total) return 0;
    const prepaid = paymentMix
      .filter((p) => p.name !== "COD")
      .reduce((s, p) => s + p.amount, 0);
    return Math.round((prepaid / total) * 100);
  }, [paymentMix]);

  const funnelSteps = useMemo(() => {
    const f = report?.funnel ?? { view: 0, add_to_cart: 0, checkout_start: 0, order: 0 };
    const top = Math.max(f.view, 1);
    return [
      { step: "Store views", count: f.view, pct: f.view > 0 ? 100 : 0 },
      { step: "Add to cart", count: f.add_to_cart, pct: Math.round((f.add_to_cart / top) * 100) },
      { step: "Checkout started", count: f.checkout_start, pct: Math.round((f.checkout_start / top) * 100) },
      { step: "Orders placed", count: f.order, pct: Math.round((f.order / top) * 100) },
    ];
  }, [report?.funnel]);

  const acquisition = useMemo(() => {
    const sources = report?.sources ?? [];
    const sum = sources.reduce((s, item) => s + item.visitors, 0);
    return sources.map((item) => ({
      source: item.source,
      visits: item.visitors,
      share: sum > 0 ? Math.round((item.visitors / sum) * 100) : 0,
    }));
  }, [report?.sources]);

  const gstTotals = useMemo(() => {
    const invoices = gst?.invoices ?? [];
    return invoices.reduce(
      (acc, inv) => ({
        cgst: acc.cgst + Number(inv.cgst ?? 0),
        sgst: acc.sgst + Number(inv.sgst ?? 0),
        igst: acc.igst + Number(inv.igst ?? 0),
        shipping: acc.shipping + Number(inv.shipping ?? 0),
      }),
      { cgst: 0, sgst: 0, igst: 0, shipping: 0 },
    );
  }, [gst?.invoices]);

  const handleExportOrdersCsv = async () => {
    try {
      const rows = (await getSalesExport({ data: { from, to } })) ?? [];
      downloadCsv(`orders-${from}-to-${to}.csv`, [
        ["Order #", "Date", "Customer", "Status", "Payment", "Payment Status", "Tax", "Total"],
        ...rows.map((r) => [
          String(r.order_number ?? ""),
          String(r.created_at ?? "").slice(0, 10),
          String(r.customer_name ?? ""),
          String(r.status ?? ""),
          String(r.payment_method ?? ""),
          String(r.payment_status ?? ""),
          String(r.tax_total ?? 0),
          String(r.total ?? 0),
        ]),
      ]);
      toast.success("Orders CSV downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export orders CSV");
    }
  };

  const handleExportGstCsv = () => {
    const invoices = gst?.invoices ?? [];
    downloadCsv(`gst-report-${from}-to-${to}.csv`, [
      ["Invoice #", "Date", "Order #", "Customer", "Place of Supply", "Taxable", "CGST", "SGST", "IGST", "Shipping", "Total"],
      ...invoices.map((inv) => [
        inv.invoice_number,
        String(inv.invoiced_at ?? "").slice(0, 10),
        String(inv.order_number),
        inv.customer,
        inv.place_of_supply ?? "",
        String(inv.taxable),
        String(inv.cgst),
        String(inv.sgst),
        String(inv.igst),
        String(inv.shipping),
        String(inv.total),
      ]),
    ]);
    toast.success("GST report CSV downloaded");
  };

  const handleExportHsnCsv = () => {
    const hsn = gst?.hsn ?? [];
    downloadCsv(`hsn-gst-summary-${from}-to-${to}.csv`, [
      ["HSN", "Rate %", "Quantity", "Taxable", "GST"],
      ...hsn.map((h) => [
        h.hsn,
        String(h.rate),
        String(h.quantity),
        String(h.taxable),
        String(h.tax),
      ]),
    ]);
    toast.success("HSN CSV downloaded");
  };

  const isLoading = Boolean(
    user &&
      hasSupabaseEnv &&
      (entQuery.isLoading || (advancedAllowed && analyticsQuery.isLoading)),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Button asChild variant="outline" size="icon" className="shrink-0" aria-label="Back to Overview">
            <Link to="/dashboard">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <PageHeader
            title="Analytics"
            description="Store performance, conversion funnel, payment breakdown, and GST exports."
          />
        </div>
        {user && advancedAllowed ? (
          <Chips label="Date range" options={ranges} value={range} onChange={setRange} />
        ) : null}
      </div>

      {!user ? (
        <section className={panel}>
          <EmptyState
            icon={BarChart3}
            title="Sign in to view analytics"
            description="Your orders, conversion funnel, and GST reports appear here once signed in."
          >
            <Button asChild>
              <Link to="/auth">Sign in</Link>
            </Button>
          </EmptyState>
        </section>
      ) : isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-72 w-full rounded-xl" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-56 w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
          </div>
        </div>
      ) : !advancedAllowed ? (
        <section className="rounded-xl border border-forest/20 bg-forest-soft p-8 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-surface text-forest shadow-xs">
            <LockKeyhole className="size-5" />
          </div>
          <h2 className="mt-4 text-lg font-semibold">Advanced Analytics is a Pro Feature</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            Unlock shopping funnel drop-offs, payment breakdowns, customer CLV, low-stock alerts,
            and GST/HSN CSV exports for filing.
          </p>
          <Button asChild className="mt-5 bg-forest text-primary-foreground">
            <Link to="/billing">View Plans & Upgrade</Link>
          </Button>
        </section>
      ) : analyticsQuery.isError ? (
        <ErrorState
          title="Couldn't load analytics"
          description={
            analyticsQuery.error instanceof Error
              ? analyticsQuery.error.message
              : "Something went wrong while fetching your analytics."
          }
          onRetry={() => void analyticsQuery.refetch()}
        />
      ) : (
        <>
          {range === "Custom" ? (
            <div className={`${panel} flex flex-wrap items-end gap-3 p-4`}>
              <label className="text-xs text-muted-foreground">
                Start
                <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="text-xs text-muted-foreground">
                End
                <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Select value={grain} onValueChange={(v) => setGrain(v as Grain)}>
              <SelectTrigger aria-label="Granularity" className="w-32 bg-surface">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["Daily", "Weekly", "Monthly"] as const).map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={metric} onValueChange={(v) => setMetric(v as Metric)}>
              <SelectTrigger aria-label="Metric" className="w-36 bg-surface">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["Revenue", "Orders", "Visitors"] as const).map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div
              role="group"
              aria-label="Chart type"
              className="flex items-center gap-1 rounded-lg bg-secondary p-1"
            >
              {(["Bar", "Smooth area"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={chartType === t}
                  onClick={() => setChartType(t)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium",
                    chartType === t ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Order value" value={inr(totalRevenue)} note={`${from} to ${to}`} />
            <Stat label="Orders" value={num(totalOrders)} note={`${num(totalVisitors)} store visits`} />
            <Stat label="Avg. order value" value={totalOrders > 0 ? inr(avgOrderValue) : "—"} note="Across payment methods" />
            <Stat label="Conversion rate" value={totalVisitors > 0 ? `${avgConversion}%` : "—"} note="Orders per visitor" />
          </section>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className={`${panel} p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{metric}</h2>
                  <p className="text-xs text-muted-foreground">
                    {range} · {grain} · {chartType}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="size-2.5 rounded-full bg-forest" />
                    Order value {inr(totalRevenue)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    Orders {num(totalOrders)}
                  </span>
                </div>
              </div>
              {chartSeries.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No activity in this range"
                  description="Orders and visits recorded in this date range will plot here."
                />
              ) : (
                <Suspense fallback={<Skeleton aria-label="Loading analytics chart" className="mt-5 h-64 w-full" />}>
                  <LazyAnalyticsSeriesChart data={chartSeries} metric={metric} chartType={chartType} />
                </Suspense>
              )}
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Payment breakdown</h2>
              <p className="text-xs text-muted-foreground">Share of order value</p>
              {paymentMix.length === 0 ? (
                <p className="mt-6 text-xs text-muted-foreground">No payments recorded yet.</p>
              ) : (
                <>
                  <Suspense fallback={<Skeleton aria-label="Loading payment mix" className="mt-4 h-44 w-full" />}>
                    <LazyAnalyticsPaymentPie paymentMix={paymentMix} />
                  </Suspense>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {paymentMix.map((p) => (
                      <li key={p.name} className="flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <span className="size-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                          {p.name}
                        </span>
                        <span className="font-medium">{p.value}%</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>

          <section className={`${panel} p-5`}>
            <h2 className="font-semibold">Revenue &amp; payment summary</h2>
            <p className="text-xs text-muted-foreground">
              Gross totals, net collections, and channel mix
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Gross sales" value={inr(totalRevenue)} />
              <Stat label="Net collected" value={inr(netCollected)} />
              <Stat label="Prepaid share" value={`${prepaidShare}%`} />
              <Stat label="COD pending" value={inr(codPending)} />
              <Stat label="Pending payments" value={inr(pendingPayments)} />
              <Stat label="Refunds issued" value={inr(refundedAmount)} />
              <Stat label="Shipping charged" value={inr(report?.totals.shipping ?? 0)} />
              <Stat label="Tax collected" value={inr(report?.totals.tax ?? 0)} />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Shopping funnel &amp; conversion</h2>
              <p className="text-xs text-muted-foreground">Storefront visitor progression</p>
              <ul className="mt-4 space-y-3">
                {funnelSteps.map((f) => (
                  <li key={f.step}>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{f.step}</span>
                      <span>
                        {num(f.count)}{" "}
                        <span className="text-muted-foreground">({f.pct}%)</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-forest" style={{ width: `${f.pct}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Customers &amp; traffic sources</h2>
              <p className="text-xs text-muted-foreground">Acquisition and customer lifetime value</p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="text-muted-foreground">New buyers</p>
                  <p className="mt-0.5 text-sm font-semibold">{num(extras?.newCustomersCount ?? 0)}</p>
                </div>
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="text-muted-foreground">Returning</p>
                  <p className="mt-0.5 text-sm font-semibold">{num(extras?.returningCustomersCount ?? 0)}</p>
                </div>
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="text-muted-foreground">Avg CLV</p>
                  <p className="mt-0.5 text-sm font-semibold">
                    {extras?.clv ? inr(extras.clv.averageClv) : "—"}
                  </p>
                </div>
              </div>
              {acquisition.length > 0 ? (
                <ul className="mt-4 space-y-3 border-t pt-4">
                  {acquisition.map((a) => (
                    <li key={a.source}>
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{a.source}</span>
                        <span>
                          {num(a.visits)} visits · {a.share}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 rounded-full bg-secondary">
                        <div className="h-full rounded-full bg-forest" style={{ width: `${a.share}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 border-t pt-4 text-xs text-muted-foreground">
                  Traffic sources appear once visitors reach your storefront.
                </p>
              )}
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Best-selling products</h2>
              {(extras?.productPerformance ?? []).length === 0 ? (
                <p className="mt-4 text-xs text-muted-foreground">
                  No product sales recorded in this date range.
                </p>
              ) : (
                <>
                  <div className="mt-4 space-y-3 md:hidden">
                    {extras?.productPerformance.map((b) => (
                      <div key={b.title} className="rounded-lg border p-3.5 text-sm">
                        <div className="flex items-start justify-between gap-3">
                          <p className="truncate font-medium">{b.title}</p>
                          <span className="shrink-0 font-semibold">{inr(b.revenue)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                          <span>{num(b.units)} units</span>
                          <span>Avg {inr(b.avgPrice)}</span>
                          <span>{b.revenueSharePct}% share</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 hidden overflow-x-auto md:block">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 font-medium">Product</th>
                          <th className="py-2 font-medium">Units</th>
                          <th className="py-2 font-medium">Avg price</th>
                          <th className="py-2 font-medium">Share</th>
                          <th className="py-2 text-right font-medium">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {extras?.productPerformance.map((b) => (
                          <tr key={b.title}>
                            <td className="py-3 font-medium">{b.title}</td>
                            <td className="py-3 text-muted-foreground">{num(b.units)}</td>
                            <td className="py-3 text-muted-foreground">{inr(b.avgPrice)}</td>
                            <td className="py-3 text-muted-foreground">{b.revenueSharePct}%</td>
                            <td className="py-3 text-right font-medium">{inr(b.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Low-stock products</h2>
              <p className="text-xs text-muted-foreground">Under 5 units remaining</p>
              {(extras?.lowStockProducts ?? []).length === 0 ? (
                <p className="mt-4 text-xs text-muted-foreground">No low-stock products right now.</p>
              ) : (
                <ul className="mt-4 divide-y">
                  {extras?.lowStockProducts.map((item) => (
                    <li key={item.id} className="flex items-center justify-between py-3 text-sm">
                      <div className="flex items-center gap-2.5">
                        <Package className="size-4 text-warning" />
                        <div>
                          <p className="font-medium">{item.title}</p>
                          <StatusBadge tone="warn">{item.stock} left</StatusBadge>
                        </div>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to="/products">Restock</Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className={`${panel} p-5`}>
            <div>
              <h2 className="font-semibold">GST reports &amp; CSV exports</h2>
              <p className="text-xs text-muted-foreground">
                Tax summary for {from} to {to}
              </p>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="CGST" value={inr(gstTotals.cgst)} />
              <Stat label="SGST" value={inr(gstTotals.sgst)} />
              <Stat label="IGST" value={inr(gstTotals.igst)} />
              <Stat label="Shipping charged" value={inr(gstTotals.shipping)} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={handleExportGstCsv}>
                <Download className="size-4" /> Download GST report CSV
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleExportOrdersCsv()}>
                <Download className="size-4" /> Download orders CSV
              </Button>
              <Button type="button" variant="outline" onClick={handleExportHsnCsv}>
                <Download className="size-4" /> Download HSN CSV
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
