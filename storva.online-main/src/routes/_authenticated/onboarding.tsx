import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Shirt, Utensils, Smartphone, Home, Sparkles, Gem, BookOpen, Dumbbell,
  Baby, PawPrint, Car, Palette, Flower2, Gift, Package, Check, Loader2,
  AlertCircle, ArrowLeft, ArrowRight, Pencil, type LucideIcon,
} from "lucide-react";
import storvaMarkWhite from "@/assets/storva-mark-white.png";
import { supabase } from "@/integrations/supabase/client";
import { getStorefrontBaseDomain, resolveStorefrontUrls } from "@/lib/domain-rules";
import { UPI_VPA_RE } from "@/lib/bank-account-rules";
import {
  getOnboardingProgress,
  saveOnboardingStep,
  saveOnboardingUpi,
  checkStoreSlugAvailability,
  completeOnboarding,
} from "@/lib/onboarding.functions";

export const Route = createFileRoute("/_authenticated/onboarding")({
  loader: () => getOnboardingProgress(),
  component: OnboardingPage,
});

/* ---------- constants ---------- */
type Form = {
  storeName: string; storeSlug: string; country: string; currency: string;
  contactEmail: string; phoneCode: string; phone: string;
  street: string; city: string; state: string; pincode: string; addressCountry: string;
  merchantUpiId: string;
  category: string; theme: string; referral: string;
};

const COUNTRIES = [
  { code: "IN", name: "India", currency: "INR", dial: "+91" },
  { code: "US", name: "United States", currency: "USD", dial: "+1" },
  { code: "GB", name: "United Kingdom", currency: "GBP", dial: "+44" },
  { code: "AE", name: "United Arab Emirates", currency: "AED", dial: "+971" },
  { code: "SG", name: "Singapore", currency: "SGD", dial: "+65" },
  { code: "AU", name: "Australia", currency: "AUD", dial: "+61" },
  { code: "CA", name: "Canada", currency: "CAD", dial: "+1" },
];
const CURRENCIES = ["INR", "USD", "GBP", "AED", "SGD", "AUD", "CAD", "EUR"];

const CATEGORIES: { id: string; label: string; icon: LucideIcon; theme: string }[] = [
  { id: "fashion", label: "Fashion & Apparel", icon: Shirt, theme: "Runway" },
  { id: "food", label: "Food & Beverages", icon: Utensils, theme: "Harvest" },
  { id: "electronics", label: "Electronics", icon: Smartphone, theme: "Circuit" },
  { id: "home", label: "Home & Living", icon: Home, theme: "Hearth" },
  { id: "beauty", label: "Beauty & Wellness", icon: Sparkles, theme: "Bloom" },
  { id: "jewellery", label: "Jewellery & Accessories", icon: Gem, theme: "Lustre" },
  { id: "books", label: "Books & Stationery", icon: BookOpen, theme: "Chapter" },
  { id: "fitness", label: "Sports & Fitness", icon: Dumbbell, theme: "Pulse" },
  { id: "kids", label: "Kids & Baby", icon: Baby, theme: "Playground" },
  { id: "pets", label: "Pet Supplies", icon: PawPrint, theme: "Paws" },
  { id: "auto", label: "Automotive", icon: Car, theme: "Torque" },
  { id: "art", label: "Art & Crafts", icon: Palette, theme: "Atelier" },
  { id: "garden", label: "Plants & Garden", icon: Flower2, theme: "Greenhouse" },
  { id: "gifts", label: "Gifts & Handmade", icon: Gift, theme: "Ribbon" },
  { id: "other", label: "Other", icon: Package, theme: "Classic" },
];

const REFERRALS = ["Social Media", "Search Engine", "Friend or Colleague", "Advertisement", "YouTube", "Other"];
const STEPS = ["Store", "Contact", "Category", "Discovery", "Review"];
const MILESTONES = ["Creating your storefront", "Applying your theme", "Configuring payments & currency", "Securing your domain", "Finishing touches"];

/* ---------- helpers ---------- */
const slugify = (v: string) =>
  v.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;

function validate(step: number, f: Form): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (f.storeName.trim().length < 2) e.storeName = "Enter your store name (min 2 characters).";
    if (!SLUG_RE.test(f.storeSlug)) e.storeSlug = "3–30 chars: letters, numbers, hyphens.";
    if (!f.country) e.country = "Select a country.";
    if (!f.currency) e.currency = "Select a currency.";
  }
  if (step === 1) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.contactEmail.trim())) e.contactEmail = "Enter a valid Gmail or contact email.";
    if (!/^\d{6,12}$/.test(f.phone)) e.phone = "Enter a valid phone number (digits only).";
    if (f.street.trim().length < 3) e.street = "Enter your street address.";
    if (!f.city.trim()) e.city = "Enter your city.";
    if (!f.state.trim()) e.state = "Enter your state.";
    if (f.addressCountry === "India") {
      if (!/^[1-9][0-9]{5}$/.test(f.pincode)) e.pincode = "Enter a valid 6-digit PIN code.";
    } else if (!f.pincode.trim()) e.pincode = "Enter your postal code.";
    if (!f.addressCountry) e.addressCountry = "Select a country.";
    if (f.merchantUpiId.trim() && !UPI_VPA_RE.test(f.merchantUpiId.trim())) {
      e.merchantUpiId = "Enter a valid UPI ID (e.g. store@okaxis) or leave blank for later.";
    }
  }
  return e;
}

const inputCls = (err?: string) =>
  `w-full rounded-xl border bg-[#051F20]/70 px-3.5 py-2.5 text-sm text-white placeholder:text-[#8EB69B]/55 outline-none transition focus:ring-2 focus:ring-[#8EB69B]/35 ${
    err ? "border-red-400" : "border-[#8EB69B]/25 focus:border-[#8EB69B]"
  }`;

function Field({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-[#DAF1DE]">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 flex items-center gap-1 text-xs text-red-300"><AlertCircle size={12} />{error}</span>
      ) : hint ? <span className="mt-1 block text-xs text-[#8EB69B]">{hint}</span> : null}
    </label>
  );
}

/* ---------- confetti ---------- */
function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext("2d")!;
    const resize = () => { c.width = innerWidth; c.height = innerHeight; };
    resize(); addEventListener("resize", resize);
    const colors = ["#ffffff", "#a7f3d0", "#fcd34d", "#6ee7b7", "#fde68a", "#34d399"];
    const ps = Array.from({ length: 160 }, () => ({
      x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5,
      w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
      vx: -1.5 + Math.random() * 3, vy: 2 + Math.random() * 4,
      r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    let raf = 0; const start = performance.now();
    const tick = (t: number) => {
      ctx.clearRect(0, 0, c.width, c.height);
      const fade = t - start > 5000;
      ps.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.y > c.height && !fade) { p.y = -20; p.x = Math.random() * c.width; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (!(fade && ps.every((p) => p.y > c.height))) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-10" aria-hidden />;
}

/* ---------- page ---------- */
type OnboardingProgressShape = {
  data?: Record<string, string | null | undefined>;
  first_name?: string | null;
  full_name?: string | null;
  store_name?: string | null;
  store_slug?: string | null;
  business_country?: string | null;
  business_currency?: string | null;
  email?: string | null;
  phone_country_code?: string | null;
  business_phone?: string | null;
  verified_phone?: string | null;
  mobile?: string | null;
  address_street?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_pincode?: string | null;
  address_country?: string | null;
  business_category?: string | null;
  recommended_theme?: string | null;
  referral_source?: string | null;
  onboarding_step?: number | null;
  onboarding_completed?: boolean | null;
};

function OnboardingPage() {
  const navigate = useNavigate();
  const loaderData = Route.useLoaderData() as OnboardingProgressShape | undefined;
  const progress = useMemo(() => loaderData ?? {}, [loaderData]);
  const saved = (progress.data ?? progress) as OnboardingProgressShape;

  const [form, setForm] = useState<Form>(() => {
    let claimed = "";
    if (typeof window !== "undefined" && !saved.store_name) {
      try {
        claimed = window.sessionStorage.getItem("storva-draft-store-name") ?? "";
      } catch {
        claimed = "";
      }
    }
    const initialStoreName = saved.store_name ?? claimed;
    const rawPhone: string = saved.business_phone || saved.verified_phone || saved.mobile || "";
    const digitsPhone = rawPhone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").slice(-12);
    return {
      storeName: initialStoreName,
      storeSlug: saved.store_slug ?? "",
      country: saved.business_country ?? "IN",
      currency: saved.business_currency ?? "INR",
      contactEmail: saved.email ?? "",
      phoneCode: saved.phone_country_code ?? "+91",
      phone: digitsPhone,
      street: saved.address_street ?? "",
      city: saved.address_city ?? "",
      state: saved.address_state ?? "",
      pincode: saved.address_pincode ?? "",
      addressCountry: saved.address_country ?? "India",
      merchantUpiId: "",
      category: saved.business_category ?? "",
      theme: saved.recommended_theme ?? "",
      referral: saved.referral_source ?? "",
    };
  });
  const [slugTouched, setSlugTouched] = useState(
    Boolean(saved.store_slug && !/^store-[0-9a-f]{8}$/.test(saved.store_slug)),
  );
  const [step, setStep] = useState<number>(
    Math.min(Math.max(Number(saved.onboarding_step ?? 0), 0), 4),
  );
  const [fromReview, setFromReview] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [slugState, setSlugState] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const [phase, setPhase] = useState<"wizard" | "loading" | "welcome">("wizard");
  const [milestone, setMilestone] = useState(0);

  // If onboarding is already completed and the merchant presses Back onto /onboarding, route cleanly back to dashboard.
  useEffect(() => {
    if (saved.onboarding_completed && phase === "wizard") {
      void navigate({ to: "/dashboard", replace: true });
    }
  }, [saved.onboarding_completed, phase, navigate]);

  const firstName: string = useMemo(() => {
    const n: string = progress.first_name ?? progress.full_name ?? saved.full_name ?? saved.first_name ?? "";
    return n.trim().split(/\s+/)[0] || "there";
  }, [progress, saved]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  /* live slug availability */
  useEffect(() => {
    if (step !== 0) return;
    if (!form.storeSlug) return setSlugState("idle");
    if (!SLUG_RE.test(form.storeSlug)) return setSlugState("invalid");
    setSlugState("checking");
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = (await checkStoreSlugAvailability({ data: { slug: form.storeSlug } })) as {
          available?: boolean;
        };
        if (!cancelled) setSlugState(res?.available ? "available" : "taken");
      } catch { if (!cancelled) setSlugState("idle"); }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [form.storeSlug, step]);

  const checkAvailabilityNow = async () => {
    const clean = slugify(form.storeSlug);
    if (!clean || !SLUG_RE.test(clean)) {
      setSlugState("invalid");
      return;
    }
    setSlugState("checking");
    try {
      const res = (await checkStoreSlugAvailability({ data: { slug: clean } })) as {
        available?: boolean;
      };
      setSlugState(res?.available ? "available" : "taken");
    } catch {
      setSlugState("idle");
    }
  };

  const payloadFor = (s: number) => {
    if (s === 0) return { store_name: form.storeName.trim(), store_slug: form.storeSlug, business_country: form.country, business_currency: form.currency };
    if (s === 1) return { phone_country_code: form.phoneCode, business_phone: form.phone, address_street: form.street.trim(), address_city: form.city.trim(), address_state: form.state.trim(), address_pincode: form.pincode.trim(), address_country: form.addressCountry };
    if (s === 2) return { business_category: form.category || null, recommended_theme: form.theme || null };
    if (s === 3) return { referral_source: form.referral || null };
    return {};
  };

  const next = async () => {
    const errs = validate(step, form);
    if (step === 0 && !errs.storeSlug) {
      if (slugState === "taken") errs.storeSlug = "This subdomain is already taken.";
      if (slugState === "checking") errs.storeSlug = "Hold on, checking availability…";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true); setSaveError("");
    try {
      const target = fromReview ? 4 : Math.min(step + 1, 4);
      if (step === 1 && form.contactEmail.trim()) {
        await supabase.auth.updateUser({ data: { contact_email: form.contactEmail.trim() } }).catch(() => {});
      }
      if (step === 1 && form.merchantUpiId.trim()) {
        await saveOnboardingUpi({ data: { merchantUpiId: form.merchantUpiId.trim().toLowerCase(), payeeName: form.storeName.trim() } });
      }
      await saveOnboardingStep({ data: { step: target, values: payloadFor(step) } });
      setFromReview(false);
      setStep(target);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      setSaveError(msg.includes("slug") ? "That subdomain was just taken. Try another." : "Couldn't save your progress. Please try again.");
      if (step === 0) setSlugState("idle");
    } finally { setSaving(false); }
  };

  const back = () => { setFromReview(false); setStep((s) => Math.max(0, s - 1)); };
  const edit = (s: number) => { setFromReview(true); setStep(s); };

  const create = async () => {
    setSaving(true); setSaveError(""); setPhase("loading"); setMilestone(0);
    const ticker = setInterval(() => setMilestone((m) => Math.min(m + 1, MILESTONES.length - 1)), 900);
    try {
      await Promise.all([completeOnboarding(), new Promise((r) => setTimeout(r, MILESTONES.length * 900))]);
      clearInterval(ticker); setMilestone(MILESTONES.length); setPhase("welcome");
    } catch {
      clearInterval(ticker); setPhase("wizard");
      setSaveError("We couldn't create your store. Please try again.");
    } finally { setSaving(false); }
  };

  /* ---- loading screen ---- */
  if (phase === "loading")
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[linear-gradient(160deg,#051F20_0%,#0B2B26_100%)] px-6 text-white">
        <Loader2 className="mb-6 animate-spin text-[#DAF1DE]" size={40} />
        <h1 className="mb-8 text-2xl font-semibold text-white">Setting up your store</h1>
        <ul className="w-full max-w-sm space-y-3">
          {MILESTONES.map((m, i) => (
            <li key={m} className={`flex items-center gap-3 text-sm text-[#DAF1DE] transition-opacity ${i > milestone ? "opacity-40" : ""}`}>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full ${i < milestone ? "bg-[#235347] text-white" : "border border-[#8EB69B]/35"}`}>
                {i < milestone ? <Check size={14} /> : i === milestone ? <Loader2 size={14} className="animate-spin text-[#DAF1DE]" /> : null}
              </span>
              {m}
            </li>
          ))}
        </ul>
      </div>
    );

  /* ---- welcome screen ---- */
  if (phase === "welcome") {
    const liveUrl = resolveStorefrontUrls({
      slug: form.storeSlug,
      origin: typeof window !== "undefined" ? window.location.origin : "",
    }).primaryUrl;
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 text-center" style={{ background: "linear-gradient(160deg,#0B2B26 0%,#051F20 100%)" }}>
        <Confetti />
        <div className="z-20 flex flex-col items-center">
          <img src={storvaMarkWhite} alt="STORVA" className="mb-10 h-14 w-14 object-contain" />
          <h1 className="mb-3 text-3xl font-bold text-white sm:text-4xl">Welcome to STORVA, {firstName}!</h1>
          <p className="mb-2 text-[#DAF1DE]">
            Your store is live at <span className="font-semibold text-white">{liveUrl}</span>
          </p>
          <p className="mb-10 max-w-md text-sm text-[#8EB69B]">Add your first product and start selling today.</p>
          <button onClick={() => navigate({ to: "/dashboard", replace: true })} className="rounded-full bg-white px-8 py-3 text-base font-semibold text-[#051F20] shadow-lg transition hover:scale-105 hover:bg-[#DAF1DE]">
            Let's Go →
          </button>
        </div>
      </div>
    );
  }

  /* ---- wizard ---- */
  const cat = CATEGORIES.find((c) => c.id === form.category);
  const rows: { s: number; title: string; items: [string, string][] }[] = [
    {
      s: 0,
      title: "Store & subdomain",
      items: [
        ["Store name", form.storeName],
        ["Storefront URL", `https://${form.storeSlug || "yourstorename"}.${getStorefrontBaseDomain()}`],
        ["Country / Currency", `${COUNTRIES.find((c) => c.code === form.country)?.name ?? form.country} · ${form.currency}`],
      ],
    },
    {
      s: 1,
      title: "Contact & address",
      items: [
        ["Email / Gmail", form.contactEmail],
        ["Phone", `${form.phoneCode} ${form.phone}`],
        ["Address", `${form.street}, ${form.city}, ${form.state} ${form.pincode}, ${form.addressCountry}`],
        ["Merchant UPI ID", form.merchantUpiId.trim() || "Configure later in Store Settings"],
      ],
    },
    { s: 2, title: "Category", items: [["Category", cat?.label ?? "Not selected"], ["Recommended theme", form.theme || "—"]] },
    { s: 3, title: "How you found us", items: [["Source", form.referral || "Not answered"]] },
  ];

  return (
    <div className="min-h-screen bg-[linear-gradient(160deg,#051F20_0%,#0B2B26_55%,#051F20_100%)] text-white">
      <header className="border-b border-[#8EB69B]/18 bg-[#051F20]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
          <span className="inline-flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#235347] to-[#163832] p-1.5 ring-1 ring-[#8EB69B]/30 shadow-sm">
              <img src={storvaMarkWhite} alt="STORVA" className="h-full w-full object-contain" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">STORVA</span>
          </span>
          <span className="rounded-full border border-[#8EB69B]/25 bg-[#163832]/65 px-3 py-1 text-xs font-medium text-[#DAF1DE]">Step {step + 1} of 5</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10">
        <ol className="mb-10 flex items-center gap-2">
          {STEPS.map((l, i) => (
            <li key={l} className="flex flex-1 flex-col gap-1.5">
              <div className={`h-1.5 rounded-full transition-colors ${i <= step ? "bg-[#8EB69B]" : "bg-[#163832]"}`} />
              <span className={`hidden text-xs sm:block ${i === step ? "font-semibold text-white" : "text-[#8EB69B]"}`}>{l}</span>
            </li>
          ))}
        </ol>

        <section className="rounded-3xl border border-[#8EB69B]/22 bg-[linear-gradient(145deg,rgba(22,56,50,0.58)_0%,rgba(11,43,38,0.82)_100%)] p-6 shadow-[0_24px_56px_-24px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-8">
          {step === 0 && (
            <div className="space-y-5">
              <div><h1 className="text-2xl font-semibold text-white">Name your store &amp; pick your URL</h1>
                <p className="mt-1 text-sm text-[#8EB69B]">Your store display name and storefront subdomain are configured separately.</p></div>
              <Field label="Store / business name" error={errors.storeName}>
                <input className={inputCls(errors.storeName)} value={form.storeName} maxLength={60} placeholder="e.g. Asha's Boutique"
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setForm((f) => ({
                      ...f,
                      storeName: nextName,
                      ...(!slugTouched ? { storeSlug: slugify(nextName) } : {}),
                    }));
                    setErrors((err) => ({ ...err, storeName: "", ...(!slugTouched ? { storeSlug: "" } : {}) }));
                  }} />
                <p className="mt-1.5 text-xs text-[#8EB69B]">
                  Free store link preview:{" "}
                  <span className="font-mono font-semibold text-[#DAF1DE]">
                    https://{form.storeSlug || "yourstorename"}.{getStorefrontBaseDomain()}
                  </span>
                </p>
              </Field>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#DAF1DE]">Desired store URL / subdomain</span>
                  {form.storeName.trim().length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSlugTouched(false);
                        set("storeSlug", slugify(form.storeName));
                      }}
                      className="cursor-pointer text-xs font-medium text-[#8EB69B] underline-offset-2 hover:text-[#DAF1DE] hover:underline"
                    >
                      Suggest from store name
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                  <div className="flex flex-1 items-center overflow-hidden rounded-xl border border-[#8EB69B]/25 bg-[#051F20]/70 focus-within:border-[#8EB69B] focus-within:ring-2 focus-within:ring-[#8EB69B]/35">
                    <span className="hidden whitespace-nowrap border-r border-[#8EB69B]/20 bg-[#163832]/55 px-3 py-2.5 text-xs text-[#8EB69B] sm:inline-block">
                      https://
                    </span>
                    <input
                      className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-sm text-white placeholder:text-[#8EB69B]/55 outline-none"
                      value={form.storeSlug}
                      placeholder="yourstorename"
                      aria-label="Desired store subdomain"
                      onChange={(e) => {
                        setSlugTouched(true);
                        set("storeSlug", slugify(e.target.value));
                      }}
                    />
                    <span className="whitespace-nowrap border-l border-[#8EB69B]/20 bg-[#163832]/70 px-3 py-2.5 text-sm font-medium text-[#DAF1DE]">
                      .{getStorefrontBaseDomain()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void checkAvailabilityNow()}
                    disabled={slugState === "checking"}
                    className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#8EB69B]/35 bg-[#163832]/85 px-4 py-2.5 text-xs font-semibold text-[#DAF1DE] transition hover:bg-[#235347] disabled:opacity-60"
                  >
                    {slugState === "checking" && <Loader2 size={13} className="animate-spin" />}
                    Check availability
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[#8EB69B]">
                  Preview: <span className="font-mono text-[#DAF1DE]">https://{form.storeSlug || "yourstorename"}.{getStorefrontBaseDomain()}</span>
                </p>
                {errors.storeSlug && (
                  <span className="mt-1 flex items-center gap-1 text-xs text-red-300"><AlertCircle size={12} />{errors.storeSlug}</span>
                )}
                <div className="mt-1.5 min-h-4 text-xs">
                  {slugState === "checking" && <span className="flex items-center gap-1 text-[#8EB69B]"><Loader2 size={12} className="animate-spin" />Checking availability…</span>}
                  {slugState === "available" && <span className="flex items-center gap-1 text-[#DAF1DE]"><Check size={12} />https://{form.storeSlug}.{getStorefrontBaseDomain()} is available</span>}
                  {slugState === "taken" && <span className="flex items-center gap-1 text-red-300"><AlertCircle size={12} />Already taken — try another subdomain</span>}
                  {slugState === "invalid" && <span className="text-[#8EB69B]">Use 3–30 letters, numbers or hyphens.</span>}
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Business country" error={errors.country}>
                  <select className={inputCls(errors.country)} value={form.country}
                    onChange={(e) => { const c = COUNTRIES.find((x) => x.code === e.target.value); set("country", e.target.value); if (c) { set("currency", c.currency); set("phoneCode", c.dial); set("addressCountry", c.name); } }}>
                    {COUNTRIES.map((c) => <option key={c.code} value={c.code} className="bg-[#0B2B26] text-white">{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Currency" error={errors.currency}>
                  <select className={inputCls(errors.currency)} value={form.currency} onChange={(e) => set("currency", e.target.value)}>
                    {CURRENCIES.map((c) => <option key={c} className="bg-[#0B2B26] text-white">{c}</option>)}
                  </select>
                </Field>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div><h1 className="text-2xl font-semibold text-white">Contact &amp; address</h1>
                <p className="mt-1 text-sm text-[#8EB69B]">Used for invoices, order alerts, and customer enquiries.</p></div>
              <Field label="Gmail / Contact email address" error={errors.contactEmail}>
                <input
                  type="email"
                  inputMode="email"
                  className={inputCls(errors.contactEmail)}
                  value={form.contactEmail}
                  placeholder="yourname@gmail.com"
                  onChange={(e) => set("contactEmail", e.target.value)}
                />
              </Field>
              <Field label="Business mobile number" error={errors.phone}>
                <div className="flex gap-2">
                  <select className={`${inputCls()} w-28`} value={form.phoneCode} onChange={(e) => set("phoneCode", e.target.value)}>
                    {[...new Set(COUNTRIES.map((c) => c.dial))].map((d) => <option key={d} className="bg-[#0B2B26] text-white">{d}</option>)}
                  </select>
                  <input className={inputCls(errors.phone)} inputMode="numeric" value={form.phone} maxLength={12} placeholder="9876543210"
                    onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))} />
                </div>
              </Field>
              <Field label="Street address" error={errors.street}>
                <input className={inputCls(errors.street)} value={form.street} onChange={(e) => set("street", e.target.value)} placeholder="Building, street, area" />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="City" error={errors.city}><input className={inputCls(errors.city)} value={form.city} onChange={(e) => set("city", e.target.value)} /></Field>
                <Field label="State" error={errors.state}><input className={inputCls(errors.state)} value={form.state} onChange={(e) => set("state", e.target.value)} /></Field>
                <Field label={form.addressCountry === "India" ? "PIN code" : "Postal code"} error={errors.pincode}>
                  <input className={inputCls(errors.pincode)} inputMode="numeric" value={form.pincode} maxLength={form.addressCountry === "India" ? 6 : 10}
                    onChange={(e) => set("pincode", form.addressCountry === "India" ? e.target.value.replace(/\D/g, "") : e.target.value)} placeholder={form.addressCountry === "India" ? "560001" : ""} />
                </Field>
                <Field label="Country" error={errors.addressCountry}>
                  <select className={inputCls(errors.addressCountry)} value={form.addressCountry} onChange={(e) => set("addressCountry", e.target.value)}>
                    {COUNTRIES.map((c) => <option key={c.code} className="bg-[#0B2B26] text-white">{c.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field
                label="Merchant UPI ID for Customer Payments (optional)"
                hint="e.g. mystore@okaxis — lets shoppers pay you via UPI QR right away (editable anytime in Store Settings)"
                error={errors.merchantUpiId}
              >
                <input
                  className={inputCls(errors.merchantUpiId)}
                  value={form.merchantUpiId}
                  maxLength={100}
                  placeholder="mystore@okaxis"
                  onChange={(e) => set("merchantUpiId", e.target.value.trim().toLowerCase())}
                />
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div><h1 className="text-2xl font-semibold text-white">What do you sell?</h1>
                <p className="mt-1 text-sm text-[#8EB69B]">Optional — we'll recommend a storefront theme.</p></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {CATEGORIES.map(({ id, label, icon: Icon, theme }) => {
                  const on = form.category === id;
                  return (
                    <button key={id} type="button" aria-pressed={on}
                      onClick={() => { const off = on; set("category", off ? "" : id); set("theme", off ? "" : theme); }}
                      className={`flex flex-col items-center gap-2 rounded-xl border p-4 text-center text-sm transition ${on ? "border-[#DAF1DE] bg-[#235347]/70 ring-2 ring-[#8EB69B]/35" : "border-[#8EB69B]/20 bg-[#051F20]/45 hover:border-[#8EB69B]/55"}`}>
                      <Icon size={24} className={on ? "text-[#DAF1DE]" : "text-[#8EB69B]"} />
                      <span className="font-medium text-white">{label}</span>
                    </button>
                  );
                })}
              </div>
              {cat && (
                <div className="flex items-center gap-3 rounded-xl border border-[#8EB69B]/30 bg-[#163832]/75 p-4 text-sm text-[#DAF1DE]">
                  <Sparkles size={18} /> Recommended theme for {cat.label}: <strong className="text-white">{cat.theme}</strong>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div><h1 className="text-2xl font-semibold text-white">How did you hear about STORVA?</h1>
                <p className="mt-1 text-sm text-[#8EB69B]">Optional — it helps us improve.</p></div>
              <div className="space-y-2.5">
                {REFERRALS.map((r) => (
                  <button key={r} type="button" onClick={() => set("referral", form.referral === r ? "" : r)} aria-pressed={form.referral === r}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm text-white transition ${form.referral === r ? "border-[#DAF1DE] bg-[#235347]/70" : "border-[#8EB69B]/20 bg-[#051F20]/45 hover:border-[#8EB69B]/55"}`}>
                    {r}{form.referral === r && <Check size={16} className="text-[#DAF1DE]" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6">
              <div><h1 className="text-2xl font-semibold text-white">Review your details</h1>
                <p className="mt-1 text-sm text-[#8EB69B]">Everything look right? You can change it anytime later.</p></div>
              {rows.map((r) => (
                <div key={r.s} className="min-w-0 overflow-hidden rounded-2xl border border-[#8EB69B]/20 bg-[#051F20]/45 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">{r.title}</h2>
                    <button onClick={() => edit(r.s)} className="flex items-center gap-1 text-xs font-medium text-[#DAF1DE] hover:underline"><Pencil size={12} />Edit</button>
                  </div>
                  <dl className="space-y-1.5 text-sm">
                    {r.items.map(([k, v]) => (
                      <div key={k} className="flex min-w-0 gap-3"><dt className="w-28 shrink-0 text-[#8EB69B] sm:w-36">{k}</dt><dd className="min-w-0 flex-1 break-all text-white">{v}</dd></div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          )}

          {saveError && <p className="mt-5 flex items-center gap-1.5 rounded-lg border border-red-400/30 bg-red-950/50 px-3 py-2 text-sm text-red-200"><AlertCircle size={14} />{saveError}</p>}

          <div className="mt-8 flex items-center justify-between">
            <button onClick={back} disabled={step === 0 || saving} className="flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm text-[#DAF1DE] hover:bg-[#163832]/65 disabled:invisible">
              <ArrowLeft size={16} />Back
            </button>
            <div className="flex items-center gap-3">
              {(step === 2 || step === 3) && !fromReview && (
                <button onClick={() => { set(step === 2 ? "category" : "referral", ""); if (step === 2) set("theme", ""); setTimeout(next, 0); }} disabled={saving} className="text-sm text-[#8EB69B] hover:text-white">Skip</button>
              )}
              {step < 4 ? (
                <button onClick={next} disabled={saving || (step === 0 && slugState === "checking")} className="flex items-center gap-1.5 rounded-xl border border-[#8EB69B]/35 bg-gradient-to-r from-[#235347] to-[#163832] px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60">
                  {saving ? <Loader2 size={16} className="animate-spin" /> : null}{fromReview ? "Save & Review" : "Continue"}{!saving && <ArrowRight size={16} />}
                </button>
              ) : (
                <button onClick={create} disabled={saving} className="flex items-center gap-2 rounded-xl border border-[#8EB69B]/35 bg-gradient-to-r from-[#235347] to-[#163832] px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60">
                  {saving && <Loader2 size={16} className="animate-spin" />}Create My Store
                </button>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
                                                  }
