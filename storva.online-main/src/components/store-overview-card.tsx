import { Link } from "@tanstack/react-router";
import { ExternalLink, CheckCircle2, Clock, PackagePlus, Store, Globe, Palette } from "lucide-react";
import { resolveStorefrontUrls } from "@/lib/domain-rules";

export type StoreProfile = {
  store_name: string | null;
  store_slug: string | null;
  category: string | null;
  onboarding_completed: boolean | null;
};

export function StoreOverviewCard({ profile, productCount }: { profile: StoreProfile; productCount: number }) {
  const url = profile.store_slug
    ? resolveStorefrontUrls({
        slug: profile.store_slug,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      }).primaryUrl
    : null;
  const done = !!profile.onboarding_completed;

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-4 rounded-2xl border border-[#8EB69B]/24 bg-[linear-gradient(145deg,rgba(22,56,50,0.62)_0%,rgba(11,43,38,0.82)_100%)] p-5 shadow-[inset_0_1px_0_rgba(218,241,222,0.1),0_16px_36px_-22px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#8EB69B]/30 bg-[#235347]/70 text-[#DAF1DE]">
            <Store size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-white">{profile.store_name || "Your store"}</h2>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-[#DAF1DE] transition-colors hover:text-white hover:underline"
              >
                {url.replace("https://", "")}
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {profile.category && (
            <span className="rounded-full border border-[#8EB69B]/25 bg-[#051F20]/55 px-3 py-1 font-medium capitalize text-[#DAF1DE]">
              {profile.category}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
              done
                ? "border-[#8EB69B]/35 bg-[#235347]/75 text-[#DAF1DE]"
                : "border-[#8EB69B]/30 bg-[#163832]/75 text-[#8EB69B]"
            }`}
          >
            {done ? <CheckCircle2 size={12} /> : <Clock size={12} />}
            {done ? "Setup complete" : "Setup incomplete"}
          </span>
          {!done && (
            <Link
              to="/onboarding"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DAF1DE]/35 bg-[#235347] px-3.5 py-1 font-semibold text-white transition hover:bg-[#163832]"
            >
              Complete store setup →
            </Link>
          )}
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#8EB69B]/30 bg-[#051F20]/55 px-3 py-1 font-medium text-[#DAF1DE] transition hover:border-[#DAF1DE]/45 hover:text-white"
          >
            <Globe size={12} /> Domain &amp; Details
          </Link>
          <Link
            to="/design"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#8EB69B]/30 bg-[#051F20]/55 px-3 py-1 font-medium text-[#DAF1DE] transition hover:border-[#DAF1DE]/45 hover:text-white"
          >
            <Palette size={12} /> Customize Theme
          </Link>
        </div>
      </section>

      {productCount === 0 && (
        <section className="flex flex-col items-center rounded-2xl border border-dashed border-[#8EB69B]/35 bg-[linear-gradient(145deg,rgba(22,56,50,0.52)_0%,rgba(11,43,38,0.75)_100%)] px-6 py-8 text-center backdrop-blur-xl">
          <PackagePlus size={32} className="mb-3 text-[#DAF1DE]" />
          <h3 className="text-base font-semibold text-white">Add your first product</h3>
          <p className="mt-1 max-w-sm text-sm text-[#8EB69B]">
            Your store is ready. Add a product to start selling on STORVA.
          </p>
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
