import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Circle,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  MessageCircle,
  Package,
  Palette,
  Plus,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import storvaAiRobot from "@/assets/storva-ai-robot.webp";
import { useAccount } from "@/components/account";
import { EmptyState, ErrorState, panel, StatusBadge, type Tone } from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
import { useDemoActions } from "@/components/demo-tools";
import { ShareKit } from "@/components/share-kit";
import { DeviceToggle, StorePreview, type Device } from "@/components/store-preview";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const LazyOverviewSalesChart = lazy(() =>
  import("@/components/charts/overview-sales-chart").then((m) => ({
    default: m.OverviewSalesChart,
  })),
);
import {
  getDashboardOverview,
  type DashboardOverviewData,
} from "@/lib/analytics.functions";
import { resolveStorefrontUrls, storefrontHost } from "@/lib/domain-rules";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { updateOrderStatus } from "@/lib/orders.functions";
import type { OverviewPeriod } from "@/lib/overview";
import { cn } from "@/lib/utils";

const PERIOD_OPTIONS: { value: OverviewPeriod; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "12m", label: "12 months" },
];

const METRIC_OPTIONS = [
  { value: "revenue", label: "Revenue" },
  { value: "orders", label: "Orders" },
  { value: "visitors", label: "Visitors" },
] as const;

type ChartMetric = (typeof METRIC_OPTIONS)[number]["value"];
type RecentOrder = DashboardOverviewData["recentOrders"][number];

function orderStatusTone(status: string): Tone {
  if (status === "delivered") return "good";
  if (status === "cancelled") return "bad";
  if (status === "pending") return "warn";
  return "info";
}

function formatOrderStatusLabel(status: string): string {
  if (!status) return "Pending";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function storeInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "S";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

export const Route = createFileRoute("/_dashboard/dashboard")({
  validateSearch: z.object({
    period: z.enum(["7d", "30d", "12m"]).default("30d").catch("30d"),
    metric: z.enum(["revenue", "orders", "visitors"]).default("revenue").catch("revenue"),
  }),
  head: () =>
    pageHead(
      "Overview",
      "Your STORVA workspace: real-time sales, store setup, recent orders, and storefront status.",
    ),
  component: Overview,
});

function Overview() {
  const { user } = useAccount();
  const qc = useQueryClient();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const update = (value: Partial<typeof search>) =>
    navigate({ search: (prev) => ({ ...prev, ...value }), replace: true });

  const period = search.period;
  const metric = search.metric;
  const [device, setDevice] = useState<Device>("desktop");
  const { openAI } = useDemoActions();

  const overviewQuery = useQuery({
    queryKey: ["dashboard-overview", period],
    queryFn: () => getDashboardOverview({ data: { period } }),
    enabled: Boolean(user && hasSupabaseEnv),
    retry: false,
  });

  const advanceOrderMutation = useMutation({
    mutationFn: (input: { id: string; status: "confirmed" | "shipped" | "delivered" }) =>
      updateOrderStatus({ data: input }),
    onSuccess: (_res, vars) => {
      toast.success(`Order marked ${vars.status}`);
      void qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update order");
    },
  });

  const data = overviewQuery.data;
  const isLoading = Boolean(user && hasSupabaseEnv && overviewQuery.isLoading);
  const periodLabel = PERIOD_OPTIONS.find((p) => p.value === period)?.label ?? "30 days";

  const activeStoreName = data?.store.name ?? "My Store";
  const activeStoreSlug = data?.store.slug ?? null;
  const activeStoreHost = activeStoreSlug ? storefrontHost(activeStoreSlug) : "Setup pending";
  const activeStoreUrl = activeStoreSlug
    ? resolveStorefrontUrls({
        slug: activeStoreSlug,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      }).primaryUrl
    : "";

  const totals = data?.totals ?? {
    revenue: 0,
    collectedRevenue: 0,
    pendingPayments: 0,
    orders: 0,
    cancelledOrders: 0,
    refundedAmount: 0,
    visitors: 0,
    conversionRate: 0,
    avgOrderValue: 0,
    pendingOrders: 0,
    liveVisitors: null,
    liveCarts: null,
    liveCheckouts: null,
  };

  const series = data?.series ?? [];
  const hasMetricActivity = series.some((pt) => Number(pt[metric] ?? 0) > 0);

  const cards = [
    {
      icon: Wallet,
      label: "Revenue",
      value: inr(totals.revenue),
      note:
        totals.pendingPayments > 0
          ? `${inr(totals.collectedRevenue)} paid · ${inr(totals.pendingPayments)} pending`
          : `Refunds: ${inr(totals.refundedAmount)} · ${periodLabel}`,
    },
    {
      icon: ShoppingBag,
      label: "Orders",
      value: num(totals.orders),
      note:
        totals.cancelledOrders > 0
          ? `${num(totals.cancelledOrders)} cancelled · ${periodLabel}`
          : `Active orders · ${periodLabel}`,
    },
    {
      icon: Users,
      label: "Visitors",
      value: num(totals.visitors),
      note: `Unique visitors · ${periodLabel}`,
    },
    {
      icon: TrendingUp,
      label: "Conversion",
      value: totals.visitors > 0 ? `${totals.conversionRate.toFixed(1)}%` : "—",
      note: "Orders per visitor",
    },
    {
      icon: CreditCard,
      label: "Avg. order value",
      value: totals.orders > 0 ? inr(totals.avgOrderValue) : "—",
      note: periodLabel,
    },
    {
      icon: Package,
      label: "Pending orders",
      value: num(totals.pendingOrders),
      note: totals.pendingOrders > 0 ? "Needs confirmation" : "All caught up",
    },
    {
      icon: Eye,
      label: "Live visitors now",
      value: totals.liveVisitors === null ? "—" : num(totals.liveVisitors),
      note: "Last 15 minutes",
    },
  ];

  const columns: Column<RecentOrder>[] = [
    {
      header: "Order / Customer",
      cell: (o) => (
        <div>
          <p className="font-medium">
            #{o.orderNumber} · {o.customerName}
          </p>
          <p className="mt-1 max-w-48 truncate text-xs text-muted-foreground">{o.itemsSummary}</p>
        </div>
      ),
    },
    { header: "Payment", cell: (o) => <StatusBadge>{o.paymentMethod}</StatusBadge> },
    {
      header: "Status",
      cell: (o) => (
        <StatusBadge tone={orderStatusTone(o.status)}>
          {formatOrderStatusLabel(o.status)}
        </StatusBadge>
      ),
    },
    {
      header: "Total",
      align: "right",
      cell: (o) => <span className="font-medium">{inr(o.total)}</span>,
    },
    {
      header: "Action",
      stop: true,
      cell: (o) => {
        if (o.status === "delivered" || o.status === "cancelled") {
          return (
            <span className="text-xs text-muted-foreground">
              {formatOrderStatusLabel(o.status)}
            </span>
          );
        }
        const nextStatus: "confirmed" | "shipped" | "delivered" =
          o.status === "pending"
            ? "confirmed"
            : o.status === "shipped"
              ? "delivered"
              : "shipped";
        const actionLabel =
          o.status === "pending"
            ? "Confirm"
            : o.status === "shipped"
              ? "Deliver"
              : "Mark shipped";
        return (
          <button
            type="button"
            disabled={advanceOrderMutation.isPending}
            className="whitespace-nowrap rounded border px-2 py-1 text-xs text-forest disabled:opacity-50"
            aria-label={`${actionLabel} #${o.orderNumber}`}
            onClick={() => advanceOrderMutation.mutate({ id: o.id, status: nextStatus })}
          >
            {actionLabel}
          </button>
        );
      },
    },
  ];

  const setupSteps = data?.setupSteps ?? [
    { label: "Add store details", to: "/onboarding" as const, done: false },
    { label: "Add your first product", to: "/products/new" as const, done: false },
    { label: "Set up UPI & payments", to: "/payments" as const, done: false },
    { label: "Customize theme", to: "/design" as const, done: false },
    { label: "Configure shipping & GST", to: "/settings" as const, done: false },
  ];
  const completedSteps = setupSteps.filter((s) => s.done).length;
  const setupPct = Math.round((completedSteps / setupSteps.length) * 100);

  const recentOrders = data?.recentOrders ?? [];
  const topProducts = data?.topProducts ?? [];
  const lowStockProducts = data?.lowStockProducts ?? [];
  const fulfillment = data?.fulfillment ?? { total: 0, segments: [] };
  const customerStats = data?.customerStats ?? { total: 0, returningCount: 0, returningPct: 0 };
  const recentActivity = data?.recentActivity ?? [];
  const productLimitLabel =
    data?.store.productLimit !== null && data?.store.productLimit !== undefined
      ? `${data.store.productCount} / ${data.store.productLimit}`
      : `${data?.store.productCount ?? 0}`;

  const copyStoreUrl = async () => {
    if (!activeStoreUrl) {
      toast.info("Finish store setup to get your live link.");
      return;
    }
    try {
      await navigator.clipboard.writeText(activeStoreUrl);
      toast.success("Store URL copied");
    } catch {
      toast.info(`Store URL: ${activeStoreUrl}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-forest">
            {activeStoreName}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Store Overview</h1>
        </div>
        {!user ? (
          <Button asChild size="sm" className="w-fit bg-forest text-primary-foreground">
            <Link to="/auth">Sign in to manage store</Link>
          </Button>
        ) : null}
      </div>

      {overviewQuery.isError ? (
        <ErrorState
          title="Could not load store overview"
          description={
            overviewQuery.error instanceof Error
              ? overviewQuery.error.message
              : "Please retry in a moment."
          }
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : null}

      <section
        aria-label="Key numbers"
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7"
      >
        {cards.map((c) => (
          <div key={c.label} className={`${panel} min-w-0 p-4`}>
            <div className="flex items-center justify-between gap-2">
              <c.icon className="size-4 text-muted-foreground" />
              {c.label === "Live visitors now" && totals.liveVisitors !== null && (
                <span className="size-2 rounded-full bg-forest motion-safe:animate-pulse" />
              )}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{c.label}</p>
            {isLoading ? (
              <Skeleton className="mt-2 h-7 w-24" />
            ) : (
              <p className="mt-2 truncate text-xl font-semibold tracking-tight">{c.value}</p>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">{c.note}</p>
          </div>
        ))}
      </section>

      <section className={`${panel} p-4 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Sales</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Last {periodLabel} · Store activity
            </p>
          </div>
          <Link to="/analytics" className="text-xs text-forest">
            Full analytics →
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Select value={metric} onValueChange={(v) => update({ metric: v as ChartMetric })}>
            <SelectTrigger aria-label="Sales metric" className="h-8 w-[124px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {METRIC_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div
            role="group"
            aria-label="Sales period"
            className="inline-flex items-center rounded-lg border bg-secondary/60 p-0.5"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ period: opt.value })}
                  className={cn(
                    "min-h-7 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {isLoading ? (
          <Skeleton aria-label="Loading sales" className="mt-5 h-64 w-full" />
        ) : !user || !hasMetricActivity ? (
          <EmptyState
            icon={BarChart3}
            title={!user ? "Sign in to view sales" : "No activity in this period"}
            description={
              !user
                ? "Your real order and visitor chart appears once you sign in."
                : "Share your store link or add a product to start recording orders and visits."
            }
          >
            <div className="flex flex-wrap justify-center gap-2">
              {!user ? (
                <Button asChild size="sm">
                  <Link to="/auth">Sign in</Link>
                </Button>
              ) : (
                <>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/products/new">Add product</Link>
                  </Button>
                  {activeStoreUrl ? (
                    <Button size="sm" onClick={() => void copyStoreUrl()}>
                      Copy store link
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </EmptyState>
        ) : (
          <Suspense fallback={<Skeleton aria-label="Loading chart" className="mt-5 h-64 w-full" />}>
            <LazyOverviewSalesChart series={series} metric={metric} />
          </Suspense>
        )}
      </section>

      <section className={`${panel} p-4 sm:p-5`}>
        <div className="flex flex-row items-start gap-3.5 sm:items-center sm:gap-4">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-forest-soft text-lg font-medium text-forest">
            {data?.store.logoUrl ? (
              <img
                src={data.store.logoUrl}
                alt={`${activeStoreName} logo`}
                width={64}
                height={64}
                className="size-full object-cover"
              />
            ) : (
              storeInitials(activeStoreName)
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {activeStoreName}
              </h2>
              <StatusBadge tone={data?.store.published ? "good" : "warn"}>
                {data?.store.published ? "Published" : "Draft"}
              </StatusBadge>
              <StatusBadge>{data?.store.planName ?? "Free"} plan</StatusBadge>
            </div>
            <p className="break-all text-xs text-muted-foreground">
              {activeStoreHost} · {num(data?.store.productCount ?? 0)} products
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {activeStoreSlug ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 gap-1.5 text-xs"
                onClick={() => void copyStoreUrl()}
              >
                <Copy className="size-3.5" />
                Copy URL
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-9 gap-1.5 text-xs"
              >
                <Link to="/shop/$slug" params={{ slug: activeStoreSlug }}>
                  <ExternalLink className="size-3.5" />
                  Visit Store
                </Link>
              </Button>
              <ShareKit
                shopUrl={activeStoreUrl}
                storeName={activeStoreName}
                slug={activeStoreSlug}
              />
            </>
          ) : (
            <Button asChild variant="outline" size="sm" className="min-h-9 text-xs text-forest">
              <Link to="/onboarding">
                Finish store setup to get your live URL →
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" size="sm" className="min-h-9 text-xs">
            <Link to="/settings">Domain &amp; Details</Link>
          </Button>
          <Button
            asChild
            size="sm"
            className="min-h-9 bg-forest text-xs text-primary-foreground hover:bg-forest/90"
          >
            <Link to="/design">Customize Theme</Link>
          </Button>
        </div>

        <div className="mt-4 border-t border-border/70 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted-foreground">Setup Progress</span>
            <span className="tabular-nums font-semibold text-foreground">
              Setup {setupPct}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-forest transition-all"
              style={{ width: `${setupPct}%` }}
            />
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/design">
            <Sparkles className="size-4" />
            Edit Store
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/analytics">Analytics &amp; GST</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/settings">Settings</Link>
        </Button>
        {lowStockProducts.length > 0 ? (
          <Link
            to="/products"
            className="flex items-center gap-1 rounded-full bg-danger-soft px-3 py-2 text-xs text-danger sm:ml-auto"
          >
            <AlertTriangle className="size-3" />
            {lowStockProducts.length} Low-stock alert{lowStockProducts.length === 1 ? "" : "s"}
          </Link>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-6">
          <section className={`${panel} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 p-5">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">Recent orders</h2>
                {totals.pendingOrders > 0 ? (
                  <Link
                    to="/orders"
                    className="rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-medium text-warning"
                  >
                    {num(totals.pendingOrders)} pending confirmation
                  </Link>
                ) : null}
              </div>
              <Link to="/orders" className="text-xs text-forest">
                View all →
              </Link>
            </div>
            <DataList
              rows={recentOrders}
              columns={columns}
              rowKey={(o) => o.id}
              loading={isLoading}
              empty={
                <EmptyState
                  icon={ShoppingBag}
                  title="No recent orders"
                  description="Confirmed customer orders will show up here."
                />
              }
            />
          </section>

          <section className={`${panel} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Top products &amp; fulfillment</h2>
              <div className="flex items-center gap-3">
                <Link to="/products" className="text-xs text-forest">
                  Catalog ({productLimitLabel}) →
                </Link>
                <Button asChild size="sm" className="h-8 bg-forest text-xs text-primary-foreground">
                  <Link to="/products/new">
                    <Plus className="size-3.5" />
                    Add product
                  </Link>
                </Button>
              </div>
            </div>

            {topProducts.length > 0 ? (
              <div className="mt-4 space-y-4">
                {topProducts.map((p) => (
                  <div key={p.title} className="flex items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-forest-soft">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.title}
                          width={40}
                          height={40}
                          className="size-full object-cover"
                        />
                      ) : (
                        <Package className="size-4 text-forest" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{p.title}</p>
                      <p className="text-xs text-muted-foreground">{num(p.units)} units sold</p>
                    </div>
                    <span className="text-sm font-medium">{inr(p.revenue)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-xs text-muted-foreground">
                No product sales recorded in this period yet.
              </p>
            )}

            <div className="mt-5 border-t pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Order fulfillment mix
                </h3>
                <span className="text-xs text-muted-foreground">
                  {num(fulfillment.total)} order{fulfillment.total === 1 ? "" : "s"}
                </span>
              </div>
              {fulfillment.total > 0 ? (
                <>
                  <div
                    aria-label="Order fulfillment mix"
                    className="mt-2.5 flex h-2.5 overflow-hidden rounded-full bg-secondary"
                  >
                    {fulfillment.segments.map((seg) => (
                      <div
                        key={seg.label}
                        className={seg.color}
                        style={{ width: `${seg.pct}%` }}
                        title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
                      />
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                    {fulfillment.segments.map((seg) => (
                      <div key={seg.label} className="rounded-md bg-secondary/40 px-2.5 py-1.5">
                        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className={cn("size-2 rounded-full", seg.dot)} />
                          {seg.label}
                        </span>
                        <p className="mt-0.5 font-medium">
                          {num(seg.count)}{" "}
                          <span className="text-[11px] text-muted-foreground">({seg.pct}%)</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  Order status breakdown will appear once orders arrive.
                </p>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-3 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>Inventory alerts</span>
                  <Link to="/products" className="text-forest">
                    Manage →
                  </Link>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {lowStockProducts.length > 0
                    ? lowStockProducts.map((p) => `${p.title} (${p.stock} left)`).join(", ")
                    : "All products are well stocked."}
                </p>
              </div>
              <div className="rounded-lg border p-3 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>Customer activity</span>
                  <Link to="/customers" className="text-forest">
                    View CRM →
                  </Link>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {customerStats.total > 0
                    ? `${num(customerStats.total)} customer${customerStats.total === 1 ? "" : "s"} · ${customerStats.returningPct}% returning buyers`
                    : "No customers recorded yet."}
                </p>
              </div>
            </div>
          </section>
        </div>

        <div className="min-w-0">
          <section className={`${panel} p-5`}>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    data?.store.published ? "bg-forest" : "bg-warning",
                  )}
                />
                Live store
              </h2>
              <DeviceToggle device={device} onChange={setDevice} />
            </div>
            <div className="mt-5">
              {isLoading ? (
                <Skeleton className="h-72 w-full" aria-label="Loading storefront" />
              ) : !data?.store.published || !activeStoreSlug ? (
                <EmptyState
                  icon={Palette}
                  title="Your store isn't live yet"
                  description="Customize your storefront and publish it when you're ready."
                >
                  <Button asChild>
                    <Link to="/design">Design your store</Link>
                  </Button>
                </EmptyState>
              ) : (
                <StorePreview
                  device={device}
                  announcement={data.store.announcement}
                  content={{
                    storeName: activeStoreName,
                    host: activeStoreHost,
                    hero: {
                      title: activeStoreName,
                      subtitle: "Welcome to our online store",
                      ctaLabel: "Shop now",
                    },
                    products: topProducts.map((p, idx) => ({
                      id: p.id ?? `prod-${idx}`,
                      name: p.title,
                      price: p.price || p.revenue,
                      imageUrl: p.imageUrl,
                    })),
                    categories: data.store.categories,
                    testimonial: null,
                    footerText: `© ${new Date().getFullYear()} ${activeStoreName}`,
                  }}
                />
              )}
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2">
              {[
                {
                  label: "Visitors now",
                  value: totals.liveVisitors === null ? "—" : num(totals.liveVisitors),
                },
                {
                  label: "In carts",
                  value: totals.liveCarts === null ? "—" : num(totals.liveCarts),
                },
                {
                  label: "Checkouts",
                  value: totals.liveCheckouts === null ? "—" : num(totals.liveCheckouts),
                },
              ].map((v) => (
                <div key={v.label} className="rounded-lg border py-3 text-center">
                  <p className="text-lg font-semibold">{v.value}</p>
                  <p className="text-[10px] text-muted-foreground">{v.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Button asChild className="flex-1 bg-forest text-primary-foreground">
                <Link to="/design">Customize theme</Link>
              </Button>
              {activeStoreSlug ? (
                <Button asChild variant="outline" size="icon" aria-label="Open store">
                  <Link to="/shop/$slug" params={{ slug: activeStoreSlug }}>
                    <ExternalLink className="size-4" />
                  </Link>
                </Button>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <section className={`${panel} p-5`}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Store setup checklist</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {completedSteps} of {setupSteps.length} complete
            </p>
          </div>
          <Link to="/onboarding" className="text-xs text-forest">
            Continue →
          </Link>
        </div>
        <div
          role="progressbar"
          aria-label="Store setup progress"
          aria-valuenow={completedSteps}
          aria-valuemin={0}
          aria-valuemax={setupSteps.length}
          className="my-4 h-1.5 rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-forest transition-all"
            style={{ width: `${setupPct}%` }}
          />
        </div>
        <div className="grid gap-1 md:grid-cols-2 xl:grid-cols-5">
          {setupSteps.map((s) => (
            <Link
              key={s.label}
              to={s.to}
              className="flex items-center gap-2 rounded-lg p-2 hover:bg-secondary/50"
            >
              {s.done ? (
                <CheckCircle2 className="size-4 shrink-0 text-forest" />
              ) : (
                <Circle className="size-4 shrink-0 text-muted-foreground" />
              )}
              <span className={cn("text-xs", s.done ? "text-muted-foreground" : "text-foreground")}>
                {s.label}
                <span className="ml-1 text-forest">→</span>
              </span>
            </Link>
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
        {recentActivity.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="Nothing here yet"
            description="Your store's real order, stock, and publishing activity will appear here."
          />
        ) : (
          <ul className="mt-2 divide-y">
            {recentActivity.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                  <Activity className="size-4 text-forest" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{a.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{a.body}</p>
                </div>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {new Date(a.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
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
            Product descriptions, storefront design, and multilingual copy for your store.
          </p>
          {data ? (
            <ul className="mt-2 flex flex-wrap gap-3 text-xs text-forest">
              <li>
                • Plan: {data.store.planName}
                {data.store.aiStudioAllowed
                  ? data.store.isUnlimitedAi
                    ? " (Unlimited AI)"
                    : ` (${data.store.aiCreditsRemaining ?? 0} AI credits left)`
                  : ""}
              </li>
              <li>• {num(totals.pendingOrders)} pending orders</li>
              <li>
                • Conversion:{" "}
                {totals.visitors > 0 ? `${totals.conversionRate.toFixed(1)}%` : "—"}
              </li>
            </ul>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="bg-forest text-primary-foreground">
            <Link to="/ai-studio">Open STORVA AI</Link>
          </Button>
          <Button asChild variant="outline" className="bg-surface">
            <Link to="/design">Edit Store</Link>
          </Button>
          <Button asChild variant="outline" className="bg-surface">
            <Link to="/whatsapp">
              <MessageCircle className="size-4" />
              WhatsApp
            </Link>
          </Button>
          <Button
            type="button"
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
    </div>
  );
}
