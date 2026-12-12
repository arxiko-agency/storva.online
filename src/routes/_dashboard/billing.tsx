import { createFileRoute } from "@tanstack/react-router";
import { Check, CheckCircle2, ChevronDown, Download, Sparkles } from "lucide-react";
import { useState } from "react";

import { demo, PageHeader, panel, StatusBadge } from "@/components/dash";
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

const invoices = [
  { id: "INV-2026-12", date: "01 Dec 2026", plan: "Free", amount: 0, status: "Paid" },
  { id: "INV-2026-11", date: "01 Nov 2026", plan: "Growth Trial", amount: 0, status: "Settled" },
];

export const Route = createFileRoute("/_dashboard/billing")({
  head: () =>
    pageHead("Subscription & billing", "Manage your STORVA plan, gift codes, usage meters and invoices."),
  component: BillingPage,
});

function BillingPage() {
  const [currentPlan, setCurrentPlan] = useState<PlanId>("Free");
  const [trialActive, setTrialActive] = useState(false);
  const [yearly, setYearly] = useState(false);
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
  const [aiTopupCredits, setAiTopupCredits] = useState("25");

  const planPrice = (monthly: number) => (yearly ? monthly * 10 : monthly);
  const checkoutAmount = checkoutPlan ? planPrice(checkoutPlan.monthly) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription & billing"
        description="Transparent pricing for Indian merchants. Demo mode — no real charges."
      />

      <section className={`${panel} space-y-5 p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{currentPlan} plan</h2>
              <StatusBadge tone="good">{trialActive ? "14-day Trial Active" : "Active"}</StatusBadge>
              <StatusBadge tone="good">
                <CheckCircle2 className="mr-1 size-3" /> Razorpay Webhook connected
              </StatusBadge>
              <StatusBadge tone="info">HMAC SHA-256 verified</StatusBadge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Renews on 11 Jan 2027</p>
          </div>

          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = giftCode.trim().toUpperCase();
              if (clean === "STORVA30" || clean === "GROWTHFREE" || clean === "FESTIVE50") {
                setGiftState({
                  tone: "good",
                  text: `Code ${clean} verified for ${couponTargetPlan}: 100% off first 30 days (Free activation).`,
                  code: clean,
                  plan: couponTargetPlan,
                });
                setCurrentPlan(couponTargetPlan);
              } else {
                setGiftState({
                  tone: "bad",
                  text: "Invalid gift code. Try STORVA30 for this demo.",
                });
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
              placeholder="Gift code (try STORVA30)"
              value={giftCode}
              onChange={(e) => setGiftCode(e.target.value)}
              className="w-48"
            />
            <Button type="submit" variant="outline">
              Redeem gift code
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
                Target plan: {giftState.plan} · Promo code {giftState.code} · Amount due ₹0
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Products", used: 8, max: currentPlan === "Free" ? 25 : 250 },
            { label: "AI credits", used: 8, max: currentPlan === "Free" ? 10 : 100 },
            { label: "Templates", used: 1, max: currentPlan === "Pro" || currentPlan === "Enterprise" ? 12 : 4 },
            { label: "Orders this month", used: 42, max: currentPlan === "Free" ? 100 : 2500 },
            { label: "Storage (MB)", used: 18, max: currentPlan === "Free" ? 100 : 2048 },
          ].map((m) => (
            <div key={m.label} className="rounded-lg border p-3.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium">{m.label}</span>
                <span className="text-muted-foreground">
                  {m.used} / {m.max}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-forest"
                  style={{ width: `${Math.min(100, Math.round((m.used / m.max) * 100))}%` }}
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
                      setCurrentPlan("Free");
                      setTrialActive(false);
                      demo("Switched to Free plan (demo)");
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
                    onClick={() => {
                      setCurrentPlan("Growth");
                      setTrialActive(true);
                      demo("14-day Growth trial started (demo)");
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
          <div className="grid gap-4 border-t p-5 sm:grid-cols-3">
            <div>
              <p className="text-xs font-medium">Monthly AI credit cap</p>
              <Input
                type="number"
                value={aiMonthlyCap}
                onChange={(e) => setAiMonthlyCap(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <p className="text-xs font-medium">Bonus AI top-up credits</p>
              <Input
                type="number"
                value={aiTopupCredits}
                onChange={(e) => setAiTopupCredits(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                className="bg-forest text-primary-foreground"
                onClick={() =>
                  demo(`Updated store AI limit to ${aiMonthlyCap} + ${aiTopupCredits} bonus credits`)
                }
              >
                Save AI limits
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section className={`${panel} overflow-hidden p-5`}>
        <h2 className="font-semibold">Billing history &amp; invoices</h2>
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
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-3 text-muted-foreground">{inv.date}</td>
                  <td className="py-3 font-medium">{inv.plan}</td>
                  <td className="py-3">{inr(inv.amount)}</td>
                  <td className="py-3">
                    <StatusBadge tone="good">{inv.status}</StatusBadge>
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => demo(`Downloaded ${inv.id}.pdf (demo)`)}
                    >
                      <Download className="size-3.5" /> Download invoice
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <RazorpayCheckoutDialog
        open={checkoutPlan !== null}
        onOpenChange={(o) => !o && setCheckoutPlan(null)}
        planName={checkoutPlan?.name ?? ""}
        intervalLabel={yearly ? "Yearly" : "Monthly"}
        amount={checkoutAmount}
        onPay={() => {
          if (!checkoutPlan) return;
          setCurrentPlan(checkoutPlan.id);
          setCheckoutPlan(null);
          demo(`Upgraded to ${checkoutPlan.name} (demo)`);
        }}
      />

      <GiftCodeDialog
        open={giftModalOpen}
        onOpenChange={setGiftModalOpen}
        onRedeemed={(preview) => {
          if (preview.plan === "Pro") setCurrentPlan("Pro");
          else setCurrentPlan("Growth");
        }}
      />

      <ConfirmDestructiveDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel paid subscription?"
        description="Your store remains active until the end of the current cycle, then moves to Free."
        confirmLabel="Confirm cancellation"
        onConfirm={() => {
          setCurrentPlan("Free");
          setTrialActive(false);
          setCancelOpen(false);
          demo("Subscription cancelled (demo)");
        }}
      />
    </div>
  );
}
