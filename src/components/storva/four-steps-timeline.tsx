import { useEffect, useRef, useState } from "react";
import { Reveal } from "@/components/storva/reveal";

export const FOUR_STEPS = [
  {
    number: "01",
    title: "Create Your Store",
    text: "Set up your store name, link, and business information.",
  },
  {
    number: "02",
    title: "Add Your Products",
    text: "Upload product images, descriptions, prices, HSN codes, and stock levels.",
  },
  {
    number: "03",
    title: "Customize Your Store",
    text: "Choose themes, colours, fonts, and layouts, or use AI to redesign your store.",
  },
  {
    number: "04",
    title: "Launch Your Store",
    text: "Publish your storefront and configure online payments and Cash on Delivery.",
  },
] as const;

export function FourStepTimeline() {
  const listRef = useRef<HTMLOListElement>(null);
  const firstCircleRef = useRef<HTMLSpanElement>(null);
  const lastCircleRef = useRef<HTMLSpanElement>(null);
  const [lineMetrics, setLineMetrics] = useState<{ left: number; top: number; height: number } | null>(null);

  useEffect(() => {
    const measure = () => {
      const listEl = listRef.current;
      const firstEl = firstCircleRef.current;
      const lastEl = lastCircleRef.current;
      if (!listEl || !firstEl || !lastEl) return;

      const listRect = listEl.getBoundingClientRect();
      const firstRect = firstEl.getBoundingClientRect();
      const lastRect = lastEl.getBoundingClientRect();

      const left = firstRect.left - listRect.left + firstRect.width / 2;
      const top = firstRect.top - listRect.top + firstRect.height / 2;
      const bottomCenter = lastRect.top - listRect.top + lastRect.height / 2;
      const height = Math.max(0, bottomCenter - top);

      setLineMetrics((prev) => {
        if (
          prev &&
          Math.abs(prev.left - left) < 0.5 &&
          Math.abs(prev.top - top) < 0.5 &&
          Math.abs(prev.height - height) < 0.5
        ) {
          return prev;
        }
        return { left, top, height };
      });
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (observer && listRef.current) observer.observe(listRef.current);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <ol ref={listRef} className="relative mt-10 flex flex-col gap-6 sm:gap-7">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-0 w-0.5 -translate-x-1/2 rounded-full bg-gradient-to-b from-[#DAF1DE] via-[#8EB69B] to-[#DAF1DE]/80 transition-all duration-300"
        style={
          lineMetrics
            ? {
                left: `${lineMetrics.left}px`,
                top: `${lineMetrics.top}px`,
                height: `${lineMetrics.height}px`,
              }
            : {
                left: "33px",
                top: "33px",
                bottom: "33px",
              }
        }
      />

      {FOUR_STEPS.map((step, i) => (
        <Reveal key={step.number} delay={i * 90}>
          <li className="group relative flex items-start gap-4 rounded-2xl p-2.5 transition-colors duration-200 hover:bg-white/[0.06] sm:gap-5 sm:p-3">
            <span
              ref={i === 0 ? firstCircleRef : i === FOUR_STEPS.length - 1 ? lastCircleRef : undefined}
              className="relative z-10 grid size-11 shrink-0 place-items-center rounded-full border-2 border-[#8EB69B]/60 bg-[#051F20] font-display text-sm font-bold text-[#DAF1DE] shadow-[0_0_0_5px_rgba(11,43,38,0.85),0_8px_18px_-6px_rgba(0,0,0,0.65)] transition-all duration-200 group-hover:scale-105 group-hover:border-[#DAF1DE] group-hover:bg-[#163832] group-hover:text-white sm:size-12 sm:text-base"
            >
              {step.number}
            </span>
            <div className="min-w-0 flex-1 pt-0.5 sm:pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8EB69B]">
                  Step {step.number}
                </span>
              </div>
              <h3 className="mt-0.5 text-lg font-semibold leading-snug text-white sm:text-xl">
                {step.number} – {step.title}
              </h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-[#DAF1DE]/80">{step.text}</p>
            </div>
          </li>
        </Reveal>
      ))}
    </ol>
  );
}
