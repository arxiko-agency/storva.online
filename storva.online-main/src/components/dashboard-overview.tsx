import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowUpRight, Bell, ChartLine, CreditCard, Package, Palette, Percent, Plus, Repeat, ShoppingBag, Users, Zap,
  ExternalLink, RefreshCw, type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { StoreOverviewCard } from "@/components/store-overview-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAnalytics, type AnalyticsReport } from "@/lib/analytics.functions";
import { lastDays, previousDays, validateRange } from "@/lib/report-rules";
import { getBillingOverview } from "@/lib/billing.functions";
import { listOrders } from "@/lib/orders.functions";
import { listNotifications } from "@/lib/notifications.functions";
import { getStoreSettings } from "@/lib/store.functions";
import { STATUS_LABELS, formatMoney, type OrderStatus } from "@/lib/order-rules";
import { formatLimit } from "@/lib/plan-rules";
import { resolveStorefrontUrls } from "@/lib/domain-rules";
import storvaAiRobot from "@/assets/storva-ai-robot.png";

type Days = 7 | 30 | 90;
type PeriodMode = Days | "custom";
type Daily = AnalyticsReport["daily"];

function customPreviousPeriod(from: string, to: string) {
  const startMs = Date.parse(`${from}T00:00:00Z`);
  const endMs = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return previousDays(30);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  const prevEnd = new Date(startMs - 86400000);
  const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 86400000);
  return {
    from: prevStart.toISOString().slice(0, 10),
    to: prevEnd.toISOString().slice(0, 10),
  };
}

const conversion = (t?: AnalyticsReport["totals"]) => (t && t.visitors > 0 ? (t.orders / t.visitors) * 100 : null);

/** Percentage change; null when there is nothing to compare with. */
function change(now?: number | null, before?: number | null) {
  if (now == null || before == null || before === 0) return null;
  return ((now - before) / before) * 100;
}

function Delta({ value }: { value: number | null }) {
  if (value === null) return <small>No earlier data to compare</small>;
  return (
    <small>
      <em className={value < 0 ? "down" : ""}>
        {value < 0 ? "↓" : "↑"} {Math.abs(value).toFixed(1)}%
      </em>{" "}
      vs previous period
    </small>
  );
}

function CardHead({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="sv-card-head">
      <span className="sv-icon">
        <Icon />
      </span>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function path(values: number[], width: number, height: number) {
  const max = Math.max(1, ...values);
  return values
    .map((v, i) => `${i ? "L" : "M"}${values.length < 2 ? 0 : (i / (values.length - 1)) * width} ${height - 4 - (v / max) * (height - 8)}`)
    .join(" ");
}

function Spark({ values, bars }: { values: number[]; bars?: boolean }) {
  if (!values.some((v) => v > 0)) return <div className="sv-spark sv-spark-empty">No activity yet</div>;
  const max = Math.max(...values);
  return (
    <svg className="sv-spark" viewBox="0 0 160 44" preserveAspectRatio="none" aria-hidden="true">
      {bars ? (
        values.map((v, i) => (
          <rect key={i} x={(i * 160) / values.length} y={44 - (v / max) * 42} width={Math.min(3, (160 / values.length) * 0.6)} height={(v / max) * 42} />
        ))
      ) : (
        <path d={path(values, 160, 44)} vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}

/** Revenue (solid, left scale) and orders (dashed, right scale). */
function TrendChart({ daily }: { daily: Daily }) {
  const revenue = daily.map((d) => Number(d.revenue) || 0);
  const orders = daily.map((d) => Number(d.orders) || 0);
  const hasData = revenue.some((v) => v > 0) || orders.some((v) => v > 0);
  const maxRevenue = Math.max(1, ...revenue);
  const maxOrders = Math.max(1, ...orders);
  const labels = daily.length ? [0, Math.floor(daily.length / 2), daily.length - 1].map((i) => daily[i]?.day.slice(5) ?? "") : [];

  return (
    <div className="sv-chart relative">
      <div className="sv-axis">
        <span>{formatMoney(maxRevenue).replace(/\.00$/, "")}</span>
        <span>₹0</span>
      </div>
      <svg viewBox="0 0 600 180" preserveAspectRatio="none" role="img" aria-label="Revenue and orders per day">
        <defs>
          <linearGradient id="svRevGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8EB69B" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#8EB69B" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[4, 61, 119, 176].map((y) => (
          <line key={y} x1="0" x2="600" y1={y} y2={y} strokeDasharray="4 4" />
        ))}
        {daily.length > 0 && hasData && (
          <>
            <path d={`${path(revenue, 600, 180)} L600 180 L0 180 Z`} fill="url(#svRevGradient)" />
            <path className="revenue" d={path(revenue, 600, 180)} vectorEffect="non-scaling-stroke" />
            <path className="orders" d={path(orders, 600, 180)} vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      <div className="sv-axis right">
        <span>{maxOrders}</span>
        <span>0</span>
      </div>
      <div className="sv-dates">
        {labels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
      {!hasData && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-full border border-[#8EB69B]/30 bg-[#0B2B26]/90 px-3.5 py-1.5 text-[11px] font-medium text-[#DAF1DE] shadow-sm backdrop-blur">
            No daily revenue or order activity in this period yet
          </span>
        </div>
      )}
    </div>
  );
}

function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="sv-empty">
      <p>Could not load {what} right now.</p>
      <Button variant="outline" size="sm" onClick={retry}>
        <RefreshCw />
        Try again
      </Button>
    </div>
  );
}

export function DashboardOverview() {
  const report = useServerFn(getAnalytics);
  const billing = useServerFn(getBillingOverview);
  const orders = useServerFn(listOrders);
  const notifications = useServerFn(listNotifications);
  const storeSettings = useServerFn(getStoreSettings);

  const [mode, setMode] = useState<PeriodMode>(30);
  const [customDraft, setCustomDraft] = useState(() => lastDays(30));
  const [customRange, setCustomRange] = useState(() => lastDays(30));
  const rangeProblem = mode === "custom" ? validateRange(customDraft.from, customDraft.to) : null;

  const range = useMemo(() => {
    if (mode === "custom") {
      return {
        current: customRange,
        previous: customPreviousPeriod(customRange.from, customRange.to),
      };
    }
    return { current: lastDays(mode), previous: previousDays(mode) };
  }, [mode, customRange]);

  function selectPreset(next: Days) {
    setMode(next);
    const r = lastDays(next);
    setCustomDraft(r);
    setCustomRange(r);
  }

  function updateCustomDate(key: "from" | "to", value: string) {
    const next = { ...customDraft, [key]: value };
    setCustomDraft(next);
    setMode("custom");
    if (!validateRange(next.from, next.to)) setCustomRange(next);
  }

  const analytics = useQuery({ queryKey: ["analytics", range.current], queryFn: () => report({ data: range.current }), retry: 1 });
  const before = useQuery({ queryKey: ["analytics", range.previous], queryFn: () => report({ data: range.previous }), retry: 1 });
  const plan = useQuery({ queryKey: ["billing"], queryFn: () => billing(), retry: 1 });
  const recent = useQuery({ queryKey: ["orders"], queryFn: () => orders(), retry: 1 });
  const inbox = useQuery({ queryKey: ["notifications"], queryFn: () => notifications(), retry: 1 });
  const store = useQuery({ queryKey: ["store-settings"], queryFn: () => storeSettings(), retry: 1 });
  const { data: profile } = useQuery({
    queryKey: ["store-profile"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase.from("profiles")
        .select("store_name, store_slug, category, onboarding_completed")
        .eq("id", user.id).maybeSingle();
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

  const totals = analytics.data?.totals;
  const old = before.data?.totals;
  const daily = analytics.data?.daily ?? [];
  const usage = plan.data?.usage;
  const currentPlan = plan.data?.plans.find((p) => p.id === usage?.plan_id);

  // "…" while loading and "—" on failure, so a failed request never looks like a real zero.
  const show = (value: string | null) => (value !== null ? value : analytics.isPending ? "…" : "—");
  const revenue = show(totals ? formatMoney(totals.net_collected_revenue) : null);
  const totalOrderValue = show(totals ? formatMoney(totals.total_order_value) : null);
  const orderCount = show(totals ? totals.orders.toLocaleString("en-IN") : null);
  const visitors = show(totals ? totals.visitors.toLocaleString("en-IN") : null);
  const repeatCustomers = show(totals ? totals.repeat_customers.toLocaleString("en-IN") : null);
  const totalProductsDisplay = typeof productCount === "number"
    ? productCount.toLocaleString("en-IN")
    : typeof usage?.products === "number"
      ? usage.products.toLocaleString("en-IN")
      : "—";
  const rate = conversion(totals);
  const periodLabel = mode === "custom" ? `${range.current.from} to ${range.current.to}` : `Last ${mode} days`;

  const status = analytics.data?.status ?? {};
  const statusTotal = Object.values(status).reduce((sum, n) => sum + Number(n), 0);
  const share = (key: string) => (statusTotal ? Math.round((Number(status[key] ?? 0) / statusTotal) * 100) : 0);
  const delivered = share("delivered");
  const cancelled = share("cancelled");

  const revenueChange = change(totals?.net_collected_revenue, old?.net_collected_revenue);
  const waiting = recent.data?.filter((o) => o.status === "pending").length ?? 0;
  const best = analytics.data?.top_products[0];

  const recentActivity = useMemo(() => {
    const items: { id: string; title: string; detail: string; at: string; kind: "order" | "alert" }[] = [];
    for (const o of (recent.data ?? []).slice(0, 4)) {
      items.push({
        id: `ord-${o.id}`,
        title: `Order #${o.order_number ?? "—"} · ${o.customer_name}`,
        detail: `${STATUS_LABELS[o.status as OrderStatus] ?? o.status} · ${formatMoney(o.total)}`,
        at: o.created_at,
        kind: "order",
      });
    }
    for (const n of (inbox.data ?? []).slice(0, 4)) {
      items.push({
        id: `notif-${n.id}`,
        title: n.title,
        detail: n.body,
        at: n.created_at,
        kind: "alert",
      });
    }
    return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 5);
  }, [recent.data, inbox.data]);

  const shopSlug = store.data?.store_slug;
  const storeName = store.data?.store_name;

  const setup = [
    { label: "Name your store", done: !!storeName, to: "/settings" as const },
    { label: "Set your store link", done: !!shopSlug, to: "/settings" as const },
    { label: "Add a product", done: Number(usage?.products ?? 0) > 0, to: "/products" as const },
    { label: "Receive your first order", done: (recent.data?.length ?? 0) > 0, to: "/orders" as const },
  ];
  const setupDone = Math.round((setup.filter((s) => s.done).length / setup.length) * 100);
  const setupReady = store.isSuccess && plan.isSuccess && recent.isSuccess;

  const insights = [
    best ? `${best.title} is your top product: ${best.units} sold.` : "No product sales in this period yet.",
    recent.isSuccess
      ? waiting
        ? `${waiting} new ${waiting === 1 ? "order is" : "orders are"} waiting for confirmation.`
        : "No new orders are waiting for confirmation."
      : "Order information is not available yet.",
    rate === null ? "Share your store link to start getting visitors." : `${rate.toFixed(1)} orders for every 100 visitors.`,
  ];

  return (
    <div className="sv-overview">
      {profile && typeof profile === "object" && "store_name" in profile && productCount !== undefined && (
        <StoreOverviewCard profile={profile} productCount={productCount} setupPercent={setupReady ? setupDone : null} />
      )}
      <div className="sv-main">
        <section className="sv-hero">
          <div>
            <span className="sv-eyebrow">SMARTER SELLING. BETTER DECISIONS.</span>
            <h1>
              Your business,<span>at a glance.</span>
            </h1>
            <p>Track performance, manage your store and grow with confidence.</p>
          </div>
          <div className="sv-insights">
            <Link to="/analytics">
              <b>
                <Zap /> Insight <ArrowUpRight />
              </b>
              {revenueChange === null ? (
                <h3>
                  Revenue <strong>{revenue}</strong>
                </h3>
              ) : (
                <h3>
                  Your revenue {revenueChange < 0 ? "fell" : "grew"} <strong>{Math.abs(revenueChange).toFixed(0)}%</strong>
                </h3>
              )}
              <small>{periodLabel}</small>
            </Link>
            <Link to="/orders">
              <ArrowUpRight />
              <h3>{recent.isSuccess ? `${waiting} new orders` : "Orders"}</h3>
            </Link>
            <Link to="/products">
              <ArrowUpRight />
              <h3>
                {totalProductsDisplay} / {currentPlan ? formatLimit(currentPlan.product_limit) : "—"} products
              </h3>
            </Link>
          </div>
        </section>

        <div className="sv-toolbar flex-wrap justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Dashboard date range">
            {([7, 30, 90] as const).map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant={mode === d ? "default" : "outline"}
                onClick={() => selectPreset(d)}
              >
                Last {d} days
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant={mode === "custom" ? "default" : "outline"}
              onClick={() => setMode("custom")}
            >
              Custom
            </Button>
            {mode === "custom" && (
              <div className="flex flex-wrap items-center gap-1.5 pl-1">
                <Input
                  type="date"
                  aria-label="Start date"
                  value={customDraft.from}
                  max={customDraft.to || undefined}
                  onChange={(e) => updateCustomDate("from", e.target.value)}
                  className="h-8 w-36 text-xs"
                />
                <span className="text-xs text-[#8EB69B]">to</span>
                <Input
                  type="date"
                  aria-label="End date"
                  value={customDraft.to}
                  min={customDraft.from || undefined}
                  onChange={(e) => updateCustomDate("to", e.target.value)}
                  className="h-8 w-36 text-xs"
                />
              </div>
            )}
            {rangeProblem && <p role="alert" className="w-full text-xs text-red-300">{rangeProblem}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {shopSlug && (
              <Button asChild variant="outline" size="sm">
                <a
                  href={resolveStorefrontUrls({
                    slug: shopSlug,
                    origin: typeof window !== "undefined" ? window.location.origin : "",
                  }).primaryUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink />
                  View live store
                </a>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/design">
                <Palette />
                Edit store
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/products">
                <Plus />
                Add product
              </Link>
            </Button>
          </div>
        </div>

        {analytics.isError && <LoadError what="your analytics" retry={() => void analytics.refetch()} />}

        <section className="sv-kpis">
          <article className="sv-card">
            <CardHead icon={CreditCard} title="Total Revenue" />
            {analytics.isPending ? (
              <div className="space-y-3 pt-1" aria-label="Loading revenue">
                <div className="sv-skel h-7 w-28" />
                <div className="sv-skel h-3 w-20" />
                <div className="sv-skel h-10 w-full" />
              </div>
            ) : (
              <>
                <strong className="sv-value">{revenue}</strong>
                <Delta value={revenueChange} />
                {totals && totals.total_order_value > totals.net_collected_revenue && (
                  <small className="mt-0.5 block text-[11px] text-[#8EB69B]">
                    Order volume: <em className="not-italic text-[#DAF1DE]">{totalOrderValue}</em>
                  </small>
                )}
                <Spark values={daily.map((d) => Number(d.revenue) || 0)} />
              </>
            )}
          </article>
          <article className="sv-card">
            <CardHead icon={ShoppingBag} title="Total Orders" />
            {analytics.isPending ? (
              <div className="space-y-3 pt-1" aria-label="Loading orders">
                <div className="sv-skel h-7 w-20" />
                <div className="sv-skel h-3 w-24" />
                <div className="sv-skel h-10 w-full" />
              </div>
            ) : (
              <>
                <strong className="sv-value">{orderCount}</strong>
                <Delta value={change(totals?.orders, old?.orders)} />
                <Spark bars values={daily.map((d) => Number(d.orders) || 0)} />
              </>
            )}
          </article>
          <article className="sv-card">
            <CardHead icon={Package} title="Order Status" />
            {analytics.isPending ? (
              <div className="space-y-3 pt-1" aria-label="Loading order status">
                <div className="sv-skel mx-auto h-16 w-32 rounded-full" />
                <div className="sv-skel h-3 w-full" />
              </div>
            ) : statusTotal ? (
              <>
                <svg className="sv-gauge" viewBox="0 0 120 68" role="img" aria-label={`${delivered}% delivered`}>
                  <path d="M12 62a48 48 0 0 1 96 0" />
                  {delivered > 0 && <path className="done" d="M12 62a48 48 0 0 1 96 0" pathLength={100} strokeDasharray={`${delivered} 100`} />}
                  <text x="60" y="58">{delivered}%</text>
                </svg>
                <small className="sv-legend">
                  <span>Delivered {delivered}%</span>
                  <span>In progress {Math.max(0, 100 - delivered - cancelled)}%</span>
                  <span>Cancelled {cancelled}%</span>
                </small>
              </>
            ) : (
              <div className="mt-3 rounded-xl border border-[#8EB69B]/18 bg-[#051F20]/45 px-3 py-4 text-center">
                <p className="text-xs font-medium text-[#DAF1DE]">No orders in this window</p>
                <p className="mt-0.5 text-[11px] text-[#8EB69B]">Fulfillment health appears after your first sale.</p>
              </div>
            )}
          </article>
          <article className="sv-card">
            <CardHead icon={Users} title="Store Visitors" />
            {analytics.isPending ? (
              <div className="space-y-3 pt-1" aria-label="Loading visitors">
                <div className="sv-skel h-7 w-20" />
                <div className="sv-skel h-3 w-24" />
                <div className="sv-skel h-10 w-full" />
              </div>
            ) : (
              <>
                <strong className="sv-value">{visitors}</strong>
                <Delta value={change(totals?.visitors, old?.visitors)} />
                <Spark bars values={daily.map((d) => Number(d.visitors) || 0)} />
              </>
            )}
          </article>
        </section>

        <div className="sv-middle">
          <section className="sv-card">
            <CardHead icon={ChartLine} title="Revenue vs Orders">
              <Link to="/analytics" className="sv-more">
                Full analytics <ArrowUpRight />
              </Link>
            </CardHead>
            <div className="sv-key">
              <span>Revenue</span>
              <span>Orders</span>
            </div>
            <TrendChart daily={daily} />
          </section>
          <section className="sv-card sv-totals">
            {[
              { icon: Package, label: "Total products", value: totalProductsDisplay },
              { icon: Percent, label: "Conversion rate", value: show(totals ? (rate === null ? "—" : `${rate.toFixed(1)}%`) : null) },
              { icon: Repeat, label: "Repeat customers", value: repeatCustomers },
              { icon: ShoppingBag, label: "Pending collections", value: show(totals ? formatMoney(totals.pending_payments) : null) },
            ].map((item) => (
              <div key={item.label}>
                <span className="sv-icon">
                  <item.icon />
                </span>
                <div>
                  <small>{item.label}</small>
                  <strong>{item.value}</strong>
                </div>
              </div>
            ))}
          </section>
        </div>

        <div className="sv-bottom">
          <section className="sv-card">
            <CardHead icon={ArrowUpRight} title="Store Setup Progress">
              {setupReady && setupDone < 100 && (
                <Link to="/onboarding" className="sv-more">
                  Continue setup <ArrowUpRight />
                </Link>
              )}
            </CardHead>
            {setupReady ? (
              <div className="sv-setup">
                <div className="sv-ring" style={{ background: `conic-gradient(var(--sv-green) ${setupDone}%, var(--sv-line) 0)` }}>
                  <span>{setupDone}%</span>
                </div>
                <ul>
                  {setup.map((s, i) => (
                    <li key={s.label} className={s.done ? "done" : ""}>
                      <Link to={s.to}><i className="sv-step-no">{s.done ? "✓" : i + 1}</i>{s.label}</Link>
                      <small>{s.done ? "Done" : "To do"}</small>
                    </li>
                  ))}
                </ul>
              </div>
            ) : store.isError || plan.isError || recent.isError ? (
              <p className="sv-empty">Setup progress is not available.</p>
            ) : (
              <div className="flex items-center gap-4 py-2" aria-label="Loading setup progress">
                <div className="sv-skel size-20 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="sv-skel h-4 w-full" />
                  <div className="sv-skel h-4 w-5/6" />
                  <div className="sv-skel h-4 w-4/6" />
                </div>
              </div>
            )}
          </section>

          <section className="sv-card">
            <CardHead icon={ShoppingBag} title="Recent Orders">
              <Link to="/orders" className="sv-more">
                View all <ArrowUpRight />
              </Link>
            </CardHead>
            {recent.isError ? (
              <LoadError what="your orders" retry={() => void recent.refetch()} />
            ) : recent.isPending ? (
              <div className="space-y-2.5" aria-label="Loading recent orders">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="sv-skel h-10 w-full" />
                ))}
              </div>
            ) : recent.data.length ? (
              <ul className="sv-list">
                {recent.data.slice(0, 5).map((o) => (
                  <li key={o.id}>
                    <span>
                      #{o.order_number ?? "—"} · {o.customer_name}
                    </span>
                    <small>{STATUS_LABELS[o.status as OrderStatus] ?? o.status}</small>
                    <strong>{formatMoney(o.total)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="sv-empty-box py-6">
                <div className="sv-empty-icon !mb-2.5 !size-10 !rounded-xl">
                  <ShoppingBag className="size-4" />
                </div>
                <p className="text-sm font-semibold text-white">No orders yet</p>
                <p className="mt-1 text-xs text-[#8EB69B]">Share your store link to receive your first customer order.</p>
                <div className="mt-3">
                  <Button asChild size="sm" variant="outline">
                    <Link to="/products">Manage catalog</Link>
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="sv-card">
            <CardHead icon={Package} title="Top Products">
              <Link to="/products" className="sv-more">
                Manage <ArrowUpRight />
              </Link>
            </CardHead>
            {analytics.isPending ? (
              <div className="space-y-2.5" aria-label="Loading top products">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="sv-skel h-10 w-full" />
                ))}
              </div>
            ) : (analytics.data?.top_products ?? []).length ? (
              <ul className="sv-list">
                {(analytics.data?.top_products ?? []).slice(0, 4).map((p) => (
                  <li key={p.title}>
                    <span>{p.title}</span>
                    <small>{p.units} sold</small>
                    <strong>{formatMoney(p.revenue)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="sv-empty-box py-6">
                <div className="sv-empty-icon !mb-2.5 !size-10 !rounded-xl">
                  <Package className="size-4" />
                </div>
                <p className="text-sm font-semibold text-white">No product sales in {periodLabel.toLowerCase()}</p>
                <p className="mt-1 text-xs text-[#8EB69B]">Best-selling items and unit velocity appear here automatically.</p>
                <div className="mt-3">
                  <Button asChild size="sm">
                    <Link to="/products">
                      <Plus />
                      Add a product
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </section>

          <section className="sv-card">
            <CardHead icon={Bell} title="Recent Activity">
              <Link to="/notifications" className="sv-more">
                Inbox <ArrowUpRight />
              </Link>
            </CardHead>
            {recent.isPending && inbox.isPending ? (
              <div className="space-y-2.5" aria-label="Loading recent activity">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="sv-skel h-10 w-full" />
                ))}
              </div>
            ) : recentActivity.length ? (
              <ul className="sv-list">
                {recentActivity.map((item) => (
                  <li key={item.id}>
                    <span className="truncate">{item.title}</span>
                    <small className="truncate">{item.detail}</small>
                    <strong>
                      {new Date(item.at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                    </strong>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="sv-empty-box py-6">
                <div className="sv-empty-icon !mb-2.5 !size-10 !rounded-xl">
                  <Bell className="size-4" />
                </div>
                <p className="text-sm font-semibold text-white">No recent store activity</p>
                <p className="mt-1 text-xs text-[#8EB69B]">New orders, payments, and stock alerts appear here in real time.</p>
              </div>
            )}
          </section>
        </div>
      </div>

      <aside className="sv-card sv-assistant">
        <div className="sv-card-head">
          <img
            src={storvaAiRobot}
            alt="STORVA AI Robot"
            width={36}
            height={36}
            loading="lazy"
            decoding="async"
            className="size-9 shrink-0 rounded-full object-contain drop-shadow-[0_3px_10px_rgba(142,182,155,0.45)]"
          />
          <h2>STORVA AI Assistant</h2>
        </div>
        <p>Highlights from your store data:</p>
        <ol>
          {insights.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ol>
        <Button asChild>
          <Link to="/design">
            <Palette />
            Edit Store
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/whatsapp">Manage with WhatsApp</Link>
        </Button>
      </aside>
    </div>
  );
                  }
