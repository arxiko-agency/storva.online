import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, CheckCircle2, Clock, PackagePlus, Store, Globe, Palette, Copy, Check, ArrowRight, Camera, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { isPlaceholderSlug, storefrontHost } from "@/lib/domain-rules";
import { saveStoreLogo } from "@/lib/store.functions";
import { uploadImage } from "@/lib/upload-image";

export type StoreProfile = {
  store_name: string | null;
  store_slug: string | null;
  category: string | null;
  onboarding_completed: boolean | null;
};

const ACTION =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition duration-150 active:scale-[0.98]";

export function StoreOverviewCard({
  profile,
  productCount,
  setupPercent,
  logoUrl,
}: {
  profile: StoreProfile;
  productCount: number;
  /** 0–100 progress of the store setup checklist; falls back to done / not done. */
  setupPercent?: number | null;
  logoUrl?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const saveLogoFn = useServerFn(saveStoreLogo);
  const queryClient = useQueryClient();

  const host = profile.store_slug && !isPlaceholderSlug(profile.store_slug) ? storefrontHost(profile.store_slug) : null;
  const url = host ? `https://${host}` : null;
  const previewUrl = url ? `${url}?preview=1` : null;
  const done = !!profile.onboarding_completed;
  const percent = Math.max(0, Math.min(100, Math.round(setupPercent ?? (done ? 100 : 0))));

  const copy = () => {
    if (!url) return;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  async function handleLogoPick(file?: File) {
    if (!file) return;
    setUploadingLogo(true);
    try {
      const path = await uploadImage(file);
      await saveLogoFn({ data: { logoPath: path } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["store-settings"] }),
        queryClient.invalidateQueries({ queryKey: ["theme-editor"] }),
      ]);
      toast.success("Store logo updated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload store logo.");
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  }

  async function handleLogoRemove() {
    setUploadingLogo(true);
    try {
      await saveLogoFn({ data: { logoPath: "" } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["store-settings"] }),
        queryClient.invalidateQueries({ queryKey: ["theme-editor"] }),
      ]);
      toast.success("Store logo removed.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove store logo.");
    } finally {
      setUploadingLogo(false);
    }
  }

  return (
    <div className="space-y-3">
      <section className="sv-card !p-4 sm:!px-5 sm:!py-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="relative shrink-0">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                aria-label="Upload store logo"
                onChange={(e) => void handleLogoPick(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                title={logoUrl ? "Change store logo or custom photo" : "Upload store logo or custom photo"}
                aria-label={logoUrl ? "Change store logo or custom photo" : "Upload store logo or custom photo"}
                className="group relative flex size-12 items-center justify-center overflow-hidden rounded-xl border border-[#235347]/35 bg-gradient-to-br from-[#235347] to-[#163832] text-[#DAF1DE] shadow-sm transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#163832]"
              >
                {uploadingLogo ? (
                  <Loader2 size={18} className="animate-spin text-white" />
                ) : logoUrl ? (
                  <img src={logoUrl} alt={`${profile.store_name || "Store"} logo`} className="size-full object-cover" />
                ) : (
                  <Store size={20} strokeWidth={1.8} />
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-[#051F20]/65 text-white opacity-0 transition group-hover:opacity-100">
                  <Camera size={15} />
                </span>
              </button>
              {logoUrl && !uploadingLogo && (
                <button
                  type="button"
                  onClick={() => void handleLogoRemove()}
                  title="Remove store logo"
                  aria-label="Remove store logo"
                  className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full border border-white bg-[#163832] text-white shadow-xs hover:bg-red-600"
                >
                  <X size={10} />
                </button>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold tracking-tight text-white sm:text-xl">
                  {profile.store_name || "Your store"}
                </h2>
                {profile.category && (
                  <span className="rounded-full border border-[#8EB69B]/30 bg-[#051F20] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#DAF1DE]">
                    {profile.category}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    done
                      ? "bg-[#235347] text-white border border-[#8EB69B]/35"
                      : "border border-amber-400/40 bg-amber-950/60 text-amber-200"
                  }`}
                >
                  {done ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                  {done ? `Live (${percent}%)` : `Setup ${percent}%`}
                </span>
              </div>

              {host ? (
                <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8EB69B]/25 bg-[#051F20] px-2.5 py-0.5 font-mono text-xs text-white">
                    <Globe size={12} className="shrink-0 text-[#8EB69B]" />
                    <span className="truncate">{host}</span>
                  </span>
                  <button
                    type="button"
                    onClick={copy}
                    aria-label="Copy store domain"
                    title="Copy domain"
                    className="inline-flex h-6 items-center gap-1 rounded-full bg-[#235347] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#2d695a]"
                  >
                    {copied ? <Check size={11} /> : <Copy size={11} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <a
                    href={previewUrl ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Visit store"
                    title="Preview store (excludes your visit from analytics)"
                    className="inline-flex h-6 items-center gap-1 rounded-full border border-[#8EB69B]/35 bg-[#0B2B26] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#235347]"
                  >
                    Open <ExternalLink size={11} />
                  </a>
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <Link to="/settings" className="inline-flex items-center gap-1 text-xs font-semibold text-[#DAF1DE] hover:text-white hover:underline">
                    Choose your storename.storva.online address <ArrowRight size={12} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#8EB69B] hover:text-white hover:underline"
                  >
                    <Camera size={12} /> {logoUrl ? "Change logo / photo" : "Upload logo or photo"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!done && (
              <Link
                to="/onboarding"
                className={`${ACTION} border-[#8EB69B]/35 bg-[#235347] text-white hover:bg-[#2d695a]`}
              >
                Complete store setup <ArrowRight size={13} />
              </Link>
            )}
            <Link
              to="/settings"
              className={`${ACTION} border-[#8EB69B]/30 bg-[#0B2B26] text-white hover:bg-[#235347]`}
            >
              <Globe size={13} /> Domain &amp; Details
            </Link>
            <Link
              to="/design"
              className={`${ACTION} border-[#8EB69B]/35 bg-[#235347] text-white hover:bg-[#2d695a]`}
            >
              <Palette size={13} /> Customize Theme
            </Link>
          </div>
        </div>
      </section>

      {productCount === 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-[#8EB69B]/40 bg-[#0B2B26] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#235347] text-white shadow-xs">
              <PackagePlus size={18} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">Add your first product</h3>
              <p className="text-xs text-[#B8CEC0]">Your store is ready. Add a product to start selling on STORVA.</p>
            </div>
          </div>
          <Link
            to="/products"
            className="rounded-xl bg-[#235347] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#2d695a]"
          >
            Add Product
          </Link>
        </section>
      )}
    </div>
  );
}
