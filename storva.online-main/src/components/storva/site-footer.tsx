import { Link } from "@tanstack/react-router";
import { Mail, Phone, ShieldCheck } from "lucide-react";

import { LANDING_COPY } from "@/lib/landing-i18n";
import { Logo } from "./brand";

export function SiteFooter() {
  const f = LANDING_COPY.en.footer;

  return (
    <footer className="relative border-t border-[#163832]/12 bg-gradient-to-b from-white to-[#DAF1DE]/45 px-5 pb-12 pt-14 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr] lg:gap-10">
          <div className="space-y-3 sm:col-span-2 lg:col-span-1">
            <Logo />
            <p className="max-w-xs text-sm leading-relaxed text-[#235347]">{f.tagline}</p>
          </div>

          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">
              Product
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
              <li>
                <a href="/#services" className="transition-colors hover:text-[#051F20]">
                  Features
                </a>
              </li>
              <li>
                <a href="/#templates" className="transition-colors hover:text-[#051F20]">
                  Templates
                </a>
              </li>
              <li>
                <a href="/#how-it-works" className="transition-colors hover:text-[#051F20]">
                  How it works
                </a>
              </li>
              <li>
                <Link to="/pricing" className="transition-colors hover:text-[#051F20]">
                  Pricing
                </Link>
              </li>
            </ul>
          </div>

          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">
              Company
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
              <li>
                <a href="/#faq" className="transition-colors hover:text-[#051F20]">
                  FAQ
                </a>
              </li>
              <li>
                <Link to="/login" className="transition-colors hover:text-[#051F20]">
                  Merchant Login
                </Link>
              </li>
              <li>
                <Link to="/admin/login" className="transition-colors hover:text-[#051F20]">
                  Admin Login
                </Link>
              </li>
            </ul>
          </div>

          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">
              Legal &amp; Support
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
              <li>
                <Link to="/privacy" className="transition-colors hover:text-[#051F20]">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="transition-colors hover:text-[#051F20]">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <a
                  href="mailto:storvaonline@gmail.com"
                  className="transition-colors hover:text-[#051F20]"
                >
                  Contact Support
                </a>
              </li>
            </ul>
          </div>

          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">
              Social
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
              <li>
                <a
                  href="https://instagram.com"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-colors hover:text-[#051F20]"
                >
                  Instagram
                </a>
              </li>
              <li>
                <a
                  href="https://x.com"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-colors hover:text-[#051F20]"
                >
                  X (Twitter)
                </a>
              </li>
              <li>
                <a
                  href="https://youtube.com"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-colors hover:text-[#051F20]"
                >
                  YouTube
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[#163832]/12 pt-6 text-center text-xs text-[#235347] sm:flex-row sm:text-left">
          <span>© 2026 STORVA. All rights reserved.</span>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 font-semibold text-[#163832] transition-colors hover:text-[#051F20]"
            >
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Admin</span>
            </Link>
            <a
              href="mailto:storvaonline@gmail.com"
              className="inline-flex items-center gap-1.5 font-medium text-[#163832] transition-colors hover:text-[#051F20]"
            >
              <Mail className="size-3.5 shrink-0" aria-hidden="true" />
              <span>storvaonline@gmail.com</span>
            </a>
            <a
              href="tel:+918129161124"
              className="inline-flex items-center gap-1.5 font-medium text-[#163832] transition-colors hover:text-[#051F20]"
            >
              <Phone className="size-3.5 shrink-0" aria-hidden="true" />
              <span>8129161124</span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
