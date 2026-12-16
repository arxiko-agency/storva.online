import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, CheckCircle2, ChevronDown, Download, Sparkles } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import { PageHeader, panel, StatusBadge } from "@/components/dash";
import { ConfirmDestructiveDialog, GiftCodeDialog, RazorpayCheckoutDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import {
  cancelSubscription,
  createCheckout,
  getBillingOverview,
  recheckSubscriptionActivation,
  redeemSubscriptionCoupon,
  saveAiCreditConfig,
  startTrial,
  verifyCheckout,
} from "@/lib/billing.functions";
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";

const toServerPlan = { Growth: "growth", Pro: "pro", Enterprise: "enterprise" } as const;
const fromServerPlan = (id?: string | null): PlanId =>
  id === "growth" || id === "starter" ? "Growth" : id === "pro" ? "Pro" : id === "enterprise" ? "Enterprise" : "Free";

type PlanId = "Free" | "Growth" | "Pro" | "Enterprise";

const plans: {
  id: PlanId;
  name: string;
  monthly: number;
  popular?: boolean;
  note: string;
  features: string[];
}[] = [
  {
    id: "Free",
    name: "Free",
    monthly: 0,
    note: "Start small with up to 25 products.",
    features: ["Up to 25 products", "UPI & COD checkout", "1 storefront template"],
  },
  {
    id: "Growth",
    name: "Growth",
    monthly: 249,
    popular: true,
    note: "Grow faster with AI design and WhatsApp updates.",
    features: ["Unlimited products", "42+ AI design credits", "WhatsApp order notifications", "Custom domain support"],
  },
  {
    id: "Pro",
    name: "Pro",
    monthly: 899,
    note: "Full control for high-volume Indian brands.",
    features: ["Everything in Growth", "Priority Shiprocket sync", "All 12 storefront templates", "Team access & GST exports"],
  },
  {
    id: "Enterprise",
    name: "Enterprise",
    monthly: 2499,
    note: "Dedicated account manager & bespoke storefronts.",
    features: ["Multi-warehouse fulfillment", "Unlimited AI Studio generations", "Dedicated SLA & WhatsApp green-tick", "Custom ERP & webhook pipelines"],
  },
];

export const Route = createFileRoute("/_dashboard/billing")({
  head: () =>
    pageHead("Subscription & billing", "Manage your STORVA plan, gift codes, usage meters and invoices."),
  component: BillingPage,
});

function BillingPage() {
  const { user } = useAccount();
  const navigate = useNavigate();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const [currentPlan, setCurrentPlan] = useState<PlanId>("Free");
  const [trialActive, setTrialActive] = useState(false);
  const [yearly, setYearly] = useState(false);
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getBillingOverview);
  const createCheckoutFn = useServerFn(createCheckout);
  const verifyCheckoutFn = useServerFn(verifyCheckout);
  const startTrialFn = useServerFn(startTrial);
  const cancelSubFn = useServerFn(cancelSubscription);
  const recheckSubFn = useServerFn(recheckSubscriptionActivation);
  const redeemCouponFn = useServerFn(redeemSubscriptionCoupon);
  const saveAiConfigFn = useServerFn(saveAiCreditConfig);
  const overview = useQuery({
    queryKey: ["billing-overview"],
    queryFn: () => fetchOverview(),
    enabled: Boolean(user && hasSupabaseEnv),
    retry: false,
  });
  useEffect(() => {
    const sub = overview.data?.subscription;
    if (!overview.data) return;
    const active = sub && ["active", "trialing"].includes(sub.status);
    setCurrentPlan(active ? fromServerPlan(sub.plan_id) : "Free");
    setTrialActive(sub?.status === "trialing");
    const cfg = overview.data.entitlements?.creditConfig;
    if (cfg) setAiMonthlyCap(String(cfg.growthMonthlyCredits));
  }, [overview.data]);

  async function payWithRazorpay(plan: (typeof plans)[number]) {
    if (plan.id === "Free") return;
    try {
      const { subscriptionId, keyId } = await createCheckoutFn({
        data: { planId: toServerPlan[plan.id], interval: yearly ? "yearly" : "monthly" },
      });
      const Razorpay = await loadRazorpayCheckout();
      setCheckoutPlan(null);
      const rzp = new Razorpay({
        key: keyId,
        subscription_id: subscriptionId,
        name: "STORVA",
        description: `${plan.name} plan (${yearly ? "Yearly" : "Monthly"})`,
        theme: { color: "#1f4d3a" },
        handler: async (res: { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }) => {
          try {
            await verifyCheckoutFn({
              data: {
                paymentId: res.razorpay_payment_id,
                subscriptionId: res.razorpay_subscription_id,
                signature: res.razorpay_signature,
              },
            });
            await queryClient.invalidateQueries({ queryKey: ["billing-overview"] });
            await queryClient.invalidateQueries({ queryKey: ["ai-entitlements"] });
            toast.success(`Payment verified. ${plan.name} plan is now active.`);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Payment verification failed.");
          }
        },
        modal: { ondismiss: () => toast.message("Payment cancelled. Your plan was not changed.") },
      });
      rzp.on("payment.failed", (r) => toast.error(r.error?.description ?? "Payment failed. Your plan was not changed."));
      rzp.open();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start Razorpay checkout.");
    }
  }
  const [giftCode, setGiftCode] = useState("");
  const [couponTargetPlan, setCouponTargetPlan] = useState<"Growth" | "Pro" | "Enterprise">("Growth");
  const [giftState, setGiftState] = useState<{
    tone: "good" | "bad";
    text: string;
    code?: string;
    plan?: string;
  } | null>(null);

  const [checkoutPlan, setCheckoutPlan] = useState<(typeof plans)[number] | null>(null);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [aiRulesOpen, setAiRulesOpen] = useState(false);
  const [aiMonthlyCap, setAiMonthlyCap] = useState("100");
  const [redeeming, setRedeeming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  const planPrice = (monthly: number) => (yearly ? monthly * 10 : monthly);
  const checkoutAmount = checkoutPlan ? planPrice(checkoutPlan.monthly) : 0;

  const subRecord = overview.data?.subscription as Record<string, unknown> | null | undefined;
  const renewDateRaw =
    typeof subRecord?.["current_period_end"] === "string"
      ? subRecord["current_period_end"]
      : typeof subRecord?.["trial_ends_at"] === "string"
        ? subRecord["trial_ends_at"]
        : null;
  const renewDateLabel = renewDateRaw
    ? new Date(renewDateRaw).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : null;

  const usage = overview.data?.usage;
  const ent = overview.data?.entitlements;
  const serverPlans = overview.data?.plans ?? [];
  const activePlanRow = serverPlans.find((p) => p.id === (usage?.plan_id ?? "free"));
  const productMax = activePlanRow?.product_limit ?? null;
  const orderMax = activePlanRow?.order_limit ?? null;
  const storageMaxMb = activePlanRow?.storage_mb ?? null;
  const storageUsedMb = Math.round(((usage?.storage_bytes ?? 0) / (1024 * 1024)) * 10) / 10;

  const usageMeters = [
    { label: "Products", used: usage?.products ?? 0, max: productMax },
    {
      label: "AI credits",
      used: ent?.aiCreditsUsed ?? usage?.ai_month ?? 0,
      max: ent?.isUnlimitedAi ? null : (ent?.aiCreditsMonthly ?? 0),
    },
    { label: "Orders this month", used: usage?.orders_month ?? 0, max: orderMax },
    { label: "Storage (MB)", used: storageUsedMb, max: storageMaxMb },
  ];

  const realInvoices = overview.data?.invoices ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription & billing"
        description="Transparent pricing for Indian merchants."
      />
      {overview.data?.razorpayStatus?.mode === "test" ? (
        <div role="status" className="mb-4 rounded-lg border border-warning bg-warning-soft px-4 py-3 text-sm">
          Razorpay test mode: payments use test cards or test UPI and no real money is charged. Successful test payments still upgrade this account.
        </div>
      ) : null}

      <section className={`${panel} space-y-5 p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{currentPlan} plan</h2>
              <StatusBadge tone="good">{trialActive ? "14-day Trial Active" : "Active"}</StatusBadge>
              {overview.data?.razorpayStatus?.ready ? (
                <StatusBadge tone="info">
                  <CheckCircle2 className="mr-1 size-3" /> Razorpay connected
                </StatusBadge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {renewDateLabel ? `Current cycle ends ${renewDateLabel}` : "No active paid renewal"}
              {typeof subRecord?.["last_payment_id"] === "string" && subRecord["last_payment_id"]
                ? ` · Payment ID: ${subRecord["last_payment_id"]}`
                : ""}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={rechecking}
                onClick={async () => {
                  setRechecking(true);
                  try {
                    const res = await recheckSubFn();
                    await queryClient.invalidateQueries({ queryKey: ["billing-overview"] });
                    await queryClient.invalidateQueries({ queryKey: ["ai-entitlements"] });
                    if (res.activated) toast.success(res.message);
                    else toast.info(res.message);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Could not recheck subscription status.");
                  } finally {
                    setRechecking(false);
                  }
                }}
              >
                {rechecking ? "Rechecking Razorpay…" : "Payment done but not activated? Recheck"}
              </Button>
            </div>
          </div>

          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = giftCode.trim().toUpperCase();
              if (!clean) return;
              setRedeeming(true);
              try {
                const res = await redeemCouponFn({
                  data: {
                    code: clean,
                    planId: toServerPlan[couponTargetPlan],
                    interval: yearly ? "yearly" : "monthly",
                  },
                });
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ["billing-overview"] }),
                  queryClient.invalidateQueries({ queryKey: ["ai-credits-summary"] }),
                  queryClient.invalidateQueries({ queryKey: ["app-shell-meta"] }),
                  queryClient.invalidateQueries({ queryKey: ["store-plan-usage"] }),
                ]);
                const resObj = res as unknown as {
                  planName?: string;
                  activated_immediately?: boolean;
                  durationDays?: number;
                };
                setGiftState({
                  tone: "good",
                  text: resObj.activated_immediately
                    ? `Code ${clean} activated ${resObj.planName ?? couponTargetPlan} (${resObj.durationDays ?? 30} days).`
                    : `Code ${clean} applied to your store.`,
                  code: clean,
                  plan: resObj.planName ?? couponTargetPlan,
                });
                toast.success(`Gift code ${clean} redeemed`);
                if (resObj.activated_immediately) {
                  void navigate({ to: "/dashboard" });
                }
              } catch (err) {
                setGiftState({
                  tone: "bad",
                  text: err instanceof Error ? err.message : "Could not redeem gift code.",
                });
              } finally {
                setRedeeming(false);
              }
            }}
          >
            <Select
              value={couponTargetPlan}
              onValueChange={(v) => setCouponTargetPlan(v as "Growth" | "Pro" | "Enterprise")}
            >
              <SelectTrigger aria-label="Target plan for gift code" className="w-32 bg-surface">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Growth">Growth</SelectItem>
                <SelectItem value="Pro">Pro</SelectItem>
                <SelectItem value="Enterprise">Enterprise</SelectItem>
              </SelectContent>
            </Select>
            <Input
              aria-label="Redeem gift code"
              placeholder="Enter gift code"
              value={giftCode}
              onChange={(e) => setGiftCode(e.target.value)}
              className="w-44"
            />
            <Button type="submit" variant="outline" disabled={redeeming || !giftCode.trim()}>
              {redeeming ? "Applying…" : "Redeem gift code"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setGiftModalOpen(true)}>
              Verify code modal
            </Button>
            {currentPlan !== "Free" ? (
              <Button
                type="button"
                variant="outline"
                className="text-danger"
                onClick={() => setCancelOpen(true)}
              >
                Cancel subscription
              </Button>
            ) : null}
          </form>
        </div>

        {giftState ? (
          <div
            role="status"
            className={cn(
              "rounded-xl border p-3 text-xs font-medium",
              giftState.tone === "good"
                ? "border-forest/30 bg-forest-soft text-forest"
                : "border-danger/30 bg-danger-soft text-danger",
            )}
          >
            <p>{giftState.text}</p>
            {giftState.tone === "good" ? (
              <p className="mt-1 font-normal text-foreground">
                Target plan: {giftState.plan} · Promo code {giftState.code}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {usageMeters.map((m) => (
            <div key={m.label} className="rounded-lg border p-3.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium">{m.label}</span>
                <span className="text-muted-foreground">
                  {m.used} / {m.max === null ? "∞" : m.max}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-forest"
                  style={{
                    width:
                      m.max && m.max > 0
                        ? `${Math.min(100, Math.round((m.used / m.max) * 100))}%`
                        : "0%",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Available plans</h2>
        <label className="flex items-center gap-2.5 text-sm">
          <span className={cn(!yearly && "font-medium")}>Monthly</span>
          <Switch checked={yearly} onCheckedChange={setYearly} aria-label="Yearly billing" />
          <span className={cn(yearly && "font-medium")}>Yearly</span>
          {yearly ? <StatusBadge tone="good">2 months free</StatusBadge> : null}
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => {
          const isCurrent = p.id === currentPlan;
          const amount = planPrice(p.monthly);
          const actionLabel = isCurrent
            ? "Current plan"
            : p.monthly > plans.find((x) => x.id === currentPlan)!.monthly
              ? "Upgrade"
              : "Downgrade";

          return (
            <section
              key={p.id}
              className={cn(
                panel,
                "flex flex-col p-6",
                p.popular && "border-forest ring-1 ring-forest/20",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{p.name}</h3>
                {p.popular ? <StatusBadge tone="good">Most popular</StatusBadge> : null}
              </div>
              <p className="my-4 text-3xl font-semibold">
                {amount ? inr(amount) : "Free"}
                {amount ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    {yearly ? " / year" : " / mo"}
                  </span>
                ) : null}
              </p>
              <p className="text-sm text-muted-foreground">{p.note}</p>
              <ul className="my-5 flex-1 space-y-2 text-xs">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <Check className="size-3.5 shrink-0 text-forest" />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="space-y-2">
                <Button
                  type="button"
                  disabled={isCurrent}
                  variant={isCurrent ? "outline" : "default"}
                  className={cn("w-full", !isCurrent && "bg-forest text-primary-foreground")}
                  onClick={() => {
                    if (p.monthly === 0) {
                      setCancelOpen(true);
                    } else {
                      setCheckoutPlan(p);
                    }
                  }}
                >
                  {actionLabel}
                </Button>
                {p.id === "Growth" && currentPlan === "Free" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={async () => {
                      try {
                        await startTrialFn({ data: { planId: "growth" } });
                        await queryClient.invalidateQueries({ queryKey: ["billing-overview"] });
                        toast.success("14-day Growth trial started");
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Could not start trial.");
                      }
                    }}
                  >
                    Start 14-day trial
                  </Button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>

      {ent?.canManageAiConfig ? (
        <section className={`${panel} overflow-hidden`}>
          <button
            type="button"
            onClick={() => setAiRulesOpen((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold hover:bg-secondary/30"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="size-4 text-forest" /> Admin AI Credits &amp; Limits
            </span>
            <ChevronDown className={cn("size-4 transition-transform", aiRulesOpen && "rotate-180")} />
          </button>
          {aiRulesOpen ? (
            <div className="grid gap-4 border-t p-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium">Growth monthly AI credit cap</p>
                <Input
                  type="number"
                  value={aiMonthlyCap}
                  onChange={(e) => setAiMonthlyCap(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  size="sm"
                  className="bg-forest text-primary-foreground"
                  onClick={async () => {
                    try {
                      await saveAiConfigFn({
                        data: {
                          growthMonthlyCredits: Number(aiMonthlyCap) || 100,
                          costs: ent.creditConfig.costs,
                        },
                      });
                      await queryClient.invalidateQueries({ queryKey: ["billing-overview"] });
                      toast.success("AI credit limits updated");
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Could not save AI limits");
                    }
                  }}
                >
                  Save AI limits
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={`${panel} overflow-hidden p-5`}>
        <h2 className="font-semibold">Billing history &amp; invoices</h2>
        {realInvoices.length === 0 ? (
          <p className="mt-4 text-xs text-muted-foreground">No subscription invoices yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Plan</th>
                  <th className="py-2 font-medium">Amount</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {realInvoices.map((rawInv) => {
                  const inv = rawInv as Record<string, unknown>;
                  const invId = String(inv["id"] ?? "");
                  const dateLabel =
                    typeof inv["created_at"] === "string"
                      ? new Date(inv["created_at"]).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })
                      : "—";
                  const planLabel = fromServerPlan(
                    typeof inv["plan_id"] === "string" ? inv["plan_id"] : undefined,
                  );
                  const amount = Number(inv["amount"] ?? 0);
                  const status = String(inv["status"] ?? "paid");
                  const url =
                    typeof inv["invoice_url"] === "string"
                      ? inv["invoice_url"]
                      : typeof inv["hosted_url"] === "string"
                        ? inv["hosted_url"]
                        : typeof inv["pdf_url"] === "string"
                          ? inv["pdf_url"]
                          : null;
                  const payRef =
                    typeof inv["razorpay_payment_id"] === "string" ? inv["razorpay_payment_id"] : "";
                  return (
                    <tr key={invId}>
                      <td className="py-3 text-muted-foreground">
                        {dateLabel}
                        {payRef ? (
                          <span className="block font-mono text-[10px] text-muted-foreground">{payRef}</span>
                        ) : null}
                      </td>
                      <td className="py-3 font-medium">{planLabel}</td>
                      <td className="py-3">{inr(amount)}</td>
                      <td className="py-3">
                        <StatusBadge tone={status === "refunded" ? "bad" : status === "paid" ? "good" : "warn"}>
                          {status}
                        </StatusBadge>
                      </td>
                      <td className="py-3 text-right">
                        {url ? (
                          <Button asChild size="sm" variant="outline">
                            <a href={url} target="_blank" rel="noreferrer">
                              <Download className="size-3.5" /> View invoice
                            </a>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Recorded</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RazorpayCheckoutDialog
        open={checkoutPlan !== null}
        onOpenChange={(o) => !o && setCheckoutPlan(null)}
        planName={checkoutPlan?.name ?? ""}
        intervalLabel={yearly ? "Yearly" : "Monthly"}
        amount={checkoutAmount}
        onPay={async () => {
          if (!checkoutPlan) return;
          await payWithRazorpay(checkoutPlan);
        }}
      />

      <GiftCodeDialog
        open={giftModalOpen}
        onOpenChange={setGiftModalOpen}
        onRedeemed={(preview) => {
          if (preview.planId === "pro" || preview.plan === "Pro" || preview.plan === "Premium") setCurrentPlan("Pro");
          else if (preview.planId === "enterprise" || preview.plan === "Enterprise") setCurrentPlan("Enterprise");
          else setCurrentPlan("Growth");
        }}
      />

      <ConfirmDestructiveDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel paid subscription?"
        description="Your store remains active until the end of the current cycle, then moves to Free."
        confirmLabel={cancelling ? "Cancelling…" : "Confirm cancellation"}
        onConfirm={async () => {
          setCancelling(true);
          try {
            await cancelSubFn();
            await queryClient.invalidateQueries({ queryKey: ["billing-overview"] });
            setCancelOpen(false);
            toast.success("Subscription cancelled");
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not cancel subscription");
          } finally {
            setCancelling(false);
          }
        }}
      />
    </div>
  );
}
