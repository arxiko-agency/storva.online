import { useMemo, useState } from "react";
import { storefrontHost } from "@/lib/domain-rules";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
  ShoppingBag,
  BarChart3,
} from "lucide-react";
import { toast } from "sonner";
import {
  adminToggleStoreStatus,
  adminUpdateAiCreditConfig,
  adminUpdatePlan,
  getAdminDashboardOverview,
} from "@/lib/admin.functions";
import type { AiCreditConfig, AiCreditKind } from "@/lib/plan-rules";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const PLAN_FEATURES = [
  { key: "basic_ai", label: "Basic AI tools" },
  { key: "image_ai", label: "AI Image Enhancer & Banners" },
  { key: "marketing_ai", label: "Marketing & Campaign AI" },
  { key: "recommendations", label: "AI Product Recommendations" },
  { key: "unlimited_ai", label: "Unlimited AI Studio" },
  { key: "advanced_analytics", label: "Advanced Analytics" },
  { key: "premium_customization", label: "Premium Customization" },
] as const;

const CREDIT_KIND_LABELS: Record<AiCreditKind, string> = {
  title: "Product Title",
  category: "Category Suggestion",
  description: "Product Description",
  recommendations: "Recommendations",
  seo: "SEO Optimization",
  pricing: "Pricing Assistant",
  image_extract: "Image Enhancer & Extraction",
  marketing: "Marketing Campaign",
  social: "Social Captions",
  website_design: "Storefront Design AI",
};

type PlanRow = {
  id: string;
  name: string;
  priceMonthlyInr: number;
  priceYearlyInr: number;
  productLimit: number | null;
  orderLimit: number | null;
  storageMb: number;
  aiLimit: number;
  features: string[];
};

function PlanEditorCard({
  plan,
  onSave,
}: {
  plan: PlanRow;
  onSave: (next: PlanRow) => Promise<void>;
}) {
  const [name, setName] = useState(plan.name);
  const [monthlyInr, setMonthlyInr] = useState(String(plan.priceMonthlyInr));
  const [yearlyInr, setYearlyInr] = useState(String(plan.priceYearlyInr));
  const [productLimit, setProductLimit] = useState(plan.productLimit === null ? "" : String(plan.productLimit));
  const [orderLimit, setOrderLimit] = useState(plan.orderLimit === null ? "" : String(plan.orderLimit));
  const [storageMb, setStorageMb] = useState(String(plan.storageMb));
  const [aiLimit, setAiLimit] = useState(String(plan.aiLimit));
  const [features, setFeatures] = useState<string[]>(plan.features);
  const [saving, setSaving] = useState(false);

  function toggleFeature(key: string) {
    setFeatures((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function submit() {
    setSaving(true);
    try {
      await onSave({
        id: plan.id,
        name: name.trim() || plan.name,
        priceMonthlyInr: Math.max(0, Number(monthlyInr) || 0),
        priceYearlyInr: Math.max(0, Number(yearlyInr) || 0),
        productLimit: productLimit.trim() === "" ? null : Math.max(1, Math.round(Number(productLimit) || 1)),
        orderLimit: orderLimit.trim() === "" ? null : Math.max(1, Math.round(Number(orderLimit) || 1)),
        storageMb: Math.max(10, Math.round(Number(storageMb) || 100)),
        aiLimit: Math.max(-1, Math.round(Number(aiLimit) || 0)),
        features,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sv-panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#8EB69B]">{plan.id}</p>
          <h3 className="text-base font-semibold text-white">{plan.name}</h3>
        </div>
        <Button size="sm" onClick={() => void submit()} disabled={saving}>
          {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
          Save {plan.name}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-xs">Display name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Monthly price (₹)</Label>
          <Input type="number" min={0} value={monthlyInr} onChange={(e) => setMonthlyInr(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Yearly price (₹)</Label>
          <Input type="number" min={0} value={yearlyInr} onChange={(e) => setYearlyInr(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Product limit (blank = Unlimited)</Label>
          <Input type="number" min={1} placeholder="Unlimited" value={productLimit} onChange={(e) => setProductLimit(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Order limit / mo (blank = Unlimited)</Label>
          <Input type="number" min={1} placeholder="Unlimited" value={orderLimit} onChange={(e) => setOrderLimit(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Storage limit (MB)</Label>
          <Input type="number" min={10} value={storageMb} onChange={(e) => setStorageMb(e.target.value)} />
        </div>
        <div className="space-y-1 sm:col-span-2 lg:col-span-3">
          <Label className="text-xs">AI credits / month (-1 = Unlimited, 0 = Locked)</Label>
          <Input type="number" min={-1} value={aiLimit} onChange={(e) => setAiLimit(e.target.value)} className="max-w-xs" />
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-xs">Enabled plan capabilities</Label>
        <div className="flex flex-wrap gap-2">
          {PLAN_FEATURES.map((feat) => {
            const on = features.includes(feat.key);
            return (
              <button
                key={feat.key}
                type="button"
                onClick={() => toggleFeature(feat.key)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  on
                    ? "border-[#8EB69B] bg-[#235347]/70 text-white"
                    : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {feat.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function AdminWorkspace() {
  const client = useQueryClient();
  const fetchOverview = useServerFn(getAdminDashboardOverview);
  const toggleStoreFn = useServerFn(adminToggleStoreStatus);
  const updatePlanFn = useServerFn(adminUpdatePlan);
  const updateCreditFn = useServerFn(adminUpdateAiCreditConfig);

  const overview = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => fetchOverview(),
    retry: false,
  });

  const [storeQuery, setStoreQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [suspendTarget, setSuspendTarget] = useState<{ ownerId: string; storeName: string; suspend: boolean } | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendBusy, setSuspendBusy] = useState(false);

  const [creditDraft, setCreditDraft] = useState<AiCreditConfig | null>(null);
  const [savingCredits, setSavingCredits] = useState(false);

  const activeCredits = creditDraft ?? overview.data?.aiCreditConfig ?? null;

  const filteredStores = useMemo(() => {
    const q = storeQuery.trim().toLowerCase();
    const rows = overview.data?.stores ?? [];
    if (!q) return rows;
    return rows.filter((s) =>
      [s.storeName, s.storeSlug, s.ownerEmail, s.ownerPhone, s.category, s.city]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [overview.data?.stores, storeQuery]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    const rows = overview.data?.customers ?? [];
    if (!q) return rows;
    return rows.filter((c) =>
      [c.name, c.email, c.phone, c.storeName].join(" ").toLowerCase().includes(q),
    );
  }, [overview.data?.customers, customerQuery]);

  async function confirmStoreToggle() {
    if (!suspendTarget) return;
    setSuspendBusy(true);
    try {
      await toggleStoreFn({
        data: {
          ownerId: suspendTarget.ownerId,
          suspend: suspendTarget.suspend,
          reason: suspendReason.trim(),
        },
      });
      toast.success(suspendTarget.suspend ? `${suspendTarget.storeName} suspended.` : `${suspendTarget.storeName} reactivated.`);
      setSuspendTarget(null);
      setSuspendReason("");
      await client.invalidateQueries({ queryKey: ["admin-overview"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update store status.");
    } finally {
      setSuspendBusy(false);
    }
  }

  async function handleSavePlan(next: PlanRow) {
    try {
      await updatePlanFn({
        data: {
          id: next.id as "free" | "starter" | "growth" | "pro" | "enterprise",
          name: next.name,
          priceMonthlyInr: next.priceMonthlyInr,
          priceYearlyInr: next.priceYearlyInr,
          productLimit: next.productLimit,
          orderLimit: next.orderLimit,
          storageMb: next.storageMb,
          aiLimit: next.aiLimit,
          features: next.features,
        },
      });
      toast.success(`${next.name} plan updated cleanly.`);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-overview"] }),
        client.invalidateQueries({ queryKey: ["public-plans"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save plan.");
    }
  }

  async function handleSaveCredits() {
    if (!activeCredits) return;
    setSavingCredits(true);
    try {
      await updateCreditFn({ data: activeCredits });
      toast.success("AI credit rules updated.");
      setCreditDraft(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-overview"] }),
        client.invalidateQueries({ queryKey: ["public-plans"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update AI credit configuration.");
    } finally {
      setSavingCredits(false);
    }
  }

  if (overview.isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="animate-spin text-[#8EB69B]" />
      </div>
    );
  }

  if (overview.error) {
    return (
      <div className="sv-panel mx-auto max-w-xl py-10 text-center">
        <ShieldAlert className="mx-auto size-10 text-red-400" />
        <h1 className="mt-3 font-display text-2xl font-semibold text-white">Platform Admin Access Required</h1>
        <p className="mt-2 text-sm text-[#8EB69B]">
          {overview.error instanceof Error ? overview.error.message : "You are not authorized to open the central STORVA admin console."}
        </p>
      </div>
    );
  }

  const data = overview.data!;
  const m = data.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#8EB69B]/30 bg-[#163832]/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#DAF1DE]">
            <ShieldCheck className="size-3.5 text-[#8EB69B]" /> Central Admin Console
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold text-white">STORVA Platform Control</h1>
          <p className="mt-1 text-sm text-[#8EB69B]">
            Monitor registered stores, owners, customers, subscriptions, pricing rules, and AI usage across STORVA.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void overview.refetch()}>
          Refresh live data
        </Button>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sv-stat">
          <p className="text-xs text-[#8EB69B]">Registered Stores</p>
          <p className="mt-1 text-2xl font-bold text-white">{m.totalStores}</p>
          <p className="mt-1 text-[11px] text-[#8EB69B]/80">{m.onboardedStores} onboarded · {m.suspendedStores} paused</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs text-[#8EB69B]">Paid Subscriptions</p>
          <p className="mt-1 text-2xl font-bold text-white">{m.activePaidSubscriptions}</p>
          <p className="mt-1 text-[11px] text-[#8EB69B]/80">Active &amp; trialing stores</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs text-[#8EB69B]">Platform Orders (Recent 200)</p>
          <p className="mt-1 text-2xl font-bold text-white">{m.totalOrders}</p>
          <p className="mt-1 text-[11px] text-[#8EB69B]/80">GMV ₹{m.platformRevenue.toLocaleString("en-IN")}</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs text-[#8EB69B]">Store Customers</p>
          <p className="mt-1 text-2xl font-bold text-white">{m.totalCustomers}</p>
          <p className="mt-1 text-[11px] text-[#8EB69B]/80">Across all storefronts</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs text-[#8EB69B]">AI Usage (This Month)</p>
          <p className="mt-1 text-2xl font-bold text-white">{m.aiCreditsUsedThisMonth} cr</p>
          <p className="mt-1 text-[11px] text-[#8EB69B]/80">{m.aiRequestsThisMonth} successful AI runs</p>
        </div>
      </section>

      <Tabs defaultValue="stores" className="space-y-4">
        <TabsList className="flex flex-wrap gap-1">
          <TabsTrigger value="stores" className="gap-1.5"><Store className="size-3.5" /> Stores &amp; Owners</TabsTrigger>
          <TabsTrigger value="plans" className="gap-1.5"><CreditCard className="size-3.5" /> Plans &amp; AI Rules</TabsTrigger>
          <TabsTrigger value="customers" className="gap-1.5"><Users className="size-3.5" /> Customers</TabsTrigger>
          <TabsTrigger value="orders" className="gap-1.5"><BarChart3 className="size-3.5" /> Orders &amp; AI Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="stores" className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search store name, slug, owner email, city..."
              value={storeQuery}
              onChange={(e) => setStoreQuery(e.target.value)}
            />
          </div>

          <div className="sv-panel overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 text-[11px] uppercase tracking-wider text-[#8EB69B]">
                <tr>
                  <th className="px-4 py-3">Store &amp; Subdomain</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Catalog / Orders</th>
                  <th className="px-4 py-3">AI Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {filteredStores.map((s) => (
                  <tr key={s.ownerId} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{s.storeName}</p>
                      <p className="text-[11px] text-[#8EB69B]">{s.storeSlug ? storefrontHost(s.storeSlug) : "No slug yet"} · {s.category}</p>
                    </td>
                    <td className="px-4 py-3 text-[#DAF1DE]">
                      <p>{s.ownerEmail || "—"}</p>
                      <p className="text-[11px] text-[#8EB69B]">{s.ownerPhone || s.city || "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={s.planId === "pro" ? "default" : "secondary"}>{s.planId.toUpperCase()}</Badge>
                      <p className="mt-1 text-[11px] text-muted-foreground">{s.subscriptionStatus}</p>
                    </td>
                    <td className="px-4 py-3 text-[#DAF1DE]">
                      <p>{s.productCount} products</p>
                      <p className="text-[11px] text-[#8EB69B]">{s.orderCount} orders · ₹{s.revenue.toLocaleString("en-IN")}</p>
                    </td>
                    <td className="px-4 py-3 text-[#DAF1DE]">
                      {s.aiCredits} cr ({s.aiRequests} runs)
                    </td>
                    <td className="px-4 py-3">
                      {s.isSuspended ? (
                        <Badge variant="destructive" className="gap-1"><Ban className="size-3" /> Suspended</Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 border-[#8EB69B]/40 text-[#DAF1DE]"><CheckCircle2 className="size-3 text-emerald-400" /> Active</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={s.isSuspended ? "outline" : "destructive"}
                        onClick={() => {
                          setSuspendTarget({ ownerId: s.ownerId, storeName: s.storeName, suspend: !s.isSuspended });
                          setSuspendReason(s.isSuspended ? "" : "Policy / billing review");
                        }}
                      >
                        {s.isSuspended ? "Reactivate" : "Suspend"}
                      </Button>
                    </td>
                  </tr>
                ))}
                {filteredStores.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No matching stores found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="plans" className="space-y-5">
          <div className="grid gap-4">
            {data.plans.map((p) => (
              <PlanEditorCard key={p.id} plan={p} onSave={handleSavePlan} />
            ))}
          </div>

          {activeCredits && (
            <div className="sv-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-[#8EB69B]" />
                  <div>
                    <h3 className="text-base font-semibold text-white">AI Credit &amp; Tool Cost Controls</h3>
                    <p className="text-xs text-[#8EB69B]">Adjust Growth monthly credit quota and credit cost per AI action.</p>
                  </div>
                </div>
                <Button size="sm" onClick={() => void handleSaveCredits()} disabled={savingCredits}>
                  {savingCredits && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                  Save AI credit config
                </Button>
              </div>
              <div className="max-w-xs space-y-1">
                <Label className="text-xs">Growth plan monthly credits</Label>
                <Input
                  type="number"
                  min={10}
                  max={100000}
                  value={activeCredits.growthMonthlyCredits}
                  onChange={(e) =>
                    setCreditDraft({
                      ...activeCredits,
                      growthMonthlyCredits: Math.max(10, Math.round(Number(e.target.value) || 100)),
                    })
                  }
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(Object.keys(CREDIT_KIND_LABELS) as AiCreditKind[]).map((k) => (
                  <div key={k} className="space-y-1">
                    <Label className="text-xs">{CREDIT_KIND_LABELS[k]} (credits)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      value={activeCredits.costs[k]}
                      onChange={(e) =>
                        setCreditDraft({
                          ...activeCredits,
                          costs: {
                            ...activeCredits.costs,
                            [k]: Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))),
                          },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="customers" className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search customer name, email, phone, store..."
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
            />
          </div>

          <div className="sv-panel overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 text-[11px] uppercase tracking-wider text-[#8EB69B]">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Orders</th>
                  <th className="px-4 py-3">Total Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {filteredCustomers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-medium text-white">{c.name}</td>
                    <td className="px-4 py-3 text-[#8EB69B]">{c.storeName}</td>
                    <td className="px-4 py-3 text-[#DAF1DE]">{c.email || c.phone || "—"}</td>
                    <td className="px-4 py-3 text-[#DAF1DE]">{c.ordersCount}</td>
                    <td className="px-4 py-3 font-semibold text-white">₹{c.totalSpent.toLocaleString("en-IN")}</td>
                  </tr>
                ))}
                {filteredCustomers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No customer records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="orders" className="space-y-5">
          <div className="sv-panel space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="size-4 text-[#8EB69B]" /> Monthly AI Usage by Tool
            </h3>
            {data.aiBreakdown.length === 0 ? (
              <p className="text-xs text-muted-foreground">No successful AI generations recorded yet this month.</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {data.aiBreakdown.map((item) => (
                  <div key={item.kind} className="rounded-xl border border-border/50 bg-[#051F20]/45 p-3">
                    <p className="text-xs font-medium text-[#8EB69B]">{item.kind}</p>
                    <p className="mt-1 text-lg font-bold text-white">{item.credits} credits</p>
                    <p className="text-[11px] text-muted-foreground">{item.requests} requests</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sv-panel overflow-x-auto p-0">
            <div className="flex items-center gap-2 border-b border-border/50 px-4 py-3 text-sm font-semibold text-white">
              <ShoppingBag className="size-4 text-[#8EB69B]" /> Recent Platform Orders
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 text-[11px] uppercase tracking-wider text-[#8EB69B]">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Payment / Status</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {data.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-white">#{o.orderNumber}</td>
                    <td className="px-4 py-3 text-[#8EB69B]">{o.storeName}</td>
                    <td className="px-4 py-3 text-[#DAF1DE]">{o.customerName}</td>
                    <td className="px-4 py-3 font-semibold text-white">₹{o.total.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3">
                      <span className="capitalize text-[#DAF1DE]">{o.paymentMethod} ({o.paymentStatus})</span>
                      <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">{o.status}</span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(o.createdAt).toLocaleDateString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(suspendTarget)} onOpenChange={(o) => { if (!o) setSuspendTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-400" />
              {suspendTarget?.suspend ? `Suspend ${suspendTarget.storeName}?` : `Reactivate ${suspendTarget?.storeName}?`}
            </DialogTitle>
            <DialogDescription>
              {suspendTarget?.suspend
                ? "Suspending disables public storefront checkout immediately and notifies the store owner."
                : "Reactivating restores storefront access cleanly and alerts the store owner."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Admin note / reason</Label>
            <Input
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Reason communicated to merchant..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)} disabled={suspendBusy}>Cancel</Button>
            <Button
              variant={suspendTarget?.suspend ? "destructive" : "default"}
              onClick={() => void confirmStoreToggle()}
              disabled={suspendBusy}
            >
              {suspendBusy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
