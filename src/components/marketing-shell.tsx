import { Link } from "@tanstack/react-router";
import { Check, Menu, Sparkles, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { StatusBadge } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";

export function MarketingHeader() {
  const [open, setOpen] = useState(false);
  const nav = [
    { label: "Features", href: "/landing#services" },
    { label: "How it works", href: "/landing#how-it-works" },
    { label: "AI Studio", href: "/landing#ai-features" },
    { label: "Pricing", href: "/pricing" },
    { label: "FAQ", href: "/landing#faq" },
  ];

  return (
    <header className="sticky top-0 z-30 border-b bg-surface/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link to="/landing" className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-forest text-sm font-bold text-primary-foreground">
            S
          </span>
          <span className="text-[15px] font-semibold tracking-tight">STORVA</span>
        </Link>

        <nav aria-label="Marketing" className="hidden items-center gap-6 text-sm md:flex">
          {nav.map((item) => (
            <a
              key={item.label}
              href={item.href}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Button asChild variant="ghost" size="sm">
            <Link to="/">Dashboard</Link>
          </Button>
          <Button asChild size="sm" className="rounded-full bg-forest text-primary-foreground">
            <Link to="/onboarding">Start selling</Link>
          </Button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Toggle navigation"
          className="md:hidden"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-4" /> : <Menu className="size-4" />}
        </Button>
      </div>

      {open ? (
        <div className="border-t bg-surface px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-3 text-sm">
            {nav.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setOpen(false)}
                className="text-muted-foreground"
              >
                {item.label}
              </a>
            ))}
            <div className="flex gap-2 pt-2">
              <Button asChild variant="outline" className="flex-1">
                <Link to="/">Dashboard</Link>
              </Button>
              <Button asChild className="flex-1 bg-forest text-primary-foreground">
                <Link to="/onboarding">Start selling</Link>
              </Button>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t bg-surface py-12 text-sm">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:grid-cols-4 sm:px-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-forest text-xs font-bold text-primary-foreground">
              S
            </span>
            <span className="font-semibold">STORVA</span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Calm commerce for modern Indian brands. Storefront, orders, GST &amp; AI in one place.
          </p>
        </div>
        <div>
          <p className="font-medium">Platform</p>
          <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
            <li><a href="/landing#services" className="hover:text-foreground">Features</a></li>
            <li><Link to="/pricing" className="hover:text-foreground">Pricing</Link></li>
            <li>
              <Link to="/shop/$slug" params={{ slug: "fieldandhearth" }} className="hover:text-foreground">
                Demo storefront
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-medium">Workspace</p>
          <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
            <li><Link to="/" className="hover:text-foreground">Merchant dashboard</Link></li>
            <li><Link to="/ai-studio" className="hover:text-foreground">AI Studio</Link></li>
            <li><Link to="/onboarding" className="hover:text-foreground">Store setup</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-medium">Legal &amp; Access</p>
          <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
            <li><Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link></li>
            <li><Link to="/terms" className="hover:text-foreground">Terms of Service</Link></li>
            <li><Link to="/auth" className="hover:text-foreground">Sign in</Link></li>
          </ul>
        </div>
      </div>
      <div className="mx-auto mt-10 max-w-6xl border-t px-4 pt-6 text-xs text-muted-foreground sm:px-6">
        © 2026 STORVA · Built for small businesses across India.
      </div>
    </footer>
  );
}

export function PricingComparisonSection() {
  const [yearly, setYearly] = useState(false);

  const tiers = [
    {
      name: "Free",
      monthly: 0,
      badge: null,
      desc: "Launch your shop and accept UPI & COD orders.",
      features: ["Up to 25 products", "100 orders / month", "Direct UPI & COD", "1 storefront template"],
    },
    {
      name: "Growth",
      monthly: 249,
      badge: "Recommended",
      desc: "Unlock AI Studio, WhatsApp alerts and custom themes.",
      features: ["Unlimited products", "500 AI credits / month", "WhatsApp notifications", "Custom domain ready"],
    },
    {
      name: "Pro",
      monthly: 899,
      badge: "14-day trial",
      desc: "Unlimited AI, Shiprocket sync and team roles.",
      features: ["Unlimited AI Studio", "All 12 templates", "HSN & GST CSV exports", "Priority support"],
    },
  ];

  const rows = [
    ["Products", "25", "Unlimited", "Unlimited", "Unlimited"],
    ["Monthly orders", "100", "2,500", "Unlimited", "Unlimited"],
    ["AI Studio credits", "Trial only", "500 / mo", "Unlimited", "Unlimited"],
    ["Photo extraction & SEO", "—", "Included", "Included", "Included"],
    ["Analytics & GST CSV", "Basic", "Full + GST", "Full + HSN", "Dedicated"],
  ];

  return (
    <section id="pricing" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-forest">Pricing</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Start free, grow at your own pace
          </h2>
        </div>
        <label className="flex items-center gap-2.5 text-sm">
          <span className={cn(!yearly && "font-medium")}>Monthly</span>
          <Switch checked={yearly} onCheckedChange={setYearly} aria-label="Yearly billing toggle" />
          <span className={cn(yearly && "font-medium")}>Yearly</span>
          <StatusBadge tone="good">2 months free</StatusBadge>
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {tiers.map((t) => {
          const price = yearly ? t.monthly * 10 : t.monthly;
          return (
            <div
              key={t.name}
              className={cn(
                "flex flex-col rounded-2xl border bg-surface p-6",
                t.badge === "Recommended" && "border-forest ring-1 ring-forest/20",
              )}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{t.name}</h3>
                {t.badge ? <StatusBadge tone="good">{t.badge}</StatusBadge> : null}
              </div>
              <p className="my-4 text-3xl font-semibold">
                {price ? inr(price) : "Free"}
                {price ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    {yearly ? " / yr" : " / mo"}
                  </span>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">{t.desc}</p>
              <ul className="my-5 flex-1 space-y-2 text-xs">
                {t.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <Check className="size-3.5 text-forest" /> {f}
                  </li>
                ))}
              </ul>
              <Button asChild className="w-full bg-forest text-primary-foreground">
                <Link to="/billing">Choose {t.name}</Link>
              </Button>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-forest-soft p-6">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 text-forest" />
          <div>
            <h3 className="font-semibold text-forest">Enterprise Plan · {inr(2499)}/mo</h3>
            <p className="text-xs text-muted-foreground">
              Multi-store operations, custom SLA, and dedicated onboarding support.
            </p>
          </div>
        </div>
        <Button asChild variant="outline">
          <Link to="/billing">Explore Enterprise</Link>
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-surface">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-secondary/50 text-left text-muted-foreground">
              <th className="px-4 py-3 font-medium">Feature</th>
              <th className="px-4 py-3 font-medium">Free</th>
              <th className="px-4 py-3 font-medium">Growth</th>
              <th className="px-4 py-3 font-medium">Pro</th>
              <th className="px-4 py-3 font-medium">Enterprise</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, i) => (
                  <td key={i} className={cn("px-4 py-3", i === 0 && "font-medium")}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LegalPageShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <MarketingHeader />
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="space-y-4">{children}</div>
      </main>
      <MarketingFooter />
    </div>
  );
}
