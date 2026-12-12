import { createFileRoute } from "@tanstack/react-router";
import {
  KeyRound,
  LockKeyhole,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { Chips, demo, EmptyState, Field, PageHeader, panel, Stat, StatusBadge } from "@/components/dash";
import { ConfirmDestructiveDialog, CouponDialog, type CouponData } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";

type AdminStore = {
  id: string;
  name: string;
  host: string;
  plan: "Free" | "Growth" | "Pro" | "Enterprise";
  suspended: boolean;
  couponRedeemed?: string;
  expiresAt?: string;
  suspendReason?: string | undefined;
};
type Coupon = CouponData & { enabled?: boolean; used?: number; redeemedBy?: string };

const initialStores: AdminStore[] = [
  { id: "s1", name: "Field & Hearth", host: "fieldandhearth.storva.shop", plan: "Free", suspended: false },
  { id: "s2", name: "Quiet Studio", host: "quietstudio.storva.shop", plan: "Growth", suspended: false, couponRedeemed: "STORVA30", expiresAt: "2027-02-11" },
  { id: "s3", name: "Jaipur Looms", host: "jaipurlooms.storva.shop", plan: "Pro", suspended: false, expiresAt: "2027-06-30" },
  { id: "s4", name: "Kala Crafts", host: "kalacrafts.storva.shop", plan: "Free", suspended: true, suspendReason: "Unverified UPI disputes" },
];

const initialCoupons: Coupon[] = [
  { id: "c1", code: "STORVA30", plan: "Growth", interval: "Monthly only", discount: "Free activation", limit: "100", expiry: "2027-03-31", enabled: true, used: 18, redeemedBy: "quietstudio.storva.shop" },
  { id: "c2", code: "DIWALI50", plan: "Pro", interval: "Yearly only", discount: "50% off", limit: "50", expiry: "2026-12-31", enabled: true, used: 9, redeemedBy: "jaipurlooms.storva.shop" },
];

const initialPlanRules = [
  { plan: "Free", monthly: 0, yearly: 0, productLimit: 25, aiCredits: 10 },
  { plan: "Growth", monthly: 249, yearly: 2490, productLimit: 250, aiCredits: 60 },
  { plan: "Pro", monthly: 899, yearly: 8990, productLimit: 2500, aiCredits: 250 },
  { plan: "Enterprise", monthly: 2499, yearly: 24990, productLimit: 25000, aiCredits: 1000 },
];

const aiToolCosts = [
  { tool: "Homepage AI Redesign", credits: 3 },
  { tool: "Product Description Writer", credits: 1 },
  { tool: "Banner & Promo Studio", credits: 2 },
  { tool: "Screenshot Style Matcher", credits: 3 },
];

export const Route = createFileRoute("/_dashboard/admin")({
  head: () =>
    pageHead(
      "Super Admin Panel",
      "STORVA platform administration demonstration. No private platform data.",
    ),
  component: AdminPage,
});

function AdminPage() {
  const [pinConfigured, setPinConfigured] = useState(true);
  const [savedPin, setSavedPin] = useState("123456");
  const [pin, setPin] = useState("");
  const [newPinDraft, setNewPinDraft] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [pinError, setPinError] = useState("");

  const [stores, setStores] = useState(initialStores);
  const [storeQuery, setStoreQuery] = useState("");
  const [storeFilter, setStoreFilter] = useState<
    "All" | "Paid" | "Free" | "Coupon Redeemed" | "Active" | "Disabled"
  >("All");
  const [extendTarget, setExtendTarget] = useState<AdminStore | null>(null);
  const [extendPlan, setExtendPlan] = useState<AdminStore["plan"]>("Growth");
  const [extendDays, setExtendDays] = useState("30");
  const [suspendTarget, setSuspendTarget] = useState<AdminStore | null>(null);

  const [coupons, setCoupons] = useState(initialCoupons);
  const [couponOpen, setCouponOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [planRules, setPlanRules] = useState(initialPlanRules);
  const [toolCosts, setToolCosts] = useState(aiToolCosts);

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md py-12">
        <section className={`${panel} space-y-5 p-6 text-center`}>
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-forest-soft text-forest">
            <LockKeyhole className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">
              {pinConfigured ? "Enter admin PIN" : "Create 6-digit admin PIN"}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {pinConfigured
                ? "Demo platform security gate (enter 6 digits, e.g. 123456)."
                : "Set a 6-digit security PIN for platform admin access."}
            </p>
          </div>
          <form
            className="flex flex-col items-center space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (pin.length < 6) {
                setPinError("Enter a 6-digit PIN.");
                return;
              }
              if (!pinConfigured) {
                setSavedPin(pin);
                setPinConfigured(true);
                demo("Admin PIN configured (demo)");
              }
              setPinError("");
              setUnlocked(true);
            }}
          >
            <InputOTP
              maxLength={6}
              value={pin}
              onChange={(val) => {
                setPin(val);
                setPinError("");
              }}
              aria-label="Admin PIN"
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
            {pinError ? (
              <p role="alert" className="text-xs text-danger">
                {pinError}
              </p>
            ) : null}
            <Button type="submit" className="w-full bg-forest text-primary-foreground">
              {pinConfigured ? "Unlock Super Admin" : "Save PIN & Unlock"}
            </Button>
            <button
              type="button"
              onClick={() => {
                setPinConfigured((v) => !v);
                setPin("");
                setPinError("");
              }}
              className="text-xs text-muted-foreground underline hover:text-foreground"
            >
              {pinConfigured ? "Switch to Create PIN mode" : "Already have a PIN? Enter PIN"}
            </button>
          </form>
        </section>
      </div>
    );
  }

  const filteredStores = stores.filter((s) => {
    if (storeFilter === "Paid" && s.plan === "Free") return false;
    if (storeFilter === "Free" && s.plan !== "Free") return false;
    if (storeFilter === "Coupon Redeemed" && !s.couponRedeemed) return false;
    if (storeFilter === "Active" && s.suspended) return false;
    if (storeFilter === "Disabled" && !s.suspended) return false;
    if (
      storeQuery.trim() &&
      !s.name.toLowerCase().includes(storeQuery.toLowerCase()) &&
      !s.host.toLowerCase().includes(storeQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Super Admin Panel"
        description="Platform overview, stores, subscriptions, coupons, AI rules and audit logs (demo)."
      >
        <StatusBadge tone="info">
          <ShieldCheck className="mr-1 size-3.5" /> Demo admin view
        </StatusBadge>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setUnlocked(false);
            setPin("");
            setPinError("");
            demo("Admin locked");
          }}
        >
          <LockKeyhole className="size-3.5" /> Lock Admin
        </Button>
      </PageHeader>

      <Tabs defaultValue="overview" className="min-w-0">
        <div className="overflow-x-auto pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="stores">Stores ({stores.length})</TabsTrigger>
            <TabsTrigger value="subscriptions">Subscriptions</TabsTrigger>
            <TabsTrigger value="coupons">Coupons / Gift codes</TabsTrigger>
            <TabsTrigger value="plans">Plans &amp; AI Rules</TabsTrigger>
            <TabsTrigger value="customers">Customers</TabsTrigger>
            <TabsTrigger value="orders">Orders, AI &amp; PIN</TabsTrigger>
            <TabsTrigger value="audit">Audit log</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Stat label="Total stores" value={num(1482)} note="+48 this week" />
            <Stat label="Monthly recurring revenue" value={inr(428500)} note="+11.4%" />
            <Stat label="New signups (7d)" value={num(94)} />
            <Stat label="Failed payments" value={num(7)} note="Needs retry" />
            <Stat label="Active coupons" value={String(coupons.filter((c) => c.enabled !== false).length)} />
            <Stat label="AI Studio calls (24h)" value={num(3218)} />
          </div>
        </TabsContent>

        <TabsContent value="stores" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Chips
              label="Filter stores"
              options={["All", "Paid", "Free", "Coupon Redeemed", "Active", "Disabled"] as const}
              value={storeFilter}
              onChange={setStoreFilter}
            />
            <div className="relative min-w-56 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search store name or host…"
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                className="bg-surface pl-9"
              />
            </div>
          </div>
          <section className={`${panel} overflow-x-auto`}>
            {filteredStores.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No stores match"
                description="Try clearing your search or store filter."
              >
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setStoreQuery("");
                    setStoreFilter("All");
                  }}
                >
                  Reset filters
                </Button>
              </EmptyState>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Store</th>
                    <th className="px-4 py-3 font-medium">Plan</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredStores.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{s.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {s.host}
                          {s.couponRedeemed ? ` · Coupon ${s.couponRedeemed}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge>{s.plan}</StatusBadge>
                          {s.expiresAt ? (
                            <span className="text-[11px] text-muted-foreground">
                              until {s.expiresAt}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={s.suspended ? "bad" : "good"}>
                          {s.suspended ? "Suspended" : "Active"}
                        </StatusBadge>
                        {s.suspendReason ? (
                          <p className="mt-1 text-[11px] text-danger">{s.suspendReason}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setExtendTarget(s);
                              setExtendPlan(s.plan === "Free" ? "Growth" : s.plan);
                            }}
                          >
                            Activate / Extend Plan
                          </Button>
                          {s.suspended ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setStores((prev) =>
                                  prev.map((x) =>
                                    x.id === s.id
                                      ? { ...x, suspended: false, suspendReason: undefined }
                                      : x,
                                  ),
                                );
                                demo(`${s.name} unsuspended (demo)`);
                              }}
                            >
                              Unsuspend
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-danger"
                              onClick={() => setSuspendTarget(s)}
                            >
                              Suspend
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </TabsContent>

        <TabsContent value="subscriptions">
          <section className={`${panel} p-5 text-sm`}>
            <h2 className="font-semibold">Recent subscriptions</h2>
            <ul className="mt-3 divide-y">
              <li className="flex justify-between py-2.5">
                <span>Quiet Studio · Growth Monthly</span>
                <span className="font-medium">{inr(249)}</span>
              </li>
              <li className="flex justify-between py-2.5">
                <span>Jaipur Looms · Pro Monthly</span>
                <span className="font-medium">{inr(899)}</span>
              </li>
            </ul>
          </section>
        </TabsContent>

        <TabsContent value="coupons" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Issue promo or free-activation gift codes for merchants.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const code = `STORVA${Math.floor(100 + Math.random() * 899)}`;
                  setCoupons((prev) => [
                    {
                      id: `c-${Date.now()}`,
                      code,
                      plan: "Growth",
                      interval: "Monthly",
                      discount: "Free activation",
                      limit: "25",
                      expiry: "2027-06-30",
                      enabled: true,
                      used: 0,
                    },
                    ...prev,
                  ]);
                  demo(`Generated random coupon ${code}`);
                }}
              >
                <RefreshCw className="size-3.5" /> Quick random code
              </Button>
              <Button
                type="button"
                size="sm"
                className="bg-forest text-primary-foreground"
                onClick={() => {
                  setEditingCoupon(null);
                  setCouponOpen(true);
                }}
              >
                <Plus className="size-4" /> Create coupon
              </Button>
            </div>
          </div>
          <section className={`${panel} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Interval</th>
                  <th className="px-4 py-3 font-medium">Offer</th>
                  <th className="px-4 py-3 font-medium">Redeemed By</th>
                  <th className="px-4 py-3 font-medium">Uses</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {coupons.map((c) => {
                  const isEnabled = c.enabled !== false;
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-mono font-medium">{c.code}</td>
                      <td className="px-4 py-3">{c.plan}</td>
                      <td className="px-4 py-3">{c.interval}</td>
                      <td className="px-4 py-3">{c.discount}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {c.redeemedBy || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {c.used ?? 0} / {c.limit}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={isEnabled ? "good" : "neutral"}>
                          {isEnabled ? "Active" : "Disabled"}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() =>
                              setCoupons((prev) =>
                                prev.map((x) =>
                                  x.id === c.id ? { ...x, enabled: !isEnabled } : x,
                                ),
                              )
                            }
                          >
                            {isEnabled ? "Disable" : "Enable"}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit ${c.code}`}
                            onClick={() => {
                              setEditingCoupon(c);
                              setCouponOpen(true);
                            }}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${c.code}`}
                            onClick={() => {
                              setCoupons((prev) => prev.filter((x) => x.id !== c.id));
                              demo(`Deleted coupon ${c.code}`);
                            }}
                          >
                            <Trash2 className="size-3.5 text-danger" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </TabsContent>

        <TabsContent value="plans" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {planRules.map((rule) => (
              <section key={rule.plan} className={`${panel} space-y-3 p-4`}>
                <h3 className="font-semibold">{rule.plan} Plan Rules</h3>
                <Field id={`pr-mo-${rule.plan}`} label="Monthly (₹)">
                  <Input
                    id={`pr-mo-${rule.plan}`}
                    type="number"
                    value={rule.monthly}
                    onChange={(e) =>
                      setPlanRules((prev) =>
                        prev.map((p) =>
                          p.plan === rule.plan ? { ...p, monthly: Number(e.target.value) || 0 } : p,
                        ),
                      )
                    }
                  />
                </Field>
                <Field id={`pr-prod-${rule.plan}`} label="Product limit">
                  <Input
                    id={`pr-prod-${rule.plan}`}
                    type="number"
                    value={rule.productLimit}
                    onChange={(e) =>
                      setPlanRules((prev) =>
                        prev.map((p) =>
                          p.plan === rule.plan
                            ? { ...p, productLimit: Number(e.target.value) || 0 }
                            : p,
                        ),
                      )
                    }
                  />
                </Field>
                <Field id={`pr-ai-${rule.plan}`} label="Monthly AI credits">
                  <Input
                    id={`pr-ai-${rule.plan}`}
                    type="number"
                    value={rule.aiCredits}
                    onChange={(e) =>
                      setPlanRules((prev) =>
                        prev.map((p) =>
                          p.plan === rule.plan
                            ? { ...p, aiCredits: Number(e.target.value) || 0 }
                            : p,
                        ),
                      )
                    }
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => demo(`Saved ${rule.plan} plan limits (demo)`)}
                >
                  Save {rule.plan}
                </Button>
              </section>
            ))}
          </div>

          <section className={`${panel} space-y-3 p-5`}>
            <h3 className="flex items-center gap-2 font-semibold">
              <Sparkles className="size-4 text-forest" /> AI Tool Credit Costs
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {toolCosts.map((tc) => (
                <div key={tc.tool} className="rounded-lg border p-3 text-xs">
                  <p className="font-medium">{tc.tool}</p>
                  <Input
                    type="number"
                    min="1"
                    value={tc.credits}
                    onChange={(e) =>
                      setToolCosts((prev) =>
                        prev.map((x) =>
                          x.tool === tc.tool ? { ...x, credits: Number(e.target.value) || 1 } : x,
                        ),
                      )
                    }
                    className="mt-2 h-8"
                  />
                </div>
              ))}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="customers">
          <section className={`${panel} p-5 text-sm`}>
            <h2 className="font-semibold">Cross-store customer risk &amp; directory</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Monitors RTO / COD abuse flags across all STORVA storefronts.
            </p>
            <ul className="mt-4 divide-y text-xs">
              <li className="flex items-center justify-between py-2.5">
                <span>Vikram Joshi · +91 98140 77231 (Jaipur)</span>
                <StatusBadge tone="bad">2 RTO flags · COD blocked</StatusBadge>
              </li>
              <li className="flex items-center justify-between py-2.5">
                <span>Ananya Iyer · +91 98450 12345 (Bengaluru)</span>
                <StatusBadge tone="good">12 verified prepaid orders</StatusBadge>
              </li>
            </ul>
          </section>
        </TabsContent>

        <TabsContent value="orders" className="space-y-4">
          <section className={`${panel} p-5 text-sm`}>
            <h2 className="font-semibold">Recent platform orders</h2>
            <p className="mt-2 text-muted-foreground">
              432 orders processed across active demo stores in the last 24 hours.
            </p>
          </section>
          <section className={`${panel} max-w-md space-y-3 p-5`}>
            <h3 className="flex items-center gap-2 font-semibold text-sm">
              <KeyRound className="size-4 text-forest" /> Rotate 6-digit Admin PIN
            </h3>
            <p className="text-xs text-muted-foreground">
              Current PIN ends in ••••{savedPin.slice(-2)}. Enter a new 6-digit PIN below.
            </p>
            <div className="flex gap-2">
              <Input
                maxLength={6}
                placeholder="New 6-digit PIN"
                value={newPinDraft}
                onChange={(e) => setNewPinDraft(e.target.value.replace(/\D/g, ""))}
                className="font-mono"
              />
              <Button
                type="button"
                className="bg-forest text-primary-foreground"
                onClick={() => {
                  if (newPinDraft.length !== 6) {
                    demo("Enter exactly 6 digits");
                    return;
                  }
                  setSavedPin(newPinDraft);
                  setNewPinDraft("");
                  demo("Admin PIN rotated (demo)");
                }}
              >
                Rotate PIN
              </Button>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="audit">
          <section className={`${panel} p-5 text-sm`}>
            <h2 className="font-semibold">Audit log</h2>
            <ul className="mt-3 divide-y">
              <li className="flex justify-between py-2.5">
                <span>Created gift code STORVA30</span>
                <span className="text-muted-foreground">Yesterday</span>
              </li>
              <li className="flex justify-between py-2.5">
                <span>Suspended Kala Crafts (demo)</span>
                <span className="text-muted-foreground">3 days ago</span>
              </li>
            </ul>
          </section>
        </TabsContent>

        <TabsContent value="templates">
          <section className={`${panel} p-5 text-sm`}>
            <h2 className="font-semibold">Storefront templates</h2>
            <p className="mt-2 text-muted-foreground">
              12 active templates across Free, ₹249 and ₹899 tiers.
            </p>
          </section>
        </TabsContent>
      </Tabs>

      <Dialog open={extendTarget !== null} onOpenChange={(o) => !o && setExtendTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Activate / Extend Plan</DialogTitle>
            <DialogDescription>
              Grant or extend a subscription for {extendTarget?.name ?? ""}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field id="ext-plan" label="Target plan">
              <Select
                value={extendPlan}
                onValueChange={(v) => setExtendPlan(v as AdminStore["plan"])}
              >
                <SelectTrigger id="ext-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Free">Free</SelectItem>
                  <SelectItem value="Growth">Growth</SelectItem>
                  <SelectItem value="Pro">Pro</SelectItem>
                  <SelectItem value="Enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="ext-days" label="Duration (days)">
              <Input
                id="ext-days"
                type="number"
                min="1"
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setExtendTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-forest text-primary-foreground"
              onClick={() => {
                if (!extendTarget) return;
                setStores((prev) =>
                  prev.map((x) =>
                    x.id === extendTarget.id
                      ? { ...x, plan: extendPlan, expiresAt: `+${extendDays}d` }
                      : x,
                  ),
                );
                demo(`Extended ${extendTarget.name} on ${extendPlan} (+${extendDays}d)`);
                setExtendTarget(null);
              }}
            >
              Apply plan update
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDestructiveDialog
        open={suspendTarget !== null}
        onOpenChange={(o) => !o && setSuspendTarget(null)}
        title={`Suspend ${suspendTarget?.name ?? ""}?`}
        description="Temporarily disables checkout and hides the storefront."
        confirmLabel="Suspend store"
        showReason
        reasonLabel="Suspension reason"
        reasonPlaceholder="e.g. Policy violation / chargeback dispute"
        onConfirm={(reason) => {
          if (!suspendTarget) return;
          setStores((prev) =>
            prev.map((x) =>
              x.id === suspendTarget.id
                ? { ...x, suspended: true, suspendReason: reason || "Admin hold" }
                : x,
            ),
          );
          demo(`${suspendTarget.name} suspended (demo)`);
          setSuspendTarget(null);
        }}
      />

      <CouponDialog
        open={couponOpen}
        onOpenChange={setCouponOpen}
        initial={editingCoupon}
        onSave={(saved) => {
          setCoupons((prev) =>
            prev.some((x) => x.id === saved.id)
              ? prev.map((x) => (x.id === saved.id ? { ...x, ...saved } : x))
              : [{ ...saved, enabled: true, used: 0 }, ...prev],
          );
          demo(editingCoupon ? "Coupon updated (demo)" : "Coupon created (demo)");
        }}
      />
    </div>
  );
}
