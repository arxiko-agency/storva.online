import { useState, type FormEvent } from "react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, ChevronDown, Store } from "lucide-react";

import { useSignedIn } from "@/hooks/use-signed-in";
import { Eyebrow } from "@/components/storva/brand";
import { HeroStorefrontPreview } from "@/components/storva/hero-storefront-preview";
import {
  FeatureGridSection,
  HowItWorksThreeSteps,
  PaymentsZeroFeeSection,
  PricingTeaserSection,
  TemplatesShowcaseSection,
  TestimonialsSection,
  TrustStrip,
} from "@/components/storva/landing-sections";
import { Reveal } from "@/components/storva/reveal";
import { SiteFooter } from "@/components/storva/site-footer";
import { SiteHeader } from "@/components/storva/site-header";
import { takeOAuthPending } from "@/lib/auth-redirect";
import { LANDING_COPY } from "@/lib/landing-i18n";
import landingCss from "../landing.css?url";

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "STORVA",
      url: "https://storva.online",
      logo: "https://storva.online/storva-mark-white.png",
      sameAs: ["https://instagram.com", "https://x.com", "https://youtube.com"],
    },
    {
      "@type": "SoftwareApplication",
      name: "STORVA Online Store Builder",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://storva.online",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "INR",
      },
      description:
        "Mobile-first multi-tenant online store builder for small businesses in India with 0% transaction fee, Direct UPI, Bank Transfer, COD, GST billing, and STORVA AI.",
    },
    {
      "@type": "FAQPage",
      mainEntity: LANDING_COPY.en.faq.items.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
    },
  ],
};

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const hasOAuthPayload =
      url.searchParams.has("code") ||
      url.searchParams.has("error") ||
      url.hash.includes("access_token") ||
      url.hash.includes("error=");
    if (hasOAuthPayload) {
      window.location.replace(`/auth/callback${url.search}${url.hash}`);
      return;
    }
    if (takeOAuthPending()) {
      throw redirect({ to: "/auth/callback", replace: true });
    }
  },
  head: () => ({
    meta: [
      { title: "STORVA — Launch & Run Your Online Store | 0% Transaction Fee" },
      {
        name: "description",
        content:
          "Launch your branded online store on STORVA in minutes. Accept Direct UPI, Bank Transfer, COD, Razorpay, Cashfree & PhonePe with 0% STORVA fee, GST billing & AI tools.",
      },
      { property: "og:title", content: "STORVA — Launch & Run Your Online Store" },
      {
        property: "og:description",
        content:
          "Register your store name, customize mobile templates, accept zero-fee UPI & Bank Transfers, and manage GST orders from one place.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://storva.online/" },
      { property: "og:image", content: "https://storva.online/og-storva.svg" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "STORVA — Launch & Run Your Online Store" },
      { name: "twitter:image", content: "https://storva.online/og-storva.svg" },
    ],
    links: [
      { rel: "canonical", href: "https://storva.online/" },
      { rel: "stylesheet", href: landingCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&family=Instrument+Serif:ital@0;1&display=swap",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const signedIn = useSignedIn();
  const navigate = useNavigate();
  const copy = LANDING_COPY.en;
  const [storeNameInput, setStoreNameInput] = useState("");

  function handleStoreClaim(e: FormEvent) {
    e.preventDefault();
    const cleaned = storeNameInput.trim();
    if (cleaned && typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("storva-draft-store-name", cleaned);
      } catch {
        /* ignore */
      }
    }
    void navigate({ to: signedIn ? "/dashboard" : "/login" });
  }

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip bg-white text-[#051F20]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[860px] bg-hero" aria-hidden />

      <SiteHeader />

      <main className="relative">
        {/* 1. Hero Section */}
        <section className="px-5 pb-12 pt-8 sm:pb-16 sm:pt-12">
          <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)] lg:gap-10">
            <div className="text-center lg:text-left">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#163832]/14 bg-white px-4 py-1.5 text-xs font-semibold text-[#163832] shadow-xs">
                <span className="size-2 rounded-full bg-[#163832]" />
                {copy.hero.badge}
              </p>

              <h1 className="mt-5 text-[2.2rem] font-extrabold leading-[1.06] text-[#051F20] min-[400px]:text-[2.6rem] sm:text-5xl lg:text-[3.75rem]">
                {copy.hero.titleLine1}
                <span className="mt-1.5 block font-serif text-[1.95rem] font-normal italic tracking-normal text-[#235347] sm:text-4xl lg:text-[3.1rem]">
                  {copy.hero.titleAccent}
                </span>
              </h1>

              <p className="mx-auto mt-4 max-w-xl text-[15.5px] leading-relaxed text-[#235347] lg:mx-0 sm:text-lg">
                {copy.hero.subtitle}
              </p>

              {/* Store Name Claim Input */}
              <form
                onSubmit={handleStoreClaim}
                className="mx-auto mt-6 flex max-w-md items-center gap-2 rounded-full border border-[#163832]/20 bg-white p-1.5 pl-3 shadow-[0_14px_34px_-18px_rgba(5,31,32,0.24)] focus-within:border-[#163832] focus-within:ring-4 focus-within:ring-[#8EB69B]/30 lg:mx-0"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#DAF1DE] text-[#163832]">
                  <Store className="size-4" />
                </span>
                <input
                  type="text"
                  aria-label={copy.hero.storeAria}
                  placeholder={copy.hero.storePlaceholder}
                  maxLength={60}
                  value={storeNameInput}
                  onChange={(e) => setStoreNameInput(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent px-1 text-sm font-medium text-[#051F20] placeholder:text-[#235347]/55 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label={copy.hero.claimAria}
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-gradient text-white shadow-cta transition-transform hover:scale-105 active:scale-95"
                >
                  <ArrowRight className="size-4" />
                </button>
              </form>

              <div className="mx-auto mt-5 flex max-w-sm flex-col items-center justify-center gap-3 sm:max-w-none sm:flex-row lg:justify-start">
                <Link
                  to={signedIn ? "/dashboard" : "/login"}
                  className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary-gradient px-7 py-3 text-[15px] font-semibold text-white shadow-cta transition hover:brightness-110 sm:w-auto"
                >
                  {signedIn ? copy.hero.primaryCtaSignedIn : copy.hero.primaryCta}
                  <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
                <a
                  href="#services"
                  className="glass-btn-light inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-7 py-3 text-[15px] font-semibold transition sm:w-auto"
                >
                  {copy.hero.secondaryCta} <ArrowRight className="size-4" />
                </a>
              </div>

              <p className="mt-3.5 text-xs font-medium text-[#235347]/85">{copy.hero.trustLine}</p>
            </div>

            <div className="relative">
              <HeroStorefrontPreview storePreviewName={storeNameInput} />
            </div>
          </div>
        </section>

        {/* 2. Counters / Trust Strip */}
        <TrustStrip copy={copy.trust} />

        {/* 3. Feature Grid */}
        <FeatureGridSection copy={copy.features} />

        {/* 4. 3-Step How It Works */}
        <HowItWorksThreeSteps copy={copy.howItWorks} />

        {/* 5. Templates Showcase */}
        <TemplatesShowcaseSection copy={copy.templates} signedIn={signedIn} />

        {/* 6. Zero-Fee Payments Section */}
        <PaymentsZeroFeeSection copy={copy.payments} signedIn={signedIn} />

        {/* 7. Pricing Teaser */}
        <PricingTeaserSection copy={copy.pricingTeaser} />

        {/* 8. Sample Merchant Testimonials */}
        <TestimonialsSection copy={copy.testimonials} />

        {/* 9. FAQ Accordion */}
        <section id="faq" className="scroll-mt-20 px-5 py-14 sm:py-20">
          <div className="mx-auto max-w-3xl">
            <Reveal className="text-center">
              <Eyebrow>{copy.faq.eyebrow}</Eyebrow>
              <h2 className="mt-4 text-[1.9rem] font-bold leading-[1.1] text-[#051F20] sm:text-5xl">
                {copy.faq.title}{" "}
                <span className="font-serif font-normal italic tracking-normal text-[#235347]">
                  {copy.faq.titleAccent}
                </span>
              </h2>
            </Reveal>
            <div className="mt-8 divide-y divide-[#163832]/10 overflow-hidden rounded-3xl border border-[#163832]/12 bg-white shadow-soft">
              {copy.faq.items.map((f) => (
                <details key={f.q} className="group px-5 py-4 sm:px-7 sm:py-5">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-left text-[15px] font-semibold text-[#051F20] sm:text-base [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <ChevronDown className="size-4 shrink-0 text-[#235347] transition-transform duration-200 group-open:rotate-180" />
                  </summary>
                  <p className="mt-2.5 pr-6 text-sm leading-relaxed text-[#235347]">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 10. Final CTA Banner */}
        <section id="start" className="scroll-mt-20 px-5 pb-14 pt-2 sm:pb-20">
          <Reveal className="relative mx-auto max-w-5xl overflow-hidden rounded-[2rem] bg-deep-gradient px-6 py-14 text-center text-white shadow-elevated sm:rounded-[2.5rem] sm:px-12 sm:py-20">
            <Eyebrow tone="inverse">{copy.cta.eyebrow}</Eyebrow>
            <h2 className="mt-4 text-[2rem] font-bold leading-[1.08] text-white sm:text-5xl">
              {copy.cta.title}{" "}
              <span className="font-serif font-normal italic tracking-normal text-[#8EB69B]">
                {copy.cta.titleAccent}
              </span>
            </h2>
            <p className="mx-auto mt-4 max-w-md text-sm text-[#DAF1DE]/85 sm:text-base">
              {copy.cta.subtitle}
            </p>
            <div className="mx-auto mt-7 flex max-w-sm justify-center sm:max-w-none">
              <Link
                to={signedIn ? "/dashboard" : "/login"}
                className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-7 py-3 text-[15px] font-semibold text-[#051F20] shadow-elevated transition hover:bg-[#DAF1DE] sm:w-auto"
              >
                {signedIn ? copy.cta.buttonSignedIn : copy.cta.button}
                <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
