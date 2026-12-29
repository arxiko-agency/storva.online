import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Check, AlertCircle, ExternalLink, Wand2, Globe, Copy, Save, Store, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { checkStoreSlugAvailability, generateAvailableStoreSlug } from "@/lib/onboarding.functions";
import { getStoreSettings, saveStoreLogo } from "@/lib/store.functions";
import { uploadImage } from "@/lib/upload-image";
import { getStorefrontBaseDomain, isPlaceholderSlug, isValidStoreSlug, sanitizeSlugInput, storefrontHost } from "@/lib/domain-rules";

type P = {
  store_name: string; store_slug: string; country_name: string; country_code: string;
  currency: string; timezone: string; tax_inclusive: boolean; default_tax_rate: number;
  tax_registration_id: string; calling_code: string; phone: string; street_address: string;
  city: string; state: string; pin_code: string; category: string; store_description: string;
};

const COUNTRIES = [
  { code: "IN", name: "India", currency: "INR", dial: "+91", tz: "Asia/Kolkata" },
  { code: "US", name: "United States", currency: "USD", dial: "+1", tz: "America/New_York" },
  { code: "GB", name: "United Kingdom", currency: "GBP", dial: "+44", tz: "Europe/London" },
  { code: "AE", name: "United Arab Emirates", currency: "AED", dial: "+971", tz: "Asia/Dubai" },
  { code: "SG", name: "Singapore", currency: "SGD", dial: "+65", tz: "Asia/Singapore" },
  { code: "AU", name: "Australia", currency: "AUD", dial: "+61", tz: "Australia/Sydney" },
  { code: "CA", name: "Canada", currency: "CAD", dial: "+1", tz: "America/Toronto" },
];
const CURRENCIES = ["INR", "USD", "GBP", "AED", "SGD", "AUD", "CAD", "EUR"];
const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "America/Los_Angeles", "America/Toronto", "Australia/Sydney", "UTC"];
const CATEGORIES = ["Fashion & Apparel", "Food & Beverages", "Electronics", "Home & Living", "Beauty & Wellness", "Jewellery & Accessories", "Books & Stationery", "Sports & Fitness", "Kids & Baby", "Pet Supplies", "Automotive", "Art & Crafts", "Plants & Garden", "Gifts & Handmade", "Other"];
const COLS = "store_name, store_slug, country_name, country_code, currency, timezone, tax_inclusive, default_tax_rate, tax_registration_id, calling_code, phone, street_address, city, state, pin_code, category, store_description";

const cls = (e?: string | undefined) =>
  `w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#1A1A1A] placeholder:text-[#8C9196] outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 ${e ? "border-red-500" : "border-[#E3E3E3] focus:border-[#1A1A1A]"}`;

function F({ label, error, children }: { label: string; error?: string | undefined; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-[#1A1A1A]">{label}</span>
      {children}
      {error && <span className="mt-1 flex items-center gap-1 text-xs text-red-600"><AlertCircle size={12} />{error}</span>}
    </label>
  );
}

export function StoreProfileSettings() {
  const [uid, setUid] = useState("");
  const [orig, setOrig] = useState<P | null>(null);
  const [f, setF] = useState<P | null>(null);
  const [contactEmail, setContactEmail] = useState("");
  const [origContactEmail, setOrigContactEmail] = useState("");
  const [err, setErr] = useState<Record<string, string>>({});
  const [slugState, setSlugState] = useState<"idle" | "checking" | "ok" | "taken">("idle");
  const [slugReason, setSlugReason] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingDomain, setSavingDomain] = useState(false);
  const [domainMsg, setDomainMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const queryClient = useQueryClient();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const getSettingsFn = useServerFn(getStoreSettings);
  const saveLogoFn = useServerFn(saveStoreLogo);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUid(user.id);
      const emailMeta = typeof user.user_metadata?.["contact_email"] === "string" ? user.user_metadata["contact_email"] : (user.email ?? "");
      setContactEmail(emailMeta);
      setOrigContactEmail(emailMeta);
      const [{ data }, settings] = await Promise.all([
        supabase.from("profiles").select(COLS).eq("id", user.id).single(),
        getSettingsFn().catch(() => null),
      ]);
      const p = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v ?? (k === "tax_inclusive" ? false : k === "default_tax_rate" ? 0 : "")])) as unknown as P;
      setOrig(p); setF(isPlaceholderSlug(p.store_slug) ? { ...p, store_slug: "" } : p);
      if (settings?.logoUrl) setLogoUrl(settings.logoUrl);
    })();
  }, []);

  useEffect(() => {
    if (!f || !orig) return;
    if (f.store_slug === orig.store_slug || !f.store_slug) {
      setSlugReason("");
      return setSlugState("idle");
    }
    const valid = isValidStoreSlug(f.store_slug);
    if (!valid.ok) {
      setSlugReason(valid.reason);
      return setSlugState("taken");
    }
    setSlugReason("");
    setSlugState("checking");
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const r = (await checkStoreSlugAvailability({ data: { slug: f.store_slug } })) as { available?: boolean; reason?: string };
        if (!dead) {
          setSlugState(r?.available ? "ok" : "taken");
          setSlugReason(r?.available ? "" : (r?.reason ?? "Already taken"));
        }
      } catch { if (!dead) setSlugState("idle"); }
    }, 400);
    return () => { dead = true; clearTimeout(t); };
  }, [f?.store_slug]);

  if (!f || !orig) return <div className="flex justify-center p-8"><Loader2 className="animate-spin text-[#616161]" /></div>;

  const set = <K extends keyof P>(k: K, v: P[K]) => { setF({ ...f, [k]: v }); setErr({ ...err, [k]: "" }); setMsg(null); };
  const baseDomain = getStorefrontBaseDomain();
  const previewHost = storefrontHost(f.store_slug || "yourstorename", baseDomain);
  const previewSubdomain = `https://${previewHost}`;
  const hasRealDomain = !!orig.store_slug && !isPlaceholderSlug(orig.store_slug);
  const liveHost = hasRealDomain ? storefrontHost(orig.store_slug, baseDomain) : "";
  const slugChanged = f.store_slug !== orig.store_slug;

  const checkNow = async () => {
    const valid = isValidStoreSlug(f.store_slug);
    if (!valid.ok) {
      setSlugState("taken");
      setSlugReason(valid.reason);
      return;
    }
    setSlugReason("");
    setSlugState("checking");
    try {
      const r = (await checkStoreSlugAvailability({ data: { slug: f.store_slug } })) as { available?: boolean; reason?: string };
      setSlugState(r?.available ? "ok" : "taken");
      setSlugReason(r?.available ? "" : (r?.reason ?? "Already taken"));
    } catch {
      setSlugState("idle");
    }
  };

  const suggestSlug = async () => {
    setSuggesting(true);
    try {
      const res = await generateAvailableStoreSlug({ data: { storeName: f.store_name } });
      set("store_slug", res.slug);
    } catch {
      /* ignore */
    } finally {
      setSuggesting(false);
    }
  };

  const saveDomain = async () => {
    const valid = isValidStoreSlug(f.store_slug);
    if (!valid.ok) {
      setSlugState("taken");
      setSlugReason(valid.reason);
      return;
    }
    setSavingDomain(true);
    setDomainMsg(null);
    try {
      // Always re-check on the server right before saving, so a stale "available" badge can never cause a duplicate.
      const r = (await checkStoreSlugAvailability({ data: { slug: f.store_slug } })) as { available?: boolean; reason?: string };
      if (!r?.available) {
        setSlugState("taken");
        setSlugReason(r?.reason ?? "Already taken");
        setDomainMsg({ ok: false, text: "That address is already taken. Try another name." });
        return;
      }
      const { error } = await supabase.from("profiles").update({ store_slug: f.store_slug } as never).eq("id", uid);
      if (error) {
        const dup = error.code === "23505";
        if (dup) { setSlugState("taken"); setSlugReason("Already taken by another store."); }
        setDomainMsg({ ok: false, text: dup ? "That address was just taken. Try another name." : "Couldn't save your domain. Please try again." });
        return;
      }
      setOrig({ ...orig, store_slug: f.store_slug });
      setSlugState("idle");
      setSlugReason("");
      setDomainMsg({ ok: true, text: `Saved. Your store is now live at ${storefrontHost(f.store_slug, baseDomain)}.` });
      void queryClient.invalidateQueries({ queryKey: ["store-profile"] });
      void queryClient.invalidateQueries({ queryKey: ["store-settings"] });
    } catch {
      setDomainMsg({ ok: false, text: "Couldn't verify availability right now. Please try again." });
    } finally {
      setSavingDomain(false);
    }
  };

  const save = async () => {
    const e: Record<string, string> = {};
    if (f.store_name.trim().length < 2) e["store_name"] = "Enter your store name.";
    const slugToSave = f.store_slug.trim() || orig.store_slug;
    const validSlug = isValidStoreSlug(slugToSave);
    if (!validSlug.ok) e["store_slug"] = validSlug.reason;
    else if (slugState === "taken") e["store_slug"] = slugReason || "This store address is already taken.";
    if (contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) e["contact_email"] = "Enter a valid contact email.";
    if (!/^\d{6,12}$/.test(f.phone) && f.phone) e["phone"] = "Digits only.";
    if (f.country_code === "IN" && f.pin_code && !/^[1-9][0-9]{5}$/.test(f.pin_code)) e["pin_code"] = "Enter a valid 6-digit PIN code.";
    if (!(f.default_tax_rate >= 0 && f.default_tax_rate <= 100)) e["default_tax_rate"] = "Enter 0–100.";
    setErr(e);
    if (Object.keys(e).length) return;
    setSaving(true); setMsg(null);
    if (contactEmail.trim() !== origContactEmail.trim()) {
      await supabase.auth.updateUser({ data: { contact_email: contactEmail.trim() } }).catch(() => {});
    }
    const { error } = await supabase.from("profiles").update({
      store_name: f.store_name.trim(),
      store_slug: f.store_slug.trim() || orig.store_slug,
      country_name: f.country_name,
      country_code: f.country_code,
      currency: f.currency,
      timezone: f.timezone,
      tax_inclusive: f.tax_inclusive,
      default_tax_rate: f.default_tax_rate,
      tax_registration_id: f.tax_registration_id,
      calling_code: f.calling_code,
      phone: f.phone,
      street_address: f.street_address,
      city: f.city,
      state: f.state,
      pin_code: f.pin_code,
      category: f.category,
      store_description: f.store_description.trim(),
    } as never).eq("id", uid);
    setSaving(false);
    if (error) {
      const dup = error.code === "23505";
      if (dup) setErr({ store_slug: "This subdomain is already taken." });
      return setMsg({ ok: false, text: dup ? "Subdomain unavailable." : "Couldn't save changes. Please try again." });
    }
    setOrig(f);
    setOrigContactEmail(contactEmail.trim());
    setMsg({ ok: true, text: "Store profile & domain settings saved." });
  };

  const dirty = JSON.stringify({ ...f, store_slug: f.store_slug || orig.store_slug }) !== JSON.stringify(orig) || contactEmail.trim() !== origContactEmail.trim();

  return (
    <section className="mb-6 space-y-6 rounded-xl border border-[#E3E3E3] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#1A1A1A]">Store setup &amp; domain management</h2>
          <p className="text-sm text-[#616161]">Manage your store identity, subdomain URL, category, business contact &amp; address.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-3 py-1 text-xs font-medium text-[#1A1A1A]">
          <Globe size={12} className="text-[#616161]" /> Storefront URL active
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-4">
          <div className="flex items-center gap-3.5">
            <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E3E3E3] bg-white text-[#1A1A1A]">
              {logoUrl ? (
                <img src={logoUrl} alt="Store logo" className="size-full object-cover" />
              ) : (
                <Store size={22} className="text-[#616161]" />
              )}
            </div>
            <div>
              <p className="text-sm font-semibold text-[#1A1A1A]">Store Logo or Custom Photo</p>
              <p className="text-xs text-[#616161]">Upload a business logo or custom image for your dashboard card and storefront header.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              aria-label="Upload store logo"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploadingLogo(true);
                try {
                  const path = await uploadImage(file);
                  const res = await saveLogoFn({ data: { logoPath: path } });
                  setLogoUrl(res.logoUrl);
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["store-settings"] }),
                    queryClient.invalidateQueries({ queryKey: ["theme-editor"] }),
                  ]);
                  toast.success("Store logo saved.");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Logo upload failed.");
                } finally {
                  setUploadingLogo(false);
                  if (logoInputRef.current) logoInputRef.current.value = "";
                }
              }}
            />
            <button
              type="button"
              disabled={uploadingLogo}
              onClick={() => logoInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#303030]"
            >
              {uploadingLogo ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              {logoUrl ? "Change logo / photo" : "Upload logo or photo"}
            </button>
            {logoUrl && (
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={async () => {
                  setUploadingLogo(true);
                  try {
                    await saveLogoFn({ data: { logoPath: "" } });
                    setLogoUrl(null);
                    await Promise.all([
                      queryClient.invalidateQueries({ queryKey: ["store-settings"] }),
                      queryClient.invalidateQueries({ queryKey: ["theme-editor"] }),
                    ]);
                    toast.success("Store logo removed.");
                  } catch {
                    toast.error("Could not remove logo.");
                  } finally {
                    setUploadingLogo(false);
                  }
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E3E3E3] bg-white px-3 py-2 text-xs font-medium text-[#1A1A1A] hover:bg-red-50 hover:text-red-700"
              >
                <X size={13} /> Remove
              </button>
            )}
          </div>
        </div>
        <F label="Store / business name" error={err["store_name"]}>
          <input className={cls(err["store_name"])} value={f.store_name} onChange={(e) => set("store_name", e.target.value)} />
        </F>
        <div className="sm:col-span-2">
          <div className="overflow-hidden rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3E3E3] bg-white text-[#1A1A1A]"><Globe size={15} /></span>
                <div>
                  <span className="block text-sm font-semibold text-[#1A1A1A]">Desired store URL / subdomain</span>
                  <span className="block text-xs text-[#616161]">Type your store name. We add .{baseDomain} for you.</span>
                </div>
              </div>
              {slugState === "checking" && <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E3E3] bg-white px-3 py-1 text-xs font-medium text-[#616161]"><Loader2 size={12} className="animate-spin" />Checking…</span>}
              {slugState === "ok" && <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-[#ecfdf3] px-3 py-1 text-xs font-semibold text-[#166534]"><Check size={12} />Available</span>}
              {slugState === "taken" && <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fecaca] bg-[#fef2f2] px-3 py-1 text-xs font-semibold text-[#991b1b]"><AlertCircle size={12} />Unavailable</span>}
              {slugState === "idle" && !slugChanged && hasRealDomain && <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E3E3] bg-white px-3 py-1 text-xs font-medium text-[#1A1A1A]"><Check size={12} />Your current domain</span>}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className={`flex min-w-0 flex-1 basis-56 items-center overflow-hidden rounded-lg border bg-white transition focus-within:ring-2 focus-within:ring-[#1A1A1A]/15 ${err["store_slug"] || slugState === "taken" ? "border-red-400" : slugState === "ok" ? "border-[#166534]" : "border-[#E3E3E3] focus-within:border-[#1A1A1A]"}`}>
                <input
                  aria-label="Store subdomain"
                  className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-sm text-[#1A1A1A] outline-none placeholder:text-[#8C9196]"
                  value={f.store_slug}
                  placeholder="yourstorename"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => { set("store_slug", sanitizeSlugInput(e.target.value)); setDomainMsg(null); }}
                />
                <span className="whitespace-nowrap border-l border-[#E3E3E3] bg-[#F6F6F7] px-3 py-2.5 text-sm font-medium text-[#616161]">.{baseDomain}</span>
              </div>
              <button type="button" disabled={slugState === "checking"} onClick={() => void checkNow()} className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E3E3E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1A1A1A] transition hover:bg-[#FAFAFA] disabled:opacity-50">
                {slugState === "checking" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                Check
              </button>
              <button type="button" disabled={suggesting} onClick={() => void suggestSlug()} className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E3E3E3] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1A1A] transition hover:bg-[#FAFAFA] disabled:opacity-50" title="Suggest an available address from your store name">
                {suggesting ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                Suggest
              </button>
            </div>

            <p className="mt-2 min-h-4 text-xs">
              {err["store_slug"] && <span className="flex items-center gap-1 text-red-600"><AlertCircle size={12} />{err["store_slug"]}</span>}
              {!err["store_slug"] && slugState === "taken" && <span className="flex items-center gap-1 text-red-600"><AlertCircle size={12} />{slugReason || "Already taken"}</span>}
              {!err["store_slug"] && slugState === "ok" && <span className="flex items-center gap-1 text-[#166534]"><Check size={12} />{previewHost} is available</span>}
              {!err["store_slug"] && slugState === "idle" && !f.store_slug && <span className="text-[#616161]">Use only lowercase letters, numbers and hyphens (3–30 characters).</span>}
            </p>

            <div className="mt-2 rounded-lg border border-[#E3E3E3] bg-white px-3.5 py-3 text-xs text-[#616161]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[#1A1A1A]">{slugChanged ? "URL preview (save to publish)" : "Live storefront URL preview"}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`https://${slugChanged ? previewHost : liveHost || previewHost}`);
                      setCopiedUrl(true);
                      window.setTimeout(() => setCopiedUrl(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#616161] transition hover:text-[#1A1A1A]"
                  >
                    <Copy size={11} />
                    {copiedUrl ? "Copied" : "Copy link"}
                  </button>
                  {liveHost && (
                    <a href={`https://${liveHost}?preview=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#1A1A1A] transition hover:underline">
                      Open store <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </div>
              <p className="mt-1.5 truncate font-mono text-sm text-[#1A1A1A]">{previewHost}</p>
              {slugChanged && hasRealDomain && (
                <p className="mt-1.5 text-[11px] text-[#616161]">Heads up: links you already shared with <span className="font-mono text-[#1A1A1A]">{liveHost}</span> will stop working after you save.</p>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span className={`text-xs ${domainMsg?.ok ? "text-[#166534]" : "text-red-600"}`}>{domainMsg?.text}</span>
              <button
                type="button"
                onClick={() => void saveDomain()}
                disabled={savingDomain || !slugChanged || slugState === "checking" || slugState === "taken" || !f.store_slug}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#1A1A1A] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#303030] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {savingDomain ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Save domain
              </button>
            </div>
          </div>
        </div>
        <F label="Category">
          <select className={cls()} value={f.category} onChange={(e) => set("category", e.target.value)}>
            <option value="">Select category</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </F>
        <F label="Country">
          <select className={cls()} value={f.country_code}
            onChange={(e) => {
              const c = COUNTRIES.find((x) => x.code === e.target.value);
              if (c) setF({ ...f, country_code: c.code, country_name: c.name, currency: c.currency, calling_code: c.dial, timezone: c.tz });
            }}>
            {!COUNTRIES.some((c) => c.code === f.country_code) && <option value={f.country_code}>{f.country_name || "Select"}</option>}
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </F>
        <F label="Currency">
          <select className={cls()} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </F>
        <F label="Timezone">
          <select className={cls()} value={f.timezone} onChange={(e) => set("timezone", e.target.value)}>
            {[...new Set([f.timezone, ...TIMEZONES].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}
          </select>
        </F>
      </div>

      <div className="space-y-5 border-t border-[#E3E3E3] pt-6">
        <h3 className="text-sm font-semibold text-[#1A1A1A]">Tax</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <F label="Default tax rate (%)" error={err["default_tax_rate"]}>
            <input type="number" min={0} max={100} step="0.01" className={cls(err["default_tax_rate"])} value={f.default_tax_rate}
              onChange={(e) => set("default_tax_rate", Number(e.target.value))} />
          </F>
          <F label="Tax registration ID (GSTIN / VAT)">
            <input className={cls()} value={f.tax_registration_id} onChange={(e) => set("tax_registration_id", e.target.value.toUpperCase())} />
          </F>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#1A1A1A]">
          <input type="checkbox" className="h-4 w-4 accent-[#1A1A1A]" checked={f.tax_inclusive} onChange={(e) => set("tax_inclusive", e.target.checked)} />
          Product prices include tax
        </label>
      </div>

      <div className="space-y-5 border-t border-[#E3E3E3] pt-6">
        <h3 className="text-sm font-semibold text-[#1A1A1A]">Contact &amp; address</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <F label="Gmail / Contact email" error={err["contact_email"]}>
            <input type="email" className={cls(err["contact_email"])} value={contactEmail} placeholder="you@gmail.com" onChange={(e) => { setContactEmail(e.target.value); setErr({ ...err, contact_email: "" }); setMsg(null); }} />
          </F>
          <F label="Business phone" error={err["phone"]}>
            <div className="flex gap-2">
              <input className={`${cls()} w-24`} value={f.calling_code} onChange={(e) => set("calling_code", e.target.value)} />
              <input className={cls(err["phone"])} inputMode="numeric" value={f.phone} onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))} />
            </div>
          </F>
        </div>
        <F label="Street address"><input className={cls()} value={f.street_address} onChange={(e) => set("street_address", e.target.value)} /></F>
        <div className="grid gap-5 sm:grid-cols-3">
          <F label="City"><input className={cls()} value={f.city} onChange={(e) => set("city", e.target.value)} /></F>
          <F label="State"><input className={cls()} value={f.state} onChange={(e) => set("state", e.target.value)} /></F>
          <F label={f.country_code === "IN" ? "PIN code" : "Postal code"} error={err["pin_code"]}>
            <input className={cls(err["pin_code"])} inputMode="numeric" maxLength={f.country_code === "IN" ? 6 : 10} value={f.pin_code} onChange={(e) => set("pin_code", e.target.value)} />
          </F>
        </div>
      </div>

      <F label="Store description">
        <textarea rows={4} maxLength={500} className={cls()} value={f.store_description} onChange={(e) => set("store_description", e.target.value)} />
        <span className="mt-1 block text-right text-xs text-[#616161]">{f.store_description.length}/500</span>
      </F>

      <div className="flex items-center justify-between">
        <span className={`text-sm ${msg?.ok ? "text-[#166534]" : "text-red-600"}`}>{msg?.text}</span>
        <button onClick={save} disabled={saving || !dirty || slugState === "checking"}
          className="flex min-h-[42px] items-center gap-2 rounded-lg bg-[#1A1A1A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#303030] disabled:opacity-50">
          {saving && <Loader2 size={16} className="animate-spin" />}Save changes
        </button>
      </div>
    </section>
  );
    }
