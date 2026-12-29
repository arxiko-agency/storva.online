import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";

import { Logo } from "./brand";

const platformLinks = [
  { href: "/#services", label: "All features" },
  { href: "/#product-management", label: "Product management" },
  { href: "/#ai-features", label: "AI Studio" },
  { href: "/login", label: "Merchant portal" },
];

const resourceLinks = [
  { href: "/#how-it-works", label: "How STORVA works" },
  { href: "/#pricing", label: "Pricing plans" },
  { href: "/#faq", label: "FAQ" },
  { href: "/#start", label: "Start for free" },
];

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-[#163832]/12 bg-gradient-to-b from-white to-[#DAF1DE]/45 px-5 py-14">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-[#235347]">
            Built for ambitious small businesses to launch a storefront, manage inventory and orders, and scale with AI.
          </p>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">Platform</h3>
          <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
            {platformLinks.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="transition-colors hover:text-[#051F20]">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">Resources</h3>
          <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
            {resourceLinks.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="inline-flex items-center gap-1 transition-colors hover:text-[#051F20]">
                  {l.label}
                  {l.href === "/#start" && <ArrowUpRight className="size-3.5 text-[#235347]" />}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#051F20]">Legal &amp; Access</h3>
          <ul className="mt-3.5 space-y-2.5 text-sm font-medium text-[#163832]/85">
            <li>
              <Link to="/login" className="transition-colors hover:text-[#051F20]">
                Merchant login
              </Link>
            </li>
            <li>
              <Link to="/terms" className="transition-colors hover:text-[#051F20]">
                Terms &amp; Conditions
              </Link>
            </li>
            <li>
              <Link to="/privacy" className="transition-colors hover:text-[#051F20]">
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link to="/refund" className="transition-colors hover:text-[#051F20]">
                Refund Policy
              </Link>
            </li>
            <li>
              <Link to="/cancellation" className="transition-colors hover:text-[#051F20]">
                Cancellation Policy
              </Link>
            </li>
            <li>
              <Link to="/contact" className="transition-colors hover:text-[#051F20]">
                Contact Us
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="mx-auto mt-10 flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#163832]/10 pt-6 text-xs text-[#235347]/85">
        <span>© {new Date().getFullYear()} STORVA. All rights reserved.</span>
        <span>Your business, beautifully online.</span>
      </div>
    </footer>
  );
}
