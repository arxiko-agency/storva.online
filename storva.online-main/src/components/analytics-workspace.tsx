import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CreditCard,
  Download,
  GitCompare,
  IndianRupee,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  Repeat,
  ShoppingCart,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getAdvancedAnalyticsExtras,
  getAnalytics,
  getGstReport,
  getSalesExport,
} from "@/lib/analytics.functions";
import {
  buildComparisonSeries,
  computeAverageOrderValue,
  customPreviousPeriod,
  downloadCsv,
  groupDailySeries,
  gstInvoicesCsv,
  hsnCsv,
  lastDays,
  pct,
  salesCsv,
  validateRange,
  type ChartGranularity,
  type ComparisonSeriesPoint,
} from "@/lib/report-rules";
import { formatMoney, formatPaymentMethod } from "@/lib/order-rules";

const PRESETS = [7, 30, 365] as const;
const PRESET_LABELS: Record<(typeof PRESETS)[number], string> = {
  7: "1 week",
  30: "1 month",
  365: "1 year",
};

function formatAxisInr(value: number): string {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(value)}`;
}

function DailyChartTooltip({
  active,
  payload,
  compareEnabled,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ComparisonSeriesPoint }>;
  compareEnabled: boolean;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="min-w-[13rem] rounded-lg border border-[#E3E3E3] bg-white p-3 text-xs text-[#1A1A1A] shadow-md">
      <p className="font-semibold text-[#1A1A1A]">{point.label}</p>
      <div className="mt-2 grid gap-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#616161]">
            <span className="size-2 rounded-full bg-[#1A1A1A]" />
            Net Revenue
          </span>
          <span className="font-semibold text-[#1A1A1A]">{formatMoney(point.revenue)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#616161]">
            <span className="size-2 rounded-full bg-[#8A8A8A]" />
            Visitors
          </span>
          <span className="font-semibold text-[#1A1A1A]">{point.visitors.toLocaleString("en-IN")}</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-[#E3E3E3] pt-1">
          <span className="text-[#616161]">Orders</span>
          <span className="font-medium text-[#1A1A1A]">{point.orders.toLocaleString("en-IN")}</span>
        </div>
        {compareEnabled && point.prevLabel && (
          <div className="flex items-center justify-between gap-3 border-t border-[#E3E3E3] pt-1 text-[11px] text-[#616161]">
            <span>Prev ({point.prevLabel})</span>
            <span>
              {formatMoney(point.prevRevenue)} · {point.prevOrders} ord
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function AnalyticsWorkspace() {
  const report = useServerFn(getAnalytics);
  const extrasFn = useServerFn(getAdvancedAnalyticsExtras);
  const gst = useServerFn(getGstReport);
  const sales = useServerFn(getSalesExport);

  const [range, setRange] = useState(() => lastDays(30));
  const [draft, setDraft] = useState(() => lastDays(30));
  const [preset, setPreset] = useState<number | null>(30);
  const [granularity, setGranularity] = useState<ChartGranularity>("daily");
  const [chartMode, setChartMode] = useState<"area" | "bar">("area");
  const [metricView, setMetricView] = useState<"both" | "revenue" | "visitors" | "orders">("both");
  const [comparePrevious, setComparePrevious] = useState(true);
  const [busy, setBusy] = useState("");

  const problem = validateRange(draft.from, draft.to);
  const prevRange = useMemo(() => customPreviousPeriod(range.from, range.to), [range]);

  const q = useQuery({
    queryKey: ["analytics", range, "advanced"],
    queryFn: () => report({ data: { ...range, scope: "advanced" } }),
    retry: 1,
    placeholderData: keepPreviousData,
  });

  const prevQ = useQuery({
    queryKey: ["analytics", prevRange, "advanced-prev"],
    queryFn: () => report({ data: { ...prevRange, scope: "advanced" } }),
    retry: 1,
    enabled: comparePrevious && q.isSuccess,
  });

  const extrasQ = useQuery({
    queryKey: ["analytics-extras", range],
    queryFn: () => extrasFn({ data: range }),
    retry: 1,
    enabled: q.isSuccess,
  });

  function pickPreset(n: number) {
    const r = lastDays(n);
    setPreset(n);
    setDraft(r);
    setRange(r);
    if (n === 365) setGranularity("monthly");
    else if (n === 90) setGranularity("weekly");
    else setGranularity("daily");
  }

  function editDate(key: "from" | "to", value: string) {
    const next = { ...draft, [key]: value };
    setPreset(null);
    setDraft(next);
    if (!validateRange(next.from, next.to)) setRange(next);
  }

  async function exportFile(kind: "sales" | "gst" | "hsn") {
    setBusy(kind);
    try {
      if (kind === "sales") {
        downloadCsv(`orders-${range.from}-to-${range.to}.csv`, salesCsv(await sales({ data: range })));
      } else {
        const r = await gst({ data: range });
        downloadCsv(
          `${kind === "gst" ? "gst-invoices" : "hsn-summary"}-${range.from}-to-${range.to}.csv`,
          kind === "gst" ? gstInvoicesCsv(r) : hsnCsv(r),
        );
      }
      toast.success("Report exported.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy("");
    }
  }

  const d = q.data;
  const extras = extrasQ.data;
  const f = d?.funnel;
  const funnel = f
    ? [
        { step: "Visited storefront", n: f.view },
        { step: "Added to cart", n: f.add_to_cart },
        { step: "Started checkout", n: f.checkout_start },
        { step: "Completed order", n: f.order },
      ]
    : [];

  const groupedSeries = useMemo(() => {
    const curr = groupDailySeries(d?.daily ?? [], granularity);
    const prev = groupDailySeries(prevQ.data?.daily ?? [], granularity);
    return buildComparisonSeries(curr, prev);
  }, [d?.daily, prevQ.data?.daily, granularity]);

  const hasDailyActivity = groupedSeries.some((pt) => pt.revenue > 0 || pt.visitors > 0 || pt.orders > 0);

  const convRate = f ? pct(f.order, f.view) : 0;
  const aov = d ? computeAverageOrderValue(d.totals.total_order_value, d.totals.orders) : null;
  const repeatRate = d && d.totals.customers > 0 ? pct(d.totals.repeat_customers, d.totals.customers) : 0;

  const tiles = d
    ? [
        {
          label: "Net collected revenue",
          value: formatMoney(d.totals.net_collected_revenue),
          icon: IndianRupee,
          sub: `Collected ${formatMoney(d.totals.collected_revenue)} · Refunded ${formatMoney(d.totals.refunded_amount)}`,
        },
        {
          label: "Total orders & AOV",
          value: d.totals.orders.toLocaleString("en-IN"),
          icon: ShoppingCart,
          sub: `${aov !== null ? `AOV ${formatMoney(aov)}` : "No orders"} · ${d.totals.cancelled} cancelled`,
        },
        {
          label: "Visitors & conversion",
          value: d.totals.visitors.toLocaleString("en-IN"),
          icon: Users,
          sub: `${convRate}% conversion rate (${f?.order ?? 0} orders)`,
        },
        {
          label: "Repeat customers",
          value: d.totals.repeat_customers.toLocaleString("en-IN"),
          icon: Repeat,
          sub: `${repeatRate}% repeat of ${d.totals.customers} customers`,
        },
      ]
    : [];

  const breakdown = d
    ? [
        { label: "Total order value", value: formatMoney(d.totals.total_order_value), hint: "Active non-cancelled, non-failed orders" },
        { label: "Collected revenue", value: formatMoney(d.totals.collected_revenue), hint: "Verified online + collected COD" },
        { label: "Pending payments", value: formatMoney(d.totals.pending_payments), hint: `${d.totals.pending_count} active unpaid order(s)` },
        { label: "COD pending", value: formatMoney(d.totals.cod_pending_collections), hint: `${d.totals.cod_pending_count} COD order(s) awaiting cash` },
        { label: "Failed payments", value: formatMoney(d.totals.failed_payments), hint: `${d.totals.failed_count} failed attempt(s) — excluded` },
        { label: "Cancelled orders", value: formatMoney(d.totals.cancelled_orders_value), hint: `${d.totals.cancelled} cancelled order(s) — excluded` },
        { label: "Refunded amounts", value: formatMoney(d.totals.refunded_amount), hint: "Deducted from collected revenue" },
        { label: "Net collected revenue", value: formatMoney(d.totals.net_collected_revenue), hint: "Collected minus refunded" },
      ]
    : [];

  const totalTypedCustomers = (extras?.newCustomersCount ?? 0) + (extras?.returningCustomersCount ?? 0);
  const newPct = pct(extras?.newCustomersCount ?? 0, totalTypedCustomers);
  const retPct = pct(extras?.returningCustomersCount ?? 0, totalTypedCustomers);

  return (
    <div className="space-y-6">
      {/* Header & Date Filter Bar */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">
            Analytics &amp; Reports
          </h1>
          <p className="mt-0.5 text-xs text-[#616161] sm:text-sm">
            Real database metrics, conversion funnel, and GST/HSN/Order exports.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[#E3E3E3] bg-white p-0.5" role="group" aria-label="Date range">
            {PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => pickPreset(n)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  preset === n ? "bg-[#1A1A1A] text-white" : "text-[#616161] hover:text-[#1A1A1A]"
                }`}
              >
                {PRESET_LABELS[n]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPreset(null)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                preset === null ? "bg-[#1A1A1A] text-white" : "text-[#616161] hover:text-[#1A1A1A]"
              }`}
            >
              Custom
            </button>
          </div>

          <label className="grid gap-1 text-[11px] font-medium text-[#616161]">
            From
            <Input
              type="date"
              value={draft.from}
              max={draft.to || undefined}
              onChange={(e) => editDate("from", e.target.value)}
              className="h-9 w-36 border-[#E3E3E3] bg-white text-xs text-[#1A1A1A]"
              aria-invalid={!!problem}
            />
          </label>
          <label className="grid gap-1 text-[11px] font-medium text-[#616161]">
            To
            <Input
              type="date"
              value={draft.to}
              min={draft.from || undefined}
              onChange={(e) => editDate("to", e.target.value)}
              className="h-9 w-36 border-[#E3E3E3] bg-white text-xs text-[#1A1A1A]"
              aria-invalid={!!problem}
            />
          </label>
          {problem && (
            <p role="alert" className="basis-full text-xs font-medium text-[#991B1B] lg:text-right">
              {problem}
            </p>
          )}
        </div>
      </header>

      {q.isPending ? (
        <div className="space-y-5" aria-busy="true" aria-label="Loading analytics">
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="sv-stat space-y-2.5">
                <div className="sv-skel h-3.5 w-28" />
                <div className="sv-skel h-7 w-24" />
                <div className="sv-skel h-3 w-20" />
              </div>
            ))}
          </section>
          <section className="sv-card">
            <div className="sv-skel h-72 w-full rounded-lg" />
          </section>
        </div>
      ) : q.error || !d ? (
        q.error?.message?.includes("PREMIUM_REQUIRED") ? (
          <section role="status" className="sv-card p-8 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] text-[#1A1A1A]">
              <Lock className="size-6" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-[#1A1A1A]">
              Advanced Analytics is a Premium Feature
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[#616161]">
              Upgrade to the <strong className="text-[#1A1A1A]">₹899/month Premium plan</strong> to unlock the full visitor-to-order conversion funnel, multi-period comparisons, payment breakdowns, CLV, low-stock alerts, and GST/HSN/Sales CSV exports.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild className="bg-[#1A1A1A] text-white hover:bg-[#303030]">
                <Link to="/billing">
                  Upgrade to Premium · ₹899/mo <ArrowUpRight />
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/dashboard">Back to Home</Link>
              </Button>
            </div>
          </section>
        ) : (
          <div role="alert" className="sv-empty p-8">
            <span>{q.error?.message ?? "Analytics are unavailable right now."}</span>
            <Button variant="outline" size="sm" onClick={() => void q.refetch()}>
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          </div>
        )
      ) : (
        <div aria-busy={q.isFetching} className={`space-y-6 ${q.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}`}>
          {/* Top KPI Summary */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {tiles.map((t) => (
              <div key={t.label} className="sv-stat">
                <p className="flex items-center gap-2 text-xs font-medium text-[#616161]">
                  <t.icon className="size-4 text-[#8A8A8A]" />
                  {t.label}
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1A1A1A]">{t.value}</p>
                <p className="mt-1 text-xs text-[#616161]">{t.sub}</p>
              </div>
            ))}
          </section>

          {/* Interactive Sales & Traffic Performance Chart */}
          <section className="sv-card">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E3E3E3] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#1A1A1A]">
                  Revenue, visitors &amp; orders ({granularity})
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-[#616161]">
                  <span>
                    Revenue: <strong className="text-[#1A1A1A]">{formatMoney(d.totals.net_collected_revenue)}</strong>
                  </span>
                  <span>
                    Visitors: <strong className="text-[#1A1A1A]">{d.totals.visitors.toLocaleString("en-IN")}</strong>
                  </span>
                  <span>
                    Orders: <strong className="text-[#1A1A1A]">{d.totals.orders.toLocaleString("en-IN")}</strong>
                  </span>
                  <span>
                    Conversion: <strong className="text-[#1A1A1A]">{convRate}%</strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-0.5 text-xs" role="group" aria-label="Metric filter">
                  {(
                    [
                      ["both", "All"],
                      ["revenue", "Revenue"],
                      ["visitors", "Visitors"],
                      ["orders", "Orders"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMetricView(key)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        metricView === key ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-0.5 text-xs" role="group" aria-label="Granularity">
                  {(["daily", "weekly", "monthly"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      className={`rounded-md px-2.5 py-1 font-medium capitalize transition-colors ${
                        granularity === g ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-0.5 text-xs" role="group" aria-label="Chart visualization">
                  <button
                    type="button"
                    onClick={() => setChartMode("area")}
                    aria-label="Smooth area chart"
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      chartMode === "area" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                    }`}
                  >
                    <TrendingUp className="size-3.5" />
                    Area
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode("bar")}
                    aria-label="Bar chart"
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      chartMode === "bar" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                    }`}
                  >
                    <BarChart3 className="size-3.5" />
                    Bars
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setComparePrevious((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    comparePrevious
                      ? "border-[#1A1A1A] bg-[#1A1A1A] text-white"
                      : "border-[#E3E3E3] bg-white text-[#616161] hover:text-[#1A1A1A]"
                  }`}
                >
                  <GitCompare className="size-3.5" />
                  Compare
                </button>
              </div>
            </div>

            <div className="mt-4 h-72 w-full sm:h-80">
              {!hasDailyActivity ? (
                <div className="sv-empty-box flex h-full flex-col items-center justify-center py-6">
                  <div className="sv-empty-icon">
                    <BarChart3 className="size-5" />
                  </div>
                  <p className="text-sm font-medium text-[#1A1A1A]">No sales or visitor activity in this date range</p>
                  <p className="mx-auto mt-1 max-w-md text-xs text-[#616161]">
                    Share your store link or select a wider window to view live revenue, visitor, and order trends.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {PRESETS.map((n) => (
                      <Button key={n} type="button" size="sm" variant={preset === n ? "default" : "outline"} onClick={() => pickPreset(n)}>
                        {PRESET_LABELS[n]}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  {chartMode === "area" ? (
                    <ComposedChart data={groupedSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="storvaRevGradLight" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#1A1A1A" stopOpacity={0.12} />
                          <stop offset="95%" stopColor="#1A1A1A" stopOpacity={0.0} />
                        </linearGradient>
                        <linearGradient id="storvaVisGradLight" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#616161" stopOpacity={0.1} />
                          <stop offset="95%" stopColor="#616161" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E3E3E3" />
                      <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} stroke="#8A8A8A" minTickGap={20} />
                      {(metricView === "both" || metricView === "revenue") && (
                        <YAxis yAxisId="r" fontSize={11} tickLine={false} axisLine={false} stroke="#8A8A8A" tickFormatter={formatAxisInr} width={52} />
                      )}
                      {(metricView === "both" || metricView === "visitors" || metricView === "orders") && (
                        <YAxis
                          yAxisId="v"
                          orientation={metricView === "both" ? "right" : "left"}
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          stroke="#8A8A8A"
                          allowDecimals={false}
                          width={36}
                        />
                      )}
                      <Tooltip content={<DailyChartTooltip compareEnabled={comparePrevious} />} />
                      {(metricView === "both" || metricView === "revenue") && (
                        <Area
                          yAxisId="r"
                          type="monotone"
                          dataKey="revenue"
                          stroke="#1A1A1A"
                          strokeWidth={2}
                          fill="url(#storvaRevGradLight)"
                          activeDot={{ r: 4, fill: "#1A1A1A", stroke: "#FFFFFF", strokeWidth: 2 }}
                        />
                      )}
                      {(metricView === "both" || metricView === "visitors") && (
                        <Area
                          yAxisId="v"
                          type="monotone"
                          dataKey="visitors"
                          stroke="#616161"
                          strokeWidth={1.75}
                          strokeDasharray={metricView === "both" ? "4 3" : undefined}
                          fill="url(#storvaVisGradLight)"
                          activeDot={{ r: 4, fill: "#616161", stroke: "#FFFFFF", strokeWidth: 2 }}
                        />
                      )}
                      {metricView === "orders" && (
                        <Area
                          yAxisId="v"
                          type="monotone"
                          dataKey="orders"
                          stroke="#1A1A1A"
                          strokeWidth={2}
                          fill="url(#storvaVisGradLight)"
                          activeDot={{ r: 4, fill: "#1A1A1A", stroke: "#FFFFFF", strokeWidth: 2 }}
                        />
                      )}
                      {comparePrevious && prevQ.data && (
                        <Line
                          yAxisId={metricView === "visitors" || metricView === "orders" ? "v" : "r"}
                          type="monotone"
                          dataKey={metricView === "visitors" ? "prevVisitors" : metricView === "orders" ? "prevOrders" : "prevRevenue"}
                          stroke="#9E9E9E"
                          strokeWidth={1.5}
                          strokeDasharray="5 4"
                          dot={false}
                        />
                      )}
                    </ComposedChart>
                  ) : (
                    <BarChart data={groupedSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E3E3E3" />
                      <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} stroke="#8A8A8A" minTickGap={20} />
                      {(metricView === "both" || metricView === "revenue") && (
                        <YAxis yAxisId="r" fontSize={11} tickLine={false} axisLine={false} stroke="#8A8A8A" tickFormatter={formatAxisInr} width={52} />
                      )}
                      {(metricView === "both" || metricView === "visitors" || metricView === "orders") && (
                        <YAxis
                          yAxisId="v"
                          orientation={metricView === "both" ? "right" : "left"}
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          stroke="#8A8A8A"
                          allowDecimals={false}
                          width={36}
                        />
                      )}
                      <Tooltip content={<DailyChartTooltip compareEnabled={comparePrevious} />} />
                      {(metricView === "both" || metricView === "revenue") && (
                        <Bar yAxisId="r" dataKey="revenue" fill="#1A1A1A" radius={[4, 4, 0, 0]} maxBarSize={24} />
                      )}
                      {(metricView === "both" || metricView === "visitors") && (
                        <Bar yAxisId="v" dataKey="visitors" fill="#8A8A8A" radius={[4, 4, 0, 0]} maxBarSize={20} />
                      )}
                      {(metricView === "both" || metricView === "orders") && (
                        <Bar yAxisId="v" dataKey="orders" fill="#C9CCCF" radius={[4, 4, 0, 0]} maxBarSize={18} />
                      )}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              )}
            </div>
          </section>

          {/* Revenue & Payment Breakdown */}
          <section className="sv-card space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#1A1A1A]">Revenue &amp; payment breakdown</h2>
              <p className="text-xs text-[#616161]">
                Only verified paid online orders and collected COD orders count toward collected revenue.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {breakdown.map((b) => (
                <div key={b.label} className="rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3">
                  <p className="text-xs font-medium text-[#616161]">{b.label}</p>
                  <p className="mt-1 text-base font-semibold tracking-tight text-[#1A1A1A]">{b.value}</p>
                  <p className="mt-0.5 text-[11px] text-[#616161]">{b.hint}</p>
                </div>
              ))}
            </div>

            {extras && (
              <div className="border-t border-[#E3E3E3] pt-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#616161]">
                  <CreditCard className="size-3.5" />
                  By payment method
                </h3>
                {extras.paymentBreakdown.length === 0 ? (
                  <p className="rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] px-3.5 py-3 text-xs text-[#616161]">
                    No payment transactions recorded in this date range yet.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {extras.paymentBreakdown.map((pm) => (
                      <div key={pm.method} className="rounded-lg border border-[#E3E3E3] bg-white p-3 text-xs">
                        <p className="font-semibold text-[#1A1A1A]">{formatPaymentMethod(pm.method)}</p>
                        <p className="mt-1 text-base font-semibold text-[#1A1A1A]">{formatMoney(pm.collectedRevenue)}</p>
                        <p className="mt-0.5 text-[11px] text-[#616161]">
                          {pm.orders} order{pm.orders === 1 ? "" : "s"} · Pending {formatMoney(pm.pendingAmount)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Funnel, Sources, Products, Low Stock, CLV & GST Reports */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Shopping Funnel */}
            <section className="sv-card">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#1A1A1A]">Shopping funnel &amp; conversion</h2>
                <span className="rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-0.5 text-xs font-medium text-[#1A1A1A]">
                  {convRate}% overall
                </span>
              </div>
              {funnel.every((s) => s.n === 0) ? (
                <div className="sv-empty-box mt-4 py-8">
                  <p className="text-sm font-medium text-[#1A1A1A]">No funnel activity yet</p>
                  <p className="mt-1 text-xs text-[#616161]">
                    Storefront visits, cart additions, checkout starts, and orders appear here automatically.
                  </p>
                </div>
              ) : (
                <ol className="mt-4 grid gap-3.5">
                  {funnel.map((s, i) => (
                    <li key={s.step}>
                      <div className="flex justify-between text-xs text-[#1A1A1A]">
                        <span className="font-medium">{s.step}</span>
                        <span className="font-semibold">
                          {s.n.toLocaleString("en-IN")}
                          {i > 0 && (
                            <span className="ml-2 text-[11px] font-normal text-[#616161]">
                              {pct(s.n, funnel[i - 1]?.n ?? 0)}% of step {i}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 rounded-full bg-[#F1F2F4]">
                        <div
                          className="h-2 rounded-full bg-[#1A1A1A] transition-all"
                          style={{ width: `${funnel[0]?.n ? Math.max(2, (s.n / funnel[0].n) * 100) : 0}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {/* Customer Acquisition Sources */}
            <section className="sv-card">
              <h2 className="text-base font-semibold text-[#1A1A1A]">Customer acquisition sources</h2>
              {!d.sources.length ? (
                <div className="sv-empty-box mt-4 py-8">
                  <p className="text-sm font-medium text-[#1A1A1A]">No visits recorded in this date range yet</p>
                  <p className="mt-1 text-xs text-[#616161]">
                    Referral sources such as Instagram, WhatsApp, Google, and direct links appear here.
                  </p>
                </div>
              ) : (
                <div className="mt-3 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.sources} layout="vertical" margin={{ left: 8, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E3E3E3" />
                      <XAxis type="number" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} stroke="#8A8A8A" />
                      <YAxis type="category" dataKey="source" width={104} fontSize={12} tickLine={false} axisLine={false} stroke="#1A1A1A" />
                      <Tooltip
                        cursor={{ fill: "#F6F6F7" }}
                        contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E3E3", borderRadius: "8px", color: "#1A1A1A" }}
                      />
                      <Bar dataKey="visitors" fill="#1A1A1A" radius={[0, 4, 4, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Best-Selling Products */}
            <section className="sv-card">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#1A1A1A]">Best-selling products</h2>
                <Link to="/products" className="sv-more">
                  Manage catalog <ArrowUpRight />
                </Link>
              </div>
              {!(extras?.productPerformance.length || d.top_products.length) ? (
                <div className="sv-empty-box mt-4 py-8">
                  <p className="text-sm font-medium text-[#1A1A1A]">No product sales in this period</p>
                  <p className="mt-1 text-xs text-[#616161]">
                    Units sold, net revenue share, and average price rank here automatically.
                  </p>
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E3E3E3] text-[11px] font-medium text-[#616161]">
                        <th className="py-2 pr-2">Product</th>
                        <th className="py-2 pr-2 text-right">Units</th>
                        <th className="py-2 pr-2 text-right">Avg price</th>
                        <th className="py-2 pr-2 text-right">Share</th>
                        <th className="py-2 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E3E3]">
                      {(extras?.productPerformance.length
                        ? extras.productPerformance
                        : d.top_products.map((p) => ({ ...p, revenueSharePct: 0, avgPrice: p.units ? p.revenue / p.units : 0 }))
                      ).map((p, idx) => (
                        <tr key={p.title}>
                          <td className="py-2.5 pr-2">
                            <span className="flex items-center gap-2 font-medium text-[#1A1A1A]">
                              <span className="grid size-5 shrink-0 place-items-center rounded bg-[#F1F2F4] text-[10px] font-semibold text-[#616161]">
                                {idx + 1}
                              </span>
                              <span className="max-w-[12rem] truncate">{p.title}</span>
                            </span>
                          </td>
                          <td className="py-2.5 pr-2 text-right text-[#616161]">{p.units}</td>
                          <td className="py-2.5 pr-2 text-right text-[#616161]">
                            {p.avgPrice > 0 ? formatMoney(p.avgPrice) : "—"}
                          </td>
                          <td className="py-2.5 pr-2 text-right text-[#616161]">
                            {p.revenueSharePct > 0 ? `${p.revenueSharePct}%` : "—"}
                          </td>
                          <td className="py-2.5 text-right font-semibold text-[#1A1A1A]">{formatMoney(p.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Low-Stock Products */}
            <section className="sv-card">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#1A1A1A]">Low-stock products</h2>
                <Link to="/products" className="sv-more">
                  Restock <ArrowUpRight />
                </Link>
              </div>
              {extrasQ.isPending ? (
                <div className="mt-4 space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="sv-skel h-10 w-full" />
                  ))}
                </div>
              ) : !extras?.lowStockProducts.length ? (
                <div className="sv-empty-box mt-4 py-8">
                  <div className="sv-empty-icon">
                    <Package className="size-4" />
                  </div>
                  <p className="text-sm font-medium text-[#1A1A1A]">Healthy inventory levels</p>
                  <p className="mt-1 text-xs text-[#616161]">No products currently have 5 or fewer units in stock.</p>
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-[#E3E3E3] text-xs">
                  {extras.lowStockProducts.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#1A1A1A]">{item.title}</p>
                        <p className="text-[11px] text-[#616161]">
                          {item.category || "Uncategorized"} · {formatMoney(item.price)}
                        </p>
                      </div>
                      <span className={item.stock === 0 ? "sv-pill sv-pill-danger" : "sv-pill sv-pill-warn"}>
                        <AlertTriangle className="size-3" />
                        {item.stock === 0 ? "Out of stock" : `${item.stock} left`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* New vs Returning Customers & CLV */}
            <section className="sv-card">
              <h2 className="text-base font-semibold text-[#1A1A1A]">
                New vs returning customers &amp; CLV
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3">
                  <p className="text-xs text-[#616161]">New customers</p>
                  <p className="mt-1 text-xl font-semibold text-[#1A1A1A]">
                    {(extras?.newCustomersCount ?? Math.max(0, d.totals.customers - d.totals.repeat_customers)).toLocaleString("en-IN")}
                  </p>
                  <p className="text-[11px] text-[#616161]">{totalTypedCustomers ? `${newPct}% of active` : "First-time buyers"}</p>
                </div>
                <div className="rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3">
                  <p className="text-xs text-[#616161]">Returning customers</p>
                  <p className="mt-1 text-xl font-semibold text-[#1A1A1A]">
                    {(extras?.returningCustomersCount ?? d.totals.repeat_customers).toLocaleString("en-IN")}
                  </p>
                  <p className="text-[11px] text-[#616161]">{totalTypedCustomers ? `${retPct}% of active` : `${repeatRate}% repeat`}</p>
                </div>
              </div>

              {totalTypedCustomers > 0 && (
                <div className="mt-3">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#F1F2F4]">
                    <div className="bg-[#8A8A8A]" style={{ width: `${newPct}%` }} />
                    <div className="bg-[#1A1A1A]" style={{ width: `${retPct}%` }} />
                  </div>
                </div>
              )}

              <div className="mt-4 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3">
                <p className="text-xs font-medium text-[#616161]">Customer Lifetime Value (CLV)</p>
                {extras?.clv ? (
                  <div className="mt-1 flex items-baseline justify-between gap-3">
                    <p className="text-2xl font-semibold text-[#1A1A1A]">{formatMoney(extras.clv.averageClv)}</p>
                    <p className="text-xs text-[#616161]">
                      Across {extras.clv.payingCustomers.toLocaleString("en-IN")} paying customers
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-[#616161]">
                    Available once at least 2 paying customer records have completed orders.
                  </p>
                )}
              </div>
            </section>

            {/* GST Reports & CSV Exports */}
            <section className="sv-card flex flex-col justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#1A1A1A]">GST reports &amp; CSV exports</h2>
                <p className="mt-1 text-xs text-[#616161]">
                  Download verified tax registers, HSN summaries, and complete order ledgers for your selected period.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3 text-xs">
                  <div>
                    <p className="text-[#616161]">GST collected</p>
                    <p className="mt-0.5 text-lg font-semibold text-[#1A1A1A]">{formatMoney(d.totals.tax)}</p>
                  </div>
                  <div>
                    <p className="text-[#616161]">Shipping charged</p>
                    <p className="mt-0.5 text-lg font-semibold text-[#1A1A1A]">{formatMoney(d.totals.shipping)}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <p className="text-[11px] text-[#616161]">
                  Orders CSV: full order ledger · GST CSV: invoice tax split (CGST/SGST/IGST) · HSN CSV: HSN-wise filing summary.
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void exportFile("sales")}>
                    {busy === "sales" ? <Loader2 className="animate-spin" /> : <Download />}
                    Orders CSV
                  </Button>
                  <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void exportFile("gst")}>
                    {busy === "gst" ? <Loader2 className="animate-spin" /> : <Download />}
                    GST CSV
                  </Button>
                  <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void exportFile("hsn")}>
                    {busy === "hsn" ? <Loader2 className="animate-spin" /> : <Download />}
                    HSN CSV
                  </Button>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
