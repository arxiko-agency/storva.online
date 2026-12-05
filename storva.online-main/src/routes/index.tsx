import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  FileText,
  Languages,
  Layers,
  Package,
  ScanSearch,
  Sparkles,
  Store,
  Tags,
  Truck,
  Wand2,
} from "lucide-react";
import { useSignedIn } from "@/hooks/use-signed-in";

import { Eyebrow } from "@/components/storva/brand";
import { FeatureCarousel } from "@/components/storva/feature-carousel";
import { FourStepTimeline } from "@/components/storva/four-steps-timeline";
import { HeroStorefrontPreview } from "@/components/storva/hero-storefront-preview";
import { HeroVisual } from "@/components/storva/hero-visual";
import { AiDraftMock, DashboardMock, OrdersInventoryMock, ProductsMock } from "@/components/storva/mockups";
import { PricingSection } from "@/components/storva/pricing";
import { Reveal } from "@/components/storva/reveal";
import { SiteFooter } from "@/components/storva/site-footer";
import { SiteHeader } from "@/components/storva/site-header";
import landingCss from "../landing.css?url";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "STORVA · Launch and run your online store" },
      {
        name: "description",
        content:
          "STORVA helps small businesses launch a branded online store, manage products and orders, and sell with AI-assisted listings, checkout and shipping tools.",
      },
      { property: "og:title", content: "STORVA · Launch and run your online store" },
      {
        property: "og:description",
        content:
          "STORVA helps small businesses launch a branded online store, manage products and orders, and sell with AI-assisted listings, checkout and shipping tools.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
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

const businesses = ["Boutiques", "Bakeries", "Handmade sellers", "Home businesses", "Gift shops", "Artisans", "Cafes"];
const promises = ["No coding needed", "Free plan available", "Made for mobile"];

const pillars = [
  { icon: Store, title: "Your storefront", text: "A branded shop on its own link, no coding." },
  { icon: Package, title: "Products", text: "Photos, prices, stock, bulk edit & categories." },
  { icon: Truck, title: "Orders", text: "Live statuses, delivery rules and tracking." },
  { icon: FileText, title: "GST & invoices", text: "Tax settings, invoices and CSV reports." },
  { icon: Sparkles, title: "AI Studio", text: "Titles, descriptions, SEO and photo extraction." },
];

const productHighlights = [
  { icon: Layers, title: "Bulk inventory & category control", text: "Select multiple items to update stock quantities, categories, or GST rates in one step." },
  { icon: Tags, title: "Compare-at pricing & HSN/GST ready", text: "Show discount badges automatically and assign per-product HSN codes and tax slabs." },
  { icon: Package, title: "Smart low-stock thresholds", text: "Monitor stock health in real time and receive instant alerts before bestsellers run out." },
];

const aiHighlights = [
  { icon: ScanSearch, title: "Photo-to-listing extraction", text: "Upload a product photo and let STORVA AI draft the title, description, category, and pricing." },
  { icon: Languages, title: "Multilingual commerce copy", text: "Generate customer-ready product titles, descriptions, and SEO in English, Malayalam, and Hindi." },
  { icon: Wand2, title: "AI Website Designer", text: "Describe your brand vibe or upload a reference screenshot to customize your live storefront theme." },
];

const faqs = [
  {
    q: "Do I need technical skills to launch a store?",
    a: "No. You add your details and products, choose colours, fonts and layouts in the live designer, and share your store link. There is nothing to code.",
  },
  {
    q: "Can I start for free?",
    a: "Yes. The Free plan includes a storefront with up to 25 products, the live store designer, order and customer management, GST invoicing and cash on delivery.",
  },
  {
    q: "How do my customers pay?",
    a: "Storefront checkout supports UPI / online payments via Razorpay as well as cash on delivery. You can set a COD fee and order limit, and block COD for individual customers.",
  },
  {
    q: "How do I handle shipping?",
    a: "You move each order through its statuses, configure state-by-state delivery rates, and add courier and tracking details right on the order.",
  },
  {
    q: "Does STORVA handle GST?",
    a: "Yes. Add your GSTIN and GST rates, and STORVA calculates CGST/SGST/IGST on orders, creates printable invoices, and exports GST and HSN reports as CSV.",
  },
  {
    q: "What can the AI do?",
    a: "It writes titles, descriptions and SEO content, suggests categories and prices, reads product details from a photo, and helps redesign your storefront. It works in English, Malayalam and Hindi, and you review every draft.",
  },
  {
    q: "What insights does the analytics section give me?",
    a: "Revenue and sales over time, visitors, traffic sources, the shopping funnel from visit to order, and your top-selling products. Orders, GST invoices and HSN summaries export to CSV.",
  },
  {
    q: "How do plans and billing work?",
    a: "Plans set your product, order, storage and AI limits, and you can track usage in the dashboard. Growth and Pro include a 14-day trial, and you can upgrade, downgrade, cancel, or switch to yearly billing for two months free.",
  },
];

function Index() {
  const signedIn = useSignedIn();
  const navigate = useNavigate();
  const [storeNameInput, setStoreNameInput] = useState("");

  function handleStoreClaim(e: FormEvent) {
    e.preventDefault();
    const cleaned = storeNameInput.trim();
    if (cleaned && typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("storva-draft-store-name", cleaned);
      } catch {
        // Ignore storage errors in private browsing
      }
    }
    void navigate({ to: signedIn ? "/dashboard" : "/login" });
  }

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip bg-white text-[#051F20]">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[920px] bg-hero" aria-hidden />

      <SiteHeader />

      <main className="relative">
        {/* 1. Hero Section: Animated Website Storefront Preview first, STORVA Store Illustration directly below */}
        <section className="px-5 pb-12 pt-8 sm:pb-16 sm:pt-14">
          <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)] lg:gap-10">
            <div className="text-center lg:text-left animate-in fade-in slide-in-from-bottom-4 duration-700">
              <p className="inline-flex items-center gap-2.5 rounded-full border border-[#163832]/14 bg-white/90 px-4 py-1.5 text-xs font-semibold text-[#163832] shadow-soft backdrop-blur">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#235347]/55" />
                  <span className="relative inline-flex size-2 rounded-full bg-[#163832]" />
                </span>
                Built for small businesses
              </p>

              <h1 className="mt-6 text-[2.45rem] font-extrabold leading-[1.03] text-[#051F20] min-[400px]:text-[2.85rem] sm:text-6xl lg:text-[4.15rem]">
                Register your store name now!
                <span className="mt-1.5 block font-serif text-[2.1rem] font-normal italic tracking-normal text-[#235347] sm:text-5xl lg:text-[3.35rem]">
                  Run it from one place.
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-xl text-[16.5px] leading-relaxed text-[#235347] lg:mx-0 sm:text-lg">
                With <strong className="font-bold text-[#051F20]">STORVA</strong>, anyone can launch a branded
                storefront, manage products and orders, generate GST invoices, and grow revenue with AI.
              </p>

              {/* Hero Store Name Claim Input */}
              <form
                onSubmit={handleStoreClaim}
                className="mx-auto mt-7 flex max-w-md items-center gap-2 rounded-full border border-[#163832]/20 bg-white/92 p-1.5 pl-3 shadow-[0_18px_40px_-20px_rgba(5,31,32,0.28)] backdrop-blur-xl transition-all focus-within:border-[#163832] focus-within:ring-4 focus-within:ring-[#8EB69B]/30 lg:mx-0"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#DAF1DE] text-[#163832]">
                  <Store className="size-4" />
                </span>
                <input
                  type="text"
                  aria-label="Enter your store name"
                  placeholder="Enter your store name"
                  maxLength={60}
                  value={storeNameInput}
                  onChange={(e) => setStoreNameInput(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent px-1 text-sm font-medium text-[#051F20] placeholder:text-[#235347]/55 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Claim store name and continue"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-gradient text-white shadow-cta transition-transform duration-200 hover:scale-105 active:scale-95"
                >
                  <ArrowRight className="size-4" />
                </button>
              </form>

              <div className="mx-auto mt-6 flex max-w-sm flex-col items-center justify-center gap-3 sm:max-w-none sm:flex-row lg:justify-start">
                <Link
                  to={signedIn ? "/dashboard" : "/login"}
                  className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary-gradient px-7 py-3.5 text-[15px] font-semibold text-white shadow-cta transition-all hover:-translate-y-0.5 hover:brightness-110 sm:w-auto"
                >
                  {signedIn ? "Open dashboard" : "Start for free"}{" "}
                  <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
                <a
                  href="#services"
                  className="glass-btn-light inline-flex w-full items-center justify-center gap-2 rounded-full px-7 py-3.5 text-[15px] font-semibold transition-all sm:w-auto"
                >
                  See what you get <ArrowRight className="size-4" />
                </a>
              </div>

              <ul className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px] font-medium text-[#235347] lg:justify-start">
                {promises.map((t) => (
                  <li key={t} className="inline-flex items-center gap-2">
                    <span className="grid size-5 place-items-center rounded-full bg-[#DAF1DE]">
                      <Check className="size-3 text-[#163832]" strokeWidth={3} />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative animate-in fade-in slide-in-from-bottom-6 duration-900">
              <HeroStorefrontPreview storePreviewName={storeNameInput} />
            </div>
          </div>

          {/* Existing STORVA 3D Store Illustration positioned directly below the website preview */}
          <div className="relative mx-auto mt-14 max-w-3xl animate-in fade-in slide-in-from-bottom-8 duration-1000 sm:mt-16">
            <div className="absolute -inset-x-10 -bottom-10 top-10 -z-10 rounded-[3rem] bg-[#DAF1DE]/70 blur-3xl" aria-hidden />
            <HeroVisual storePreviewName={storeNameInput} />
          </div>
        </section>

        {/* Pillars Strip */}
        <section className="px-5 pb-14 sm:pb-16">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-px overflow-hidden rounded-3xl border border-[#163832]/12 bg-[#163832]/10 shadow-soft lg:grid-cols-5">
            {pillars.map((p) => (
              <li
                key={p.title}
                className="bg-white p-5 transition-colors last:col-span-2 hover:bg-[#DAF1DE]/45 sm:p-6 lg:last:col-span-1"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-[#DAF1DE] text-[#163832]">
                  <p.icon className="size-5" strokeWidth={1.75} />
                </span>
                <h3 className="mt-4 text-[15px] font-bold text-[#051F20]">{p.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[#235347]">{p.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Businesses Marquee */}
        <section className="border-y border-[#163832]/10 bg-[#DAF1DE]/55 py-5">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 md:flex-row md:gap-8">
            <span className="shrink-0 text-[11px] font-bold uppercase tracking-[0.2em] text-[#163832]">
              Built for your business
            </span>
            <div className="w-full overflow-hidden mask-fade-x">
              <div className="flex w-max animate-marquee gap-10 pr-10">
                {[...businesses, ...businesses, ...businesses].map((b, i) => (
                  <span
                    key={`${b}-${i}`}
                    className="flex items-center gap-10 whitespace-nowrap font-display text-[15px] font-semibold text-[#0B2B26]"
                    aria-hidden={i >= businesses.length}
                  >
                    {b}
                    <span className="size-1.5 rounded-full bg-[#235347]/50" />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Features Carousel */}
        <FeatureCarousel />

        {/* 4. Product Management Features Section */}
        <section id="product-management" className="scroll-mt-20 px-5 py-16 sm:py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
            <Reveal>
              <Eyebrow>Product management</Eyebrow>
              <h2 className="mt-4 text-[2rem] font-bold leading-[1.08] text-[#051F20] sm:text-5xl">
                Organise your entire catalog{" "}
                <span className="font-serif font-normal italic tracking-normal text-[#235347]">without spreadsheets.</span>
              </h2>
              <p className="mt-4 text-[16.5px] leading-relaxed text-[#235347]">
                Add products with rich photos, compare-at discounts, HSN codes, GST slabs, and real-time stock
                tracking — then bulk update dozens of items in seconds.
              </p>

              <ul className="mt-8 space-y-5">
                {productHighlights.map((item) => (
                  <li key={item.title} className="flex items-start gap-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-[#163832]/12 bg-[#DAF1DE] text-[#163832]">
                      <item.icon className="size-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-[#051F20]">{item.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#235347]">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>

            <Reveal delay={140} className="grid gap-4 rounded-[2rem] border border-[#163832]/12 bg-gradient-to-br from-[#F7FCF8] to-[#DAF1DE]/65 p-5 shadow-soft sm:grid-cols-2 sm:p-7">
              <ProductsMock />
              <OrdersInventoryMock />
            </Reveal>
          </div>
        </section>

        {/* 5. How STORVA Works */}
        <section id="how-it-works" className="scroll-mt-20 px-3 sm:px-5">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-deep-gradient px-5 py-14 text-white shadow-elevated sm:rounded-[2.5rem] sm:px-10 sm:py-20 lg:px-16">
            <div className="absolute inset-0 bg-grid opacity-40 mask-fade-b" aria-hidden />
            <div className="relative grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
              <div>
                <Reveal>
                  <Eyebrow tone="inverse">From idea to open for business</Eyebrow>
                  <h2 className="mt-4 text-[2rem] font-bold leading-[1.08] text-white sm:text-5xl">
                    Your store in{" "}
                    <span className="font-serif font-normal italic tracking-normal text-[#8EB69B]">four steps.</span>
                  </h2>
                </Reveal>
                <FourStepTimeline />
              </div>
              <Reveal delay={150}>
                <div className="relative">
                  <div className="absolute -inset-6 -z-0 rounded-[2.5rem] bg-[#8EB69B]/18 blur-3xl" aria-hidden />
                  <DashboardMock className="relative" />
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 6. AI Features Section */}
        <section id="ai-features" className="scroll-mt-20 px-5 py-16 sm:py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
            <Reveal className="order-2 rounded-[2rem] border border-[#163832]/12 bg-gradient-to-br from-[#F7FCF8] to-[#DAF1DE]/70 p-6 shadow-soft lg:order-1 sm:p-8">
              <div className="mx-auto max-w-xs">
                <AiDraftMock />
              </div>
              <div className="mt-6 grid grid-cols-3 gap-2.5 text-center text-xs font-semibold text-[#163832]">
                {["English", "മലയാളം", "हिन्दी"].map((lang) => (
                  <div key={lang} className="rounded-xl border border-[#163832]/12 bg-white/90 py-2.5 shadow-xs">
                    {lang}
                  </div>
                ))}
              </div>
            </Reveal>

            <Reveal delay={120} className="order-1 lg:order-2">
              <Eyebrow>STORVA AI Studio</Eyebrow>
              <h2 className="mt-4 text-[2rem] font-bold leading-[1.08] text-[#051F20] sm:text-5xl">
                Write listings &amp; design your shop{" "}
                <span className="font-serif font-normal italic tracking-normal text-[#235347]">with AI.</span>
              </h2>
              <p className="mt-4 text-[16.5px] leading-relaxed text-[#235347]">
                Turn product photos into ready-to-publish listings, craft multilingual SEO copy, and customize your
                entire storefront through natural conversation — with full preview &amp; version history.
              </p>

              <ul className="mt-8 space-y-5">
                {aiHighlights.map((item) => (
                  <li key={item.title} className="flex items-start gap-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-gradient text-white shadow-sm">
                      <item.icon className="size-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-[#051F20]">{item.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#235347]">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* 7. Pricing Plans */}
        <PricingSection />

        {/* Start CTA Banner */}
        <section id="start" className="scroll-mt-20 px-5 py-14 sm:py-20">
          <Reveal className="relative mx-auto max-w-5xl overflow-hidden rounded-[2rem] bg-deep-gradient px-6 py-16 text-center text-white shadow-elevated sm:rounded-[2.5rem] sm:px-12 sm:py-24">
            <div className="absolute inset-0 bg-grid opacity-40 mask-fade-b" aria-hidden />
            <div className="absolute -top-24 left-1/2 h-48 w-2/3 -translate-x-1/2 rounded-full bg-[#8EB69B]/20 blur-3xl" aria-hidden />
            <div className="relative">
              <Eyebrow tone="inverse">Your next chapter starts here</Eyebrow>
              <h2 className="mt-4 text-[2.1rem] font-bold leading-[1.05] text-white sm:text-6xl">
                Ready to open{" "}
                <span className="font-serif font-normal italic tracking-normal text-[#8EB69B]">your store?</span>
              </h2>
              <p className="mx-auto mt-5 max-w-md text-[17px] text-[#DAF1DE]/85">
                Start on the free plan and upgrade only when you grow.
              </p>
              <div className="mx-auto mt-9 flex max-w-sm justify-center sm:max-w-none">
                <Link
                  to={signedIn ? "/dashboard" : "/login"}
                  className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold text-[#051F20] shadow-elevated transition-all hover:-translate-y-0.5 hover:bg-[#DAF1DE] sm:w-auto"
                >
                  {signedIn ? "Open my dashboard" : "Create my store"}{" "}
                  <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
              <ul className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px] text-[#DAF1DE]/80">
                {promises.map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5">
                    <Check className="size-3.5 text-[#8EB69B]" /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </section>

        {/* 8. FAQ */}
        <section id="faq" className="scroll-mt-20 px-5 pb-16 pt-4 sm:pb-24">
          <div className="mx-auto max-w-3xl">
            <Reveal className="text-center">
              <Eyebrow>Questions</Eyebrow>
              <h2 className="mt-4 text-[2rem] font-bold leading-[1.08] text-[#051F20] sm:text-5xl">
                Good to{" "}
                <span className="font-serif font-normal italic tracking-normal text-[#235347]">know.</span>
              </h2>
            </Reveal>
            <div className="mt-10 divide-y divide-[#163832]/10 overflow-hidden rounded-3xl border border-[#163832]/12 bg-white shadow-soft">
              {faqs.map((f) => (
                <details key={f.q} className="group px-5 py-4 sm:px-7 sm:py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-[15px] font-semibold text-[#051F20] sm:text-base [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <ChevronDown className="size-4 shrink-0 text-[#235347] transition-transform duration-300 group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 pr-6 text-[15px] leading-relaxed text-[#235347]">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* 9. Footer */}
      <SiteFooter />
    </div>
  );
        }
