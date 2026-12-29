import { useEffect, useMemo, useState } from "react";
import { storefrontHost } from "@/lib/domain-rules";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Ticket,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  adminCreateCoupon,
  adminDeleteCoupon,
  adminSetMerchantPlan,
  adminToggleCoupon,
  adminToggleStoreStatus,
  adminUpdateAiCreditConfig,
  adminUpdatePlan,
  changeAdminPin,
  getAdminDashboardOverview,
  getAdminPinStatus,
  setupAdminPin,
  verifyAdminPin,
} from "@/lib/admin.functions";
import {
  couponStatusLabel,
  formatCouponOffer,
  generateCouponCode,
  type CouponDiscountType,
} from "@/lib/coupon-rules";
import type { AiCreditConfig, AiCreditKind } from "@/lib/plan-rules";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const PIN_STORAGE_KEY = "storva_super_admin_pin_token";

const PLAN_FEATURES = [
  { key: "basic_ai", label: "Basic AI tools" },
  { key: "image_ai", label: "AI Image Enhancer & Banners" },
  { key: "marketing_ai", label: "Marketing & Campaign AI" },
  { key: "recommendations", label: "AI Product Recommendations" },
  { key: "unlimited_ai", label: "Unlimited AI Studio" },
  { key: "advanced_analytics", label: "Advanced Analytics" },
  { key: "premium_customization", label: "Premium Customization" },
] as const;

const CREDIT_KIND_LABELS: Record<AiCreditKind, string> = {
  title: "Product Title",
  category: "Category Suggestion",
  description: "Product Description",
  recommendations: "Recommendations",
  seo: "SEO Optimization",
  pricing: "Pricing Assistant",
  image_extract: "Image Enhancer & Extraction",
  marketing: "Marketing Campaign",
  social: "Social Captions",
  website_design: "Storefront Design AI",
};

type PlanRow = {
  id: string;
  name: string;
  priceMonthlyInr: number;
  priceYearlyInr: number;
  productLimit: number | null;
  orderLimit: number | null;
  storageMb: number;
  aiLimit: number;
  features: string[];
};

function PlanEditorCard({
  plan,
  onSave,
}: {
  plan: PlanRow;
  onSave: (next: PlanRow) => Promise<void>;
}) {
  const [name, setName] = useState(plan.name);
  const [monthlyInr, setMonthlyInr] = useState(String(plan.priceMonthlyInr));
  const [yearlyInr, setYearlyInr] = useState(String(plan.priceYearlyInr));
  const [productLimit, setProductLimit] = useState(plan.productLimit === null ? "" : String(plan.productLimit));
  const [orderLimit, setOrderLimit] = useState(plan.orderLimit === null ? "" : String(plan.orderLimit));
  const [storageMb, setStorageMb] = useState(String(plan.storageMb));
  const [aiLimit, setAiLimit] = useState(String(plan.aiLimit));
  const [features, setFeatures] = useState<string[]>(plan.features);
  const [saving, setSaving] = useState(false);

  function toggleFeature(key: string) {
    setFeatures((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function submit() {
    setSaving(true);
    try {
      await onSave({
        id: plan.id,
        name: name.trim() || plan.name,
        priceMonthlyInr: Math.max(0, Number(monthlyInr) || 0),
        priceYearlyInr: Math.max(0, Number(yearlyInr) || 0),
        productLimit: productLimit.trim() === "" ? null : Math.max(1, Math.round(Number(productLimit) || 1)),
        orderLimit: orderLimit.trim() === "" ? null : Math.max(1, Math.round(Number(orderLimit) || 1)),
        storageMb: Math.max(10, Math.round(Number(storageMb) || 100)),
        aiLimit: Math.max(-1, Math.round(Number(aiLimit) || 0)),
        features,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sv-panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E3E3] pb-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#616161]">{plan.id}</p>
          <h3 className="text-base font-semibold text-[#1A1A1A]">{plan.name}</h3>
        </div>
        <Button size="sm" onClick={() => void submit()} disabled={saving}>
          {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
          Save {plan.name}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-xs text-[#616161]">Display name</Label>
          <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-[#616161]">Monthly price (₹)</Label>
          <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" type="number" min={0} value={monthlyInr} onChange={(e) => setMonthlyInr(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-[#616161]">Yearly price (₹)</Label>
          <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" type="number" min={0} value={yearlyInr} onChange={(e) => setYearlyInr(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-[#616161]">Product limit (blank = Unlimited)</Label>
          <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A] placeholder:text-[#8C9196]" type="number" min={1} placeholder="Unlimited" value={productLimit} onChange={(e) => setProductLimit(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-[#616161]">Order limit / mo (blank = Unlimited)</Label>
          <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A] placeholder:text-[#8C9196]" type="number" min={1} placeholder="Unlimited" value={orderLimit} onChange={(e) => setOrderLimit(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-[#616161]">Storage limit (MB)</Label>
          <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" type="number" min={10} value={storageMb} onChange={(e) => setStorageMb(e.target.value)} />
        </div>
        <div className="space-y-1 sm:col-span-2 lg:col-span-3">
          <Label className="text-xs text-[#616161]">AI credits / month (-1 = Unlimited, 0 = Locked)</Label>
          <Input type="number" min={-1} value={aiLimit} onChange={(e) => setAiLimit(e.target.value)} className="max-w-xs border-[#E3E3E3] bg-white text-[#1A1A1A]" />
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-[#616161]">Enabled plan capabilities</Label>
        <div className="flex flex-wrap gap-2">
          {PLAN_FEATURES.map((feat) => {
            const on = features.includes(feat.key);
            return (
              <button
                key={feat.key}
                type="button"
                onClick={() => toggleFeature(feat.key)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  on
                    ? "border-[#1A1A1A] bg-[#1A1A1A] text-white"
                    : "border-[#E3E3E3] bg-white text-[#616161] hover:bg-[#F6F6F7] hover:text-[#1A1A1A]"
                }`}
              >
                {feat.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PinInputRow({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <InputOTP maxLength={6} value={value} onChange={(v) => onChange(v.replace(/\D/g, ""))} disabled={disabled}>
      <InputOTPGroup className="gap-1.5">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <InputOTPSlot
            key={idx}
            index={idx}
            className="h-11 w-10 rounded-lg border border-[#E3E3E3] bg-white text-base font-bold text-[#1A1A1A]"
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}

export function AdminWorkspace() {
  const client = useQueryClient();
  const pinStatusFn = useServerFn(getAdminPinStatus);
  const setupPinFn = useServerFn(setupAdminPin);
  const verifyPinFn = useServerFn(verifyAdminPin);
  const changePinFn = useServerFn(changeAdminPin);
  const fetchOverview = useServerFn(getAdminDashboardOverview);
  const toggleStoreFn = useServerFn(adminToggleStoreStatus);
  const setMerchantPlanFn = useServerFn(adminSetMerchantPlan);
  const updatePlanFn = useServerFn(adminUpdatePlan);
  const updateCreditFn = useServerFn(adminUpdateAiCreditConfig);
  const createCouponFn = useServerFn(adminCreateCoupon);
  const toggleCouponFn = useServerFn(adminToggleCoupon);
  const deleteCouponFn = useServerFn(adminDeleteCoupon);

  const [pinToken, setPinToken] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return sessionStorage.getItem(PIN_STORAGE_KEY) ?? "";
  });
  const [pinInput, setPinInput] = useState("");
  const [confirmPinInput, setConfirmPinInput] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pinToken) sessionStorage.setItem(PIN_STORAGE_KEY, pinToken);
    else sessionStorage.removeItem(PIN_STORAGE_KEY);
  }, [pinToken]);

  const pinStatusQuery = useQuery({
    queryKey: ["admin-pin-status", pinToken],
    queryFn: () => pinStatusFn({ data: { pinToken: pinToken || undefined } }),
    retry: false,
  });

  const unlocked = Boolean(pinToken && pinStatusQuery.data?.unlocked);

  const overview = useQuery({
    queryKey: ["admin-overview", pinToken],
    queryFn: () => fetchOverview({ data: { pinToken } }),
    enabled: unlocked,
    retry: false,
  });

  const [storeQuery, setStoreQuery] = useState("");
  const [storeFilter, setStoreFilter] = useState<"all" | "paid" | "free" | "coupon" | "active" | "disabled">("all");
  const [customerQuery, setCustomerQuery] = useState("");
  const [suspendTarget, setSuspendTarget] = useState<{ ownerId: string; storeName: string; suspend: boolean } | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendBusy, setSuspendBusy] = useState(false);
  const [planTarget, setPlanTarget] = useState<{ ownerId: string; storeName: string; currentPlanId: string } | null>(null);
  const [planOverrideTier, setPlanOverrideTier] = useState<"free" | "growth" | "pro" | "enterprise">("growth");
  const [planOverrideDays, setPlanOverrideDays] = useState("30");
  const [planOverrideBusy, setPlanOverrideBusy] = useState(false);

  const [creditDraft, setCreditDraft] = useState<AiCreditConfig | null>(null);
  const [savingCredits, setSavingCredits] = useState(false);

  // Coupon creator state
  const [couponCode, setCouponCode] = useState(() => generateCouponCode("STORVA"));
  const [couponType, setCouponType] = useState<CouponDiscountType>("free_plan");
  const [couponValue, setCouponValue] = useState("100");
  const [couponPlanId, setCouponPlanId] = useState<"" | "growth" | "pro" | "enterprise">("pro");
  const [couponInterval, setCouponInterval] = useState<"" | "monthly" | "yearly">("monthly");
  const [couponDays, setCouponDays] = useState("30");
  const [couponSingleUse, setCouponSingleUse] = useState(true);
  const [couponMaxUses, setCouponMaxUses] = useState("1");
  const [couponExpires, setCouponExpires] = useState("");
  const [couponNote, setCouponNote] = useState("");
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Change PIN state
  const [curPin, setCurPin] = useState("");
  const [nextPin, setNextPin] = useState("");
  const [confirmNextPin, setConfirmNextPin] = useState("");
  const [changingPin, setChangingPin] = useState(false);

  const activeCredits = creditDraft ?? overview.data?.aiCreditConfig ?? null;

  const filteredStores = useMemo(() => {
    const q = storeQuery.trim().toLowerCase();
    const rows = overview.data?.stores ?? [];
    return rows.filter((s) => {
      if (storeFilter === "paid" && (s.planId === "free" || !["active", "trialing"].includes(s.subscriptionStatus))) {
        return false;
      }
      if (storeFilter === "free" && s.planId !== "free") return false;
      if (storeFilter === "coupon" && !s.couponRedeemed) return false;
      if (storeFilter === "active" && s.isSuspended) return false;
      if (storeFilter === "disabled" && !s.isSuspended) return false;
      if (!q) return true;
      return [s.storeName, s.storeSlug, s.ownerEmail, s.ownerPhone, s.category, s.city]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [overview.data?.stores, storeQuery, storeFilter]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    const rows = overview.data?.customers ?? [];
    if (!q) return rows;
    return rows.filter((c) =>
      [c.name, c.email, c.phone, c.storeName].join(" ").toLowerCase().includes(q),
    );
  }, [overview.data?.customers, customerQuery]);

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPinError("");
    setPinBusy(true);
    try {
      if (!pinStatusQuery.data?.pinConfigured) {
        const res = await setupPinFn({ data: { pin: pinInput, confirmPin: confirmPinInput } });
        setPinToken(res.token);
        setPinInput("");
        setConfirmPinInput("");
        toast.success("6-digit Super Admin PIN configured and unlocked.");
      } else {
        const res = await verifyPinFn({ data: { pin: pinInput } });
        setPinToken(res.token);
        setPinInput("");
        toast.success("Super Admin Panel unlocked.");
      }
      await client.invalidateQueries({ queryKey: ["admin-pin-status"] });
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Could not verify PIN.");
      await client.invalidateQueries({ queryKey: ["admin-pin-status"] });
    } finally {
      setPinBusy(false);
    }
  }

  function lockAdminConsole() {
    setPinToken("");
    setPinInput("");
    setPinError("");
    toast.success("Super Admin Panel locked.");
  }

  async function confirmMerchantPlanOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!planTarget) return;
    setPlanOverrideBusy(true);
    try {
      const days = Math.max(1, Math.min(3650, Math.round(Number(planOverrideDays) || 30)));
      await setMerchantPlanFn({
        data: {
          pinToken,
          ownerId: planTarget.ownerId,
          planId: planOverrideTier,
          durationDays: days,
        },
      });
      toast.success(`Updated ${planTarget.storeName} to ${planOverrideTier.toUpperCase()}.`);
      setPlanTarget(null);
      await client.invalidateQueries({ queryKey: ["admin-overview"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update merchant plan.");
    } finally {
      setPlanOverrideBusy(false);
    }
  }

  async function confirmStoreToggle() {
    if (!suspendTarget) return;
    setSuspendBusy(true);
    try {
      await toggleStoreFn({
        data: {
          pinToken,
          ownerId: suspendTarget.ownerId,
          suspend: suspendTarget.suspend,
          reason: suspendReason.trim(),
        },
      });
      toast.success(suspendTarget.suspend ? `${suspendTarget.storeName} suspended.` : `${suspendTarget.storeName} reactivated.`);
      setSuspendTarget(null);
      setSuspendReason("");
      await client.invalidateQueries({ queryKey: ["admin-overview"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update store status.");
    } finally {
      setSuspendBusy(false);
    }
  }

  async function handleSavePlan(next: PlanRow) {
    try {
      await updatePlanFn({
        data: {
          pinToken,
          id: next.id as "free" | "starter" | "growth" | "pro" | "enterprise",
          name: next.name,
          priceMonthlyInr: next.priceMonthlyInr,
          priceYearlyInr: next.priceYearlyInr,
          productLimit: next.productLimit,
          orderLimit: next.orderLimit,
          storageMb: next.storageMb,
          aiLimit: next.aiLimit,
          features: next.features,
        },
      });
      toast.success(`${next.name} plan updated cleanly.`);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-overview"] }),
        client.invalidateQueries({ queryKey: ["public-plans"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save plan.");
    }
  }

  async function handleSaveCredits() {
    if (!activeCredits) return;
    setSavingCredits(true);
    try {
      await updateCreditFn({ data: { pinToken, ...activeCredits } });
      toast.success("AI credit rules updated.");
      setCreditDraft(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-overview"] }),
        client.invalidateQueries({ queryKey: ["public-plans"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update AI credit configuration.");
    } finally {
      setSavingCredits(false);
    }
  }

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCreatingCoupon(true);
    try {
      const res = await createCouponFn({
        data: {
          pinToken,
          code: couponCode,
          discountType: couponType,
          discountValue: couponType === "free_plan" ? 100 : Math.max(1, Number(couponValue) || 100),
          planId: couponPlanId || null,
          billingInterval: couponInterval || null,
          durationDays: Math.max(1, Math.min(3650, Math.round(Number(couponDays) || 30))),
          isSingleUse: couponSingleUse,
          maxUses: couponSingleUse ? 1 : Math.max(1, Math.round(Number(couponMaxUses) || 1)),
          expiresAt: couponExpires ? new Date(`${couponExpires}T23:59:59+05:30`).toISOString() : null,
          note: couponNote,
        },
      });
      toast.success(`Coupon ${res.code} created.`);
      setCouponCode(generateCouponCode("STORVA"));
      setCouponNote("");
      await client.invalidateQueries({ queryKey: ["admin-overview"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create coupon.");
    } finally {
      setCreatingCoupon(false);
    }
  }

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    setChangingPin(true);
    try {
      const res = await changePinFn({
        data: {
          pinToken,
          currentPin: curPin,
          newPin: nextPin,
          confirmNewPin: confirmNextPin,
        },
      });
      setPinToken(res.token);
      setCurPin("");
      setNextPin("");
      setConfirmNextPin("");
      toast.success("6-digit Super Admin PIN updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update PIN.");
    } finally {
      setChangingPin(false);
    }
  }

  if (pinStatusQuery.isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="animate-spin text-[#616161]" />
      </div>
    );
  }

  if (pinStatusQuery.error) {
    return (
      <div className="sv-content">
        <div className="sv-panel mx-auto max-w-xl py-10 text-center">
          <ShieldAlert className="mx-auto size-10 text-red-600" />
          <h1 className="mt-3 text-xl font-semibold text-[#1A1A1A]">Platform Admin Access Required</h1>
          <p className="mt-2 text-sm text-[#616161]">
            {pinStatusQuery.error instanceof Error
              ? pinStatusQuery.error.message
              : "You are not authorized to open the central STORVA Super Admin console."}
          </p>
        </div>
      </div>
    );
  }

  const pinStatus = pinStatusQuery.data!;

  if (!unlocked) {
    const isSetup = !pinStatus.pinConfigured;
    return (
      <div className="sv-content">
        <div className="mx-auto max-w-md py-10">
          <div className="sv-card space-y-5 p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <span className="grid size-12 place-items-center rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] text-[#1A1A1A]">
                <KeyRound className="size-6" />
              </span>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#616161]">
                6-Digit PIN Protected
              </p>
              <h1 className="mt-1 text-xl font-semibold text-[#1A1A1A]">
                {isSetup ? "Create Super Admin PIN" : "Enter 6-Digit Admin PIN"}
              </h1>
              <p className="mt-1.5 text-xs text-[#616161]">
                {isSetup
                  ? "Set a 6-digit security PIN to protect platform controls, merchant billing, and single-use coupons."
                  : "Enter your 6-digit Super Admin PIN to access platform analytics, coupons, and store controls."}
              </p>
            </div>

            {pinStatus.isLocked && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                Too many failed attempts. Unlocking is temporarily locked until{" "}
                {pinStatus.lockedUntil
                  ? new Date(pinStatus.lockedUntil).toLocaleTimeString("en-IN", { timeStyle: "short" })
                  : "later"}
                .
              </div>
            )}

            <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-4">
              <div className="flex flex-col items-center gap-2">
                <Label className="text-xs font-semibold text-[#1A1A1A]">
                  {isSetup ? "New 6-digit PIN" : "Enter 6-digit PIN"}
                </Label>
                <PinInputRow value={pinInput} onChange={setPinInput} disabled={pinBusy || pinStatus.isLocked} />
              </div>

              {isSetup && (
                <div className="flex flex-col items-center gap-2">
                  <Label className="text-xs font-semibold text-[#1A1A1A]">Confirm 6-digit PIN</Label>
                  <PinInputRow value={confirmPinInput} onChange={setConfirmPinInput} disabled={pinBusy} />
                </div>
              )}

              {pinError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-medium text-red-700">
                  {pinError}
                </p>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={
                  pinBusy ||
                  pinStatus.isLocked ||
                  pinInput.length !== 6 ||
                  (isSetup && confirmPinInput.length !== 6)
                }
              >
                {pinBusy ? <Loader2 className="animate-spin" /> : <Unlock className="size-4" />}
                {isSetup ? "Set PIN & Unlock Console" : "Verify PIN & Unlock"}
              </Button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (overview.isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="animate-spin text-[#616161]" />
      </div>
    );
  }

  if (overview.error) {
    const msg = overview.error instanceof Error ? overview.error.message : "Could not load Super Admin workspace.";
    return (
      <div className="sv-content">
        <div className="sv-panel mx-auto max-w-xl space-y-4 py-10 text-center">
          <ShieldAlert className="mx-auto size-10 text-red-600" />
          <h1 className="text-xl font-semibold text-[#1A1A1A]">Admin Session Locked or Unavailable</h1>
          <p className="text-sm text-[#616161]">{msg}</p>
          <div className="flex justify-center gap-2">
            <Button variant="outline" onClick={lockAdminConsole}>Re-enter 6-Digit PIN</Button>
            <Button onClick={() => void overview.refetch()}>
              <RefreshCw className="size-3.5" /> Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const data = overview.data!;
  const m = data.metrics;

  return (
    <div className="sv-content space-y-6">
      <div className="sv-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#1A1A1A]">
            <ShieldCheck className="size-3.5 text-[#616161]" /> Super Admin · PIN Verified
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#1A1A1A]">STORVA Platform Control</h1>
          <p className="mt-1 text-xs text-[#616161] sm:text-sm">
            Manage stores, subscription plans, AI credits, single-use coupons, and platform security.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void overview.refetch()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={lockAdminConsole}>
            <Lock className="size-3.5" /> Lock Admin
          </Button>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="sv-stat">
          <p className="text-xs font-medium text-[#616161]">Users &amp; Stores</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1A1A]">{m.totalUsers} / {m.totalStores}</p>
          <p className="mt-1 text-[11px] text-[#616161]">{m.onboardedStores} published · {m.suspendedStores} paused</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs font-medium text-[#616161]">Paid Subscribers</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1A1A]">{m.activePaidSubscriptions}</p>
          <p className="mt-1 text-[11px] text-[#616161]">₹{m.subscriptionRevenue.toLocaleString("en-IN")} subscription MRR</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs font-medium text-[#616161]">Platform Orders (200)</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1A1A]">{m.totalOrders}</p>
          <p className="mt-1 text-[11px] text-[#616161]">GMV ₹{m.platformRevenue.toLocaleString("en-IN")}</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs font-medium text-[#616161]">Store Customers</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1A1A]">{m.totalCustomers}</p>
          <p className="mt-1 text-[11px] text-[#616161]">Across all storefronts</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs font-medium text-[#616161]">AI Usage (Month)</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1A1A]">{m.aiCreditsUsedThisMonth} cr</p>
          <p className="mt-1 text-[11px] text-[#616161]">{m.aiRequestsThisMonth} AI runs</p>
        </div>
        <div className="sv-stat">
          <p className="text-xs font-medium text-[#616161]">Active Coupons</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1A1A]">{m.activeCoupons}</p>
          <p className="mt-1 text-[11px] text-[#616161]">{data.coupons.length} total issued</p>
        </div>
      </section>

      <Tabs defaultValue="stores" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="stores" className="gap-1.5"><Store className="size-3.5" /> Stores &amp; Owners</TabsTrigger>
          <TabsTrigger value="coupons" className="gap-1.5"><Ticket className="size-3.5" /> Single-Use Coupons</TabsTrigger>
          <TabsTrigger value="plans" className="gap-1.5"><CreditCard className="size-3.5" /> Plans &amp; AI Rules</TabsTrigger>
          <TabsTrigger value="customers" className="gap-1.5"><Users className="size-3.5" /> Customers</TabsTrigger>
          <TabsTrigger value="orders" className="gap-1.5"><BarChart3 className="size-3.5" /> Orders, AI &amp; PIN</TabsTrigger>
        </TabsList>

        {/* STORES TAB */}
        <TabsContent value="stores" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#616161]" />
              <Input
                className="border-[#E3E3E3] bg-white pl-9 text-[#1A1A1A] placeholder:text-[#8C9196]"
                placeholder="Search store name, slug, owner email, phone..."
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter stores">
              {([
                ["all", "All"],
                ["paid", "Paid"],
                ["free", "Free"],
                ["coupon", "Coupon Redeemed"],
                ["active", "Active"],
                ["disabled", "Disabled"],
              ] as const).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={storeFilter === key ? "default" : "outline"}
                  onClick={() => setStoreFilter(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="sv-panel overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-[11px] uppercase tracking-wider text-[#616161]">
                <tr>
                  <th className="px-4 py-3">Store &amp; Subdomain</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Catalog / Orders</th>
                  <th className="px-4 py-3">AI Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3E3]">
                {filteredStores.map((s) => (
                  <tr key={s.ownerId} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1A1A1A]">{s.storeName}</p>
                      <p className="text-[11px] text-[#616161]">{s.storeSlug ? storefrontHost(s.storeSlug) : "No slug yet"} · {s.category}</p>
                    </td>
                    <td className="px-4 py-3 text-[#1A1A1A]">
                      <p>{s.ownerEmail || "—"}</p>
                      <p className="text-[11px] text-[#616161]">{s.ownerPhone || s.city || "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={s.planId === "pro" ? "default" : "secondary"}>{s.planId.toUpperCase()}</Badge>
                      <p className="mt-1 text-[11px] text-[#616161]">
                        {s.subscriptionStatus}
                        {s.periodEnd ? ` · until ${new Date(s.periodEnd).toLocaleDateString("en-IN")}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#1A1A1A]">
                      <p>{s.productCount} products</p>
                      <p className="text-[11px] text-[#616161]">{s.orderCount} orders · ₹{s.revenue.toLocaleString("en-IN")}</p>
                    </td>
                    <td className="px-4 py-3 text-[#1A1A1A]">
                      {s.aiCredits} cr ({s.aiRequests} runs)
                    </td>
                    <td className="px-4 py-3">
                      {s.isSuspended ? (
                        <Badge variant="destructive" className="gap-1"><Ban className="size-3" /> Suspended</Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]">
                          <CheckCircle2 className="size-3 text-[#166534]" /> Active
                        </Badge>
                      )}
                      <p className="mt-1 text-[11px] text-[#616161]">
                        Active {new Date(s.lastActiveAt).toLocaleDateString("en-IN")}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {s.storeSlug && (
                          <Button size="sm" variant="outline" asChild>
                            <a href={`/shop/${s.storeSlug}?preview=1`} target="_blank" rel="noreferrer">
                              <ExternalLink className="size-3.5" /> Preview
                            </a>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPlanTarget({ ownerId: s.ownerId, storeName: s.storeName, currentPlanId: s.planId });
                            setPlanOverrideTier(s.planId === "pro" || s.planId === "enterprise" ? s.planId : "growth");
                            setPlanOverrideDays("30");
                          }}
                        >
                          Plan
                        </Button>
                        <Button
                          size="sm"
                          variant={s.isSuspended ? "outline" : "destructive"}
                          onClick={() => {
                            setSuspendTarget({ ownerId: s.ownerId, storeName: s.storeName, suspend: !s.isSuspended });
                            setSuspendReason(s.isSuspended ? "" : "Policy / billing review");
                          }}
                        >
                          {s.isSuspended ? "Reactivate" : "Suspend"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredStores.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#616161]">No matching stores found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* SINGLE-USE COUPONS TAB */}
        <TabsContent value="coupons" className="space-y-5">
          {!data.couponsSchemaReady && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <strong>Database migration required:</strong> Apply{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                drizzle/migrations/0022_analytics_admin_pin_coupons.sql
              </code>{" "}
              in your Supabase SQL editor to enable coupon creation and atomic single-use redemption.
            </div>
          )}

          <form onSubmit={(e) => void handleCreateCoupon(e)} className="sv-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E3E3] pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-[#1A1A1A]">
                  <Ticket className="size-4 text-[#616161]" /> Issue Subscription Coupon
                </h2>
                <p className="text-xs text-[#616161]">
                  Single-use coupons are locked atomically on first redemption so each code can only be used once.
                </p>
              </div>
              <Button type="submit" size="sm" disabled={creatingCoupon || !data.couponsSchemaReady}>
                {creatingCoupon ? <Loader2 className="animate-spin" /> : <Plus className="size-3.5" />}
                Create coupon
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Coupon code</Label>
                <div className="flex gap-1.5">
                  <Input
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    className="border-[#E3E3E3] bg-white font-mono uppercase text-[#1A1A1A]"
                    maxLength={40}
                    required
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCouponCode(generateCouponCode("STORVA"))}
                  >
                    <RefreshCw className="size-3.5" /> Refresh
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Discount type</Label>
                <select
                  className="h-9 w-full rounded-md border border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A]"
                  value={couponType}
                  onChange={(e) => setCouponType(e.target.value as CouponDiscountType)}
                >
                  <option value="free_plan">100% Free Plan Unlock</option>
                  <option value="percent">Percentage Off (%)</option>
                  <option value="fixed">Flat Discount (₹)</option>
                </select>
              </div>

              {couponType !== "free_plan" && (
                <div className="space-y-1">
                  <Label className="text-xs text-[#616161]">{couponType === "percent" ? "Percentage (%)" : "Flat off (₹)"}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={couponType === "percent" ? 100 : 500000}
                    className="border-[#E3E3E3] bg-white text-[#1A1A1A]"
                    value={couponValue}
                    onChange={(e) => setCouponValue(e.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Target plan</Label>
                <select
                  className="h-9 w-full rounded-md border border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A]"
                  value={couponPlanId}
                  onChange={(e) => setCouponPlanId(e.target.value as "" | "growth" | "pro" | "enterprise")}
                >
                  <option value="">Any paid plan</option>
                  <option value="growth">Growth (₹249/mo)</option>
                  <option value="pro">Premium (₹899/mo)</option>
                  <option value="enterprise">Enterprise (₹2,499/mo)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Billing interval</Label>
                <select
                  className="h-9 w-full rounded-md border border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A]"
                  value={couponInterval}
                  onChange={(e) => setCouponInterval(e.target.value as "" | "monthly" | "yearly")}
                >
                  <option value="">Monthly or Yearly</option>
                  <option value="monthly">Monthly only</option>
                  <option value="yearly">Yearly only</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Access duration (days)</Label>
                <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" type="number" min={1} max={3650} value={couponDays} onChange={(e) => setCouponDays(e.target.value)} />
                <div className="flex flex-wrap gap-1 pt-1">
                  {([
                    ["30", "1 Month"],
                    ["60", "2 Months"],
                    ["180", "6 Months"],
                    ["365", "1 Year"],
                    ["3650", "Unlimited"],
                  ] as const).map(([days, label]) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setCouponDays(days)}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                        couponDays === days
                          ? "border-[#1A1A1A] bg-[#1A1A1A] text-white"
                          : "border-[#E3E3E3] bg-white text-[#616161] hover:text-[#1A1A1A]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Usage mode</Label>
                <select
                  className="h-9 w-full rounded-md border border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A]"
                  value={couponSingleUse ? "single" : "multi"}
                  onChange={(e) => setCouponSingleUse(e.target.value === "single")}
                >
                  <option value="single">Strict Single-Use (1 merchant)</option>
                  <option value="multi">Limited Multi-Use</option>
                </select>
              </div>

              {!couponSingleUse && (
                <div className="space-y-1">
                  <Label className="text-xs text-[#616161]">Max redemptions</Label>
                  <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" type="number" min={1} max={1000} value={couponMaxUses} onChange={(e) => setCouponMaxUses(e.target.value)} />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Expires on (optional)</Label>
                <Input className="border-[#E3E3E3] bg-white text-[#1A1A1A]" type="date" value={couponExpires} onChange={(e) => setCouponExpires(e.target.value)} />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs text-[#616161]">Internal note (optional)</Label>
                <Input
                  value={couponNote}
                  onChange={(e) => setCouponNote(e.target.value)}
                  placeholder="e.g. Partner store onboarding voucher"
                  className="border-[#E3E3E3] bg-white text-[#1A1A1A] placeholder:text-[#8C9196]"
                  maxLength={200}
                />
              </div>
            </div>
          </form>

          <div className="sv-panel overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-[11px] uppercase tracking-wider text-[#616161]">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Offer</th>
                  <th className="px-4 py-3">Scope</th>
                  <th className="px-4 py-3">Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Redeemed By</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3E3]">
                {data.coupons.map((c) => {
                  const status = couponStatusLabel(c);
                  return (
                    <tr key={c.id} className="hover:bg-[#FAFAFA]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[#1A1A1A]">{c.code}</span>
                          <button
                            type="button"
                            aria-label={`Copy ${c.code}`}
                            onClick={() => {
                              void navigator.clipboard?.writeText(c.code);
                              setCopiedId(c.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="rounded p-1 text-[#616161] hover:bg-[#F6F6F7] hover:text-[#1A1A1A]"
                          >
                            {copiedId === c.id ? <Check className="size-3.5 text-[#166534]" /> : <Copy className="size-3.5" />}
                          </button>
                        </div>
                        {c.note && <p className="mt-0.5 text-[11px] text-[#616161]">{c.note}</p>}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#1A1A1A]">{formatCouponOffer(c)}</td>
                      <td className="px-4 py-3 text-[#616161]">
                        <span>{c.planId ? c.planId.toUpperCase() : "Any paid"}</span>
                        {" · "}
                        <span>{c.billingInterval ?? "Any interval"}</span>
                      </td>
                      <td className="px-4 py-3 text-[#1A1A1A]">
                        {c.usedCount} / {c.isSingleUse ? 1 : c.maxUses}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            status === "available"
                              ? "border border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]"
                              : status === "redeemed"
                                ? "bg-[#F6F6F7] text-[#616161]"
                                : "border border-[#fde68a] bg-[#fefce8] text-[#854d0e]"
                          }`}
                        >
                          {status === "available"
                            ? "Unused"
                            : status === "redeemed"
                              ? "Used & Expired"
                              : status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#616161]">
                        {c.redemptions.length > 0 ? (
                          <div>
                            <p className="font-medium text-[#1A1A1A]">{c.redemptions[0]!.storeName}</p>
                            <p className="text-[11px] text-[#616161]">
                              {new Date(c.redemptions[0]!.redeemedAt).toLocaleDateString("en-IN")}
                            </p>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          {status !== "redeemed" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                try {
                                  await toggleCouponFn({ data: { pinToken, couponId: c.id, isActive: !c.isActive } });
                                  await client.invalidateQueries({ queryKey: ["admin-overview"] });
                                  toast.success(c.isActive ? "Coupon disabled." : "Coupon enabled.");
                                } catch (err) {
                                  toast.error(err instanceof Error ? err.message : "Update failed.");
                                }
                              }}
                            >
                              {c.isActive ? "Disable" : "Enable"}
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${c.code}`}
                            onClick={async () => {
                              try {
                                await deleteCouponFn({ data: { pinToken, couponId: c.id } });
                                await client.invalidateQueries({ queryKey: ["admin-overview"] });
                                toast.success("Coupon deleted.");
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Delete failed.");
                              }
                            }}
                          >
                            <Trash2 className="size-3.5 text-red-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {data.coupons.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#616161]">
                      No subscription coupons created yet. Use the form above to generate your first single-use coupon.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* PLANS TAB */}
        <TabsContent value="plans" className="space-y-5">
          <div className="grid gap-4">
            {data.plans.map((p) => (
              <PlanEditorCard key={p.id} plan={p} onSave={handleSavePlan} />
            ))}
          </div>

          {activeCredits && (
            <div className="sv-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E3E3] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-[#616161]" />
                  <div>
                    <h3 className="text-base font-semibold text-[#1A1A1A]">AI Credit &amp; Tool Cost Controls</h3>
                    <p className="text-xs text-[#616161]">Adjust Growth monthly credit quota and credit cost per AI action.</p>
                  </div>
                </div>
                <Button size="sm" onClick={() => void handleSaveCredits()} disabled={savingCredits}>
                  {savingCredits && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                  Save AI credit config
                </Button>
              </div>
              <div className="max-w-xs space-y-1">
                <Label className="text-xs text-[#616161]">Growth plan monthly credits</Label>
                <Input
                  type="number"
                  min={10}
                  max={100000}
                  className="border-[#E3E3E3] bg-white text-[#1A1A1A]"
                  value={activeCredits.growthMonthlyCredits}
                  onChange={(e) =>
                    setCreditDraft({
                      ...activeCredits,
                      growthMonthlyCredits: Math.max(10, Math.round(Number(e.target.value) || 100)),
                    })
                  }
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(Object.keys(CREDIT_KIND_LABELS) as AiCreditKind[]).map((k) => (
                  <div key={k} className="space-y-1">
                    <Label className="text-xs text-[#616161]">{CREDIT_KIND_LABELS[k]} (credits)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      className="border-[#E3E3E3] bg-white text-[#1A1A1A]"
                      value={activeCredits.costs[k]}
                      onChange={(e) =>
                        setCreditDraft({
                          ...activeCredits,
                          costs: {
                            ...activeCredits.costs,
                            [k]: Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))),
                          },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        {/* CUSTOMERS TAB */}
        <TabsContent value="customers" className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#616161]" />
            <Input
              className="border-[#E3E3E3] bg-white pl-9 text-[#1A1A1A] placeholder:text-[#8C9196]"
              placeholder="Search customer name, email, phone, store..."
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
            />
          </div>

          <div className="sv-panel overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-[11px] uppercase tracking-wider text-[#616161]">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Orders</th>
                  <th className="px-4 py-3">Total Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3E3]">
                {filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3 font-medium text-[#1A1A1A]">{c.name}</td>
                    <td className="px-4 py-3 text-[#616161]">{c.storeName}</td>
                    <td className="px-4 py-3 text-[#1A1A1A]">{c.email || c.phone || "—"}</td>
                    <td className="px-4 py-3 text-[#1A1A1A]">{c.ordersCount}</td>
                    <td className="px-4 py-3 font-semibold text-[#1A1A1A]">₹{c.totalSpent.toLocaleString("en-IN")}</td>
                  </tr>
                ))}
                {filteredCustomers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#616161]">No customer records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* ORDERS, AI & PIN SECURITY TAB */}
        <TabsContent value="orders" className="space-y-5">
          <div className="sv-panel space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1A1A1A]">
              <KeyRound className="size-4 text-[#616161]" /> Rotate 6-Digit Super Admin PIN
            </h3>
            <form onSubmit={(e) => void handleChangePin(e)} className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Current 6-digit PIN</Label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="border-[#E3E3E3] bg-white text-[#1A1A1A] placeholder:text-[#8C9196]"
                  value={curPin}
                  onChange={(e) => setCurPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">New 6-digit PIN</Label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="border-[#E3E3E3] bg-white text-[#1A1A1A] placeholder:text-[#8C9196]"
                  value={nextPin}
                  onChange={(e) => setNextPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-[#616161]">Confirm new PIN</Label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="border-[#E3E3E3] bg-white text-[#1A1A1A] placeholder:text-[#8C9196]"
                  value={confirmNextPin}
                  onChange={(e) => setConfirmNextPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  size="sm"
                  disabled={changingPin || curPin.length !== 6 || nextPin.length !== 6 || confirmNextPin.length !== 6}
                >
                  {changingPin && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                  Update Super Admin PIN
                </Button>
              </div>
            </form>
          </div>

          <div className="sv-panel space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1A1A1A]">
              <Sparkles className="size-4 text-[#616161]" /> Monthly AI Usage by Tool
            </h3>
            {data.aiBreakdown.length === 0 ? (
              <p className="text-xs text-[#616161]">No successful AI generations recorded yet this month.</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {data.aiBreakdown.map((item) => (
                  <div key={item.kind} className="rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-3">
                    <p className="text-xs font-medium text-[#616161]">{item.kind}</p>
                    <p className="mt-1 text-lg font-semibold text-[#1A1A1A]">{item.credits} credits</p>
                    <p className="text-[11px] text-[#616161]">{item.requests} requests</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sv-panel overflow-x-auto p-0">
            <div className="flex items-center gap-2 border-b border-[#E3E3E3] px-4 py-3 text-sm font-semibold text-[#1A1A1A]">
              <ShoppingBag className="size-4 text-[#616161]" /> Recent Platform Orders
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-[11px] uppercase tracking-wider text-[#616161]">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Payment / Status</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3E3]">
                {data.recentOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#1A1A1A]">#{o.orderNumber}</td>
                    <td className="px-4 py-3 text-[#616161]">{o.storeName}</td>
                    <td className="px-4 py-3 text-[#1A1A1A]">{o.customerName}</td>
                    <td className="px-4 py-3 font-semibold text-[#1A1A1A]">₹{o.total.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3">
                      <span className="capitalize text-[#1A1A1A]">{o.paymentMethod} ({o.paymentStatus})</span>
                      <span className="ml-2 rounded bg-[#F6F6F7] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#616161]">
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#616161]">{new Date(o.createdAt).toLocaleDateString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(suspendTarget)} onOpenChange={(o) => { if (!o) setSuspendTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-600" />
              {suspendTarget?.suspend ? `Suspend ${suspendTarget.storeName}?` : `Reactivate ${suspendTarget?.storeName}?`}
            </DialogTitle>
            <DialogDescription>
              {suspendTarget?.suspend
                ? "Suspending disables public storefront checkout immediately and notifies the store owner."
                : "Reactivating restores storefront access cleanly and alerts the store owner."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Admin note / reason</Label>
            <Input
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Reason communicated to merchant..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)} disabled={suspendBusy}>Cancel</Button>
            <Button
              variant={suspendTarget?.suspend ? "destructive" : "default"}
              onClick={() => void confirmStoreToggle()}
              disabled={suspendBusy}
            >
              {suspendBusy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(planTarget)} onOpenChange={(o) => { if (!o) setPlanTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-[#1A1A1A]" />
              Activate or Extend Plan · {planTarget?.storeName}
            </DialogTitle>
            <DialogDescription>
              Manually assign a subscription tier and access duration for support overrides.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void confirmMerchantPlanOverride(e)} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Plan tier</Label>
              <select
                className="h-9 w-full rounded-md border border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A]"
                value={planOverrideTier}
                onChange={(e) => setPlanOverrideTier(e.target.value as "free" | "growth" | "pro" | "enterprise")}
              >
                <option value="growth">Growth (₹249/mo)</option>
                <option value="pro">Premium Pro (₹899/mo)</option>
                <option value="enterprise">Enterprise (₹2,499/mo)</option>
                <option value="free">Free</option>
              </select>
            </div>
            {planOverrideTier !== "free" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Duration (days)</Label>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  value={planOverrideDays}
                  onChange={(e) => setPlanOverrideDays(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ["30", "1 Month"],
                    ["60", "2 Months"],
                    ["365", "1 Year"],
                    ["3650", "Unlimited"],
                  ] as const).map(([days, label]) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setPlanOverrideDays(days)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        planOverrideDays === days
                          ? "border-[#1A1A1A] bg-[#1A1A1A] text-white"
                          : "border-[#E3E3E3] bg-white text-[#616161]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPlanTarget(null)} disabled={planOverrideBusy}>
                Cancel
              </Button>
              <Button type="submit" disabled={planOverrideBusy}>
                {planOverrideBusy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Save Plan Override
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
