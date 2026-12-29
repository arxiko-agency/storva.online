import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Link } from "@tanstack/react-router";

import { useSignedIn } from "@/hooks/use-signed-in";
import { cn } from "@/lib/utils";
import { Logo } from "./brand";

const navLinks = [
  { href: "/#services", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#product-management", label: "Products" },
  { href: "/#ai-features", label: "AI Studio" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const signedIn = useSignedIn();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
      <div
        className={cn(
          "mx-auto flex h-16 max-w-6xl items-center justify-between rounded-full px-4 transition-all duration-300 sm:px-6",
          scrolled || open
            ? "border border-[#163832]/15 bg-white/90 shadow-[0_18px_42px_-20px_rgba(5,31,32,0.28)] backdrop-blur-xl"
            : "border border-[#163832]/10 bg-white/80 shadow-[0_10px_30px_-18px_rgba(5,31,32,0.16)] backdrop-blur-lg",
        )}
      >
        <Logo />

        <nav className="hidden items-center gap-0.5 text-[13.5px] font-medium text-[#163832]/85 lg:flex" aria-label="Main navigation">
          {navLinks.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-full px-3.5 py-2 transition-all duration-200 hover:bg-[#DAF1DE]/75 hover:text-[#051F20] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163832]"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            to={signedIn ? "/dashboard" : "/login"}
            className="hidden rounded-full px-4 py-2 text-sm font-semibold text-[#0B2B26] transition-colors hover:bg-[#DAF1DE]/65 hover:text-[#051F20] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163832] sm:inline-flex"
          >
            {signedIn ? "Dashboard" : "Login"}
          </Link>
          <Link
            to={signedIn ? "/dashboard" : "/login"}
            className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary-gradient px-3.5 py-2 text-xs font-semibold text-white shadow-cta transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163832] sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <span>{signedIn ? "Open store" : "Start selling"}</span>
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            className="grid size-10 place-items-center rounded-full border border-[#163832]/15 bg-white text-[#051F20] transition-colors hover:bg-[#DAF1DE]/60 lg:hidden"
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          className="mx-auto mt-2 max-w-6xl rounded-3xl border border-[#163832]/14 bg-white/95 p-4 shadow-[0_24px_48px_-20px_rgba(5,31,32,0.3)] backdrop-blur-xl lg:hidden animate-in fade-in slide-in-from-top-2"
          aria-label="Mobile navigation"
        >
          {navLinks.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border-b border-[#163832]/8 px-3 py-3.5 text-base font-medium text-[#051F20] transition-colors hover:bg-[#DAF1DE]/55 last:border-b-0"
            >
              {l.label}
              <ArrowRight className="size-4 text-[#235347]" />
            </a>
          ))}
          <Link
            to={signedIn ? "/dashboard" : "/login"}
            onClick={() => setOpen(false)}
            className="mt-1 flex items-center justify-between rounded-xl bg-[#DAF1DE]/60 px-3 py-3.5 text-base font-semibold text-[#0B2B26]"
          >
            {signedIn ? "My dashboard" : "Login"}
            <ArrowRight className="size-4 text-[#163832]" />
          </Link>
        </nav>
      )}
    </header>
  );
}
