import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Camera,
  CheckCircle2,
  Circle,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  Package,
  Plus,
  ShoppingBag,
  Users,
  Wallet,
  AlertTriangle,
  MessageCircle,
  Palette,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { z } from "zod";
import { Chips, demo, EmptyState, panel, StatusBadge, type Tone } from "@/components/dash";
import storvaAiRobot from "@/assets/storva-ai-robot.png";
import { DataList, type Column } from "@/components/data-list";
import { useDemoActions } from "@/components/demo-tools";
import { ShareKit } from "@/components/share-kit";
import { DeviceToggle, StorePreview, type Device } from "@/components/store-preview";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { aggregateSales, dateRangeError, type SalesPoint } from "@/lib/overview";
import { cn } from "@/lib/utils";

// Self-contained, deterministic demo data. None of these numbers are live.
const DEFAULT_PLAN = "Free";
const planCopy: Record<string, { text: string; action: string }> = {
  Free: {
    text: "Your next chapter starts here. Unlock more ways to grow with a paid plan.",
    action: "Upgrade Plan (₹249)",
  },
  Trial: {
    text: "Your Growth trial is active. Explore everything before choosing your plan.",
    action: "Upgrade Plan (₹249)",
  },
  Growth: {
    text: "You're on Growth. Give your store more room to flourish with Pro.",
    action: "Upgrade Plan (₹899)",
  },
  Pro: {
    text: "You're on Pro. Everything you need to make your store your own.",
    action: "Manage Pro Plan",
  },
};
const dailyRevenue = [
  11200, 12800, 10400, 13900, 15200, 14100, 16800, 13200, 12100, 14900, 17400, 16100, 18900, 15600,
  14200, 16700, 19800, 18200, 17100, 20400, 22900, 19600, 18400, 21700, 24300, 22800, 21200, 25600,
  27100, 28400,
];
const endDay = new Date("2026-12-11T12:00:00Z");
const sales: SalesPoint[] = Array.from({ length: 365 }, (_, i) => {
  const date = new Date(endDay);
  date.setUTCDate(date.getUTCDate() - (364 - i));
  const revenue = dailyRevenue[i % 30] ?? 12000;
  return {
    date: date.toISOString().slice(0, 10),
    day: new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(date),
    revenue,
    orders: Math.round(revenue / 1240),
    visitors: Math.round(revenue / 47),
    previous: Math.round(revenue * 0.86),
  };
});
type RecentOrder = {
  id: string;
  customer: string;
  item: string;
  payment: string;
  total: number;
  status: string;
  tone: Tone;
};
const recentOrders: RecentOrder[] = [
  {
    id: "#1048",
    customer: "Ananya Iyer",
    item: "Block-print Dohar",
    payment: "UPI",
    total: 3398,
    status: "Paid",
    tone: "good",
  },
  {
    id: "#1047",
    customer: "Rohan Mehta",
    item: "Mango Wood Tray",
    payment: "COD",
    total: 1299,
    status: "Pending",
    tone: "warn",
  },
  {
    id: "#1046",
    customer: "Fatima Sheikh",
    item: "Sandalwood Candle × 2",
    payment: "Card",
    total: 1098,
    status: "Confirmed",
    tone: "info",
  },
  {
    id: "#1045",
    customer: "Karthik Reddy",
    item: "Terracotta Planter",
    payment: "UPI",
    total: 749,
    status: "Delivered",
    tone: "good",
  },
];
const products = [
  { name: "Block-print Dohar", units: 42, revenue: 104958, tone: "bg-forest-soft" },
  { name: "Brass Diya Set", units: 38, revenue: 34162, tone: "bg-secondary" },
  { name: "Mango Wood Tray", units: 31, revenue: 40269, tone: "bg-muted" },
  { name: "Sandalwood Candle", units: 29, revenue: 15921, tone: "bg-accent" },
  { name: "Terracotta Planter", units: 24, revenue: 17976, tone: "bg-warning-soft" },
];
const setupSteps = [
  { label: "Add your first products", to: "/products", done: true },
  { label: "Turn on UPI and COD", to: "/payments", done: true },
  { label: "Connect shipping", to: "/shipping", done: true },
  { label: "Add your GSTIN", to: "/settings", done: false },
  { label: "Customize your storefront", to: "/design", done: false },
] as const;
const activity = [
  {
    icon: ShoppingBag,
    title: "Order #1048 placed",
    note: "Ananya Iyer · 2 items",
    time: "4 min ago",
  },
  {
    icon: AlertTriangle,
    title: "Low stock: Sandalwood Candle",
    note: "4 units remaining",
    time: "1 hr ago",
  },
  {
    icon: CreditCard,
    title: "Payment received",
    note: "₹18,420 settled to your account",
    time: "2 hrs ago",
  },
  {
    icon: MessageCircle,
    title: "WhatsApp update sent",
    note: "Order confirmation delivered",
    time: "3 hrs ago",
  },
  {
    icon: Palette,
    title: "Theme published",
    note: "Your storefront has a fresh look",
    time: "Yesterday",
  },
];
const ranges = ["7 days", "30 days", "1 year", "Custom"] as const;
const metrics = ["Revenue & Orders", "Revenue", "Visitors", "Orders"] as const;
const grains = ["Daily", "Weekly", "Monthly"] as const;
const states = ["Default", "Loading", "Empty", "Error", "Not live", "Unknown live"] as const;
export const Route = createFileRoute("/_dashboard/")({
  validateSearch: z.object({
    range: z.string().default("30 days").catch("30 days"),
    metric: z.string().default("Revenue & Orders").catch("Revenue & Orders"),
    grain: z.string().default("Daily").catch("Daily"),
    compare: z.boolean().default(false).catch(false),
    start: z.string().default("").catch(""),
    end: z.string().default("").catch(""),
    preview: z.string().default("Default").catch("Default"),
    plan: z.string().default(DEFAULT_PLAN).catch(DEFAULT_PLAN),
  }),
  head: () =>
    pageHead(
      "Overview",
      "Your STORVA workspace: sales, store setup, recent orders and a live-store demonstration.",
    ),
  component: Overview,
});
function Overview() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const hydrated = useHydrated();
  const update = (value: Partial<typeof search>) =>
    navigate({ search: (prev) => ({ ...prev, ...value }), replace: true });
  const range = ranges.find((v) => v === search.range) ?? "30 days";
  const metric = metrics.find((v) => v === search.metric) ?? "Revenue & Orders";
  const grain = grains.find((v) => v === search.grain) ?? "Daily";
  const preview = states.find((v) => v === search.preview) ?? "Default";
  const [device, setDevice] = useState<Device>("desktop");
  const [orders, setOrders] = useState(recentOrders);
  const [logo, setLogo] = useState("");
  const [steps, setSteps] = useState<boolean[]>(setupSteps.map((s) => s.done));
  const { openAI } = useDemoActions();
  const error = range === "Custom" ? dateRangeError(search.start, search.end) : "";
  const data =
    range === "Custom"
      ? error
        ? []
        : sales.filter((s) => s.date >= search.start && s.date <= search.end)
      : sales.slice(-(range === "7 days" ? 7 : range === "1 year" ? 365 : 30));
  const chartData = aggregateSales(data, grain);
  const revenue = data.reduce((s, d) => s + d.revenue, 0);
  const orderCount = data.reduce((s, d) => s + d.orders, 0);
  const visitors = data.reduce((s, d) => s + d.visitors, 0);
  const cards = [
    {
      icon: Wallet,
      label: "Revenue",
      value: inr(revenue),
      delta: "+14.2%",
      note: "Refunds: ₹0 · vs previous",
      tone: "good",
    },
    {
      icon: ShoppingBag,
      label: "Orders",
      value: num(orderCount),
      delta: "+8.4%",
      note: "Cancelled: 2 · vs previous",
      tone: "good",
    },
    {
      icon: Users,
      label: "Visitors",
      value: num(visitors),
      delta: "+12.1%",
      note: "vs previous period",
      tone: "good",
    },
    {
      icon: TrendingUp,
      label: "Conversion",
      value: visitors ? `${((orderCount / visitors) * 100).toFixed(1)}%` : "—",
      delta: "−0.2%",
      note: "vs previous period",
      tone: "bad",
    },
    {
      icon: CreditCard,
      label: "Avg. order value",
      value: orderCount ? inr(Math.round(revenue / orderCount)) : "—",
      delta: "+5.3%",
      note: "vs previous period",
      tone: "good",
    },
    {
      icon: Package,
      label: "Pending orders",
      value: "4",
      delta: "Needs attention",
      note: "Ready to confirm",
      tone: "neutral",
    },
    {
      icon: Eye,
      label: "Live visitors now",
      value: preview === "Unknown live" ? "—" : "38",
      delta: "Real-time",
      note: "Demo visitor count",
      tone: "good",
    },
  ];
  const columns: Column<RecentOrder>[] = [
    {
      header: "Order / Customer",
      cell: (o) => (
        <div>
          <p className="font-medium">
            {o.id} · {o.customer}
          </p>
          <p className="mt-1 max-w-48 truncate text-xs text-muted-foreground">{o.item}</p>
        </div>
      ),
    },
    { header: "Payment", cell: (o) => <StatusBadge>{o.payment}</StatusBadge> },
    { header: "Status", cell: (o) => <StatusBadge tone={o.tone}>{o.status}</StatusBadge> },
    {
      header: "Total",
      align: "right",
      cell: (o) => <span className="font-medium">{inr(o.total)}</span>,
    },
    {
      header: "Action",
      stop: true,
      cell: (o) =>
        o.status === "Delivered" ? (
          <span className="text-xs text-muted-foreground">Complete</span>
        ) : (
          <button
            className="whitespace-nowrap rounded border px-2 py-1 text-xs text-forest"
            aria-label={`${
              o.status === "Pending"
                ? "Confirm"
                : o.status === "Shipped"
                  ? "Deliver"
                  : "Mark shipped"
            } ${o.id}`}
            onClick={() =>
              setOrders((rows) =>
                rows.map((r) =>
                  r.id === o.id
                    ? {
                        ...r,
                        status:
                          o.status === "Pending"
                            ? "Confirmed"
                            : o.status === "Shipped"
                              ? "Delivered"
                              : "Shipped",
                        tone: o.status === "Shipped" ? "good" : "info",
                      }
                    : r,
                ),
              )
            }
          >
            {o.status === "Pending"
              ? "Confirm"
              : o.status === "Shipped"
                ? "Deliver"
                : "Mark shipped"}
          </button>
        ),
    },
  ];
  const done = steps.filter(Boolean).length;
  const _dateCheck = hydrated;
  void _dateCheck;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 2xl:flex-row 2xl:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-forest">
            Field &amp; Hearth · Workspace
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Store Overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Chips
            label="Date range"
            options={ranges}
            value={range}
            onChange={(v) => update({ range: v })}
          />
        </div>
      </div>
      {range === "Custom" && (
        <div className={`${panel} flex flex-wrap items-end gap-4 p-4`}>
          <label className="text-xs text-muted-foreground">
            Start date
            <Input
              type="date"
              value={search.start}
              onChange={(e) => update({ start: e.target.value })}
            />
          </label>
          <label className="text-xs text-muted-foreground">
            End date
            <Input
              type="date"
              value={search.end}
              onChange={(e) => update({ end: e.target.value })}
            />
          </label>
          <p role="status" className="text-sm text-danger">
            {error}
          </p>
        </div>
      )}
      <section
        aria-label="Key numbers"
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7"
      >
        {cards.map((c) => (
          <div key={c.label} className={`${panel} min-w-0 p-4`}>
            <div className="flex items-center justify-between gap-2">
              <c.icon className="size-4 text-muted-foreground" />
              {c.label === "Live visitors now" && (
                <span className="size-2 rounded-full bg-forest motion-safe:animate-pulse" />
              )}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{c.label}</p>
            {preview === "Loading" ? (
              <Skeleton className="mt-2 h-7 w-24" />
            ) : (
              <p className="mt-2 truncate text-xl font-semibold tracking-tight">{c.value}</p>
            )}
            <span
              className={cn(
                "mt-3 inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium",
                c.tone === "good"
                  ? "bg-forest-soft text-forest"
                  : c.tone === "bad"
                    ? "bg-danger-soft text-danger"
                    : "bg-secondary text-muted-foreground",
              )}
            >
              {c.tone === "good" && c.label !== "Live visitors now" && (
                <ArrowUpRight className="mr-1 size-3" />
              )}
              {c.tone === "bad" && <ArrowDownRight className="mr-1 size-3" />}
              {c.delta}
            </span>
            <p className="mt-1 text-[10px] text-muted-foreground">{c.note}</p>
          </div>
        ))}
      </section>
      <section className={`${panel} p-4 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Sales</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              A little progress, every day · {range} · Demo data
            </p>
          </div>
          <Link to="/analytics" className="text-xs text-forest">
            Full analytics →
          </Link>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <Chips
            label="Sales metric"
            options={metrics}
            value={metric}
            onChange={(v) => update({ metric: v })}
          />
          <div className="flex flex-wrap items-center gap-4">
            <Chips
              label="Granularity"
              options={grains}
              value={grain}
              onChange={(v) => update({ grain: v })}
            />
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={search.compare} onCheckedChange={(v) => update({ compare: v })} />
              Compare previous
            </label>
          </div>
        </div>
        {preview === "Loading" ? (
          <Skeleton aria-label="Loading sales" className="mt-6 h-64 w-full" />
        ) : preview === "Error" ? (
          <div className="py-16 text-center">
            <AlertTriangle className="mx-auto mb-3 size-6 text-danger" />
            <p className="text-sm">Sales couldn't be loaded. Please try again.</p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => update({ preview: "Default" })}
            >
              Retry
            </Button>
          </div>
        ) : preview === "Empty" || !data.length ? (
          <EmptyState
            icon={BarChart3}
            title="No sales in this range"
            description={error || "Try a different date range or add your first product."}
          >
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => update({ range: "30 days", preview: "Default" })}
              >
                Last 30 days
              </Button>
              <Button
                variant="outline"
                onClick={() => update({ range: "1 year", preview: "Default" })}
              >
                Last year
              </Button>
              <Button asChild>
                <Link to="/products/new">Add product</Link>
              </Button>
            </div>
          </EmptyState>
        ) : (
          <ChartContainer
            config={{
              revenue: { label: "Revenue", color: "var(--forest)" },
              orders: { label: "Orders", color: "var(--chart-4)" },
              visitors: { label: "Visitors", color: "var(--forest)" },
              previous: { label: "Previous period", color: "var(--muted-foreground)" },
            }}
            className="mt-6 h-64 w-full aspect-auto"
          >
            <ComposedChart data={chartData} margin={{ left: 0, right: 0, top: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={32} />
              <YAxis
                yAxisId="main"
                width={45}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) =>
                  metric.includes("Revenue") ? `${Math.round(Number(v) / 1000)}k` : num(Number(v))
                }
              />
              <YAxis
                yAxisId="orders"
                orientation="right"
                hide={metric !== "Revenue & Orders"}
                width={30}
                tickLine={false}
                axisLine={false}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    className="bg-surface"
                    formatter={(v, name) => (
                      <span>
                        {String(name)}:{" "}
                        {name === "Revenue" ||
                        (name === "Previous period" && metric.includes("Revenue"))
                          ? inr(Number(v))
                          : num(Number(v))}
                      </span>
                    )}
                  />
                }
              />
              {metric.includes("Revenue") && (
                <Area
                  yAxisId="main"
                  dataKey="revenue"
                  name="Revenue"
                  type="monotone"
                  stroke="var(--forest)"
                  fill="var(--forest-soft)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              )}
              {metric === "Visitors" && (
                <Area
                  yAxisId="main"
                  dataKey="visitors"
                  name="Visitors"
                  type="monotone"
                  stroke="var(--forest)"
                  fill="var(--forest-soft)"
                  isAnimationActive={false}
                />
              )}
              {metric === "Orders" && (
                <Bar
                  yAxisId="main"
                  dataKey="orders"
                  name="Orders"
                  fill="var(--forest-soft)"
                  stroke="var(--forest)"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              )}
              {metric === "Revenue & Orders" && (
                <Line
                  yAxisId="orders"
                  dataKey="orders"
                  name="Orders"
                  stroke="var(--chart-4)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              {search.compare && (
                <Line
                  yAxisId="main"
                  dataKey={
                    metric.includes("Revenue")
                      ? "previous"
                      : metric === "Visitors"
                        ? (p) => Math.round(p.visitors * 0.86)
                        : (p) => Math.round(p.orders * 0.86)
                  }
                  name="Previous period"
                  type="monotone"
                  stroke="var(--muted-foreground)"
                  strokeDasharray="5 5"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
            </ComposedChart>
          </ChartContainer>
        )}
      </section>
      <section className={`${panel} flex flex-col gap-5 p-5 sm:flex-row sm:items-center`}>
        <div className="relative w-fit">
          <div className="flex size-16 items-center justify-center overflow-hidden rounded-xl bg-forest-soft text-2xl font-medium text-forest">
            {logo ? (
              <img
                src={logo}
                alt="Store logo"
                width={64}
                height={64}
                className="size-full object-cover"
              />
            ) : (
              "F&H"
            )}
          </div>
          <label className="absolute -bottom-1 -right-1 cursor-pointer rounded-full border bg-surface p-1.5">
            <Camera className="size-3.5" />
            <input
              type="file"
              accept="image/*"
              aria-label="Upload store logo"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const reader = new FileReader();
                  reader.onload = () => {
                    setLogo(String(reader.result));
                    demo("Store logo updated (demo)");
                  };
                  reader.readAsDataURL(file);
                }
              }}
            />
          </label>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Field & Hearth</h2>
            <StatusBadge>Home & Living</StatusBadge>
            <StatusBadge tone="good">Live ({Math.round((done / 5) * 100)}%)</StatusBadge>
          </div>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            fieldandhearth.storva.shop · 8 products
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              className="flex items-center gap-1 text-xs text-forest"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText("https://fieldandhearth.storva.shop");
                  demo("Store URL copied");
                } catch {
                  demo("Store URL: fieldandhearth.storva.shop");
                }
              }}
            >
              <Copy className="size-3" />
              Copy URL
            </button>
            <Link to="/shop/$slug" params={{ slug: "fieldandhearth" }} className="flex items-center gap-1 text-xs text-forest">
              <ExternalLink className="size-3" />
              Visit store
            </Link>
            <ShareKit
              shopUrl="https://fieldandhearth.storva.shop"
              storeName="Field & Hearth"
              slug="fieldandhearth"
            />
            <Link to="/settings" className="text-xs text-muted-foreground hover:text-foreground">
              Domain &amp; Details
            </Link>
            <Link to="/design" className="text-xs text-muted-foreground hover:text-foreground">
              Customize Theme
            </Link>
            {done < 5 ? (
              <Link to="/onboarding" className="text-xs font-medium text-forest hover:underline">
                Complete store setup →
              </Link>
            ) : null}
            {logo && (
              <button className="text-xs text-danger" onClick={() => setLogo("")}>
                Remove logo
              </button>
            )}
          </div>
        </div>
        <div className="w-full sm:w-40">
          <p className="mb-2 text-xs text-muted-foreground">Setup 60%</p>
          <div className="h-1.5 rounded-full bg-secondary">
            <div className="h-full w-3/5 rounded-full bg-forest" />
          </div>
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/design">
            <Sparkles className="size-4" />
            Edit Store & AI
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/analytics">Analytics & GST</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/settings">Settings</Link>
        </Button>
        <Link
          to="/products"
          className="ml-auto flex items-center gap-1 rounded-full bg-danger-soft px-3 py-2 text-xs text-danger"
        >
          <AlertTriangle className="size-3" />2 Low-stock alerts
        </Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-6">
          <section className={`${panel} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 p-5">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">Recent orders</h2>
                <Link to="/orders" className="rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-medium text-warning">
                  4 pending confirmation
                </Link>
              </div>
              <Link to="/orders" className="text-xs text-forest">
                View all →
              </Link>
            </div>
            <DataList
              rows={preview === "Empty" ? [] : orders}
              columns={columns}
              rowKey={(o) => o.id}
              loading={preview === "Loading"}
              empty={
                <EmptyState
                  icon={ShoppingBag}
                  title="No recent orders"
                  description="Your first order will show up here."
                />
              }
            />
            <p className="border-t px-5 py-3 text-[10px] text-muted-foreground">
              Inline actions are demo-only and reset when you reload.
            </p>
          </section>
          <section className={`${panel} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Top products &amp; fulfillment</h2>
              <div className="flex items-center gap-3">
                <Link to="/products" className="text-xs text-forest">
                  Catalog (8 / 25) →
                </Link>
                <Button asChild size="sm" className="h-8 bg-forest text-xs text-primary-foreground">
                  <Link to="/products/new">
                    <Plus className="size-3.5" />
                    Add product
                  </Link>
                </Button>
              </div>
            </div>
            <div className="mt-4 space-y-4">
              {products.map((p) => (
                <div key={p.name} className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-lg",
                      p.tone,
                    )}
                  >
                    <Package className="size-4 text-forest" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{num(p.units)} units sold</p>
                  </div>
                  <span className="text-sm font-medium">{inr(p.revenue)}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 border-t pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Order fulfillment mix
                </h3>
                <span className="text-xs text-muted-foreground">200 orders</span>
              </div>
              <div
                aria-label="Order fulfillment mix"
                className="mt-2.5 flex h-2.5 overflow-hidden rounded-full bg-secondary"
              >
                {[
                  { label: "New", count: 12, pct: 6, color: "bg-warning" },
                  { label: "Packed", count: 18, pct: 9, color: "bg-info" },
                  { label: "Shipped", count: 24, pct: 12, color: "bg-chart-4" },
                  { label: "Delivered", count: 140, pct: 70, color: "bg-forest" },
                  { label: "Cancelled", count: 6, pct: 3, color: "bg-danger" },
                ].map((seg) => (
                  <div
                    key={seg.label}
                    className={seg.color}
                    style={{ width: `${seg.pct}%` }}
                    title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
                  />
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                {[
                  { label: "New", count: 12, pct: 6, dot: "bg-warning" },
                  { label: "Packed", count: 18, pct: 9, dot: "bg-info" },
                  { label: "Shipped", count: 24, pct: 12, dot: "bg-chart-4" },
                  { label: "Delivered", count: 140, pct: 70, dot: "bg-forest" },
                  { label: "Cancelled", count: 6, pct: 3, dot: "bg-danger" },
                ].map((seg) => (
                  <div key={seg.label} className="rounded-md bg-secondary/40 px-2.5 py-1.5">
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className={cn("size-2 rounded-full", seg.dot)} />
                      {seg.label}
                    </span>
                    <p className="mt-0.5 font-medium">
                      {seg.count} <span className="text-[11px] text-muted-foreground">({seg.pct}%)</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-3 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>Inventory alerts</span>
                  <Link to="/products" className="text-forest">Manage →</Link>
                </div>
                <p className="mt-1 text-muted-foreground">Sandalwood Candle (4 left), Planter (6 left)</p>
              </div>
              <div className="rounded-lg border p-3 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>Customer activity</span>
                  <Link to="/customers" className="text-forest">View CRM →</Link>
                </div>
                <p className="mt-1 text-muted-foreground">7 customers · 31% returning buyers</p>
              </div>
            </div>
            <Link to="/customers" className="mt-4 inline-block text-xs text-forest">
              Meet your customers →
            </Link>
          </section>
        </div>
        <div className="min-w-0">
          <section className={`${panel} p-5`}>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <span className="size-2 rounded-full bg-forest" />
                Live store
              </h2>
              <DeviceToggle device={device} onChange={setDevice} />
            </div>
            <div className="mt-5">
              {preview === "Loading" ? (
                <Skeleton className="h-72 w-full" aria-label="Loading storefront" />
              ) : preview === "Not live" ? (
                <EmptyState
                  icon={Palette}
                  title="Your store isn't live yet"
                  description="Make it yours, then publish your first theme."
                >
                  <Button asChild>
                    <Link to="/design">Design your store</Link>
                  </Button>
                </EmptyState>
              ) : (
                <StorePreview
                  device={device}
                  announcement="Free shipping above ₹999 · COD available"
                />
              )}
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2">
              {[
                { label: "Visitors now", value: "38" },
                { label: "In carts", value: "9" },
                { label: "Checkouts", value: "4" },
              ].map((v) => (
                <div key={v.label} className="rounded-lg border py-3 text-center">
                  <p className="text-lg font-semibold">
                    {preview === "Unknown live" || preview === "Not live" ? "—" : v.value}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{v.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Button asChild className="flex-1 bg-forest text-primary-foreground">
                <Link to="/design">Customize theme</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="icon"
                aria-label="Open store"
              >
                <Link to="/shop/$slug" params={{ slug: "fieldandhearth" }}>
                  <ExternalLink className="size-4" />
                </Link>
              </Button>
            </div>
          </section>
        </div>
      </div>
      <section className={`${panel} p-5`}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Store setup checklist</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Small steps, a strong start. {done} of 5 complete.
            </p>
          </div>
          <Link to="/onboarding" className="text-xs text-forest">
            Continue →
          </Link>
        </div>
        <div
          role="progressbar"
          aria-label="Store setup progress"
          aria-valuenow={done}
          aria-valuemin={0}
          aria-valuemax={5}
          className="my-4 h-1.5 rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-forest transition-all"
            style={{ width: `${(done / 5) * 100}%` }}
          />
        </div>
        <div className="grid gap-1 md:grid-cols-2 xl:grid-cols-5">
          {setupSteps.map((s, i) => (
            <div key={s.label} className="flex items-center gap-2 rounded-lg p-2">
              <button
                aria-label={`${steps[i] ? "Uncheck" : "Check"} ${s.label}`}
                aria-pressed={steps[i]}
                onClick={() => setSteps((v) => v.map((b, j) => (j === i ? !b : b)))}
              >
                {steps[i] ? (
                  <CheckCircle2 className="size-4 text-forest" />
                ) : (
                  <Circle className="size-4 text-muted-foreground" />
                )}
              </button>
              <Link
                to={s.to}
                className={cn("text-xs", steps[i] ? "text-muted-foreground" : "text-foreground")}
              >
                {s.label}
                <span className="ml-1 text-forest">→</span>
              </Link>
            </div>
          ))}
        </div>
      </section>
      <section className={`${panel} p-5`}>
        <div className="flex justify-between">
          <h2 className="font-semibold">Recent activity</h2>
          <Link to="/notifications" className="text-xs text-forest">
            View all →
          </Link>
        </div>
        {preview === "Empty" ? (
          <EmptyState
            icon={Activity}
            title="Nothing here yet"
            description="Your store's milestones will appear here."
          />
        ) : (
          <ul className="mt-2 divide-y">
            {activity.map((a) => (
              <li key={a.title} className="flex items-center gap-3 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                  <a.icon className="size-4 text-forest" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{a.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{a.note}</p>
                </div>
                <span className="text-[10px] text-muted-foreground">{a.time}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col items-start gap-4 rounded-xl border border-forest/15 bg-forest-soft p-6 sm:flex-row sm:items-center">
        <img
          src={storvaAiRobot}
          width={512}
          height={512}
          decoding="async"
          alt="STORVA AI Assistant"
          className="size-14 shrink-0 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(5,31,32,0.3)]"
        />
        <div className="flex-1">
          <h2 className="font-semibold text-forest">STORVA AI</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Smart storefront designer, product copywriter and growth companion for your store.
          </p>
          <ul className="mt-2 flex flex-wrap gap-3 text-xs text-forest">
            <li>• Top seller: Block-print Dohar (42 units)</li>
            <li>• 4 orders awaiting confirmation</li>
            <li>• Conversion: {visitors ? `${((orderCount / visitors) * 100).toFixed(1)}%` : "3.1%"}</li>
          </ul>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="bg-forest text-primary-foreground">
            <Link to="/ai-studio">Open STORVA AI</Link>
          </Button>
          <Button asChild variant="outline" className="bg-surface">
            <Link to="/design">Edit Store AI</Link>
          </Button>
          <Button asChild variant="outline" className="bg-surface">
            <Link to="/whatsapp">
              <MessageCircle className="size-4" />
              WhatsApp
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open assistant chat"
            onClick={openAI}
            className="rounded-full p-1"
          >
            <img
              src={storvaAiRobot}
              width={512}
              height={512}
              decoding="async"
              alt=""
              aria-hidden="true"
              className="size-full rounded-full object-contain"
            />
          </Button>
        </div>
      </section>
      <details className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Demo preview controls</summary>
        <div className="mt-3 flex flex-wrap gap-4">
          <label>
            Page state
            <select
              aria-label="Page preview state"
              value={preview}
              onChange={(e) => update({ preview: e.target.value })}
              className="ml-2 rounded border bg-surface p-2"
            >
              {states.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Plan variant
            <select
              aria-label="Plan preview variant"
              value={search.plan}
              onChange={(e) => update({ plan: e.target.value })}
              className="ml-2 rounded border bg-surface p-2"
            >
              {Object.keys(planCopy).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-3">
          All orders, traffic, plans and messages shown here are demonstration data.
        </p>
      </details>
    </div>
  );
}
