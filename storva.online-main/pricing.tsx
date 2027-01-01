import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Check, Minus, Package, Sparkles, Zap } from "lucide-react";

import { Eyebrow } from "@/components/storva/brand";
import { Reveal } from "@/components/storva/reveal";
import { plans as staticPlans, type Plan } from "@/lib/plans";
import { getPublicPlans } from "@/lib/plans.functions";
import { cn } from "@/lib/utils";

function PlanCard({ plan, yearly }: { plan: Plan; yearly: boolean }) {
  const isFree = plan.id === "free";
  const isRecommended = !!plan.recommended;

  return (
    <article
      className={cn(
        "group relative isolate flex h-full flex-col overflow-hidden rounded-3xl border p-6 transition-all duration-300 sm:p-7",
        isRecommended
          ? "border-[#163832] bg-gradient-to-b from-[#EAF7ED]/65 via-white to-white shadow-[0_28px_60px_-26px_rgba(22,56,50,0.34)] ring-2 ring-[#163832]/15 hover:-translate-y-1.5"
          : "border-[#163832]/12 bg-white shadow-soft hover:-translate-y-1 hover:border-[#8EB69B] hover:shadow-elevated",
      )}
    >
      {isRecommended && (
        <div className="absolute right-0 top-0">
          <div className="inline-flex items-center gap-1.5 rounded-bl-2xl bg-primary-gradient px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
            <Sparkles className="size-3 text-[#DAF1DE]" />
            Recommended
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between">
          <span
            className={cn(
              "text-xs font-bold uppercase tracking-widest",
              isRecommended ? "text-[#163832]" : "text-[#235347]",
            )}
          >
            {plan.name}
          </span>
          {isFree && (
            <span className="rounded-full border border-[#8EB69B]/50 bg-[#DAF1DE] px-2.5 py-0.5 text-[10px] font-bold text-[#163832]">
              Free Forever
            </span>
          )}
        </div>

        <div className="mt-4 flex items-baseline gap-1.5">
          <span className="font-display text-4xl font-extrabold tracking-tight text-[#051F20] sm:text-5xl">
            {yearly ? plan.yearlyPrice : plan.price}
          </span>
          <span className="text-sm font-medium text-[#235347]">
            {isFree ? "/forever" : yearly ? "/year" : "/month"}
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#8EB69B]/35 bg-[#DAF1DE]/55 px-4 py-3">
          <div>
            <span className="block font-display text-xl font-bold leading-none tracking-tight text-[#051F20]">
              {plan.productLimit.toLocaleString()} products
            </span>
            <span className="mt-1 block text-[11px] font-medium text-[#235347]">{plan.aiCreditsText} · {plan.storageText}</span>
          </div>
          <span className="rounded-lg border border-[#163832]/12 bg-white px-2.5 py-1 text-xs font-semibold text-[#163832]">
            {plan.orderLimitText}
          </span>
        </div>

        <p className="mt-3 min-h-[38px] text-[13.5px] leading-relaxed text-[#235347]">{plan.summary}</p>
      </div>

      <div className="mt-6">
        <a
          href={plan.cta.href}
          className={cn(
            "inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition-all duration-200 active:scale-[0.985]",
            isRecommended
              ? "bg-primary-gradient text-white shadow-cta hover:brightness-110"
              : "glass-btn-light",
          )}
        >
          {plan.cta.label}
          <ArrowUpRight className="size-4" />
        </a>
      </div>

      <div className="mt-6 flex-1 border-t border-[#163832]/10 pt-5">
        <div className="mb-3.5 text-[11px] font-bold uppercase tracking-wider text-[#235347]/80">
          Included Features
        </div>

        <ul className="space-y-2.5 text-[13px] leading-snug">
          {plan.features.map((feature, idx) => (
            <li
              key={idx}
              className={cn(
                "flex items-start gap-2.5 transition-colors",
                feature.included ? "text-[#051F20]" : "text-[#235347]/40",
              )}
            >
              {feature.included ? (
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-[#DAF1DE] text-[#163832]">
                  <Check className="size-2.5 stroke-[3]" />
                </span>
              ) : (
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-[#F2F9F4] text-[#8EB69B]">
                  <Minus className="size-2.5 stroke-[2]" />
                </span>
              )}
              <span className={cn(feature.highlight && "font-semibold text-[#051F20]")}>{feature.text}</span>
            </li>
          ))}
        </ul>
      </div>

      {plan.trialDays && (
        <div className="mt-5 border-t border-[#163832]/10 pt-3.5 text-center">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#163832]">
            <Zap className="size-3 text-[#235347]" /> Includes 14-day full feature trial
          </span>
        </div>
      )}
    </article>
  );
}

export function PricingSection() {
  const [yearly, setYearly] = useState(false);
  const fetchPublicPlans = useServerFn(getPublicPlans);
  const { data: syncedPlans = staticPlans } = useQuery({
    queryKey: ["public-plans"],
    queryFn: () => fetchPublicPlans(),
    initialData: staticPlans,
    staleTime: 60_000,
  });
  const displayPlans = syncedPlans.filter((p) => p.id !== "enterprise");
  const freePlan = syncedPlans.find((p) => p.id === "free");
  const growthPlan = syncedPlans.find((p) => p.id === "growth");
  const premiumPlan = syncedPlans.find((p) => p.id === "pro");
  return (
    <section id="pricing" className="relative scroll-mt-20 px-5 py-16 sm:py-24">
      <div className="absolute inset-x-0 top-1/4 -z-10 h-3/4 bg-[#DAF1DE]/40 mask-fade-y" aria-hidden />

      <div className="relative mx-auto max-w-6xl">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Eyebrow>Simple, Transparent Pricing</Eyebrow>
          <h2 className="mt-4 text-3xl font-bold leading-[1.08] text-[#051F20] sm:text-5xl">
            Pick the plan that fits{" "}
            <span className="font-serif font-normal italic tracking-normal text-[#235347]">your store.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[16px] leading-relaxed text-[#235347]">
            Start for free and scale seamlessly. Every plan includes the storefront, live designer, order management, GST
            invoicing and cash on delivery.
          </p>
        </Reveal>

        <div className="mt-8 flex justify-center">
          <div
            role="group"
            aria-label="Billing period"
            className="inline-flex rounded-full border border-[#163832]/14 bg-white p-1 text-sm font-semibold shadow-soft"
          >
            {[
              { label: "Monthly", value: false },
              { label: "Yearly · 2 months free", value: true },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                aria-pressed={yearly === o.value}
                onClick={() => setYearly(o.value)}
                className={cn(
                  "rounded-full px-5 py-2 transition-all duration-200",
                  yearly === o.value
                    ? "bg-primary-gradient text-white shadow-cta"
                    : "text-[#235347] hover:text-[#051F20]",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid items-stretch gap-6 sm:mt-12 md:grid-cols-2 lg:grid-cols-3 lg:gap-7">
          {displayPlans.map((plan, i) => (
            <Reveal key={plan.id} delay={i * 90} className="h-full">
              <PlanCard plan={plan} yearly={yearly} />
            </Reveal>
          ))}
        </div>

        {/* Full Feature & Entitlement Comparison Matrix */}
        <Reveal delay={200} className="mt-12">
          <div className="overflow-hidden rounded-3xl border border-[#163832]/14 bg-white shadow-soft">
            <div className="border-b border-[#163832]/10 bg-[#F7FCF8] px-6 py-4">
              <h3 className="text-lg font-bold text-[#051F20]">Plan limits &amp; feature comparison</h3>
              <p className="text-xs text-[#235347]">Every limit listed below is enforced on the server by your active subscription.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-[#163832]/10 bg-white text-xs font-bold uppercase tracking-wider text-[#235347]">
                  <tr>
                    <th className="px-6 py-3.5">Capability</th>
                    <th className="px-4 py-3.5">Free ({freePlan?.price ?? "₹0"})</th>
                    <th className="px-4 py-3.5">Growth ({growthPlan?.price ?? "₹249"}/mo)</th>
                    <th className="px-4 py-3.5 text-[#163832]">Premium ({premiumPlan?.price ?? "₹899"}/mo)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#163832]/10 text-[13px] text-[#051F20]">
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Products limit</td>
                    <td className="px-4 py-3.5">Up to {freePlan?.productLimit.toLocaleString("en-IN") ?? "25"}</td>
                    <td className="px-4 py-3.5 font-semibold">Up to {growthPlan?.productLimit.toLocaleString("en-IN") ?? "100"}</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">Up to {premiumPlan?.productLimit.toLocaleString("en-IN") ?? "1,000"}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Monthly orders</td>
                    <td className="px-4 py-3.5">{freePlan?.orderLimitText ?? "50 / month"}</td>
                    <td className="px-4 py-3.5 font-semibold">{growthPlan?.orderLimitText ?? "500 / month"}</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">{premiumPlan?.orderLimitText ?? "5,000 / month"}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Media storage</td>
                    <td className="px-4 py-3.5">{freePlan?.storageText.replace(" media storage", "") ?? "100 MB"}</td>
                    <td className="px-4 py-3.5 font-semibold">{growthPlan?.storageText.replace(" media storage", "") ?? "1 GB"}</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">{premiumPlan?.storageText.replace(" media storage", "") ?? "10 GB"}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">AI Studio access &amp; monthly credits</td>
                    <td className="px-4 py-3.5 text-[#235347]/60">{freePlan?.aiCreditsText ?? "Locked"}</td>
                    <td className="px-4 py-3.5 font-semibold">{growthPlan?.aiCreditsText ?? "500 AI credits / month"}</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">{premiumPlan?.aiCreditsText ?? "Unlimited AI Studio"}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">AI Photo extraction, SEO &amp; Marketing copy</td>
                    <td className="px-4 py-3.5 text-[#235347]/60">Locked</td>
                    <td className="px-4 py-3.5">Included (credit metered)</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">Unlimited</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Advanced analytics &amp; CSV/GST exports</td>
                    <td className="px-4 py-3.5 text-[#235347]/60">Basic overview</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">Full suite unlocked</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">Full suite unlocked</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Premium customization &amp; animations</td>
                    <td className="px-4 py-3.5 text-[#235347]/60">Basic presets</td>
                    <td className="px-4 py-3.5 text-[#235347]/60">Basic presets</td>
                    <td className="px-4 py-3.5 font-bold text-[#163832]">All themes &amp; animations</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Reveal>

        <Reveal delay={280} className="mt-10">
          <div className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-[#163832]/14 bg-white/85 p-5 shadow-soft backdrop-blur sm:flex-row sm:p-6">
            <div className="flex items-center gap-3.5 text-center sm:text-left">
              <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#DAF1DE] text-[#163832]">
                <Package className="size-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#051F20]">Selling at high volume?</h4>
                <p className="mt-0.5 text-xs text-[#235347]">
                  Our <strong className="font-semibold text-[#051F20]">Enterprise Plan</strong> (₹2,499/mo) removes
                  product and order limits and includes 50 GB of media storage.
                </p>
              </div>
            </div>
            <a
              href="#start"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary-gradient px-5 py-2.5 text-xs font-semibold text-white shadow-cta transition-all hover:-translate-y-0.5"
            >
              Choose Enterprise <ArrowUpRight className="size-3.5" />
            </a>
          </div>
        </Reveal>

        <p className="mt-7 text-center text-xs text-[#235347]">All prices are in Indian Rupees (₹).</p>
      </div>
    </section>
  );
}
