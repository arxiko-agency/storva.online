// src/components/storva/feature-carousel.tsx
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  Check,
  CreditCard,
  FileText,
  Package,
  Palette,
  Rocket,
  Sparkles,
  Store,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { Eyebrow } from "@/components/storva/brand";
import {
  AiDraftMock,
  AnalyticsMock,
  CheckoutMock,
  CustomersMock,
  DesignerMock,
  InvoiceMock,
  NotificationsMock,
  OrdersInventoryMock,
  PlanUsageMock,
  ProductsMock,
  SetupMock,
} from "@/components/storva/mockups";
import { Reveal } from "@/components/storva/reveal";
import { cn } from "@/lib/utils";

const INTERVAL_MS = 3000;
const SCROLL_LOCK_MS = 800;
const RESUME_DELAY_MS = 6000;
// Cards move on by themselves every 3 seconds; touching or swiping pauses them for a while.
const AUTOPLAY = true;

type Feature = {
  icon: LucideIcon;
  title: string;
  text: string;
  points: string[];
  visual: React.ReactNode;
};

const features: Feature[] = [
  {
    icon: Rocket,
    title: "Online Store Creation",
    text: "Launch your own storefront without writing code.",
    points: ["Your own store link (/shop/your-name)", "No coding required", "Store name and business details"],
    visual: <SetupMock className="mx-auto max-w-xs" />,
  },
  {
    icon: Package,
    title: "Product Management",
    text: "Add and organise your catalogue from the dashboard.",
    points: ["Add products manually with photos", "Names, descriptions, prices and stock", "Categories and bulk edit"],
    visual: <ProductsMock className="mx-auto max-w-sm" />,
  },
  {
    icon: Palette,
    title: "Live Store Designer",
    text: "Make the storefront yours and preview it before you publish.",
    points: ["Colours, fonts and layouts", "Desktop, tablet and mobile preview", "Sections and extra pages"],
    visual: <DesignerMock />,
  },
  {
    icon: Store,
    title: "Storefront & Shopping",
    text: "A catalogue your customers can browse and buy from.",
    points: ["Product pages, search and categories", "Shopping cart and checkout", "Cash on delivery"],
    visual: <CheckoutMock className="mx-auto max-w-[17rem]" />,
  },
  {
    icon: Truck,
    title: "Order Management",
    text: "Follow every order from new to delivered.",
    points: ["Customer details and delivery address", "Order status updates", "Courier and tracking added by hand"],
    visual: <OrdersInventoryMock className="mx-auto max-w-sm" />,
  },
  {
    icon: Users,
    title: "Customer Management",
    text: "Know who is buying and what they ordered.",
    points: ["Records and order history", "Notes and tags", "Block cash on delivery per customer"],
    visual: <CustomersMock className="mx-auto max-w-sm" />,
  },
  {
    icon: FileText,
    title: "GST & Invoicing",
    text: "Set up your GST details once and let STORVA do the maths.",
    points: ["GSTIN and GST rate settings", "Tax calculated on orders", "Printable invoices, GST and HSN CSV reports"],
    visual: <InvoiceMock className="mx-auto max-w-sm" />,
  },
  {
    icon: Bell,
    title: "Notifications",
    text: "Stay on top of new orders and stock levels in your dashboard.",
    points: ["New-order alerts in the app", "Low-stock alerts with your own threshold", "A notification inbox and preferences"],
    visual: <NotificationsMock className="mx-auto max-w-sm" />,
  },
  {
    icon: Sparkles,
    title: "AI Studio",
    text: "Write better listings in less time, then review every draft.",
    points: [
      "Titles, descriptions, SEO, categories and prices",
      "Product details from a photo (Growth and above)",
      "Marketing copy and captions (Pro and above) in English, Malayalam and Hindi",
    ],
    visual: <AiDraftMock className="mx-auto max-w-[17rem]" />,
  },
  {
    icon: BarChart3,
    title: "Business Analytics",
    text: "See what sells, who visits and where shoppers drop off.",
    points: ["Revenue and sales analytics", "Visitors, traffic sources and shopping funnel", "Top products and CSV report exports"],
    visual: <AnalyticsMock className="mx-auto max-w-xl" />,
  },
  {
    icon: CreditCard,
    title: "Subscription Management",
    text: "Start free, then change plans as your store grows.",
    points: ["Product, order, storage and AI limits", "Usage tracking in your dashboard", "Upgrade, downgrade, cancel, monthly or yearly"],
    visual: <PlanUsageMock className="mx-auto max-w-sm" />,
  },
];

export function FeatureCarousel() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const sectionRef = useRef<HTMLElement>(null);
  const lockUntil = useRef(0);
  const cooldownTimer = useRef<number | undefined>(undefined);

  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [run, setRun] = useState(0);

  const last = features.length - 1;
  const paused = hover || focused || touching || cooldown;
  const autoplay = AUTOPLAY && !reduced && inView && !paused;

  // Respect the reduced-motion setting.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Only move on while the section is on screen and the tab is visible.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    let visible = false;
    const sync = () => setInView(visible && !document.hidden);
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting;
        sync();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const goTo = useCallback(
    (index: number) => {
      const scroller = scrollerRef.current;
      const slide = slideRefs.current[index];
      if (!scroller || !slide) return;
      const next = Math.max(0, Math.min(last, index));
      const target = slideRefs.current[next];
      if (!target) return;
      const pad = parseFloat(getComputedStyle(scroller).paddingLeft) || 0;
      const left = target.offsetLeft - pad;
      // Looping from the last card back to the first jumps straight there (the card fades in) instead of rewinding.
      const far = Math.abs(scroller.scrollLeft - left) > scroller.clientWidth * 1.5;
      lockUntil.current = Date.now() + (reduced || far ? 0 : SCROLL_LOCK_MS);
      setActive(next);
      scroller.scrollTo({ left, behavior: reduced || far ? "auto" : "smooth" });
    },
    [last, reduced],
  );

  // Advance every 3 seconds and loop back to the first feature after the last.
  useEffect(() => {
    if (!autoplay) return;
    const id = window.setTimeout(() => goTo(active >= last ? 0 : active + 1), INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [autoplay, active, run, goTo, last]);

  // Restart the progress fill each time autoplay resumes.
  useEffect(() => {
    if (autoplay) setRun((r) => r + 1);
  }, [autoplay]);

  // Keep the active feature in sync with manual scrolling and swiping.
  const onScroll = () => {
    if (Date.now() < lockUntil.current) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2) {
      setActive(last);
      return;
    }
    const pad = parseFloat(getComputedStyle(scroller).paddingLeft) || 0;
    let best = 0;
    let bestDistance = Infinity;
    slideRefs.current.forEach((slide, i) => {
      if (!slide) return;
      const d = Math.abs(slide.offsetLeft - pad - scroller.scrollLeft);
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    setActive(best);
  };

  // After touch or wheel use, stay paused for a while before resuming.
  const holdPause = () => {
    setCooldown(true);
    window.clearTimeout(cooldownTimer.current);
    cooldownTimer.current = window.setTimeout(() => setCooldown(false), RESUME_DELAY_MS);
  };
  useEffect(() => () => window.clearTimeout(cooldownTimer.current), []);

  const manual = (index: number) => {
    holdPause();
    goTo(index);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      manual(active + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      manual(active - 1);
    }
  };

  return (
    <section ref={sectionRef} id="services" className="scroll-mt-16 overflow-x-clip py-16 sm:py-24">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 sm:flex-row sm:items-end sm:justify-between">
        <Reveal className="max-w-2xl">
          <Eyebrow>One platform</Eyebrow>
          <h2 className="mt-4 text-[2rem] font-bold leading-[1.08] text-[#051F20] sm:text-5xl">
            Everything you need to run{" "}
            <span className="font-serif font-normal italic tracking-normal text-[#235347]">your online business.</span>
          </h2>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-[#235347]">
            Eleven tools that already live in your STORVA dashboard.
          </p>
        </Reveal>
        <div className="flex items-center gap-1.5 self-start sm:self-end" role="group" aria-label="Feature slides">
          {features.map((f, i) => (
            <button
              key={f.title}
              type="button"
              onClick={() => manual(i)}
              aria-label={`Show ${f.title}`}
              aria-current={i === active}
              className={cn(
                "h-2 rounded-full transition-all duration-300 cursor-pointer",
                i === active ? "w-7 bg-[#163832]" : "w-2 bg-[#8EB69B]/55 hover:bg-[#235347]",
              )}
            />
          ))}
        </div>
      </div>

      <div
        ref={scrollerRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="STORVA features"
        aria-live={autoplay ? "off" : "polite"}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={onScroll}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(false)}
        onPointerDown={(e) => e.pointerType !== "mouse" && setTouching(true)}
        onPointerUp={() => {
          if (touching) {
            setTouching(false);
            holdPause();
          }
        }}
        onPointerCancel={() => {
          setTouching(false);
          holdPause();
        }}
        onTouchStart={() => setTouching(true)}
        onTouchEnd={() => {
          setTouching(false);
          holdPause();
        }}
        onWheel={holdPause}
        onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
        className="relative mt-10 flex snap-x snap-mandatory items-stretch overflow-x-auto overscroll-x-contain py-4 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring/40 [&::-webkit-scrollbar]:hidden"
      >
        {features.map((f, i) => (
          <div
            key={f.title}
            ref={(el) => {
              slideRefs.current[i] = el;
            }}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${features.length}: ${f.title}`}
            className="flex w-full shrink-0 snap-center snap-always justify-center px-5"
          >
            <article
              className={cn(
                "relative isolate flex h-[34rem] w-full max-w-md flex-col overflow-hidden rounded-[2rem] border border-transparent bg-deep-gradient p-6 text-deep-foreground shadow-soft transition-[box-shadow,opacity,transform] duration-500 sm:h-[36rem] sm:max-w-xl sm:p-8 lg:h-[30rem] lg:max-w-6xl lg:flex-row lg:gap-10 lg:p-10",
                i === active ? "scale-100 opacity-100 shadow-elevated" : "scale-[0.97] opacity-60",
              )}
            >
              <div className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-40 mask-fade-b" aria-hidden />
              <div className="pointer-events-none absolute -right-16 -top-16 -z-10 size-56 rounded-full bg-primary-glow/20 blur-3xl" aria-hidden />

              <div className="flex shrink-0 flex-col lg:w-[42%]">
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-2xl bg-[#163832]/85 text-[#DAF1DE] ring-1 ring-[#8EB69B]/30 sm:size-12">
                    <f.icon className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="font-serif text-4xl italic leading-none tabular-nums text-[#DAF1DE]/30 sm:text-5xl">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold leading-tight text-white sm:mt-6 sm:text-2xl lg:text-[1.7rem]">{f.title}</h3>
                <p className="mt-2 max-w-md text-[14px] leading-relaxed text-[#DAF1DE]/80 sm:text-[15px]">{f.text}</p>
                <ul className="mt-3 space-y-1.5 sm:mt-4">
                  {f.points.map((t) => (
                    <li key={t} className="flex items-start gap-2 text-[13px] leading-snug sm:text-[13.5px]">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-[#8EB69B]" strokeWidth={2.5} />
                      <span className="text-[#DAF1DE]">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Preview: fills the space left in the card, so every card keeps exactly the same size. */}
              <div className="relative mt-4 min-h-0 flex-1 overflow-hidden rounded-2xl bg-deep-foreground/5 text-foreground ring-1 ring-deep-foreground/10 sm:mt-5 lg:mt-0">
                <div className="absolute inset-3 flex items-start justify-center [mask-image:linear-gradient(to_bottom,#000_85%,transparent)] sm:inset-4 lg:items-center">
                  <div className="w-full">{f.visual}</div>
                </div>
              </div>
            </article>
          </div>
        ))}
      </div>

      <p className="mx-auto mt-3 max-w-6xl px-5 text-xs text-muted-foreground">
        Screens shown use sample data.
      </p>
    </section>
  );
        }
