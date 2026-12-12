import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Download, LockKeyhole, Package } from "lucide-react";
import { useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

import {
  Chips,
  demo,
  EmptyState,
  ErrorState,
  PageHeader,
  panel,
  Stat,
  StatusBadge,
  ToggleRow,
} from "@/components/dash";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

const ranges = ["7d", "30d", "1y", "Custom"] as const;
type Range = (typeof ranges)[number];
type Grain = "Daily" | "Weekly" | "Monthly";
type Metric = "All" | "Revenue" | "Orders" | "Visitors" | "Conversion";
type ChartType = "Bar" | "Smooth area";
type ViewState = "Default" | "Loading" | "Empty" | "Error";

type SeriesPoint = {
  label: string;
  Revenue: number;
  PrevRevenue: number;
  Orders: number;
  PrevOrders: number;
  Visitors: number;
  PrevVisitors: number;
  Conversion: number;
  PrevConversion: number;
};

const seriesData: Record<Range, SeriesPoint[]> = {
  "7d": [
    { label: "Sat", Revenue: 21700, PrevRevenue: 19400, Orders: 18, PrevOrders: 16, Visitors: 540, PrevVisitors: 495, Conversion: 3.3, PrevConversion: 3.1 },
    { label: "Sun", Revenue: 24300, PrevRevenue: 21100, Orders: 21, PrevOrders: 18, Visitors: 610, PrevVisitors: 540, Conversion: 3.4, PrevConversion: 3.2 },
    { label: "Mon", Revenue: 22800, PrevRevenue: 20500, Orders: 19, PrevOrders: 17, Visitors: 580, PrevVisitors: 525, Conversion: 3.3, PrevConversion: 3.0 },
    { label: "Tue", Revenue: 21200, PrevRevenue: 19800, Orders: 17, PrevOrders: 16, Visitors: 510, PrevVisitors: 490, Conversion: 3.3, PrevConversion: 3.2 },
    { label: "Wed", Revenue: 25600, PrevRevenue: 22300, Orders: 22, PrevOrders: 19, Visitors: 620, PrevVisitors: 565, Conversion: 3.5, PrevConversion: 3.3 },
    { label: "Thu", Revenue: 27100, PrevRevenue: 23900, Orders: 24, PrevOrders: 20, Visitors: 650, PrevVisitors: 590, Conversion: 3.7, PrevConversion: 3.4 },
    { label: "Fri", Revenue: 28400, PrevRevenue: 24600, Orders: 26, PrevOrders: 22, Visitors: 690, PrevVisitors: 615, Conversion: 3.8, PrevConversion: 3.5 },
  ],
  "30d": [
    { label: "Week 1", Revenue: 98400, PrevRevenue: 88200, Orders: 82, PrevOrders: 74, Visitors: 2890, PrevVisitors: 2610, Conversion: 2.8, PrevConversion: 2.7 },
    { label: "Week 2", Revenue: 112600, PrevRevenue: 101400, Orders: 94, PrevOrders: 86, Visitors: 3210, PrevVisitors: 2980, Conversion: 2.9, PrevConversion: 2.8 },
    { label: "Week 3", Revenue: 134900, PrevRevenue: 119200, Orders: 112, PrevOrders: 99, Visitors: 3560, PrevVisitors: 3240, Conversion: 3.1, PrevConversion: 2.9 },
    { label: "Week 4", Revenue: 171100, PrevRevenue: 146500, Orders: 144, PrevOrders: 124, Visitors: 4210, PrevVisitors: 3790, Conversion: 3.4, PrevConversion: 3.1 },
  ],
  "1y": [
    { label: "Q1", Revenue: 840000, PrevRevenue: 710000, Orders: 710, PrevOrders: 615, Visitors: 24200, PrevVisitors: 21400, Conversion: 2.9, PrevConversion: 2.8 },
    { label: "Q2", Revenue: 1020000, PrevRevenue: 895000, Orders: 865, PrevOrders: 760, Visitors: 28900, PrevVisitors: 25100, Conversion: 3.0, PrevConversion: 2.9 },
    { label: "Q3", Revenue: 1290000, PrevRevenue: 1120000, Orders: 1080, PrevOrders: 945, Visitors: 34400, PrevVisitors: 30200, Conversion: 3.1, PrevConversion: 3.0 },
    { label: "Q4", Revenue: 1580000, PrevRevenue: 1340000, Orders: 1320, PrevOrders: 1140, Visitors: 39800, PrevVisitors: 34900, Conversion: 3.3, PrevConversion: 3.1 },
  ],
  Custom: [
    { label: "1 Dec", Revenue: 18900, PrevRevenue: 17100, Orders: 15, PrevOrders: 14, Visitors: 490, PrevVisitors: 455, Conversion: 3.1, PrevConversion: 3.0 },
    { label: "5 Dec", Revenue: 22400, PrevRevenue: 19800, Orders: 19, PrevOrders: 17, Visitors: 560, PrevVisitors: 515, Conversion: 3.4, PrevConversion: 3.2 },
    { label: "11 Dec", Revenue: 28400, PrevRevenue: 24500, Orders: 24, PrevOrders: 21, Visitors: 680, PrevVisitors: 605, Conversion: 3.5, PrevConversion: 3.3 },
  ],
};

const paymentMix = [
  { name: "UPI", value: 54, amount: 279180, orders: 233, color: "var(--forest)" },
  { name: "COD", value: 24, amount: 124080, orders: 104, color: "var(--chart-2)" },
  { name: "Card", value: 16, amount: 82720, orders: 69, color: "var(--chart-4)" },
  { name: "Wallet", value: 6, amount: 31020, orders: 26, color: "var(--chart-5)" },
];

const hsnSummary = [
  { hsn: "6304", description: "Furnishing & Cotton Dohars", rate: "12%", taxable: 191887, gst: 23027 },
  { hsn: "7418", description: "Brass Tableware & Bowls", rate: "12%", taxable: 69517, gst: 8342 },
  { hsn: "4419", description: "Mango Wood Kitchen Craft", rate: "12%", taxable: 67270, gst: 8072 },
  { hsn: "3406", description: "Soy & Beeswax Candles", rate: "18%", taxable: 33498, gst: 6030 },
];

const funnelSteps = [
  { step: "Visits", count: 14620, drop: "—" },
  { step: "Product views", count: 8940, drop: "-38.8%" },
  { step: "Add to cart", count: 2410, drop: "-73.0%" },
  { step: "Checkout", count: 980, drop: "-59.3%" },
  { step: "Paid", count: 432, drop: "-55.9%" },
];

const bestSellers = [
  { name: "Block-print Dohar", units: 86, revenue: 214914, avgPrice: 2499, share: 42, trend: [9, 12, 16, 14, 18, 21, 23] },
  { name: "Brass Urli Bowl", units: 41, revenue: 77859, avgPrice: 1899, share: 19, trend: [4, 6, 8, 9, 8, 9, 10] },
  { name: "Mango Wood Tray", units: 58, revenue: 75342, avgPrice: 1299, share: 18, trend: [7, 9, 11, 13, 12, 13, 15] },
  { name: "Sandalwood Candle", units: 72, revenue: 39528, avgPrice: 549, share: 12, trend: [8, 10, 14, 15, 16, 17, 19] },
];

const acquisition = [
  { source: "Direct", visits: 4820, share: 33 },
  { source: "WhatsApp", visits: 4090, share: 28 },
  { source: "Instagram", visits: 3210, share: 22 },
  { source: "Google", visits: 1750, share: 12 },
  { source: "Other", visits: 750, share: 5 },
];

const lowStock = [
  { name: "Sandalwood Candle", stock: 4 },
  { name: "Terracotta Planter", stock: 6 },
  { name: "Brass Diya Set", stock: 8 },
];

const gstMonths = {
  "December 2026": { cgst: 27420, sgst: 27420, igst: 38160, shipping: 18420 },
  "November 2026": { cgst: 24800, sgst: 24800, igst: 34900, shipping: 16210 },
  "October 2026": { cgst: 21950, sgst: 21950, igst: 31200, shipping: 14190 },
} as const;

export const Route = createFileRoute("/_dashboard/analytics")({
  head: () =>
    pageHead("Analytics", "Revenue, payment breakdown, shopping funnel, acquisition sources and GST reports."),
  component: Analytics,
});

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function Analytics() {
  const [range, setRange] = useState<Range>("30d");
  const [start, setStart] = useState("2026-12-01");
  const [end, setEnd] = useState("2026-12-11");
  const [grain, setGrain] = useState<Grain>("Weekly");
  const [metric, setMetric] = useState<Metric>("All");
  const [comparePrev, setComparePrev] = useState(true);
  const [chartType, setChartType] = useState<ChartType>("Bar");
  const [viewState, setViewState] = useState<ViewState>("Default");
  const [analyticsPlan, setAnalyticsPlan] = useState<"Free" | "Pro">("Pro");
  const [gstMonth, setGstMonth] = useState<keyof typeof gstMonths>("December 2026");

  const data = seriesData[range];
  const gst = gstMonths[gstMonth];
  const totalRevenue = data.reduce((s, d) => s + d.Revenue, 0);
  const totalOrders = data.reduce((s, d) => s + d.Orders, 0);
  const totalVisitors = data.reduce((s, d) => s + d.Visitors, 0);
  const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
  const avgConversion = (
    data.reduce((s, d) => s + d.Conversion, 0) / Math.max(1, data.length)
  ).toFixed(1);
  const primaryKey = metric === "All" ? "Revenue" : metric;
  const prevKey =
    primaryKey === "Revenue"
      ? "PrevRevenue"
      : primaryKey === "Orders"
        ? "PrevOrders"
        : primaryKey === "Visitors"
          ? "PrevVisitors"
          : "PrevConversion";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-forest hover:underline">
            <ArrowLeft className="size-3.5" /> Back to Overview
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Store performance, conversion funnel, acquisition and GST exports · Demo data
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Analytics demo plan" className="inline-flex rounded-lg bg-secondary p-0.5 text-xs">
            {(["Free", "Pro"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setAnalyticsPlan(p)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium",
                  analyticsPlan === p ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground",
                )}
              >
                {p} plan
              </button>
            ))}
          </div>
          <Chips label="Date range" options={ranges} value={range} onChange={setRange} />
          <Select value={viewState} onValueChange={(v) => setViewState(v as ViewState)}>
            <SelectTrigger aria-label="Preview state" className="w-28 bg-surface text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["Default", "Loading", "Empty", "Error"] as const).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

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
          <SelectTrigger aria-label="Granularity" className="w-36 bg-surface">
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
          <SelectTrigger aria-label="Metric" className="w-40 bg-surface">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["All", "Revenue", "Orders", "Visitors", "Conversion"] as const).map((m) => (
              <SelectItem key={m} value={m}>
                {m === "All" ? "All (Rev & Orders)" : m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div role="group" aria-label="Chart type" className="flex items-center gap-1 rounded-lg bg-secondary p-1">
          {(["Bar", "Smooth area"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={chartType === t}
              onClick={() => setChartType(t)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium",
                chartType === t ? "bg-surface shadow-xs text-foreground" : "text-muted-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="rounded-lg border bg-surface px-3 py-0.5">
          <ToggleRow
            id="compare-prev"
            title="Compare previous"
            description="Overlay prior period dashed line."
            checked={comparePrev}
            onChange={setComparePrev}
          />
        </div>
      </div>

      {analyticsPlan === "Free" ? (
        <section className="rounded-xl border border-forest/20 bg-forest-soft p-8 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-surface text-forest shadow-xs">
            <LockKeyhole className="size-5" />
          </div>
          <h2 className="mt-4 text-lg font-semibold">Advanced Analytics is a Premium Feature</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            Unlock shopping funnel drop-offs, period comparisons, payment breakdowns, customer CLV,
            low-stock alerts, and GST/HSN CSV exports for effortless filing.
          </p>
          <Button asChild className="mt-5 bg-forest text-primary-foreground">
            <Link to="/billing">Upgrade to Pro ₹899/month</Link>
          </Button>
        </section>
      ) : viewState === "Loading" ? (
        <div className="space-y-4">
          <Skeleton className="h-72 w-full rounded-xl" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-56 w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
          </div>
        </div>
      ) : viewState === "Error" ? (
        <ErrorState
          title="Couldn't load analytics"
          description="Something went wrong while fetching your analytics."
          onRetry={() => setViewState("Default")}
        />
      ) : viewState === "Empty" ? (
        <section className={panel}>
          <EmptyState
            icon={BarChart3}
            title="No analytics in this range"
            description="Try expanding your date range or recording your first order."
          >
            <Button variant="outline" onClick={() => setViewState("Default")}>
              Reset view
            </Button>
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Revenue" value={inr(totalRevenue)} note="+14.2% vs previous period" />
            <Stat label="Orders" value={num(totalOrders)} note={`${num(totalVisitors)} store visits`} />
            <Stat label="Avg. order value" value={inr(avgOrderValue)} note="Across UPI, COD & cards" />
            <Stat label="Conversion rate" value={`${avgConversion}%`} note="+0.3% from funnel optimization" />
          </section>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className={`${panel} p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">
                    {metric === "All" ? "Revenue & Orders" : `Revenue & ${metric.toLowerCase()}`}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {range} · {grain} · {chartType}
                    {comparePrev ? " · dashed = previous period" : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="size-2.5 rounded-full bg-forest" />
                    Revenue {inr(totalRevenue)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="size-2.5 rounded-full bg-chart-4" />
                    Orders {num(totalOrders)}
                  </span>
                </div>
              </div>
              <ChartContainer
                config={{
                  [primaryKey]: { label: primaryKey, color: "var(--forest)" },
                  Orders: { label: "Orders", color: "var(--chart-4)" },
                }}
                className="mt-5 aspect-auto h-64 w-full"
              >
                <ComposedChart data={data}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} />
                  <YAxis yAxisId="left" tickLine={false} axisLine={false} width={52} />
                  {metric === "All" ? (
                    <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} width={36} />
                  ) : null}
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        className="bg-surface"
                        formatter={(v) =>
                          primaryKey === "Revenue"
                            ? inr(Number(v))
                            : primaryKey === "Conversion"
                              ? `${v}%`
                              : num(Number(v))
                        }
                      />
                    }
                  />
                  {chartType === "Bar" ? (
                    <Bar
                      yAxisId="left"
                      dataKey={primaryKey}
                      fill="var(--forest)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  ) : (
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey={primaryKey}
                      stroke="var(--forest)"
                      fill="var(--forest-soft)"
                      strokeWidth={2}
                    />
                  )}
                  {metric === "All" ? (
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="Orders"
                      stroke="var(--chart-4)"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  ) : null}
                  {comparePrev ? (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey={prevKey}
                      stroke="var(--muted-foreground)"
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                      dot={false}
                    />
                  ) : null}
                </ComposedChart>
              </ChartContainer>
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Payment breakdown</h2>
              <p className="text-xs text-muted-foreground">Share of paid orders</p>
              <div className="mt-4 h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentMix}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={70}
                      paddingAngle={3}
                    >
                      {paymentMix.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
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
            </section>
          </div>

          <section className={`${panel} p-5`}>
            <h2 className="font-semibold">Revenue &amp; payment breakdown</h2>
            <p className="text-xs text-muted-foreground">
              Gross totals, net collections and channel mix
            </p>
            <div className="mt-4 grid gap-3 grid-cols-2 sm:grid-cols-4">
              <Stat label="Gross sales" value={inr(totalRevenue)} />
              <Stat label="Net collected" value={inr(Math.round(totalRevenue * 0.94))} />
              <Stat label="Prepaid (UPI+Card)" value="70%" />
              <Stat label="COD pending" value={inr(Math.round(totalRevenue * 0.06))} />
              <Stat label="Avg ticket" value={inr(avgOrderValue)} />
              <Stat label="Coupon discounts" value={inr(8420)} />
              <Stat label="Refunds issued" value={inr(2499)} />
              <Stat label="Shipping charged" value={inr(gst.shipping)} />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {paymentMix.map((p) => (
                <div key={p.name} className="rounded-lg border p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted-foreground">{p.value}%</span>
                  </div>
                  <p className="mt-1 text-base font-semibold">{inr(p.amount)}</p>
                  <p className="text-[11px] text-muted-foreground">{num(p.orders)} orders</p>
                </div>
              ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Shopping funnel &amp; conversion</h2>
              <p className="text-xs text-muted-foreground">Step-by-step drop-off</p>
              <ul className="mt-4 space-y-3">
                {funnelSteps.map((f) => {
                  const pct = Math.round((f.count / funnelSteps[0]!.count) * 100);
                  return (
                    <li key={f.step}>
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{f.step}</span>
                        <span>
                          {num(f.count)}{" "}
                          <span className="text-muted-foreground">({f.drop})</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 rounded-full bg-secondary">
                        <div className="h-full rounded-full bg-forest" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">New vs returning customers &amp; CLV</h2>
              <p className="text-xs text-muted-foreground">Where store visitors came from &amp; retention</p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="text-muted-foreground">New buyers</p>
                  <p className="mt-0.5 text-sm font-semibold">62%</p>
                </div>
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="text-muted-foreground">Returning</p>
                  <p className="mt-0.5 text-sm font-semibold">38%</p>
                </div>
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="text-muted-foreground">Avg CLV</p>
                  <p className="mt-0.5 text-sm font-semibold">{inr(4820)}</p>
                </div>
              </div>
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
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Best-selling &amp; product performance</h2>
              <div className="mt-4 space-y-3 md:hidden">
                {bestSellers.map((b) => (
                  <div key={b.name} className="rounded-lg border p-3.5 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{b.name}</p>
                        <div
                          role="img"
                          aria-label={`Sales trend for ${b.name}`}
                          className="mt-1.5 h-6 w-20"
                        >
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={b.trend.map((v, i) => ({ i, v }))}>
                              <Line
                                type="monotone"
                                dataKey="v"
                                stroke="var(--forest)"
                                strokeWidth={2}
                                dot={false}
                                isAnimationActive={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                      <span className="shrink-0 font-semibold">{inr(b.revenue)}</span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span>{num(b.units)} units</span>
                      <span>Avg {inr(b.avgPrice)}</span>
                      <span>{b.share}% share</span>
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
                      <th className="py-2 font-medium">Trend</th>
                      <th className="py-2 text-right font-medium">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {bestSellers.map((b) => (
                      <tr key={b.name}>
                        <td className="py-3 font-medium">{b.name}</td>
                        <td className="py-3 text-muted-foreground">{num(b.units)}</td>
                        <td className="py-3 text-muted-foreground">{inr(b.avgPrice)}</td>
                        <td className="py-3 text-muted-foreground">{b.share}%</td>
                        <td className="py-3">
                          <div
                            role="img"
                            aria-label={`Sales trend for ${b.name}`}
                            className="h-6 w-20"
                          >
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={b.trend.map((v, i) => ({ i, v }))}>
                                <Line
                                  type="monotone"
                                  dataKey="v"
                                  stroke="var(--forest)"
                                  strokeWidth={2}
                                  dot={false}
                                  isAnimationActive={false}
                                />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </td>
                        <td className="py-3 text-right font-medium">{inr(b.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={`${panel} p-5`}>
              <h2 className="font-semibold">Low-stock products</h2>
              <p className="text-xs text-muted-foreground">Under 10 units remaining</p>
              <ul className="mt-4 divide-y">
                {lowStock.map((item) => (
                  <li key={item.name} className="flex items-center justify-between py-3 text-sm">
                    <div className="flex items-center gap-2.5">
                      <Package className="size-4 text-warning" />
                      <div>
                        <p className="font-medium">{item.name}</p>
                        <StatusBadge tone="warn">{item.stock} left</StatusBadge>
                      </div>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/products">Restock</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className={`${panel} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">GST reports &amp; CSV exports</h2>
                <p className="text-xs text-muted-foreground">Monthly tax summary for filing</p>
              </div>
              <Select
                value={gstMonth}
                onValueChange={(v) => setGstMonth(v as keyof typeof gstMonths)}
              >
                <SelectTrigger aria-label="GST month" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.keys(gstMonths).map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Stat label="CGST" value={inr(gst.cgst)} />
              <Stat label="SGST" value={inr(gst.sgst)} />
              <Stat label="IGST" value={inr(gst.igst)} />
              <Stat label="GST collected" value={inr(gst.cgst + gst.sgst + gst.igst)} />
              <Stat label="Shipping charged" value={inr(gst.shipping)} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  downloadCsv("gst-report.csv", [
                    ["Month", "CGST", "SGST", "IGST", "Shipping"],
                    [gstMonth, String(gst.cgst), String(gst.sgst), String(gst.igst), String(gst.shipping)],
                  ]);
                  demo("GST report CSV downloaded");
                }}
              >
                <Download className="size-4" /> Download GST report CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  downloadCsv("analytics-orders.csv", [
                    ["Period", "Revenue", "Orders", "Visitors"],
                    ...data.map((d) => [d.label, String(d.Revenue), String(d.Orders), String(d.Visitors)]),
                  ]);
                  demo("Orders CSV downloaded");
                }}
              >
                <Download className="size-4" /> Download orders CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  downloadCsv("hsn-gst-summary.csv", [
                    ["HSN", "Description", "Rate", "Taxable", "GST"],
                    ...hsnSummary.map((h) => [
                      h.hsn,
                      h.description,
                      h.rate,
                      String(h.taxable),
                      String(h.gst),
                    ]),
                  ]);
                  demo("HSN CSV downloaded");
                }}
              >
                <Download className="size-4" /> Download HSN CSV
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
