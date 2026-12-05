import { useEffect, useState } from "react";
import { Loader2, Check, AlertCircle, ExternalLink, Wand2, Globe, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { checkStoreSlugAvailability, generateAvailableStoreSlug } from "@/lib/onboarding.functions";
import { isValidStoreSlug, resolveStorefrontUrls } from "@/lib/domain-rules";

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
  `w-full rounded-xl border bg-[#051F20]/65 px-3.5 py-2.5 text-sm text-white placeholder:text-[#8EB69B]/55 outline-none focus:ring-2 focus:ring-[#8EB69B]/35 ${e ? "border-red-400" : "border-[#8EB69B]/26 focus:border-[#8EB69B]"}`;

function F({ label, error, children }: { label: string; error?: string | undefined; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-[#DAF1DE]">{label}</span>
      {children}
      {error && <span className="mt-1 flex items-center gap-1 text-xs text-red-300"><AlertCircle size={12} />{error}</span>}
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
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUid(user.id);
      const emailMeta = typeof user.user_metadata?.["contact_email"] === "string" ? user.user_metadata["contact_email"] : (user.email ?? "");
      setContactEmail(emailMeta);
      setOrigContactEmail(emailMeta);
      const { data } = await supabase.from("profiles").select(COLS).eq("id", user.id).single();
      const p = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v ?? (k === "tax_inclusive" ? false : k === "default_tax_rate" ? 0 : "")])) as unknown as P;
      setOrig(p); setF(p);
    })();
  }, []);

  useEffect(() => {
    if (!f || !orig) return;
    if (f.store_slug === orig.store_slug) {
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

  if (!f || !orig) return <div className="flex justify-center p-8"><Loader2 className="animate-spin text-[#8EB69B]" /></div>;

  const set = <K extends keyof P>(k: K, v: P[K]) => { setF({ ...f, [k]: v }); setErr({ ...err, [k]: "" }); setMsg(null); };
  const storeUrls = resolveStorefrontUrls({
    slug: f.store_slug || orig.store_slug,
    origin: typeof window !== "undefined" ? window.location.origin : "",
  });

  const previewSubdomain = `https://${f.store_slug || "yourstorename"}.storva.in`;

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

  const save = async () => {
    const e: Record<string, string> = {};
    if (f.store_name.trim().length < 2) e["store_name"] = "Enter your store name.";
    const validSlug = isValidStoreSlug(f.store_slug);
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
      store_slug: f.store_slug,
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

  const dirty = JSON.stringify(f) !== JSON.stringify(orig) || contactEmail.trim() !== origContactEmail.trim();

  return (
    <section className="mb-6 space-y-6 rounded-2xl border border-[#8EB69B]/22 bg-[linear-gradient(145deg,rgba(22,56,50,0.58)_0%,rgba(11,43,38,0.8)_100%)] p-6 shadow-[inset_0_1px_0_rgba(218,241,222,0.08),0_16px_36px_-22px_rgba(0,0,0,0.7)] backdrop-blur-xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Store setup &amp; domain management</h2>
          <p className="text-sm text-[#8EB69B]">Manage your store identity, subdomain URL, category, business contact &amp; address.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8EB69B]/25 bg-[#051F20]/60 px-3 py-1 text-xs font-medium text-[#DAF1DE]">
          <Globe size={12} /> Storefront URL active
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <F label="Store / business name" error={err["store_name"]}>
          <input className={cls(err["store_name"])} value={f.store_name} onChange={(e) => set("store_name", e.target.value)} />
        </F>
        <F label="Desired store URL / subdomain" error={err["store_slug"]}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-[#8EB69B]/26 bg-[#051F20]/65 focus-within:border-[#8EB69B]">
              <input className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-sm text-white outline-none" value={f.store_slug} placeholder="yourstorename"
                onChange={(e) => set("store_slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30))} />
              <span className="whitespace-nowrap border-l border-[#8EB69B]/20 bg-[#163832]/70 px-3 py-2.5 text-sm text-[#DAF1DE]">
                .{storeUrls.configuredDomain ?? "storva.in"}
              </span>
            </div>
            <button type="button" disabled={slugState === "checking"} onClick={() => void checkNow()} className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#8EB69B]/35 bg-[#235347]/80 px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#235347] disabled:opacity-50">
              {slugState === "checking" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Check
            </button>
            <button type="button" disabled={suggesting} onClick={() => void suggestSlug()} className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#8EB69B]/30 bg-[#163832]/65 px-3 py-2.5 text-xs font-medium text-[#DAF1DE] hover:bg-[#235347] hover:text-white disabled:opacity-50" title="Suggest available store address from store name">
              {suggesting ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
              Suggest
            </button>
          </div>
          <span className="mt-1 block min-h-4 text-xs">
            {slugState === "checking" && <span className="text-[#8EB69B]">Checking availability…</span>}
            {slugState === "ok" && <span className="flex items-center gap-1 text-[#DAF1DE]"><Check size={12} />{previewSubdomain} is available</span>}
            {slugState === "taken" && <span className="text-red-300">{slugReason || "Already taken"}</span>}
          </span>
          {(f.store_slug || orig.store_slug) && (
            <div className="mt-1.5 rounded-xl border border-[#8EB69B]/24 bg-[#051F20]/65 px-3.5 py-2.5 text-xs text-[#8EB69B]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[#DAF1DE]">
                  {f.store_slug !== orig.store_slug ? "URL preview (save to publish)" : "Live storefront URL preview"}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(storeUrls.primaryUrl);
                      setCopiedUrl(true);
                      window.setTimeout(() => setCopiedUrl(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#8EB69B] hover:text-white"
                  >
                    <Copy size={11} />
                    {copiedUrl ? "Copied" : "Copy link"}
                  </button>
                  {orig.store_slug && (
                    <a href={storeUrls.primaryUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#DAF1DE] hover:text-white hover:underline">
                      Open store <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-white">{previewSubdomain}</p>
              {storeUrls.primaryUrl !== previewSubdomain && (
                <p className="mt-0.5 truncate font-mono text-[11px] text-[#8EB69B]">Direct preview: {storeUrls.primaryUrl}</p>
              )}
            </div>
          )}
        </F>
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

      <div className="space-y-5 border-t border-[#8EB69B]/18 pt-6">
        <h3 className="text-sm font-semibold text-white">Tax</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <F label="Default tax rate (%)" error={err["default_tax_rate"]}>
            <input type="number" min={0} max={100} step="0.01" className={cls(err["default_tax_rate"])} value={f.default_tax_rate}
              onChange={(e) => set("default_tax_rate", Number(e.target.value))} />
          </F>
          <F label="Tax registration ID (GSTIN / VAT)">
            <input className={cls()} value={f.tax_registration_id} onChange={(e) => set("tax_registration_id", e.target.value.toUpperCase())} />
          </F>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#DAF1DE]">
          <input type="checkbox" className="h-4 w-4 accent-[#8EB69B]" checked={f.tax_inclusive} onChange={(e) => set("tax_inclusive", e.target.checked)} />
          Product prices include tax
        </label>
      </div>

      <div className="space-y-5 border-t border-[#8EB69B]/18 pt-6">
        <h3 className="text-sm font-semibold text-white">Contact &amp; address</h3>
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
        <span className="mt-1 block text-right text-xs text-[#8EB69B]">{f.store_description.length}/500</span>
      </F>

      <div className="flex items-center justify-between">
        <span className={`text-sm ${msg?.ok ? "text-[#DAF1DE]" : "text-red-300"}`}>{msg?.text}</span>
        <button onClick={save} disabled={saving || !dirty || slugState === "checking"}
          className="flex items-center gap-2 rounded-xl border border-[#8EB69B]/35 bg-gradient-to-r from-[#235347] to-[#163832] px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50">
          {saving && <Loader2 size={16} className="animate-spin" />}Save changes
        </button>
      </div>
    </section>
  );
    }
