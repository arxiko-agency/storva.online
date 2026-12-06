import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, CheckCircle2, Clock, PackagePlus, Store, Globe, Palette, Copy, Check, ArrowRight } from "lucide-react";
import { isPlaceholderSlug, storefrontHost } from "@/lib/domain-rules";

export type StoreProfile = {
  store_name: string | null;
  store_slug: string | null;
  category: string | null;
  onboarding_completed: boolean | null;
};

const ACTION =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold backdrop-blur-md transition duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]";

export function StoreOverviewCard({
  profile,
  productCount,
  setupPercent,
}: {
  profile: StoreProfile;
  productCount: number;
  /** 0–100 progress of the store setup checklist; falls back to done / not done. */
  setupPercent?: number | null;
}) {
  const [copied, setCopied] = useState(false);
  const host = profile.store_slug && !isPlaceholderSlug(profile.store_slug) ? storefrontHost(profile.store_slug) : null;
  const url = host ? `https://${host}` : null;
  const done = !!profile.onboarding_completed;
  const percent = Math.max(0, Math.min(100, Math.round(setupPercent ?? (done ? 100 : 0))));

  const copy = () => {
    if (!url) return;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-3xl border border-[#8EB69B]/25 bg-[radial-gradient(120%_150%_at_0%_0%,rgba(47,122,95,0.38)_0%,rgba(22,56,50,0.7)_45%,rgba(5,31,32,0.92)_100%)] p-5 shadow-[inset_0_1px_0_rgba(218,241,222,0.12),0_24px_50px_-28px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#8EB69B]/35 bg-gradient-to-br from-[#2f7a5f] to-[#163832] text-[#DAF1DE] shadow-[0_10px_24px_-12px_rgba(52,211,153,0.6)]">
              <Store size={24} strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-xl font-semibold tracking-tight text-white sm:text-2xl">{profile.store_name || "Your store"}</h2>
                {profile.category && (
                  <span className="rounded-full border border-[#8EB69B]/25 bg-[#051F20]/55 px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#DAF1DE]">{profile.category}</span>
                )}
              </div>
              {host ? (
                <div className="mt-1.5 flex min-w-0 items-center gap-1.5 rounded-xl border border-[#8EB69B]/22 bg-[#051F20]/60 py-1 pl-3 pr-1">
                  <Globe size={13} className="shrink-0 text-emerald-300" />
                  <span className="truncate font-mono text-sm text-[#DAF1DE]">{host}</span>
                  <button
                    type="button"
                    onClick={copy}
                    aria-label="Copy store domain"
                    title="Copy domain"
                    className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8EB69B] transition hover:bg-[#235347]/70 hover:text-white active:scale-95"
                  >
                    {copied ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
                  </button>
                  <a
                    href={url ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Visit store"
                    title="Visit store"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8EB69B] transition hover:bg-[#235347]/70 hover:text-white active:scale-95"
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
              ) : (
                <Link to="/settings" className="mt-1 inline-flex items-center gap-1 text-sm text-[#8EB69B] hover:text-white">
                  Choose your storename.storva.online address <ArrowRight size={12} />
                </Link>
              )}
            </div>
          </div>

          <div className="w-full shrink-0 lg:w-72">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#DAF1DE]">
                {done ? <CheckCircle2 size={13} className="text-emerald-300" /> : <Clock size={13} />}
                {done ? "Setup complete" : "Setup incomplete"}
              </span>
              <span className="font-semibold text-white">{percent}%</span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-[#051F20]/80"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Store setup progress"
            >
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-[#8EB69B] transition-[width] duration-700" style={{ width: `${percent}%` }} />
            </div>
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          {!done && (
            <Link to="/onboarding" className={`${ACTION} border-emerald-300/40 bg-gradient-to-r from-[#2f7a5f] to-[#235347] text-white shadow-[0_10px_24px_-14px_rgba(52,211,153,0.6)] hover:brightness-110`}>
              Complete store setup <ArrowRight size={13} />
            </Link>
          )}
          <Link to="/settings" className={`${ACTION} border-[#8EB69B]/30 bg-[#051F20]/55 text-[#DAF1DE] hover:border-[#DAF1DE]/45 hover:text-white`}>
            <Globe size={13} /> Domain &amp; Details
          </Link>
          <Link to="/design" className={`${ACTION} border-[#8EB69B]/30 bg-[#051F20]/55 text-[#DAF1DE] hover:border-[#DAF1DE]/45 hover:text-white`}>
            <Palette size={13} /> Customize Theme
          </Link>
        </div>
      </section>

      {productCount === 0 && (
        <section className="flex flex-col items-center rounded-2xl border border-dashed border-[#8EB69B]/35 bg-[linear-gradient(145deg,rgba(22,56,50,0.52)_0%,rgba(11,43,38,0.75)_100%)] px-6 py-8 text-center backdrop-blur-xl">
          <PackagePlus size={32} className="mb-3 text-[#DAF1DE]" />
          <h3 className="text-base font-semibold text-white">Add your first product</h3>
          <p className="mt-1 max-w-sm text-sm text-[#8EB69B]">Your store is ready. Add a product to start selling on STORVA.</p>
          <Link
            to="/products"
            className="mt-5 rounded-xl border border-[#8EB69B]/40 bg-gradient-to-r from-[#235347] to-[#163832] px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110"
          >
            Add Product
          </Link>
        </section>
      )}
    </div>
  );
}
