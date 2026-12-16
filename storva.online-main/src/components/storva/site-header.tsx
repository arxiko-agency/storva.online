import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Link } from "@tanstack/react-router";

import { useSignedIn } from "@/hooks/use-signed-in";
import { LANDING_COPY } from "@/lib/landing-i18n";
import { cn } from "@/lib/utils";
import { Logo } from "./brand";

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const signedIn = useSignedIn();
  const nav = LANDING_COPY.en.nav;

  const navLinks = [
    { href: "/#services", label: nav.features },
    { href: "/#templates", label: nav.templates },
    { href: "/#how-it-works", label: nav.howItWorks },
    { href: "/#payments", label: nav.payments },
    { href: "/#pricing", label: nav.pricing },
    { href: "/#faq", label: nav.faq },
  ];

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
          "mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 rounded-full px-3.5 transition-all duration-300 sm:px-6",
          scrolled || open
            ? "border border-[#163832]/15 bg-white/95 shadow-[0_14px_34px_-18px_rgba(5,31,32,0.24)]"
            : "border border-[#163832]/10 bg-white/90 shadow-[0_8px_24px_-16px_rgba(5,31,32,0.14)]",
        )}
      >
        <Logo />

        <nav className="hidden items-center gap-0.5 text-[13.5px] font-medium text-[#163832]/85 lg:flex" aria-label="Main navigation">
          {navLinks.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-full px-3 py-2 transition-colors hover:bg-[#DAF1DE]/75 hover:text-[#051F20] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163832]"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            to={signedIn ? "/dashboard" : "/login"}
            className="hidden rounded-full px-3.5 py-2 text-sm font-semibold text-[#0B2B26] transition-colors hover:bg-[#DAF1DE]/65 hover:text-[#051F20] sm:inline-flex"
          >
            {signedIn ? nav.dashboard : nav.login}
          </Link>
          <Link
            to={signedIn ? "/dashboard" : "/login"}
            className="group inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary-gradient px-3.5 py-2 text-xs font-semibold text-white shadow-cta transition hover:brightness-110 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <span>{signedIn ? nav.openStore : nav.startSelling}</span>
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 sm:size-4" />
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
          className="mx-auto mt-2 max-w-6xl rounded-3xl border border-[#163832]/14 bg-white p-4 shadow-[0_20px_42px_-18px_rgba(5,31,32,0.28)] lg:hidden"
          aria-label="Mobile navigation"
        >
          {navLinks.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between rounded-xl border-b border-[#163832]/8 px-3 py-3 text-base font-medium text-[#051F20] transition-colors hover:bg-[#DAF1DE]/55 last:border-b-0"
            >
              {l.label}
              <ArrowRight className="size-4 text-[#235347]" />
            </a>
          ))}
          <Link
            to={signedIn ? "/dashboard" : "/login"}
            onClick={() => setOpen(false)}
            className="mt-2 flex min-h-11 items-center justify-between rounded-xl bg-[#DAF1DE]/60 px-3 py-3 text-base font-semibold text-[#0B2B26]"
          >
            {signedIn ? nav.dashboard : nav.login}
            <ArrowRight className="size-4 text-[#163832]" />
          </Link>
        </nav>
      )}
    </header>
  );
}
