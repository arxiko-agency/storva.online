import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Loader2,
  Download,
  RefreshCw,
  Users,
  ShoppingCart,
  IndianRupee,
  Repeat,
  TrendingUp,
  BarChart3,
  Lock,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAnalytics, getGstReport, getSalesExport } from "@/lib/analytics.functions";
import { downloadCsv, gstInvoicesCsv, hsnCsv, lastDays, pct, salesCsv, validateRange } from "@/lib/report-rules";
import { formatMoney } from "@/lib/order-rules";

const PRESETS = [7, 30, 90, 365] as const;

function formatShortDay(day: unknown): string {
  const s = String(day ?? "");
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return s.slice(5);
  return new Date(ms).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function formatAxisInr(value: number): string {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(value)}`;
}

type TooltipPayloadItem = {
  dataKey?: string;
  value?: number;
  payload?: { day?: string; revenue?: number; visitors?: number; orders?: number; order_value?: number };
};

function DailyChartTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayloadItem[] }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  const label = point?.day ? formatShortDay(point.day) : "";
  return (
    <div className="min-w-[11rem] rounded-xl border border-[#8EB69B]/35 bg-[#051F20]/95 p-3 text-xs text-white shadow-xl backdrop-blur-xl">
      <p className="font-semibold text-white">{label}</p>
      <div className="mt-2 grid gap-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#8EB69B]">
            <span className="size-2 rounded-full bg-[#DAF1DE]" />
            Revenue
          </span>
          <span className="font-semibold text-white">{formatMoney(Number(point?.revenue ?? 0))}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#8EB69B]">
            <span className="size-2 rounded-full bg-[#8EB69B]" />
            Visitors
          </span>
          <span className="font-semibold text-[#DAF1DE]">{Number(point?.visitors ?? 0).toLocaleString("en-IN")}</span>
        </div>
        {typeof point?.orders === "number" && (
          <div className="flex items-center justify-between gap-4 border-t border-[#8EB69B]/20 pt-1">
            <span className="text-[#8EB69B]">Orders</span>
            <span className="font-medium text-white">{point.orders.toLocaleString("en-IN")}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function AnalyticsWorkspace() {
  const report = useServerFn(getAnalytics), gst = useServerFn(getGstReport), sales = useServerFn(getSalesExport);
  const [range, setRange] = useState(lastDays(30)); // the dates the report is loaded for: always a valid range
  const [draft, setDraft] = useState(range); // what the From/To boxes show while the person is typing
  const [preset, setPreset] = useState<number | null>(30);
  const [chartMode, setChartMode] = useState<"area" | "bar">("area");
  const [metricView, setMetricView] = useState<"both" | "revenue" | "visitors" | "orders">("both");
  const [busy, setBusy] = useState("");
  const problem = validateRange(draft.from, draft.to);
  const q = useQuery({ queryKey: ["analytics", range, "advanced"], queryFn: () => report({ data: { ...range, scope: "advanced" } }), retry: 1, placeholderData: keepPreviousData });

  function pickPreset(n: number) { const r = lastDays(n); setPreset(n); setDraft(r); setRange(r); }
  // Only a complete, valid range reaches the server; a half-typed or reversed date shows a hint and keeps the last report.
  function editDate(key: "from" | "to", value: string) {
    const next = { ...draft, [key]: value };
    setPreset(null); setDraft(next);
    if (!validateRange(next.from, next.to)) setRange(next);
  }

  async function exportFile(kind: "sales" | "gst" | "hsn") {
    setBusy(kind);
    try {
      if (kind === "sales") downloadCsv(`orders-${range.from}-to-${range.to}.csv`, salesCsv(await sales({ data: range })));
      else { const r = await gst({ data: range }); downloadCsv(`${kind === "gst" ? "gst-invoices" : "hsn-summary"}-${range.from}-to-${range.to}.csv`, kind === "gst" ? gstInvoicesCsv(r) : hsnCsv(r)); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Export failed."); }
    finally { setBusy(""); }
  }

  const d = q.data;
  const f = d?.funnel;
  const funnel = f ? [{ step: "Visited", n: f.view }, { step: "Added to cart", n: f.add_to_cart }, { step: "Started checkout", n: f.checkout_start }, { step: "Ordered", n: f.order }] : [];
  const hasDailyActivity = Boolean(d?.daily.some(pt => Number(pt.revenue) > 0 || Number(pt.visitors) > 0 || Number(pt.orders) > 0));
  const convRate = f ? pct(f.order, f.view) : 0;
  const repeatRate = d && d.totals.customers > 0 ? pct(d.totals.repeat_customers, d.totals.customers) : 0;
  const tiles = d ? [
    { label: "Net collected revenue", value: formatMoney(d.totals.net_collected_revenue), icon: IndianRupee, sub: `Collected ${formatMoney(d.totals.collected_revenue)} · Refunded ${formatMoney(d.totals.refunded_amount)}` },
    { label: "Orders", value: d.totals.orders.toLocaleString("en-IN"), icon: ShoppingCart, sub: `${d.totals.cancelled} cancelled · ${d.totals.failed_count} failed` },
    { label: "Visitors & conversion", value: d.totals.visitors.toLocaleString("en-IN"), icon: Users, sub: `${convRate}% conversion rate (${f!.order} orders)` },
    { label: "Repeat customers", value: d.totals.repeat_customers.toLocaleString("en-IN"), icon: Repeat, sub: `${repeatRate}% repeat of ${d.totals.customers} customers` },
  ] : [];
  const breakdown = d ? [
    { label: "Total order value", value: formatMoney(d.totals.total_order_value), hint: "Active non-cancelled, non-failed orders" },
    { label: "Collected revenue", value: formatMoney(d.totals.collected_revenue), hint: "Verified online + collected COD" },
    { label: "Pending payments", value: formatMoney(d.totals.pending_payments), hint: `${d.totals.pending_count} active unpaid order(s)` },
    { label: "COD pending collections", value: formatMoney(d.totals.cod_pending_collections), hint: `${d.totals.cod_pending_count} COD order(s) awaiting cash` },
    { label: "Failed payments", value: formatMoney(d.totals.failed_payments), hint: `${d.totals.failed_count} failed attempt(s) — excluded` },
    { label: "Cancelled orders", value: formatMoney(d.totals.cancelled_orders_value), hint: `${d.totals.cancelled} cancelled order(s) — excluded` },
    { label: "Refunded amounts", value: formatMoney(d.totals.refunded_amount), hint: "Deducted from collected revenue" },
    { label: "Net collected revenue", value: formatMoney(d.totals.net_collected_revenue), hint: "Collected minus refunded" },
  ] : [];

  return <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-primary">ANALYTICS</p><h1 className="font-display text-3xl font-semibold">Sales &amp; visitors</h1><p className="mt-1 text-sm text-muted-foreground">Visitors are counted without cookies; nobody can be identified.</p></div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex gap-1" role="group" aria-label="Date range">{PRESETS.map(n => <Button key={n} size="sm" variant={preset === n ? "default" : "outline"} onClick={() => pickPreset(n)}>{n === 365 ? "1 year" : `${n} days`}</Button>)}</div>
        <label className="grid gap-1 text-xs">From<Input type="date" value={draft.from} max={draft.to || undefined} onChange={e => editDate("from", e.target.value)} className="h-8" aria-invalid={!!problem} /></label>
        <label className="grid gap-1 text-xs">To<Input type="date" value={draft.to} min={draft.from || undefined} onChange={e => editDate("to", e.target.value)} className="h-8" aria-invalid={!!problem} /></label>
        {problem && <p role="alert" className="basis-full text-xs text-destructive sm:text-right">{problem}</p>}
      </div>
    </div>

    {q.isPending ? (
      <div className="mt-6 space-y-6" aria-busy="true" aria-label="Loading analytics">
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-card space-y-2.5">
              <div className="sv-skel h-3.5 w-28" />
              <div className="sv-skel h-7 w-24" />
              <div className="sv-skel h-3 w-20" />
            </div>
          ))}
        </section>
        <section className="sv-card">
          <div className="sv-skel h-5 w-48" />
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div key={i} className="sv-skel h-20 rounded-xl" />
            ))}
          </div>
        </section>
        <section className="sv-card">
          <div className="sv-skel h-5 w-56" />
          <div className="sv-skel mt-4 h-72 w-full rounded-xl" />
        </section>
      </div>
    )
      : q.error || !d ? (
        q.error?.message?.includes("PREMIUM_REQUIRED") ? (
          <section role="status" className="sv-card mt-6 border-[#8EB69B]/35 bg-gradient-to-br from-[#163832]/85 to-[#051F20]/95 p-8 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-[#8EB69B]/35 bg-[#235347]/70 text-[#DAF1DE]">
              <Lock className="size-7" />
            </span>
            <h2 className="mt-4 font-display text-2xl font-semibold text-white">Advanced Analytics is a Premium Feature</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[#8EB69B]">
              Upgrade to the <strong className="text-white">₹899/month Premium plan</strong> to unlock the full visitor-to-order conversion funnel, multi-period charts, traffic sources, top products ranking, and GST/HSN/Sales CSV exports.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild>
                <Link to="/billing">Upgrade to Premium · ₹899/mo <ArrowUpRight /></Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/dashboard">Back to Overview</Link>
              </Button>
            </div>
          </section>
        ) : (
          <div role="alert" className="mt-6 rounded-2xl border border-red-400/30 bg-red-950/35 p-10 text-center text-red-200">{q.error?.message ?? "Unavailable"} <Button variant="outline" size="sm" onClick={() => q.refetch()}><RefreshCw />Try again</Button></div>
        )
      )
      : <div aria-busy={q.isFetching} className={q.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{tiles.map(t => <div key={t.label} className="sv-card transition-transform hover:-translate-y-0.5"><p className="flex items-center gap-2 text-xs text-[#8EB69B]"><t.icon className="size-4 text-[#DAF1DE]" />{t.label}</p><p className="mt-1.5 text-2xl font-bold tracking-tight text-white">{t.value}</p><p className="text-xs text-[#8EB69B]">{t.sub}</p></div>)}</section>

        <section className="sv-card mt-6">
          <h2 className="font-display text-lg font-semibold text-white">Revenue &amp; payment breakdown</h2>
          <p className="mt-1 text-xs text-[#8EB69B]">Only verified paid online orders and collected COD orders count toward collected revenue.</p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {breakdown.map(b => (
              <div key={b.label} className="rounded-xl border border-[#8EB69B]/18 bg-[#051F20]/45 p-3.5 transition-colors hover:border-[#8EB69B]/35">
                <p className="text-xs text-[#8EB69B]">{b.label}</p>
                <p className="mt-1 text-lg font-semibold tracking-tight text-white">{b.value}</p>
                <p className="mt-0.5 text-[11px] text-[#8EB69B]/80">{b.hint}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="sv-card mt-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#8EB69B]/18 pb-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#8EB69B]">Performance over time</p>
              <h2 className="mt-0.5 font-display text-xl font-semibold text-white">Revenue, visitors &amp; orders per day</h2>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-white">
                  <span className="size-2.5 rounded-full bg-[#DAF1DE]" />
                  Revenue: <strong>{formatMoney(d.totals.collected_revenue)}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#DAF1DE]">
                  <span className="size-2.5 rounded-full bg-[#8EB69B]" />
                  Visitors: <strong>{d.totals.visitors.toLocaleString("en-IN")}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#DAF1DE]">
                  <span className="size-2.5 rounded-full bg-[#235347] ring-1 ring-[#8EB69B]" />
                  Orders: <strong>{d.totals.orders.toLocaleString("en-IN")}</strong>
                </span>
                <span className="text-[#8EB69B]">
                  Conversion: <strong className="text-white">{convRate}%</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-[#8EB69B]/22 bg-[#051F20]/55 p-0.5 text-xs" role="group" aria-label="Metric filter">
                {([["both", "All"], ["revenue", "Revenue"], ["visitors", "Visitors"], ["orders", "Orders"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMetricView(key)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${metricView === key ? "bg-[#235347] text-white shadow-xs" : "text-[#8EB69B] hover:text-white"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-xl border border-[#8EB69B]/22 bg-[#051F20]/55 p-0.5 text-xs" role="group" aria-label="Chart visualization">
                <button
                  type="button"
                  onClick={() => setChartMode("area")}
                  aria-label="Smooth area chart"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors ${chartMode === "area" ? "bg-[#235347] text-white shadow-xs" : "text-[#8EB69B] hover:text-white"}`}
                >
                  <TrendingUp className="size-3.5" />Area
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("bar")}
                  aria-label="Bar chart"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors ${chartMode === "bar" ? "bg-[#235347] text-white shadow-xs" : "text-[#8EB69B] hover:text-white"}`}
                >
                  <BarChart3 className="size-3.5" />Bars
                </button>
              </div>
            </div>
          </div>

          <div className="relative mt-4 h-64 w-full sm:h-72">
            {!hasDailyActivity ? (
              <div className="sv-empty-box flex h-full flex-col items-center justify-center py-6">
                <div className="sv-empty-icon !mb-3 !size-11">
                  <BarChart3 className="size-5" />
                </div>
                <p className="text-sm font-semibold text-white">No sales or visitor activity in this date range</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#8EB69B]">
                  Share your store link or try a broader window to see live daily revenue, visitor, and order charts here.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {([7, 30, 90] as const).map((n) => (
                    <Button key={n} type="button" size="sm" variant={preset === n ? "default" : "outline"} onClick={() => pickPreset(n)}>
                      Last {n} days
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === "area" ? (
                <AreaChart data={d.daily} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="storvaRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#DAF1DE" stopOpacity={0.34} />
                      <stop offset="95%" stopColor="#DAF1DE" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="storvaVisGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8EB69B" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#8EB69B" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(142, 182, 155, 0.16)" />
                  <XAxis
                    dataKey="day"
                    tickFormatter={formatShortDay}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    stroke="#8EB69B"
                    minTickGap={20}
                  />
                  {(metricView === "both" || metricView === "revenue") && (
                    <YAxis
                      yAxisId="r"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      stroke="#8EB69B"
                      tickFormatter={formatAxisInr}
                      width={52}
                    />
                  )}
                  {(metricView === "both" || metricView === "visitors" || metricView === "orders") && (
                    <YAxis
                      yAxisId="v"
                      orientation={metricView === "both" ? "right" : "left"}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      stroke="#8EB69B"
                      allowDecimals={false}
                      width={36}
                    />
                  )}
                  <Tooltip content={<DailyChartTooltip />} />
                  {(metricView === "both" || metricView === "revenue") && (
                    <Area
                      yAxisId="r"
                      type="monotone"
                      dataKey="revenue"
                      name="revenue"
                      stroke="#DAF1DE"
                      strokeWidth={2.5}
                      fill="url(#storvaRevGrad)"
                      activeDot={{ r: 5, fill: "#DAF1DE", stroke: "#051F20", strokeWidth: 2 }}
                    />
                  )}
                  {(metricView === "both" || metricView === "visitors") && (
                    <Area
                      yAxisId="v"
                      type="monotone"
                      dataKey="visitors"
                      name="visitors"
                      stroke="#8EB69B"
                      strokeWidth={2}
                      strokeDasharray={metricView === "both" ? "4 3" : undefined}
                      fill="url(#storvaVisGrad)"
                      activeDot={{ r: 4, fill: "#8EB69B", stroke: "#051F20", strokeWidth: 2 }}
                    />
                  )}
                  {metricView === "orders" && (
                    <Area
                      yAxisId="v"
                      type="monotone"
                      dataKey="orders"
                      name="orders"
                      stroke="#DAF1DE"
                      strokeWidth={2.5}
                      fill="url(#storvaVisGrad)"
                      activeDot={{ r: 5, fill: "#DAF1DE", stroke: "#051F20", strokeWidth: 2 }}
                    />
                  )}
                </AreaChart>
              ) : (
                <BarChart data={d.daily} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(142, 182, 155, 0.16)" />
                  <XAxis
                    dataKey="day"
                    tickFormatter={formatShortDay}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    stroke="#8EB69B"
                    minTickGap={20}
                  />
                  {(metricView === "both" || metricView === "revenue") && (
                    <YAxis
                      yAxisId="r"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      stroke="#8EB69B"
                      tickFormatter={formatAxisInr}
                      width={52}
                    />
                  )}
                  {(metricView === "both" || metricView === "visitors" || metricView === "orders") && (
                    <YAxis
                      yAxisId="v"
                      orientation={metricView === "both" ? "right" : "left"}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      stroke="#8EB69B"
                      allowDecimals={false}
                      width={36}
                    />
                  )}
                  <Tooltip content={<DailyChartTooltip />} />
                  {(metricView === "both" || metricView === "revenue") && (
                    <Bar yAxisId="r" dataKey="revenue" name="revenue" fill="#DAF1DE" radius={[6, 6, 0, 0]} maxBarSize={26} />
                  )}
                  {(metricView === "both" || metricView === "visitors") && (
                    <Bar yAxisId="v" dataKey="visitors" name="visitors" fill="#8EB69B" radius={[6, 6, 0, 0]} maxBarSize={20} />
                  )}
                  {(metricView === "both" || metricView === "orders") && (
                    <Bar yAxisId="v" dataKey="orders" name="orders" fill="#235347" radius={[6, 6, 0, 0]} maxBarSize={18} />
                  )}
                </BarChart>
              )}
            </ResponsiveContainer>
            )}
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="sv-card"><h2 className="font-display text-lg font-semibold text-white">Shopping funnel</h2>
            <ol className="mt-4 grid gap-3">{funnel.map((s, i) => <li key={s.step}><div className="flex justify-between text-sm text-[#DAF1DE]"><span>{s.step}</span><span className="font-medium text-white">{s.n.toLocaleString("en-IN")}{i > 0 && <span className="ml-2 text-xs text-[#8EB69B]">{pct(s.n, funnel[i - 1]?.n ?? 0)}% of previous</span>}</span></div><div className="mt-1.5 h-2 rounded-full bg-[#051F20]/70"><div className="h-2 rounded-full bg-gradient-to-r from-[#8EB69B] to-[#DAF1DE] transition-all" style={{ width: `${funnel[0]?.n ? Math.max(2, (s.n / funnel[0].n) * 100) : 0}%` }} /></div></li>)}</ol>
          </section>
          <section className="sv-card"><h2 className="font-display text-lg font-semibold text-white">Where visitors came from</h2>
            {!d.sources.length ? (
              <div className="sv-empty-box mt-4 py-7">
                <p className="text-sm font-semibold text-white">No visits recorded in this date range yet</p>
                <p className="mt-1 text-xs text-[#8EB69B]">Referral sources such as Instagram, WhatsApp, and direct links appear here.</p>
              </div>
            ) : (
              <div className="mt-3 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.sources} layout="vertical" margin={{ left: 12, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(142, 182, 155, 0.16)" />
                    <XAxis type="number" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} stroke="#8EB69B" />
                    <YAxis type="category" dataKey="source" width={104} fontSize={12} tickLine={false} axisLine={false} stroke="#DAF1DE" />
                    <Tooltip
                      cursor={{ fill: "rgba(142, 182, 155, 0.12)" }}
                      contentStyle={{ backgroundColor: "#051F20", border: "1px solid rgba(142, 182, 155, 0.3)", borderRadius: "10px", color: "#FFFFFF" }}
                    />
                    <Bar dataKey="visitors" fill="#8EB69B" radius={[0, 6, 6, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
          <section className="sv-card"><h2 className="font-display text-lg font-semibold text-white">Best-selling products</h2>
            {!d.top_products.length ? (
              <div className="sv-empty-box mt-4 py-7">
                <p className="text-sm font-semibold text-white">No product sales in this period</p>
                <p className="mt-1 text-xs text-[#8EB69B]">Units sold and net product revenue rank here automatically.</p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-[#8EB69B]/15 text-sm">
                {d.top_products.map((p, idx) => (
                  <li key={p.title} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-2 text-white">
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#235347] text-[10px] font-bold text-[#DAF1DE]">{idx + 1}</span>
                      <span className="truncate">{p.title}</span>
                    </span>
                    <span className="shrink-0 font-medium text-[#DAF1DE]">{p.units} sold · {formatMoney(p.revenue)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="sv-card"><h2 className="font-display text-lg font-semibold text-white">Customer loyalty &amp; GST reports</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-[#8EB69B]/18 bg-[#051F20]/45 p-3 text-xs">
              <div>
                <p className="text-[#8EB69B]">Repeat customers</p>
                <p className="mt-0.5 text-base font-bold text-white">{d.totals.repeat_customers.toLocaleString("en-IN")} <span className="text-xs font-normal text-[#8EB69B]">({repeatRate}%)</span></p>
              </div>
              <div>
                <p className="text-[#8EB69B]">Unique customers</p>
                <p className="mt-0.5 text-base font-bold text-white">{d.totals.customers.toLocaleString("en-IN")}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-[#8EB69B]">GST collected {formatMoney(d.totals.tax)} · delivery charged {formatMoney(d.totals.shipping)}.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => exportFile("sales")}>{busy === "sales" ? <Loader2 className="animate-spin" /> : <Download />}Orders CSV</Button>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => exportFile("gst")}>{busy === "gst" ? <Loader2 className="animate-spin" /> : <Download />}GST CSV</Button>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => exportFile("hsn")}>{busy === "hsn" ? <Loader2 className="animate-spin" /> : <Download />}HSN CSV</Button>
            </div>
          </section>
        </div>
      </div>}
  </main>;
}
