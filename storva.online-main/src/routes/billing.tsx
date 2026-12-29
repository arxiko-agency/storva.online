import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Infinity as InfinityIcon,
  Loader2,
  RefreshCw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Ticket,
} from "lucide-react";
import { StoreShell } from "@/components/store-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  cancelSubscription,
  changePlan,
  createCheckout,
  getBillingOverview,
  redeemSubscriptionCoupon,
  saveAiCreditConfig,
  startTrial,
  validateSubscriptionCoupon,
  verifyCheckout,
} from "@/lib/billing.functions";
import {
  DEFAULT_AI_CREDIT_CONFIG,
  FEATURE_LABELS,
  formatINR,
  formatLimit,
  formatStorage,
  planFeatures,
  type AiCreditKind,
  type BillingInterval,
} from "@/lib/plan-rules";
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";
import { toast } from "sonner";

export const Route = createFileRoute("/billing")({
  head: () => ({
    meta: [
      { title: "STORVA — Subscription & billing" },
      { name: "description", content: "Manage your STORVA subscription, monthly usage, invoices and payments." },
      { property: "og:title", content: "STORVA — Subscription & billing" },
      { property: "og:description", content: "Your store plan, usage and payment history in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <StoreShell>
      <Billing />
    </StoreShell>
  ),
});

type RzResult = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };

function Billing() {
  const get = useServerFn(getBillingOverview);
  const trial = useServerFn(startTrial);
  const checkout = useServerFn(createCheckout);
  const verify = useServerFn(verifyCheckout);
  const change = useServerFn(changePlan);
  const cancel = useServerFn(cancelSubscription);
  const saveAiCfg = useServerFn(saveAiCreditConfig);
  const validateCouponFn = useServerFn(validateSubscriptionCoupon);
  const redeemCouponFn = useServerFn(redeemSubscriptionCoupon);

  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["billing"], queryFn: () => get() });
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [busy, setBusy] = useState("");
  const [aiCfgOpen, setAiCfgOpen] = useState(false);
  const [growthCreditsDraft, setGrowthCreditsDraft] = useState(String(DEFAULT_AI_CREDIT_CONFIG.growthMonthlyCredits));
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [cfgSaving, setCfgSaving] = useState(false);

  // Coupon redemption state
  const [couponCode, setCouponCode] = useState("");
  const [couponPlanId, setCouponPlanId] = useState<"growth" | "pro" | "enterprise">("pro");
  const [couponChecking, setCouponChecking] = useState(false);
  const [couponRedeeming, setCouponRedeeming] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [couponPreview, setCouponPreview] = useState<Awaited<ReturnType<typeof validateCouponFn>> | null>(null);

  useEffect(() => {
    const cfg = data?.entitlements?.creditConfig;
    if (!cfg) return;
    setGrowthCreditsDraft(String(cfg.growthMonthlyCredits));
    setCostDrafts(Object.fromEntries(Object.entries(cfg.costs).map(([k, v]) => [k, String(v)])));
  }, [data?.entitlements?.creditConfig]);

  const plan = data?.plans.find((p) => p.id === data.usage.plan_id);
  const sub = data?.subscription;

  function refreshEntitlementCaches() {
    return Promise.all([
      client.invalidateQueries({ queryKey: ["billing"] }),
      client.invalidateQueries({ queryKey: ["ai-credits"] }),
      client.invalidateQueries({ queryKey: ["ai-history"] }),
      client.invalidateQueries({ queryKey: ["ai-design-sessions"] }),
      client.invalidateQueries({ queryKey: ["ai-design-session"] }),
      client.invalidateQueries({ queryKey: ["theme-editor"] }),
      client.invalidateQueries({ queryKey: ["analytics"] }),
    ]);
  }

  async function action(id: string, mode: "trial" | "subscribe") {
    if (id === "free") return;
    setBusy(id);
    try {
      if (mode === "trial") {
        await trial({ data: { planId: id } });
        toast.success("Your trial is active.");
      } else if (sub?.razorpay_subscription_id && ["active", "past_due"].includes(sub.status)) {
        const result = await change({ data: { planId: id, interval } });
        toast.success(result.applied === "now" ? "Plan changed." : "Plan change scheduled for renewal.");
      } else {
        const Rz = await loadRazorpayCheckout();
        const result = await checkout({ data: { planId: id, interval } });
        const instance = new Rz({
          key: result.keyId,
          subscription_id: result.subscriptionId,
          name: "STORVA",
          description: `${id} · ${interval}`,
          handler: async (response: RzResult) => {
            try {
              await verify({
                data: {
                  paymentId: response.razorpay_payment_id,
                  subscriptionId: response.razorpay_subscription_id,
                  signature: response.razorpay_signature,
                },
              });
              toast.success("Payment verified — paid plan features unlocked.");
              await Promise.all([refreshEntitlementCaches(), refetch()]);
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Payment verification failed.");
            } finally {
              setBusy("");
            }
          },
          modal: { ondismiss: () => setBusy("") },
        });
        instance.on("payment.failed", (r) => {
          setBusy("");
          toast.error(r.error?.description ?? "Payment failed. Update your payment method and try again.");
        });
        instance.open();
      }
      await refreshEntitlementCaches();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update your subscription.");
    } finally {
      setBusy("");
    }
  }

  async function handleValidateCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCouponError("");
    setCouponPreview(null);
    if (!couponCode.trim()) return;
    setCouponChecking(true);
    try {
      const res = await validateCouponFn({
        data: { code: couponCode, planId: couponPlanId, interval },
      });
      setCouponPreview(res);
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Could not validate coupon code.");
    } finally {
      setCouponChecking(false);
    }
  }

  async function handleRedeemCoupon() {
    if (!couponCode.trim()) return;
    setCouponRedeeming(true);
    setCouponError("");
    try {
      const res = await redeemCouponFn({
        data: { code: couponCode, planId: couponPlanId, interval },
      });
      setCouponCode("");
      setCouponPreview(null);
      await refreshEntitlementCaches();
      if (res.activated_immediately) {
        toast.success(`Coupon ${res.code} redeemed! Your ${res.plan_id.toUpperCase()} plan is now active.`);
      } else {
        toast.success(
          `Coupon ${res.code} applied (final payable: ${formatINR(res.final_amount_paise)}). Complete subscription checkout to activate.`,
        );
      }
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Could not redeem coupon.");
    } finally {
      setCouponRedeeming(false);
    }
  }

  if (isPending) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading subscription plans">
        <div className="sv-card space-y-2">
          <div className="sv-skel h-4 w-44" />
          <div className="sv-skel h-7 w-64" />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-stat space-y-2.5">
              <div className="sv-skel h-3 w-24" />
              <div className="sv-skel h-7 w-20" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl py-12 text-center">
        <div role="alert" className="sv-card space-y-4 border-[#FECACA] bg-[#FEF2F2] p-8">
          <AlertTriangle className="mx-auto size-8 text-[#991B1B]" />
          <div>
            <p className="font-semibold text-[#1A1A1A]">Could not load billing details</p>
            <p className="mt-1 text-sm text-[#991B1B]">{error?.message ?? "Billing information is unavailable right now."}</p>
          </div>
          <Button variant="outline" onClick={() => void refetch()}>
            <RefreshCw className="size-4" />
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const rzStatus = data.razorpayStatus;
  const ent = data.entitlements;
  const isUnlimitedAi = Boolean(ent?.isUnlimitedAi);
  const resetDate = ent?.aiResetAt
    ? new Date(ent.aiResetAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
    : "";
  const usageItems = [
    {
      name: "Products",
      used: data.usage.products,
      limit: plan?.product_limit ?? null,
      displayUsed: data.usage.products.toLocaleString("en-IN"),
      displayLimit: formatLimit(plan?.product_limit ?? null),
    },
    {
      name: "Orders this month",
      used: data.usage.orders_month,
      limit: plan?.order_limit ?? null,
      displayUsed: data.usage.orders_month.toLocaleString("en-IN"),
      displayLimit: formatLimit(plan?.order_limit ?? null),
    },
    {
      name: "Storage",
      used: Math.round((data.usage.storage_bytes ?? 0) / 1024 / 1024),
      limit: plan?.storage_mb ?? null,
      displayUsed: `${Math.round((data.usage.storage_bytes ?? 0) / 1024 / 1024)} MB`,
      displayLimit: formatStorage(plan?.storage_mb ?? 0),
    },
    isUnlimitedAi
      ? { name: "AI Studio access", used: 0, limit: null, displayUsed: "Unlimited", displayLimit: "No monthly cap" }
      : ent?.aiStudioAllowed
        ? {
            name: `AI credits (Resets ${resetDate})`,
            used: ent.aiCreditsUsed,
            limit: ent.aiCreditsMonthly,
            displayUsed: `${ent.aiCreditsRemaining ?? 0} left`,
            displayLimit: `${(ent.aiCreditsMonthly ?? 500).toLocaleString("en-IN")} / mo`,
          }
        : { name: "AI Studio credits", used: 0, limit: 0, displayUsed: "Locked", displayLimit: "Growth+ (₹249)" },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">Plan &amp; Billing</h1>
          <p className="mt-0.5 text-xs text-[#616161] sm:text-sm">Manage your subscription, usage quotas, gift codes, and invoices.</p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg border border-[#E3E3E3] bg-white p-1">
          <Button size="sm" variant={interval === "monthly" ? "default" : "ghost"} onClick={() => { setInterval("monthly"); setCouponPreview(null); }}>
            Monthly
          </Button>
          <Button size="sm" variant={interval === "yearly" ? "default" : "ghost"} onClick={() => { setInterval("yearly"); setCouponPreview(null); }}>
            Yearly
            <span className="ml-1.5 rounded-full bg-[#F1F2F4] px-1.5 py-0.5 text-[10px] font-semibold text-[#1A1A1A]">
              Save 17%
            </span>
          </Button>
        </div>
      </header>

      {/* Current Subscription Summary */}
      <section className="sv-card flex flex-wrap items-center justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-semibold text-[#1A1A1A]">{plan?.name ?? "Free"} plan</h2>
            <span className="sv-pill sv-pill-neutral capitalize">
              {sub?.status ?? "free"}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#616161]">
            {sub?.cancel_at_period_end ? "Cancels at end of billing period" : "Active merchant subscription"}
            {sub?.pending_plan_id ? ` · Switching to ${sub.pending_plan_id} at renewal` : ""}
          </p>
          {((sub?.trial_ends_at && sub.status === "trialing") || sub?.current_period_end) && (
            <p className="mt-1 text-xs font-medium text-[#616161]">
              {sub.status === "trialing" ? "Trial ends" : "Current period ends"}:{" "}
              {new Date(sub.status === "trialing" ? (sub.trial_ends_at ?? "") : (sub.current_period_end ?? "")).toLocaleDateString("en-IN", { dateStyle: "medium" })}
            </p>
          )}
        </div>
        {sub && ["active", "trialing", "past_due"].includes(sub.status) && !sub.cancel_at_period_end && (
          <Button
            variant="outline"
            onClick={async () => {
              if (!window.confirm("Cancel your subscription? Active paid access remains until the current period ends.")) return;
              try {
                await cancel();
                void client.invalidateQueries({ queryKey: ["billing"] });
                toast.success("Subscription cancelled.");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Cancellation failed.");
              }
            }}
          >
            Cancel subscription
          </Button>
        )}
      </section>

      {/* Single-Use Subscription Coupon / Gift Code Redemption */}
      <section className="sv-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#1A1A1A]">
              <Ticket className="size-4 text-[#616161]" />
              Redeem a gift or coupon code
            </h2>
            <p className="mt-1 text-xs text-[#616161]">
              Enter a single-use promo or partner voucher code. 100% waiver coupons unlock your selected plan immediately.
            </p>
          </div>

          <form onSubmit={(e) => void handleValidateCoupon(e)} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Coupon target plan"
              className="h-9 rounded-md border border-[#E3E3E3] bg-white px-2.5 text-xs font-medium text-[#1A1A1A]"
              value={couponPlanId}
              onChange={(e) => {
                setCouponPlanId(e.target.value as "growth" | "pro" | "enterprise");
                setCouponPreview(null);
              }}
            >
              <option value="growth">Growth ({interval})</option>
              <option value="pro">Premium ({interval})</option>
              <option value="enterprise">Enterprise ({interval})</option>
            </select>
            <Input
              aria-label="Coupon code"
              value={couponCode}
              onChange={(e) => {
                setCouponCode(e.target.value.toUpperCase());
                setCouponError("");
                setCouponPreview(null);
              }}
              placeholder="STORVA-XXXX-XXXX"
              className="h-9 w-48 border-[#E3E3E3] bg-white font-mono text-xs uppercase text-[#1A1A1A] placeholder:text-[#8A8A8A]"
              maxLength={40}
            />
            <Button type="submit" size="sm" variant="outline" disabled={couponChecking || !couponCode.trim()}>
              {couponChecking && <Loader2 className="animate-spin" />}
              Verify code
            </Button>
          </form>
        </div>

        {couponError && (
          <p role="alert" className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
            {couponError}
          </p>
        )}

        {couponPreview && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-4">
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#1A1A1A]">
                Code <span className="font-mono">{couponPreview.code}</span> verified · {couponPreview.offerLabel}
              </p>
              <p className="text-[#616161]">
                Original: <span className="line-through">{formatINR(couponPreview.originalAmountPaise)}</span> · Discount:{" "}
                <strong className="text-[#0D6832]">−{formatINR(couponPreview.discountAmountPaise)}</strong> · Payable:{" "}
                <strong className="text-[#1A1A1A]">{formatINR(couponPreview.finalAmountPaise)}</strong>
              </p>
            </div>
            <Button size="sm" disabled={couponRedeeming} onClick={() => void handleRedeemCoupon()}>
              {couponRedeeming && <Loader2 className="animate-spin" />}
              {couponPreview.isFreeActivation ? "Activate Plan Free Now" : "Redeem Coupon"}
            </Button>
          </div>
        )}
      </section>

      {/* Honest Razorpay Configuration & Webhook Diagnostics */}
      {(!data.paymentsConfigured || !rzStatus?.webhookConfigured) && (
        <section role="status" className="sv-card">
          <div className="flex flex-wrap items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-[#616161]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#1A1A1A]">
                {!data.paymentsConfigured ? "Razorpay payments are not configured yet" : "Razorpay webhook secret is not configured"}
              </p>
              <p className="mt-1 text-xs text-[#616161]">
                {!data.paymentsConfigured
                  ? "Free access, trials, and 100% single-use coupon activations work normally. Paid Razorpay upgrades stay disabled until API credentials are configured."
                  : "Checkout credentials are active, but server webhook verification (RAZORPAY_WEBHOOK_SECRET) is missing for automated renewal updates."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {[
                  { label: "RAZORPAY_KEY_ID", ok: rzStatus?.hasKeyId ?? false },
                  { label: "RAZORPAY_KEY_SECRET", ok: rzStatus?.hasKeySecret ?? false },
                  { label: "RAZORPAY_WEBHOOK_SECRET", ok: rzStatus?.hasWebhookSecret ?? false },
                ].map((item) => (
                  <span
                    key={item.label}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] ${
                      item.ok ? "sv-pill sv-pill-success" : "sv-pill sv-pill-danger"
                    }`}
                  >
                    {item.ok ? <CheckCircle2 className="size-3" /> : <AlertTriangle className="size-3" />}
                    {item.label}: {item.ok ? "Set" : "Missing"}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {sub?.last_payment_error && (
        <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {sub.last_payment_error}
          {sub.razorpay_short_url && (
            <Button variant="link" asChild>
              <a href={sub.razorpay_short_url} target="_blank" rel="noreferrer">
                Update payment method
                <ExternalLink />
              </a>
            </Button>
          )}
        </div>
      )}

      {/* Monthly Usage & Quota Meters */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {usageItems.map((u) => {
          const pctUsed = u.limit && u.limit > 0 ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
          return (
            <div key={u.name} className="sv-stat flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#616161]">{u.name}</p>
                <p className="mt-2 text-2xl font-semibold text-[#1A1A1A]">
                  {u.displayUsed}
                  <span className="text-sm font-normal text-[#616161]"> / {u.displayLimit}</span>
                </p>
              </div>
              {u.limit !== null && (
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1F2F4]">
                    <div
                      className={`h-full rounded-full ${pctUsed >= 90 ? "bg-[#991B1B]" : "bg-[#1A1A1A]"}`}
                      style={{ width: `${pctUsed}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#616161]">{pctUsed}% of quota</p>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Plan Comparison Cards */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#1A1A1A]">Available plans</h2>
          <p className="text-xs text-[#616161]">All prices in INR · instant limit unlock upon upgrade</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.plans.map((p) => {
            const isCurrent = p.id === plan?.id;
            const isPro = p.id === "pro";
            return (
              <article
                key={p.id}
                className={`sv-card relative flex flex-col ${
                  isCurrent ? "border-[#1A1A1A] ring-1 ring-[#1A1A1A]" : isPro ? "border-[#C9CCCF]" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#1A1A1A]">{p.name}</h3>
                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#1A1A1A] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                      <Check className="size-3" /> Current
                    </span>
                  ) : isPro ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-0.5 text-[10px] font-semibold text-[#1A1A1A]">
                      <Sparkles className="size-3" /> Popular
                    </span>
                  ) : null}
                </div>

                <p className="mt-4 text-3xl font-semibold text-[#1A1A1A]">
                  {formatINR(interval === "monthly" ? p.price_monthly : p.price_yearly)}
                </p>
                <p className="mt-0.5 text-xs text-[#616161]">per {interval === "monthly" ? "month" : "year"}</p>

                <ul className="my-5 space-y-2 text-xs text-[#1A1A1A]">
                  <li className="flex items-center gap-2 font-medium">
                    <Check className="size-4 shrink-0 text-[#1A1A1A]" />
                    {formatLimit(p.product_limit)} products
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="size-4 shrink-0 text-[#616161]" />
                    {formatLimit(p.order_limit)} orders / month
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="size-4 shrink-0 text-[#616161]" />
                    {formatStorage(p.storage_mb)} media storage
                  </li>
                  <li className="flex items-center gap-2">
                    {p.ai_limit < 0 ? (
                      <InfinityIcon className="size-4 shrink-0 text-[#616161]" />
                    ) : (
                      <Check className="size-4 shrink-0 text-[#616161]" />
                    )}
                    {p.ai_limit < 0
                      ? "Unlimited AI Studio usage"
                      : p.ai_limit === 0
                        ? "AI Studio locked (Growth+)"
                        : `${p.ai_limit.toLocaleString("en-IN")} AI credits / month`}
                  </li>
                  {planFeatures(p).map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-[#616161]" />
                      <span>{FEATURE_LABELS[f]}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto space-y-2">
                  {p.id !== "free" && (
                    <Button
                      className="w-full"
                      disabled={!!busy || !data.paymentsConfigured || (p.id === sub?.plan_id && interval === sub.billing_interval)}
                      onClick={() => action(p.id, "subscribe")}
                    >
                      <CreditCard />
                      {busy === p.id
                        ? "Please wait…"
                        : !data.paymentsConfigured
                          ? "Setup Razorpay to subscribe"
                          : sub?.razorpay_subscription_id
                            ? "Change plan"
                            : "Subscribe"}
                    </Button>
                  )}
                  {p.id !== "free" && !sub?.trial_used && !["active", "past_due"].includes(sub?.status ?? "") && (
                    <Button variant="outline" className="w-full" disabled={!!busy} onClick={() => action(p.id, "trial")}>
                      Start {p.trial_days}-day trial
                    </Button>
                  )}
                  {p.id === "free" && (
                    <p className="rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] px-3 py-2 text-center text-xs text-[#616161]">
                      {plan?.id === "free" ? "Active free plan" : "Default fallback after paid access ends"}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Admin Configurable AI Credits & Limits */}
      {ent?.canManageAiConfig && (
        <section className="sv-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#1A1A1A]">
                <SlidersHorizontal className="size-4 text-[#616161]" />
                Admin AI Credits &amp; Limits Configuration
              </h2>
              <p className="mt-0.5 text-xs text-[#616161]">
                Configure monthly Growth plan AI credits (default 500) and per-operation credit deductions.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setAiCfgOpen((v) => !v)}>
              {aiCfgOpen ? "Hide settings" : "Configure limits"}
            </Button>
          </div>
          {aiCfgOpen && (
            <form
              className="mt-5 grid gap-4 border-t border-[#E3E3E3] pt-5 sm:grid-cols-2 lg:grid-cols-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setCfgSaving(true);
                try {
                  const costs = Object.fromEntries(
                    (Object.keys(DEFAULT_AI_CREDIT_CONFIG.costs) as AiCreditKind[]).map((k) => [
                      k,
                      Math.max(1, Math.min(50, Math.round(Number(costDrafts[k] ?? DEFAULT_AI_CREDIT_CONFIG.costs[k])))),
                    ]),
                  );
                  await saveAiCfg({
                    data: {
                      growthMonthlyCredits: Math.max(10, Math.min(100000, Math.round(Number(growthCreditsDraft || 500)))),
                      costs,
                    },
                  });
                  await client.invalidateQueries({ queryKey: ["billing"] });
                  await client.invalidateQueries({ queryKey: ["ai-credits"] });
                  toast.success("AI credit limits updated.");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Could not save AI credit configuration.");
                } finally {
                  setCfgSaving(false);
                }
              }}
            >
              <label className="grid gap-1 text-xs font-medium text-[#1A1A1A]">
                <span>Growth monthly AI credits</span>
                <Input type="number" min={10} max={100000} value={growthCreditsDraft} onChange={(e) => setGrowthCreditsDraft(e.target.value)} />
              </label>
              {(Object.keys(DEFAULT_AI_CREDIT_CONFIG.costs) as AiCreditKind[]).map((k) => (
                <label key={k} className="grid gap-1 text-xs font-medium capitalize text-[#1A1A1A]">
                  <span>{k.replace("_", " ")} cost (credits)</span>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={costDrafts[k] ?? String(DEFAULT_AI_CREDIT_CONFIG.costs[k])}
                    onChange={(e) => setCostDrafts((prev) => ({ ...prev, [k]: e.target.value }))}
                  />
                </label>
              ))}
              <div className="flex items-end sm:col-span-2 lg:col-span-4">
                <Button type="submit" size="sm" disabled={cfgSaving}>
                  <Save className="size-3.5" />
                  {cfgSaving ? "Saving…" : "Save AI credit limits"}
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Billing History & Invoices */}
      <section className="sv-card">
        <h2 className="text-base font-semibold text-[#1A1A1A]">Billing history &amp; invoices</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead className="border-b border-[#E3E3E3] text-xs font-medium text-[#616161]">
              <tr>
                <th className="py-2.5">Date</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E3E3]">
              {data.invoices.map((i) => (
                <tr key={i.id}>
                  <td className="py-3 text-[#616161]">{new Date(i.created_at).toLocaleDateString("en-IN")}</td>
                  <td className="capitalize text-[#1A1A1A]">{i.plan_id}</td>
                  <td className="font-medium text-[#1A1A1A]">{formatINR(i.amount)}</td>
                  <td className="text-[#1A1A1A]">
                    {i.status}
                    {i.failure_reason && <p className="text-xs text-[#991B1B]">{i.failure_reason}</p>}
                  </td>
                  <td>
                    {i.invoice_url ? (
                      <Button variant="link" asChild>
                        <a href={i.invoice_url} target="_blank" rel="noreferrer">
                          Open
                          <ExternalLink />
                        </a>
                      </Button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.invoices.length && (
            <div className="sv-empty-box my-4 py-8">
              <p className="text-sm font-medium text-[#1A1A1A]">No billing transactions yet</p>
              <p className="mt-1 text-xs text-[#616161]">Invoices, coupon redemptions, and payment receipts appear here.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
