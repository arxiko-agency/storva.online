import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CreditCard,
  FileText,
  Globe,
  Landmark,
  MessageCircle,
  Package,
  Quote,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
} from "lucide-react";

import bodrinImg from "@/assets/templates/bodrin-coffee.jpg";
import electovaImg from "@/assets/templates/electova-tech.jpg";
import freshcartImg from "@/assets/templates/freshcart-grocery.jpg";
import gazuImg from "@/assets/templates/gazu-streetwear.jpg";
import koraImg from "@/assets/templates/kora-atelier.jpg";
import veloraImg from "@/assets/templates/velora-botanicals.jpg";
import { Eyebrow } from "@/components/storva/brand";
import { DashboardMock } from "@/components/storva/mockups";
import { Reveal } from "@/components/storva/reveal";
import type { LandingCopy } from "@/lib/landing-i18n";
import { plans } from "@/lib/plans";
import { cn } from "@/lib/utils";

const FEATURE_ICONS = [
  Store,
  Package,
  CreditCard,
  FileText,
  Sparkles,
  MessageCircle,
  BarChart3,
  Globe,
] as const;

const SHOWCASE_TEMPLATES = [
  {
    id: "bodrin-coffee",
    name: "BODRIN",
    category: "Food & Cafe",
    tier: "free" as const,
    image: bodrinImg,
  },
  {
    id: "velora-botanicals",
    name: "Velora Botanicals",
    category: "Skincare & Beauty",
    tier: "free" as const,
    image: veloraImg,
  },
  {
    id: "kora-atelier",
    name: "Kora Atelier",
    category: "Handmade & Craft",
    tier: "free" as const,
    image: koraImg,
  },
  {
    id: "gazu-streetwear",
    name: "GAZU",
    category: "Fashion",
    tier: "premium" as const,
    image: gazuImg,
  },
  {
    id: "electova-tech",
    name: "Electova",
    category: "Electronics",
    tier: "premium" as const,
    image: electovaImg,
  },
  {
    id: "freshcart-grocery",
    name: "FreshCart",
    category: "Grocery & Home",
    tier: "free" as const,
    image: freshcartImg,
  },
] as const;

const PAYMENT_CHANNELS = [
  "Razorpay",
  "Cashfree Payments",
  "PhonePe PG",
  "Paytm Business",
  "PayPal (USD/EUR)",
  "Direct UPI QR",
  "NEFT / IMPS Bank",
  "Cash on Delivery",
] as const;

export function TrustStrip({ copy }: { copy: LandingCopy["trust"] }) {
  return (
    <section className="border-y border-[#163832]/10 bg-[#F4FAF5] px-5 py-7">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {copy.items.map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-[#163832]/10 bg-white px-4 py-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-2xl font-extrabold tracking-tight text-[#051F20] sm:text-3xl">
                  {item.value}
                </span>
                {item.isSample ? (
                  <span className="rounded-full bg-[#DAF1DE] px-2 py-0.5 text-[10px] font-semibold text-[#163832]">
                    Sample
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs leading-snug text-[#235347]">{item.label}</p>
            </div>
          ))}
        </div>
        <p className="text-center text-[11px] text-[#235347]/75">{copy.caption}</p>
      </div>
    </section>
  );
}

export function FeatureGridSection({ copy }: { copy: LandingCopy["features"] }) {
  return (
    <section id="services" className="scroll-mt-20 px-5 py-14 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Eyebrow>{copy.eyebrow}</Eyebrow>
          <h2 className="mt-4 text-[1.9rem] font-bold leading-[1.1] text-[#051F20] sm:text-5xl">
            {copy.title}{" "}
            <span className="font-serif font-normal italic tracking-normal text-[#235347]">
              {copy.titleAccent}
            </span>
          </h2>
          <p className="mt-3.5 text-sm leading-relaxed text-[#235347] sm:text-base">{copy.subtitle}</p>
        </Reveal>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {copy.cards.map((card, i) => {
            const Icon = FEATURE_ICONS[i % FEATURE_ICONS.length] ?? Store;
            return (
              <article
                key={card.title}
                className="rounded-2xl border border-[#163832]/12 bg-white p-5 shadow-xs transition-colors hover:border-[#8EB69B] hover:bg-[#F7FCF8]"
              >
                <span className="grid size-11 place-items-center rounded-xl bg-[#DAF1DE] text-[#163832]">
                  <Icon className="size-5" strokeWidth={1.8} />
                </span>
                <h3 className="mt-4 text-base font-bold text-[#051F20]">{card.title}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#235347]">{card.text}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HowItWorksThreeSteps({ copy }: { copy: LandingCopy["howItWorks"] }) {
  return (
    <section id="how-it-works" className="scroll-mt-20 px-3 py-6 sm:px-5">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-deep-gradient px-5 py-12 text-white shadow-elevated sm:rounded-[2.5rem] sm:px-10 sm:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div>
            <Reveal>
              <Eyebrow tone="inverse">{copy.eyebrow}</Eyebrow>
              <h2 className="mt-4 text-[1.9rem] font-bold leading-[1.1] text-white sm:text-5xl">
                {copy.title}{" "}
                <span className="font-serif font-normal italic tracking-normal text-[#8EB69B]">
                  {copy.titleAccent}
                </span>
              </h2>
            </Reveal>

            <ol className="mt-8 space-y-5">
              {copy.steps.map((step) => (
                <li
                  key={step.num}
                  className="flex items-start gap-4 rounded-2xl border border-white/12 bg-white/6 p-4"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#DAF1DE] font-display text-sm font-extrabold text-[#051F20]">
                    {step.num}
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-white">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#DAF1DE]/80">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <Reveal delay={100}>
            <DashboardMock />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function TemplatesShowcaseSection({
  copy,
  signedIn,
}: {
  copy: LandingCopy["templates"];
  signedIn: boolean;
}) {
  return (
    <section id="templates" className="scroll-mt-20 px-5 py-14 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <Eyebrow>{copy.eyebrow}</Eyebrow>
            <h2 className="mt-4 text-[1.9rem] font-bold leading-[1.1] text-[#051F20] sm:text-5xl">
              {copy.title}{" "}
              <span className="font-serif font-normal italic tracking-normal text-[#235347]">
                {copy.titleAccent}
              </span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#235347] sm:text-base">{copy.subtitle}</p>
          </div>
          <Link
            to={signedIn ? "/design" : "/login"}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#163832]/20 bg-[#F4FAF5] px-5 py-2.5 text-sm font-semibold text-[#163832] transition hover:bg-[#DAF1DE]"
          >
            {copy.useTemplateCta} <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {SHOWCASE_TEMPLATES.map((tpl) => (
            <article
              key={tpl.id}
              className="w-[260px] shrink-0 snap-start overflow-hidden rounded-2xl border border-[#163832]/12 bg-white shadow-xs transition hover:border-[#8EB69B] sm:w-[290px]"
            >
              <div className="relative aspect-[3/2] w-full overflow-hidden bg-[#F2F9F4]">
                <img
                  src={tpl.image}
                  alt={`${tpl.name} storefront template preview`}
                  width={480}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-top"
                />
                <span
                  className={cn(
                    "absolute right-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs",
                    tpl.tier === "free"
                      ? "bg-[#DAF1DE] text-[#163832]"
                      : "bg-[#051F20] text-[#DAF1DE]",
                  )}
                >
                  {tpl.tier === "free" ? copy.freeBadge : copy.premiumBadge}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 p-4">
                <div>
                  <h3 className="text-sm font-bold text-[#051F20]">{tpl.name}</h3>
                  <p className="text-xs text-[#235347]">{tpl.category}</p>
                </div>
                <Link
                  to={signedIn ? "/design" : "/login"}
                  className="inline-flex min-h-10 items-center rounded-full bg-[#F4FAF5] px-3.5 text-xs font-semibold text-[#163832] transition hover:bg-[#DAF1DE]"
                >
                  {copy.useTemplateCta}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PaymentsZeroFeeSection({
  copy,
  signedIn,
}: {
  copy: LandingCopy["payments"];
  signedIn: boolean;
}) {
  return (
    <section id="payments" className="scroll-mt-20 px-5 py-8 sm:py-14">
      <div className="mx-auto grid max-w-6xl items-center gap-8 rounded-[2rem] border border-[#163832]/12 bg-gradient-to-br from-[#F7FCF8] to-[#DAF1DE]/60 p-6 shadow-soft sm:p-10 lg:grid-cols-[1.05fr_0.95fr]">
        <div>
          <Eyebrow>{copy.eyebrow}</Eyebrow>
          <h2 className="mt-4 text-[1.85rem] font-bold leading-[1.12] text-[#051F20] sm:text-4xl">
            {copy.title}{" "}
            <span className="font-serif font-normal italic tracking-normal text-[#163832]">
              {copy.titleAccent}
            </span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#235347] sm:text-base">{copy.subtitle}</p>

          <ul className="mt-6 space-y-2.5 text-sm text-[#051F20]">
            {copy.highlights.map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#163832] text-white">
                  <Check className="size-3" strokeWidth={2.5} />
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <div className="mt-7">
            <Link
              to={signedIn ? "/payments" : "/login"}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-gradient px-6 py-3 text-sm font-semibold text-white shadow-cta transition hover:brightness-110"
            >
              {copy.cta} <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-[#163832]/12 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="grid size-9 place-items-center rounded-xl bg-[#DAF1DE] text-[#163832]">
                <Landmark className="size-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-[#051F20]">Direct Merchant Payouts</p>
                <p className="text-[11px] text-[#235347]">AES-256 encrypted credentials</p>
              </div>
            </div>
            <span className="rounded-full bg-[#DAF1DE] px-2.5 py-1 text-[11px] font-bold text-[#163832]">
              0% Fee
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {PAYMENT_CHANNELS.map((name) => (
              <div
                key={name}
                className="flex items-center gap-2 rounded-xl border border-[#163832]/10 bg-[#F9FCFA] px-3 py-2.5 text-xs font-semibold text-[#051F20]"
              >
                <Wallet className="size-3.5 shrink-0 text-[#235347]" />
                <span className="truncate">{name}</span>
              </div>
            ))}
          </div>

          <p className="flex items-center gap-1.5 text-[11px] text-[#235347]">
            <ShieldCheck className="size-3.5 shrink-0 text-[#163832]" />
            <span>Server-verified webhooks, atomic stock reservation &amp; no card storage.</span>
          </p>
        </div>
      </div>
    </section>
  );
}

export function PricingTeaserSection({ copy }: { copy: LandingCopy["pricingTeaser"] }) {
  return (
    <section id="pricing" className="scroll-mt-20 px-5 py-14 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <Eyebrow>{copy.eyebrow}</Eyebrow>
            <h2 className="mt-4 text-[1.9rem] font-bold leading-[1.1] text-[#051F20] sm:text-5xl">
              {copy.title}{" "}
              <span className="font-serif font-normal italic tracking-normal text-[#235347]">
                {copy.titleAccent}
              </span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#235347] sm:text-base">{copy.subtitle}</p>
          </div>
          <Link
            to="/pricing"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-gradient px-5 py-2.5 text-sm font-semibold text-white shadow-cta transition hover:brightness-110"
          >
            {copy.viewAllCta} <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {plans.map((p) => (
            <article
              key={p.id}
              className={cn(
                "flex flex-col justify-between rounded-2xl border p-5 transition",
                p.recommended
                  ? "border-[#163832] bg-[#F4FAF5] shadow-soft ring-1 ring-[#163832]/15"
                  : "border-[#163832]/12 bg-white shadow-xs",
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[#163832]">{p.name}</h3>
                  {p.recommended ? (
                    <span className="rounded-full bg-[#163832] px-2.5 py-0.5 text-[10px] font-bold text-[#DAF1DE]">
                      {copy.recommended}
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-extrabold text-[#051F20]">{p.price}</span>
                  <span className="text-xs text-[#235347]">
                    {p.priceNumber === 0 ? copy.forever : copy.perMonth}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#235347]">{p.summary}</p>
                <div className="mt-4 rounded-xl bg-[#DAF1DE]/55 px-3 py-2 text-xs font-semibold text-[#051F20]">
                  {p.productLimit.toLocaleString()} {copy.upToProducts} · {p.aiCreditsText}
                </div>
              </div>

              <Link
                to="/pricing"
                className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full border border-[#163832]/20 bg-white px-4 text-xs font-semibold text-[#051F20] transition hover:bg-[#DAF1DE]"
              >
                {p.cta.label}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TestimonialsSection({ copy }: { copy: LandingCopy["testimonials"] }) {
  return (
    <section id="testimonials" className="scroll-mt-20 border-y border-[#163832]/10 bg-[#F7FCF8] px-5 py-14 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <Eyebrow>{copy.eyebrow}</Eyebrow>
          <h2 className="mt-4 text-[1.9rem] font-bold leading-[1.1] text-[#051F20] sm:text-5xl">
            {copy.title}{" "}
            <span className="font-serif font-normal italic tracking-normal text-[#235347]">
              {copy.titleAccent}
            </span>
          </h2>
          <p className="mt-2.5 text-xs text-[#235347]/80">{copy.notice}</p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {copy.items.map((item) => (
            <figure
              key={item.author}
              className="flex flex-col justify-between rounded-2xl border border-[#163832]/12 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Quote className="size-4 text-[#235347]" />
                  <span className="rounded-full bg-[#DAF1DE] px-2.5 py-0.5 text-[10px] font-semibold text-[#163832]">
                    {copy.badge}
                  </span>
                </div>
                <blockquote className="mt-3 text-sm leading-relaxed text-[#051F20]">
                  “{item.quote}”
                </blockquote>
              </div>
              <figcaption className="mt-4 border-t border-[#163832]/10 pt-3">
                <p className="text-sm font-bold text-[#051F20]">{item.author}</p>
                <p className="text-xs text-[#235347]">
                  {item.store} · {item.city}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
