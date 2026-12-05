import { useCallback, useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, Store } from "lucide-react";

import skincare from "@/assets/skincare-store.webp";
import coffee from "@/assets/coffee-store.webp";
import toy from "@/assets/toy-store.webp";
import bakery from "@/assets/bakery-store.webp";
import fashion from "@/assets/fashion-store.webp";
import homeBanner from "@/assets/hero-store-banner.webp";
import candleStore from "@/assets/hero-product-candle.webp";
import vaseStore from "@/assets/hero-product-vase.webp";
import { cn } from "@/lib/utils";

export const SHOWCASE_INTERVAL_MS = 3000;

export const showcaseSlides = [
  { id: "skincare", src: skincare, title: "Skincare & Botanicals", alt: "A skincare online store shown on a computer and a phone" },
  { id: "coffee", src: coffee, title: "Specialty Coffee Roasters", alt: "A coffee shop online store shown on a computer and a phone" },
  { id: "bakery", src: bakery, title: "Artisan Bakery & Pastries", alt: "A bakery online store shown on a computer and a phone" },
  { id: "fashion", src: fashion, title: "Boutique Apparel & Linen", alt: "A fashion online store shown on a computer and a phone" },
  { id: "toy", src: toy, title: "Curated Kidswear & Toys", alt: "A toy shop online store shown on a computer and a phone" },
  { id: "home-living", src: homeBanner, title: "Home Decor & Living", alt: "A home decor studio online storefront showcase" },
  { id: "candles", src: candleStore, title: "Hand-Poured Home Fragrances", alt: "Small-batch scented candle catalog storefront preview" },
  { id: "ceramics", src: vaseStore, title: "Crafted Ceramics & Pottery", alt: "Artisanal ceramic homeware storefront preview" },
];

export function StoreShowcase() {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true, duration: 28, dragFree: false });
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedSlides, setFailedSlides] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelected(emblaApi.selectedScrollSnap());
    emblaApi.on("select", onSelect);
    onSelect();
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi || paused) return;
    const id = window.setInterval(() => emblaApi.scrollNext(), SHOWCASE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [emblaApi, paused, selected]);

  const goTo = useCallback((i: number) => emblaApi?.scrollTo(i), [emblaApi]);
  const prevSlide = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const nextSlide = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Example STORVA stores"
      className="mx-auto w-full max-w-5xl"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="relative">
        <div
          ref={emblaRef}
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerCancel={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
          className="overflow-hidden rounded-[1.25rem] bg-[#EAF7ED] shadow-showcase ring-1 ring-[#163832]/14 sm:rounded-[1.75rem]"
        >
          <div className="flex touch-pan-y">
            {showcaseSlides.map((slide, i) => (
              <div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${showcaseSlides.length}: ${slide.title}`}
                className="relative min-w-0 shrink-0 grow-0 basis-full"
              >
                {failedSlides[i] ? (
                  <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#F7FCF8] to-[#DAF1DE] p-6 text-center">
                    <span className="grid size-12 place-items-center rounded-2xl bg-[#163832] text-white">
                      <Store className="size-6" />
                    </span>
                    <p className="max-w-sm text-sm font-semibold text-[#051F20]">{slide.alt}</p>
                  </div>
                ) : (
                  <img
                    src={slide.src}
                    alt={slide.alt}
                    loading="eager"
                    fetchPriority={i === 0 ? "high" : "auto"}
                    decoding="async"
                    draggable={false}
                    onError={() => setFailedSlides((prev) => ({ ...prev, [i]: true }))}
                    className="aspect-[16/9] w-full select-none bg-[#EAF7ED] object-cover transition-transform duration-500"
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-[#051F20]/55 via-[#051F20]/15 to-transparent px-4 pb-3.5 pt-10 sm:px-6">
                  <span className="rounded-full border border-white/25 bg-[#051F20]/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                    {slide.title}
                  </span>
                  <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#051F20]">
                    {i + 1} / {showcaseSlides.length}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={prevSlide}
          aria-label="Previous slide"
          className="absolute left-3 top-1/2 z-10 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#163832]/15 bg-white/90 text-[#051F20] shadow-md backdrop-blur-sm transition hover:scale-105 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163832]"
        >
          <ChevronLeft className="size-5" />
        </button>

        <button
          type="button"
          onClick={nextSlide}
          aria-label="Next slide"
          className="absolute right-3 top-1/2 z-10 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#163832]/15 bg-white/90 text-[#051F20] shadow-md backdrop-blur-sm transition hover:scale-105 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163832]"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>

      <div className="mt-5 flex items-center justify-center gap-2" role="tablist" aria-label="Slide pagination">
        {showcaseSlides.map((slide, i) => (
          <button
            key={slide.id}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Show slide ${i + 1}: ${slide.title}`}
            aria-current={i === selected}
            className={cn(
              "h-2.5 cursor-pointer rounded-full transition-all duration-300",
              i === selected ? "w-9 bg-primary" : "w-2.5 bg-border hover:bg-muted-foreground/50",
            )}
          />
        ))}
      </div>
    </section>
  );
}
