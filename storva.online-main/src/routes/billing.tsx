import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, CreditCard, ExternalLink, RefreshCw, ShieldAlert, CheckCircle2, Sparkles, AlertTriangle, Infinity as InfinityIcon, SlidersHorizontal, Save } from "lucide-react";
import { StoreShell } from "@/components/store-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBillingOverview, startTrial, createCheckout, verifyCheckout, changePlan, cancelSubscription, saveAiCreditConfig } from "@/lib/billing.functions";
import { formatINR, formatStorage, formatLimit, FEATURE_LABELS, planFeatures, type BillingInterval, type AiCreditKind, DEFAULT_AI_CREDIT_CONFIG } from "@/lib/plan-rules";
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";
import { toast } from "sonner";

export const Route = createFileRoute("/billing")({ head: () => ({ meta: [{ title: "STORVA — Subscription & billing" }, { name: "description", content: "Manage your STORVA subscription, monthly usage, invoices and payments." }, { property: "og:title", content: "STORVA — Subscription & billing" }, { property: "og:description", content: "Your store plan, usage and payment history in one place." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }), component: () => <StoreShell><Billing /></StoreShell> });

type RzResult = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };

function Billing() {
  const get=useServerFn(getBillingOverview),trial=useServerFn(startTrial),checkout=useServerFn(createCheckout),verify=useServerFn(verifyCheckout),change=useServerFn(changePlan),cancel=useServerFn(cancelSubscription),saveAiCfg=useServerFn(saveAiCreditConfig);
  const client=useQueryClient();
  const {data,error,isPending,refetch}=useQuery({queryKey:["billing"],queryFn:()=>get()});
  const [interval,setInterval]=useState<BillingInterval>("monthly");
  const [busy,setBusy]=useState("");
  const [aiCfgOpen, setAiCfgOpen] = useState(false);
  const [growthCreditsDraft, setGrowthCreditsDraft] = useState(String(DEFAULT_AI_CREDIT_CONFIG.growthMonthlyCredits));
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [cfgSaving, setCfgSaving] = useState(false);

  useEffect(() => {
    const cfg = data?.entitlements?.creditConfig;
    if (!cfg) return;
    setGrowthCreditsDraft(String(cfg.growthMonthlyCredits));
    setCostDrafts(Object.fromEntries(Object.entries(cfg.costs).map(([k, v]) => [k, String(v)])));
  }, [data?.entitlements?.creditConfig]);

  const plan=data?.plans.find(p=>p.id===data.usage.plan_id);
  const sub=data?.subscription;
  async function action(id:string, mode:"trial"|"subscribe") {
    if(id==="free") return;
    setBusy(id);
    try {
      if(mode==="trial") { await trial({data:{planId:id}});toast.success("Your trial is active."); }
      else if(sub?.razorpay_subscription_id && ["active","past_due"].includes(sub.status)) { const result=await change({data:{planId:id,interval}});toast.success(result.applied === "now" ? "Plan changed." : "Plan change scheduled for renewal."); }
      else {
        const Rz = await loadRazorpayCheckout();
        const result=await checkout({data:{planId:id,interval}});
        const instance=new Rz({ key:result.keyId,subscription_id:result.subscriptionId,name:"STORVA",description:`${id} · ${interval}`,handler:async (response:RzResult)=>{try{await verify({data:{paymentId:response.razorpay_payment_id,subscriptionId:response.razorpay_subscription_id,signature:response.razorpay_signature}});toast.success("Payment verified.");client.invalidateQueries({queryKey:["billing"]});}catch(e){toast.error(e instanceof Error?e.message:"Payment verification failed.");}},modal:{ondismiss:()=>setBusy("")} });
        instance.on("payment.failed",r=>toast.error(r.error?.description??"Payment failed. Update your payment method and try again."));instance.open();
      }
      client.invalidateQueries({queryKey:["billing"]});
    }catch(e){toast.error(e instanceof Error?e.message:"Could not update your subscription.");}finally{setBusy("");}
  }
  if (isPending) {
    return (
      <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8" aria-busy="true" aria-label="Loading subscription plans">
        <div className="space-y-2">
          <div className="sv-skel h-4 w-44" />
          <div className="sv-skel h-9 w-64" />
        </div>
        <div className="sv-skel mt-8 h-24 w-full rounded-2xl" />
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-card space-y-2.5">
              <div className="sv-skel h-3 w-24" />
              <div className="sv-skel h-7 w-20" />
            </div>
          ))}
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-card h-80 space-y-4">
              <div className="sv-skel h-6 w-28" />
              <div className="sv-skel h-8 w-32" />
              <div className="sv-skel h-36 w-full" />
            </div>
          ))}
        </div>
      </main>
    );
  }
  if (error || !data) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 text-center">
        <div role="alert" className="sv-card space-y-4 border-red-400/35 bg-red-950/35 p-8">
          <AlertTriangle className="mx-auto size-8 text-red-300" />
          <div>
            <p className="font-semibold text-white">Could not load billing details</p>
            <p className="mt-1 text-sm text-red-200">{error?.message ?? "Billing information is unavailable right now."}</p>
          </div>
          <Button variant="outline" onClick={() => void refetch()}>
            <RefreshCw className="size-4" />
            Try again
          </Button>
        </div>
      </main>
    );
  }

  const rzStatus = data.razorpayStatus;
  const ent = data.entitlements;
  const isUnlimitedAi = Boolean(ent?.isUnlimitedAi);
  const resetDate = ent?.aiResetAt
    ? new Date(ent.aiResetAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
    : "";
  const usageItems = [
    { name: "Products", used: data.usage.products, limit: plan?.product_limit ?? null, displayUsed: data.usage.products.toLocaleString("en-IN"), displayLimit: formatLimit(plan?.product_limit ?? null) },
    { name: "Orders this month", used: data.usage.orders_month, limit: plan?.order_limit ?? null, displayUsed: data.usage.orders_month.toLocaleString("en-IN"), displayLimit: formatLimit(plan?.order_limit ?? null) },
    { name: "Storage", used: Math.round((data.usage.storage_bytes ?? 0) / 1024 / 1024), limit: plan?.storage_mb ?? null, displayUsed: `${Math.round((data.usage.storage_bytes ?? 0) / 1024 / 1024)} MB`, displayLimit: formatStorage(plan?.storage_mb ?? 0) },
    isUnlimitedAi
      ? { name: "AI Studio access", used: 0, limit: null, displayUsed: "Unlimited", displayLimit: "No monthly cap" }
      : ent?.aiStudioAllowed
        ? { name: `AI credits (Resets ${resetDate})`, used: ent.aiCreditsUsed, limit: ent.aiCreditsMonthly, displayUsed: `${ent.aiCreditsRemaining ?? 0} left`, displayLimit: `${(ent.aiCreditsMonthly ?? 500).toLocaleString("en-IN")} / mo` }
        : { name: "AI Studio credits", used: 0, limit: 0, displayUsed: "Locked", displayLimit: "Growth+ (₹249)" },
  ];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-[#8EB69B]">STORVA / YOUR SUBSCRIPTION</p>
          <h1 className="font-display text-3xl font-semibold text-white sm:text-4xl">Subscription &amp; billing</h1>
        </div>
        <div className="inline-flex items-center gap-1 rounded-xl border border-[#8EB69B]/25 bg-[#0B2B26]/80 p-1">
          <Button size="sm" variant={interval === "monthly" ? "default" : "ghost"} onClick={() => setInterval("monthly")}>Monthly</Button>
          <Button size="sm" variant={interval === "yearly" ? "default" : "ghost"} onClick={() => setInterval("yearly")}>
            Yearly
            <span className="ml-1.5 rounded-full bg-[#DAF1DE] px-1.5 py-0.5 text-[10px] font-bold text-[#051F20]">Save 17%</span>
          </Button>
        </div>
      </div>

      {/* Current Subscription Summary Banner */}
      <section className="sv-card mt-8 flex flex-wrap items-center justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-2xl font-semibold text-white">{plan?.name ?? "Free"} plan</h2>
            <span className="rounded-full border border-[#8EB69B]/35 bg-[#235347]/70 px-2.5 py-0.5 text-xs font-semibold capitalize text-[#DAF1DE]">
              {sub?.status ?? "free"}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#8EB69B]">
            {sub?.cancel_at_period_end ? "Cancels at end of billing period" : "Active merchant subscription"}
            {sub?.pending_plan_id ? ` · Switching to ${sub.pending_plan_id} at renewal` : ""}
          </p>
          {((sub?.trial_ends_at && sub.status === "trialing") || sub?.current_period_end) && (
            <p className="mt-1 text-xs text-[#DAF1DE]">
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
                client.invalidateQueries({ queryKey: ["billing"] });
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

      {/* Honest Razorpay Configuration & Webhook Diagnostics */}
      {(!data.paymentsConfigured || !rzStatus?.webhookConfigured) && (
        <section role="status" className="sv-card mt-5 border-[#DAF1DE]/30 bg-gradient-to-br from-[#163832]/80 to-[#0B2B26]/90">
          <div className="flex flex-wrap items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-[#DAF1DE]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">
                {!data.paymentsConfigured ? "Razorpay payments are not configured yet" : "Razorpay webhook secret is not configured"}
              </p>
              <p className="mt-1 text-xs text-[#8EB69B]">
                {!data.paymentsConfigured
                  ? "Free access and plan trials work normally. Paid plan upgrades stay disabled until live or test Razorpay API credentials are configured on the server."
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
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] ${
                      item.ok
                        ? "border-[#8EB69B]/40 bg-[#235347]/65 text-[#DAF1DE]"
                        : "border-red-400/35 bg-red-950/35 text-red-200"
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
        <div role="alert" className="mt-4 rounded-xl border border-red-400/35 bg-red-950/35 p-4 text-sm text-red-200">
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
      <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {usageItems.map((u) => {
          const pctUsed = u.limit && u.limit > 0 ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
          return (
            <div key={u.name} className="sv-card flex flex-col justify-between transition-transform hover:-translate-y-0.5">
              <div>
                <p className="text-xs text-[#8EB69B]">{u.name}</p>
                <p className="mt-2 text-2xl font-bold text-white">
                  {u.displayUsed}
                  <span className="text-sm font-normal text-[#8EB69B]"> / {u.displayLimit}</span>
                </p>
              </div>
              {u.limit !== null && (
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#051F20]/80">
                    <div
                      className={`h-full rounded-full ${pctUsed >= 90 ? "bg-red-400" : "bg-gradient-to-r from-[#8EB69B] to-[#DAF1DE]"}`}
                      style={{ width: `${pctUsed}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#8EB69B]">{pctUsed}% of quota</p>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Glass Pricing & Plan Comparison Cards */}
      <section className="mt-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-white">Available plans</h2>
          <p className="text-xs text-[#8EB69B]">All prices in INR · instant limit unlock upon upgrade</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.plans.map((p) => {
            const isCurrent = p.id === plan?.id;
            const isPro = p.id === "pro";
            return (
              <article
                key={p.id}
                className={`sv-card relative flex flex-col transition-all duration-200 hover:-translate-y-0.5 ${
                  isCurrent
                    ? "!border-[#DAF1DE]/65 ring-1 ring-[#DAF1DE]/40"
                    : isPro
                      ? "!border-[#8EB69B]/45 bg-gradient-to-br from-[#235347]/45 to-[#0B2B26]/90"
                      : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-semibold text-white">{p.name}</h3>
                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#DAF1DE] px-2.5 py-0.5 text-[10px] font-bold text-[#051F20]">
                      <Check className="size-3" /> Current
                    </span>
                  ) : isPro ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#8EB69B]/45 bg-[#235347] px-2.5 py-0.5 text-[10px] font-semibold text-[#DAF1DE]">
                      <Sparkles className="size-3" /> Popular
                    </span>
                  ) : null}
                </div>

                <p className="mt-5 text-3xl font-bold text-white">{formatINR(interval === "monthly" ? p.price_monthly : p.price_yearly)}</p>
                <p className="mt-1 text-xs text-[#8EB69B]">per {interval === "monthly" ? "month" : "year"}</p>

                <ul className="my-6 space-y-2.5 text-sm text-[#DAF1DE]">
                  <li className="flex items-center gap-2 font-medium text-white">
                    <Check className="size-4 shrink-0 text-[#8EB69B]" />
                    {formatLimit(p.product_limit)} products
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="size-4 shrink-0 text-[#8EB69B]" />
                    {formatLimit(p.order_limit)} orders / month
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="size-4 shrink-0 text-[#8EB69B]" />
                    {formatStorage(p.storage_mb)} media storage
                  </li>
                  <li className="flex items-center gap-2">
                    {p.ai_limit < 0 ? <InfinityIcon className="size-4 shrink-0 text-[#DAF1DE]" /> : <Check className="size-4 shrink-0 text-[#8EB69B]" />}
                    {p.ai_limit < 0
                      ? "Unlimited AI Studio usage"
                      : p.ai_limit === 0
                        ? "AI Studio locked (Growth+)"
                        : `${p.ai_limit.toLocaleString("en-IN")} AI credits / month`}
                  </li>
                  {planFeatures(p).map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-[#8EB69B]" />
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
                    <p className="rounded-xl border border-[#8EB69B]/20 bg-[#051F20]/45 px-3 py-2 text-center text-xs text-[#8EB69B]">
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
        <section className="sv-card mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                <SlidersHorizontal className="size-4 text-[#8EB69B]" />
                Admin AI Credits &amp; Limits Configuration
              </h2>
              <p className="mt-0.5 text-xs text-[#8EB69B]">
                Configure monthly Growth plan AI credits (default 500) and per-operation credit deductions. Premium (₹899) stays Unlimited with fair-use rate protection.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setAiCfgOpen((v) => !v)}>
              {aiCfgOpen ? "Hide settings" : "Configure limits"}
            </Button>
          </div>
          {aiCfgOpen && (
            <form
              className="mt-5 grid gap-4 border-t border-[#8EB69B]/18 pt-5 sm:grid-cols-2 lg:grid-cols-4"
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
              <label className="grid gap-1 text-xs text-[#DAF1DE]">
                <span>Growth monthly AI credits</span>
                <Input type="number" min={10} max={100000} value={growthCreditsDraft} onChange={(e) => setGrowthCreditsDraft(e.target.value)} />
              </label>
              {(Object.keys(DEFAULT_AI_CREDIT_CONFIG.costs) as AiCreditKind[]).map((k) => (
                <label key={k} className="grid gap-1 text-xs capitalize text-[#DAF1DE]">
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
      <section className="sv-card mt-10">
        <h2 className="font-display text-xl font-semibold text-white">Billing history &amp; invoices</h2>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead className="border-b border-[#8EB69B]/20 text-[#8EB69B]">
              <tr>
                <th className="py-3">Date</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Invoice</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((i) => (
                <tr key={i.id} className="border-b border-[#8EB69B]/15">
                  <td className="py-4 text-[#DAF1DE]">{new Date(i.created_at).toLocaleDateString("en-IN")}</td>
                  <td className="capitalize text-white">{i.plan_id}</td>
                  <td className="font-semibold text-white">{formatINR(i.amount)}</td>
                  <td className="text-[#DAF1DE]">
                    {i.status}
                    {i.failure_reason && <p className="text-xs text-red-300">{i.failure_reason}</p>}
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
              <p className="text-sm font-semibold text-white">No billing transactions yet</p>
              <p className="mt-1 text-xs text-[#8EB69B]">Invoices and Razorpay payment receipts appear here after billing activity.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}