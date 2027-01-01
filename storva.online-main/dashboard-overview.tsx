import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  ExternalLink,
  IndianRupee,
  RefreshCw,
  ShoppingBag,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { getAnalytics } from "@/lib/analytics.functions";
import { getBillingOverview } from "@/lib/billing.functions";
import { listOrders } from "@/lib/orders.functions";
import { getStoreSettings } from "@/lib/store.functions";
import {
  groupDailySeries,
  lastDays,
  type ChartGranularity,
  type GroupedSeriesPoint,
} from "@/lib/report-rules";
import { STATUS_LABELS, formatMoney, type OrderStatus } from "@/lib/order-rules";
import { resolveStorefrontUrls } from "@/lib/domain-rules";

type PresetDays = 7 | 30 | 365;

const PRESET_TABS: { days: PresetDays; label: string; granularity: ChartGranularity }[] = [
  { days: 7, label: "Week", granularity: "daily" },
  { days: 30, label: "Month", granularity: "daily" },
  { days: 365, label: "Year", granularity: "monthly" },
];

function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatAxisInr(value: number): string {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(value)}`;
}

function orderStatusPillClass(status: string): string {
  if (status === "delivered") return "sv-pill sv-pill-success";
  if (status === "cancelled") return "sv-pill sv-pill-danger";
  if (status === "pending" || status === "confirmed" || status === "packed") return "sv-pill sv-pill-warn";
  return "sv-pill sv-pill-neutral";
}

function SalesTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: GroupedSeriesPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-lg border border-[#E3E3E3] bg-white px-3 py-2 text-xs text-[#1A1A1A] shadow-md">
      <p className="font-semibold text-[#1A1A1A]">{pt.label}</p>
      <p className="mt-1 text-[#616161]">
        Sales: <strong className="font-semibold text-[#1A1A1A]">{formatMoney(pt.revenue)}</strong>
      </p>
      <p className="text-[#616161]">
        Orders: <strong className="font-semibold text-[#1A1A1A]">{pt.orders.toLocaleString("en-IN")}</strong>
      </p>
    </div>
  );
}

function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="sv-empty">
      <span>Could not load {what} right now.</span>
      <Button variant="outline" size="sm" onClick={retry}>
        <RefreshCw className="size-3.5" />
        Try again
      </Button>
    </div>
  );
}

export function DashboardOverview() {
  const reportFn = useServerFn(getAnalytics);
  const billingFn = useServerFn(getBillingOverview);
  const ordersFn = useServerFn(listOrders);
  const storeSettingsFn = useServerFn(getStoreSettings);

  const [days, setDays] = useState<PresetDays>(30);
  const activeTab = PRESET_TABS.find((t) => t.days === days) ?? PRESET_TABS[1]!;
  const range = useMemo(() => lastDays(days), [days]);

  const analytics = useQuery({
    queryKey: ["analytics", range],
    queryFn: () => reportFn({ data: range }),
    retry: 1,
  });
  const plan = useQuery({ queryKey: ["billing"], queryFn: () => billingFn(), retry: 1 });
  const recent = useQuery({ queryKey: ["orders"], queryFn: () => ordersFn(), retry: 1 });
  const store = useQuery({ queryKey: ["store-settings"], queryFn: () => storeSettingsFn(), retry: 1 });

  const { data: profile } = useQuery({
    queryKey: ["store-profile"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase
        .from("profiles")
        .select("store_name, store_slug, category, onboarding_completed")
        .eq("id", user.id)
        .maybeSingle();
      return data;
    },
  });

  const { data: productCount } = useQuery({
    queryKey: ["product-count"],
    queryFn: async () => {
      const { count } = await supabase.from("products").select("id", { count: "exact", head: true });
      return count ?? 0;
    },
  });

  const { data: lowStockProducts = [] } = useQuery({
    queryKey: ["low-stock-products"],
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select("id, title, stock")
        .lte("stock", 5)
        .order("stock", { ascending: true })
        .limit(5);
      return (data ?? []) as { id: string; title: string; stock: number }[];
    },
  });

  const totals = analytics.data?.totals;
  const daily = analytics.data?.daily ?? [];
  const series = useMemo(
    () => groupDailySeries(daily, activeTab.granularity),
    [daily, activeTab.granularity],
  );
  const hasChartActivity = useMemo(
    () => series.some((pt) => pt.revenue > 0 || pt.order_value > 0 || pt.orders > 0),
    [series],
  );

  const shopSlug = store.data?.store_slug ?? profile?.store_slug ?? null;
  const storeName = store.data?.store_name || profile?.store_name || "Your store";
  const baseStoreUrl = shopSlug
    ? resolveStorefrontUrls({
        slug: shopSlug,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      }).primaryUrl
    : null;
  const liveStoreUrl = baseStoreUrl
    ? `${baseStoreUrl}${baseStoreUrl.includes("?") ? "&" : "?"}preview=1`
    : null;

  const pendingOrdersCount = (recent.data ?? []).filter((o) => o.status === "pending").length;
  const totalSalesVal = totals ? totals.total_order_value : 0;
  const ordersVal = totals ? totals.orders : 0;
  const visitorsVal = totals ? totals.visitors : 0;

  const usage = plan.data?.usage;
  const setupSteps = [
    { label: "Name your store", done: Boolean(store.data?.store_name || profile?.store_name), to: "/settings" as const },
    { label: "Set your store link", done: Boolean(shopSlug), to: "/settings" as const },
    { label: "Add a product", done: Number(usage?.products ?? productCount ?? 0) > 0, to: "/products" as const },
    { label: "Receive your first order", done: (recent.data?.length ?? 0) > 0, to: "/orders" as const },
  ];
  const setupCompletedCount = setupSteps.filter((s) => s.done).length;
  const setupReady = store.isSuccess && plan.isSuccess && recent.isSuccess;
  const showSetupGuide = setupReady && setupCompletedCount < setupSteps.length;

  const statCards = [
    {
      label: "Total sales",
      value: totals ? formatMoney(totalSalesVal) : "No data yet",
      empty: !totals || totalSalesVal === 0,
      pending: analytics.isPending,
      icon: IndianRupee,
      sub: totals && totalSalesVal > 0 ? `Last ${days} days` : "No data yet",
    },
    {
      label: "Orders",
      value: totals ? ordersVal.toLocaleString("en-IN") : "No data yet",
      empty: !totals || ordersVal === 0,
      pending: analytics.isPending,
      icon: ShoppingBag,
      sub: totals && ordersVal > 0 ? `Last ${days} days` : "No data yet",
    },
    {
      label: "Visitors",
      value: totals ? visitorsVal.toLocaleString("en-IN") : "No data yet",
      empty: !totals || visitorsVal === 0,
      pending: analytics.isPending,
      icon: Users,
      sub: totals && visitorsVal > 0 ? `Last ${days} days` : "No data yet",
    },
    {
      label: "Pending orders",
      value: recent.data ? pendingOrdersCount.toLocaleString("en-IN") : "No data yet",
      empty: !recent.data || pendingOrdersCount === 0,
      pending: recent.isPending,
      icon: Clock,
      sub: recent.data && pendingOrdersCount > 0 ? "Awaiting confirmation" : "No data yet",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Greeting + Store Name + View Store */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">
            {timeGreeting()}, {storeName}
          </h1>
          <p className="mt-0.5 text-sm text-[#616161]">
            Here&apos;s what&apos;s happening with your store today.
          </p>
        </div>
        {liveStoreUrl ? (
          <Button
            asChild
            variant="outline"
            className="min-h-[44px] shrink-0 border-[#E3E3E3] bg-white text-sm font-medium text-[#1A1A1A] hover:bg-[#F6F6F7] sm:min-h-[36px]"
          >
            <a href={liveStoreUrl} target="_blank" rel="noreferrer">
              View store
              <ExternalLink className="size-3.5 text-[#616161]" />
            </a>
          </Button>
        ) : (
          <Button
            asChild
            variant="outline"
            className="min-h-[44px] shrink-0 border-[#E3E3E3] bg-white text-sm font-medium text-[#1A1A1A] hover:bg-[#F6F6F7] sm:min-h-[36px]"
          >
            <Link to="/settings">Set store link</Link>
          </Button>
        )}
      </header>

      {/* Low-stock inline alert (only shown when alerts exist) */}
      {lowStockProducts.length > 0 && (
        <section
          aria-label="Low stock alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="size-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <p className="truncate text-xs sm:text-sm">
              <strong className="font-semibold">
                {lowStockProducts.length} product{lowStockProducts.length === 1 ? "" : "s"} low on stock:
              </strong>{" "}
              {lowStockProducts.slice(0, 3).map((p) => `${p.title} (${p.stock})`).join(", ")}
            </p>
          </div>
          <Link
            to="/products"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#92400E] hover:underline"
          >
            Manage inventory
            <ArrowRight className="size-3.5" />
          </Link>
        </section>
      )}

      {/* 4 Essential Stat Cards */}
      {analytics.isError && (
        <LoadError what="store metrics" retry={() => void analytics.refetch()} />
      )}
      <section aria-label="Key store metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <div key={card.label} className="sv-stat">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#616161]">{card.label}</span>
              <card.icon className="size-4 text-[#8A8A8A]" aria-hidden="true" />
            </div>
            {card.pending ? (
              <div className="mt-3 space-y-2">
                <div className="sv-skel h-7 w-24" />
                <div className="sv-skel h-3 w-20" />
              </div>
            ) : (
              <div className="mt-2">
                <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#1A1A1A]">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-[#616161]">
                  {card.sub}
                </p>
              </div>
            )}
          </div>
        ))}
      </section>

      {/* Clean Sales Chart with Week / Month / Year toggle */}
      <section className="sv-card" aria-label="Sales chart">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E3E3] pb-4">
          <div>
            <h2 className="text-base font-semibold text-[#1A1A1A]">Sales</h2>
            <p className="mt-0.5 text-xs text-[#616161]">
              {analytics.isPending
                ? "Loading…"
                : totals && totals.total_order_value > 0
                  ? `${formatMoney(totals.total_order_value)} across ${totals.orders.toLocaleString("en-IN")} order${totals.orders === 1 ? "" : "s"}`
                  : "No data yet"}
            </p>
          </div>

          <div
            className="inline-flex rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-0.5"
            role="group"
            aria-label="Sales period"
          >
            {PRESET_TABS.map((t) => (
              <button
                key={t.days}
                type="button"
                onClick={() => setDays(t.days)}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                  days === t.days
                    ? "bg-white text-[#1A1A1A] shadow-2xs"
                    : "text-[#616161] hover:text-[#1A1A1A]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 h-[260px] w-full sm:h-[300px]">
          {analytics.isPending ? (
            <div className="sv-skel h-full w-full rounded-lg" aria-label="Loading sales chart" />
          ) : !hasChartActivity ? (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#E3E3E3] bg-[#F6F6F7]/50 px-4 text-center">
              <BarChart3 className="mb-2 size-6 text-[#8A8A8A]" aria-hidden="true" />
              <p className="text-sm font-medium text-[#1A1A1A]">No data yet</p>
              <p className="mt-1 text-xs text-[#616161]">
                Sales trends will appear here once your store receives orders.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="svSalesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1A1A1A" stopOpacity={0.1} />
                    <stop offset="95%" stopColor="#1A1A1A" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E3E3E3" />
                <XAxis
                  dataKey="label"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  stroke="#8A8A8A"
                  minTickGap={24}
                />
                <YAxis
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  stroke="#8A8A8A"
                  width={52}
                  tickFormatter={formatAxisInr}
                />
                <Tooltip content={<SalesTooltip />} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#1A1A1A"
                  strokeWidth={2}
                  fill="url(#svSalesFill)"
                  activeDot={{ r: 4, fill: "#1A1A1A", stroke: "#FFFFFF", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Setup Guide (only shown while setup is incomplete) */}
      {showSetupGuide && (
        <section className="sv-card" aria-label="Setup guide">
          <div className="sv-card-head">
            <div>
              <h2>Setup guide</h2>
              <p className="mt-0.5 text-xs text-[#616161]">
                {setupCompletedCount} of {setupSteps.length} tasks completed
              </p>
            </div>
            <Link to="/onboarding" className="sv-more">
              Continue setup <ArrowRight />
            </Link>
          </div>
          <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F2F4]">
            <div
              className="h-full rounded-full bg-[#163832] transition-all duration-200"
              style={{ width: `${Math.round((setupCompletedCount / setupSteps.length) * 100)}%` }}
            />
          </div>
          <ul className="divide-y divide-[#E3E3E3]">
            {setupSteps.map((step) => (
              <li key={step.label}>
                <Link
                  to={step.to}
                  className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm transition-colors hover:text-[#1A1A1A]"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-full border text-[11px] ${
                        step.done
                          ? "border-[#1A1A1A] bg-[#163832] text-white"
                          : "border-[#C9CCCF] bg-white text-transparent"
                      }`}
                    >
                      <Check className="size-3" />
                    </span>
                    <span className={step.done ? "text-[#616161] line-through" : "font-medium text-[#1A1A1A]"}>
                      {step.label}
                    </span>
                  </span>
                  <ArrowRight className="size-4 text-[#8A8A8A]" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Recent Orders Table */}
      <section className="sv-card" aria-label="Recent orders">
        <div className="sv-card-head">
          <h2>Recent orders</h2>
          <Link to="/orders" className="sv-more">
            View all <ArrowRight />
          </Link>
        </div>

        {recent.isError ? (
          <LoadError what="recent orders" retry={() => void recent.refetch()} />
        ) : recent.isPending ? (
          <div className="space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="sv-skel h-11 w-full" />
            ))}
          </div>
        ) : recent.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E3E3E3] text-xs font-medium text-[#616161]">
                  <th className="py-2.5 pr-3">Order</th>
                  <th className="py-2.5 pr-3">Customer</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3E3]">
                {recent.data.slice(0, 6).map((o) => (
                  <tr key={o.id} className="transition-colors hover:bg-[#F6F6F7]">
                    <td className="py-3 pr-3 font-medium text-[#1A1A1A]">
                      <Link to="/orders" search={{ order: o.id }} className="hover:underline">
                        #{o.order_number ?? "—"}
                      </Link>
                    </td>
                    <td className="max-w-[140px] truncate py-3 pr-3 text-[#1A1A1A] sm:max-w-none">
                      {o.customer_name}
                    </td>
                    <td className="py-3 pr-3">
                      <span className={orderStatusPillClass(o.status)}>
                        {STATUS_LABELS[o.status as OrderStatus] ?? o.status}
                      </span>
                    </td>
                    <td className="py-3 text-right font-medium tabular-nums text-[#1A1A1A]">
                      {formatMoney(o.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sv-empty-box py-8">
            <div className="sv-empty-icon">
              <ShoppingBag className="size-5" />
            </div>
            <p className="text-sm font-medium text-[#1A1A1A]">No data yet</p>
            <p className="mt-1 text-xs text-[#616161]">
              Share your storefront link to receive your first customer order.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
