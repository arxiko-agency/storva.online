import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Copy,
  ExternalLink,
  LockKeyhole,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Ticket,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import { EmptyState, Field, PageHeader, panel, Stat, StatusBadge } from "@/components/dash";
import { ConfirmDestructiveDialog } from "@/components/shared-dialogs";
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
import {
  adminCreateCoupon,
  adminDeleteCoupon,
  adminSetMerchantPlan,
  adminToggleCoupon,
  adminToggleStoreStatus,
  adminUpdateCoupon,
  getAdminDashboardOverview,
  getAdminPinStatus,
  getIsPlatformAdmin,
  setupAdminPin,
  verifyAdminPin,
} from "@/lib/admin.functions";
import { couponStatusLabel, formatCouponOffer, type CouponDiscountType } from "@/lib/coupon-rules";
import { getStorefrontBaseDomain } from "@/lib/domain-rules";
import { displayPlanName } from "@/lib/plan-rules";
import { supabase } from "@/integrations/supabase/client";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";

const PIN_TOKEN_STORAGE_KEY = "storva.adminPinToken";

export const Route = createFileRoute("/_dashboard/admin")({
  head: () =>
    pageHead(
      "Super Admin Panel · STORVA",
      "STORVA platform administration workspace.",
    ),
  component: AdminPage,
});

function AdminPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, signOut } = useAccount();
  const [authChecked, setAuthChecked] = useState(false);

  const [pinToken, setPinToken] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.sessionStorage.getItem(PIN_TOKEN_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");

  const [storeQuery, setStoreQuery] = useState("");
  const [storeFilter, setStoreFilter] = useState<
    "All" | "Paid" | "Free" | "Coupon Redeemed" | "Active" | "Disabled"
  >("All");

  const [extendTarget, setExtendTarget] = useState<{
    ownerId: string;
    storeName: string;
    planId: string;
  } | null>(null);
  const [extendPlan, setExtendPlan] = useState<"free" | "starter" | "growth" | "pro" | "enterprise">("growth");
  const [extendDays, setExtendDays] = useState("30");

  const [suspendTarget, setSuspendTarget] = useState<{
    ownerId: string;
    storeName: string;
  } | null>(null);

  const [createCouponOpen, setCreateCouponOpen] = useState(false);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [newCouponCode, setNewCouponCode] = useState("");
  const [newCouponType, setNewCouponType] = useState<CouponDiscountType>("free_plan");
  const [newCouponValue, setNewCouponValue] = useState("100");
  const [newCouponPlan, setNewCouponPlan] = useState<"any" | "growth" | "pro" | "enterprise">("growth");
  const [newCouponInterval, setNewCouponInterval] = useState<"any" | "monthly" | "yearly">("any");
  const [newCouponDays, setNewCouponDays] = useState("30");
  const [newCouponSingleUse, setNewCouponSingleUse] = useState(true);
  const [newCouponMaxUses, setNewCouponMaxUses] = useState("1");
  const [newCouponExpiresAt, setNewCouponExpiresAt] = useState("");
  const [newCouponNote, setNewCouponNote] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: sessData } = await supabase.auth.getSession();
      if (!active) return;
      if (!sessData.session) {
        setAuthChecked(true);
        void navigate({ to: "/admin/login", replace: true });
        return;
      }
      const { data: userData, error } = await supabase.auth.getUser();
      if (!active) return;
      if (error || !userData.user) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
        setAuthChecked(true);
        void navigate({ to: "/admin/login", replace: true });
        return;
      }
      setAuthChecked(true);
    })();
    return () => {
      active = false;
    };
  }, [user, navigate]);

  const adminStatusQuery = useQuery({
    queryKey: ["admin-role-check", user?.id],
    queryFn: () => getIsPlatformAdmin(),
    enabled: Boolean(user),
    retry: false,
  });

  const pinStatusQuery = useQuery({
    queryKey: ["admin-pin-status", user?.id, pinToken],
    queryFn: () => getAdminPinStatus({ data: { pinToken: pinToken || undefined } }),
    enabled: Boolean(user && adminStatusQuery.data?.isAdmin),
    retry: false,
  });

  const unlocked = Boolean(pinStatusQuery.data?.unlocked && pinToken);

  const overviewQuery = useQuery({
    queryKey: ["admin-overview", user?.id, pinToken],
    queryFn: () => getAdminDashboardOverview({ data: { pinToken } }),
    enabled: Boolean(user && adminStatusQuery.data?.isAdmin && unlocked),
    retry: false,
  });

  const persistPinToken = (tok: string) => {
    setPinToken(tok);
    if (typeof window !== "undefined") {
      try {
        if (tok) window.sessionStorage.setItem(PIN_TOKEN_STORAGE_KEY, tok);
        else window.sessionStorage.removeItem(PIN_TOKEN_STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }
  };

  const unlockMutation = useMutation({
    mutationFn: async () => {
      const clean = pin.trim();
      if (!/^\d{6}$/.test(clean)) {
        throw new Error("Enter a 6-digit numeric PIN.");
      }
      if (!pinStatusQuery.data?.pinConfigured) {
        if (clean !== confirmPin.trim()) {
          throw new Error("Both 6-digit PIN entries must match.");
        }
        return setupAdminPin({ data: { pin: clean, confirmPin: confirmPin.trim() } });
      }
      return verifyAdminPin({ data: { pin: clean } });
    },
    onSuccess: async (res) => {
      setPinError("");
      setPin("");
      setConfirmPin("");
      persistPinToken(res.token);
      await qc.invalidateQueries({ queryKey: ["admin-pin-status"] });
      toast.success("Admin workspace unlocked");
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not verify PIN.";
      setPinError(msg);
      toast.error(msg);
    },
  });

  const setPlanMutation = useMutation({
    mutationFn: (input: {
      ownerId: string;
      planId: "free" | "starter" | "growth" | "pro" | "enterprise";
      durationDays: number;
    }) => adminSetMerchantPlan({ data: { ...input, pinToken } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin-overview"] });
      setExtendTarget(null);
      toast.success("Merchant plan updated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update plan"),
  });

  const suspendMutation = useMutation({
    mutationFn: (input: { ownerId: string; suspend: boolean; reason?: string }) =>
      adminToggleStoreStatus({ data: { ...input, pinToken } }),
    onSuccess: async (_res, vars) => {
      await qc.invalidateQueries({ queryKey: ["admin-overview"] });
      setSuspendTarget(null);
      toast.success(vars.suspend ? "Store suspended" : "Store reactivated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update store"),
  });

  const saveCouponMutation = useMutation({
    mutationFn: () => {
      const payload = {
        pinToken,
        code: newCouponCode,
        discountType: newCouponType,
        discountValue: Number(newCouponValue) || 100,
        planId: newCouponPlan === "any" ? null : newCouponPlan,
        billingInterval: newCouponInterval === "any" ? null : newCouponInterval,
        durationDays: Math.max(1, Number(newCouponDays) || 30),
        isSingleUse: newCouponSingleUse,
        maxUses: newCouponSingleUse ? 1 : Math.max(1, Number(newCouponMaxUses) || 1),
        expiresAt: newCouponExpiresAt ? new Date(`${newCouponExpiresAt}T23:59:59Z`).toISOString() : null,
        note: newCouponNote,
      };
      if (editingCouponId) {
        return adminUpdateCoupon({
          data: {
            ...payload,
            couponId: editingCouponId,
            code: newCouponCode.trim(),
            isActive: true,
          },
        });
      }
      return adminCreateCoupon({ data: payload });
    },
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["admin-overview"] });
      setCreateCouponOpen(false);
      setEditingCouponId(null);
      setNewCouponCode("");
      setNewCouponNote("");
      toast.success(editingCouponId ? `Coupon ${res.code} updated` : `Coupon ${res.code} created`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save coupon"),
  });

  const toggleCouponMutation = useMutation({
    mutationFn: (input: { couponId: string; isActive: boolean }) =>
      adminToggleCoupon({ data: { ...input, pinToken } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin-overview"] });
      toast.success("Coupon updated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update coupon"),
  });

  const deleteCouponMutation = useMutation({
    mutationFn: (couponId: string) => adminDeleteCoupon({ data: { couponId, pinToken } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin-overview"] });
      toast.success("Coupon deleted");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not delete coupon"),
  });

  const overview = overviewQuery.data;

  const filteredStores = useMemo(() => {
    const list = overview?.stores ?? [];
    return list.filter((s) => {
      if (storeFilter === "Paid" && s.planId === "free") return false;
      if (storeFilter === "Free" && s.planId !== "free") return false;
      if (storeFilter === "Coupon Redeemed" && !s.couponRedeemed) return false;
      if (storeFilter === "Active" && s.isSuspended) return false;
      if (storeFilter === "Disabled" && !s.isSuspended) return false;
      const q = storeQuery.trim().toLowerCase();
      if (
        q &&
        !s.storeName.toLowerCase().includes(q) &&
        !s.storeSlug.toLowerCase().includes(q) &&
        !s.ownerEmail.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [overview?.stores, storeFilter, storeQuery]);

  if (!authChecked || !user) {
    return (
      <div className="mx-auto max-w-md py-12">
        <section className={`${panel} space-y-4 p-6 text-center`}>
          <p className="text-sm text-muted-foreground">Redirecting to admin login…</p>
          <Button asChild className="bg-forest text-primary-foreground">
            <Link to="/admin/login">Open Admin Login</Link>
          </Button>
        </section>
      </div>
    );
  }

  if (adminStatusQuery.isLoading) {
    return (
      <div className="mx-auto max-w-md py-12">
        <section className={`${panel} p-6 text-center text-sm text-muted-foreground`}>
          Checking administrator permissions…
        </section>
      </div>
    );
  }

  if (adminStatusQuery.isError) {
    const errMsg =
      adminStatusQuery.error instanceof Error
        ? adminStatusQuery.error.message
        : "Could not verify administrator status on the server.";
    return (
      <div className="mx-auto max-w-md py-12">
        <section className={`${panel} space-y-4 p-6 text-center`} role="alert">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-red-100 text-red-700">
            <ShieldAlert className="size-5" />
          </div>
          <h1 className="text-lg font-semibold">Admin check failed</h1>
          <p className="text-xs text-muted-foreground">{errMsg}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => void adminStatusQuery.refetch()} className="min-h-11 bg-forest text-primary-foreground">
              Retry
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/admin/login">Admin Login</Link>
            </Button>
          </div>
        </section>
      </div>
    );
  }

  if (!adminStatusQuery.data?.isAdmin) {
    const promoteSql = `UPDATE public.profiles SET role = 'admin' WHERE id = '${user.id}';`;
    return (
      <div className="mx-auto max-w-lg py-12">
        <section className={`${panel} space-y-4 p-6`} role="alert">
          <div className="flex flex-col items-center text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-red-100 text-red-700">
              <ShieldAlert className="size-5" />
            </div>
            <h1 className="mt-3 text-lg font-semibold">403 — Admin access restricted</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Signed in as <strong>{user?.email ?? "merchant"}</strong> (User ID: <code className="font-mono">{user.id}</code>). This account does not have platform administrator permissions yet.
            </p>
          </div>
          <div className="space-y-2 rounded-lg border bg-secondary/40 p-3 text-xs">
            <p className="font-medium text-foreground">To authorize your account as Super Admin:</p>
            <p className="text-muted-foreground">
              Run this SQL in Supabase SQL Editor (or add <code className="font-mono">{user?.email || "your-email"}</code> to <code className="font-mono">ADMIN_EMAILS</code> in Vercel Environment Variables):
            </p>
            <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-[11px]">{promoteSql}</pre>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(promoteSql);
                  toast.success("SQL copied");
                } catch {
                  toast.error("Copy failed — copy SQL manually above");
                }
              }}
            >
              <Copy className="size-3.5" /> Copy Admin SQL
            </Button>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/dashboard">Back to Dashboard</Link>
            </Button>
            <Button
              type="button"
              onClick={async () => {
                await signOut("/admin/login");
              }}
              className="min-h-11 bg-forest text-primary-foreground"
            >
              Sign in with another account
            </Button>
          </div>
        </section>
      </div>
    );
  }

  if (pinStatusQuery.isError) {
    const pinErrMsg =
      pinStatusQuery.error instanceof Error
        ? pinStatusQuery.error.message
        : "Could not check Super Admin PIN status.";
    return (
      <div className="mx-auto max-w-md py-12">
        <section className={`${panel} space-y-4 p-6 text-center`} role="alert">
          <h1 className="text-lg font-semibold">Admin PIN check failed</h1>
          <p className="text-xs text-muted-foreground">{pinErrMsg}</p>
          <Button type="button" onClick={() => void pinStatusQuery.refetch()} className="min-h-11 bg-forest text-primary-foreground">
            Retry
          </Button>
        </section>
      </div>
    );
  }

  if (!unlocked) {
    const pinConfigured = Boolean(pinStatusQuery.data?.pinConfigured);
    return (
      <div className="mx-auto max-w-md py-12">
        <section className={`${panel} space-y-5 p-6 text-center`}>
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-forest-soft text-forest">
            <LockKeyhole className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">
              {pinConfigured ? "Enter Super Admin PIN" : "Create 6-digit Super Admin PIN"}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {pinConfigured
                ? "Verified on the server against platform_admin_security."
                : "Set a 6-digit security PIN to protect platform admin controls."}
            </p>
          </div>
          <form
            className="flex flex-col items-center space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              unlockMutation.mutate();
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
            {!pinConfigured ? (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Confirm 6-digit PIN</p>
                <InputOTP
                  maxLength={6}
                  value={confirmPin}
                  onChange={(val) => {
                    setConfirmPin(val);
                    setPinError("");
                  }}
                  aria-label="Confirm Admin PIN"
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
              </div>
            ) : null}
            {pinError ? (
              <p role="alert" className="text-xs text-danger">
                {pinError}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={unlockMutation.isPending}
              className="min-h-11 w-full bg-forest text-primary-foreground"
            >
              {unlockMutation.isPending
                ? "Verifying…"
                : pinConfigured
                  ? "Unlock Super Admin"
                  : "Save PIN & Unlock"}
            </Button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Super Admin Panel"
        description="Live stores, subscriptions, coupons, AI credit usage, and platform metrics."
      >
        <StatusBadge tone="good">
          <ShieldCheck className="mr-1 size-3.5" /> Admin Verified
        </StatusBadge>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            persistPinToken("");
            setPin("");
            setPinError("");
          }}
        >
          <LockKeyhole className="size-3.5" /> Lock Admin
        </Button>
      </PageHeader>

      {overviewQuery.isLoading ? (
        <section className={`${panel} p-6 text-sm text-muted-foreground`}>
          Loading live platform overview…
        </section>
      ) : overviewQuery.isError ? (
        <section className={`${panel} p-6 text-sm text-danger`} role="alert">
          {overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : "Could not load platform overview."}
        </section>
      ) : overview ? (
        <Tabs defaultValue="overview" className="min-w-0">
          <div className="no-scrollbar overflow-x-auto pb-1">
            <TabsList className="w-max">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="stores">Stores ({overview.stores.length})</TabsTrigger>
              <TabsTrigger value="coupons">Coupons ({overview.coupons.length})</TabsTrigger>
              <TabsTrigger value="plans">Plans</TabsTrigger>
              <TabsTrigger value="orders">Recent Orders</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Total Stores" value={num(overview.metrics.totalStores)} />
            <Stat label="Active Paid Plans" value={num(overview.metrics.activePaidSubscriptions)} />
            <Stat label="Platform GMV" value={inr(overview.metrics.platformRevenue)} />
            <Stat label="AI Requests (month)" value={num(overview.metrics.aiRequestsThisMonth)} />
          </TabsContent>

          <TabsContent value="stores" className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-56 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={storeQuery}
                  onChange={(e) => setStoreQuery(e.target.value)}
                  placeholder="Search store name, slug, or owner email"
                  className="min-h-11 pl-9"
                />
              </div>
              <Select
                value={storeFilter}
                onValueChange={(v) => setStoreFilter(v as typeof storeFilter)}
              >
                <SelectTrigger className="min-h-11 w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All stores</SelectItem>
                  <SelectItem value="Paid">Paid plans</SelectItem>
                  <SelectItem value="Free">Free plan</SelectItem>
                  <SelectItem value="Coupon Redeemed">Coupon redeemed</SelectItem>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Disabled">Suspended</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <section className={`${panel} overflow-x-auto`}>
              {filteredStores.length === 0 ? (
                <div className="p-6">
                  <EmptyState icon={Store} title="No matching stores" description="Try clearing filters." />
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Store</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredStores.map((s) => (
                      <tr key={s.ownerId}>
                        <td className="px-4 py-3">
                          <p className="font-medium">{s.storeName}</p>
                          <p className="text-xs text-muted-foreground">
                            {s.storeSlug || "no-slug"} · {s.ownerEmail || "no-email"}
                          </p>
                          {s.storeSlug ? (
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-mono text-forest">
                                {s.storeSlug}.{getStorefrontBaseDomain()}
                              </span>
                              <Link
                                to="/shop/$slug"
                                params={{ slug: s.storeSlug }}
                                className="inline-flex items-center gap-0.5 text-forest hover:underline"
                              >
                                <ExternalLink className="size-3" /> Open
                              </Link>
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge>{s.planId}</StatusBadge>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={s.isSuspended ? "bad" : "good"}>
                            {s.isSuspended ? "Suspended" : "Active"}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setExtendTarget({
                                  ownerId: s.ownerId,
                                  storeName: s.storeName,
                                  planId: s.planId,
                                });
                                setExtendPlan(
                                  (["free", "starter", "growth", "pro", "enterprise"].includes(s.planId)
                                    ? s.planId
                                    : "growth") as typeof extendPlan,
                                );
                              }}
                            >
                              Set Plan
                            </Button>
                            {s.isSuspended ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  suspendMutation.mutate({ ownerId: s.ownerId, suspend: false })
                                }
                              >
                                Reactivate
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="text-danger"
                                onClick={() =>
                                  setSuspendTarget({ ownerId: s.ownerId, storeName: s.storeName })
                                }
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

          <TabsContent value="coupons" className="space-y-4">
            {!overview.couponsSchemaReady ? (
              <section className={`${panel} border-red-200 bg-red-50/60 p-4 text-sm text-danger`} role="alert">
                {overview.couponsSchemaError ||
                  "Coupons database table is missing. Apply database/apply-missing.sql in Supabase SQL Editor."}
              </section>
            ) : null}
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingCouponId(null);
                  setNewCouponCode("");
                  setNewCouponType("free_plan");
                  setNewCouponValue("100");
                  setNewCouponPlan("growth");
                  setNewCouponInterval("any");
                  setNewCouponDays("30");
                  setNewCouponSingleUse(true);
                  setNewCouponMaxUses("1");
                  setNewCouponExpiresAt("");
                  setNewCouponNote("");
                  setCreateCouponOpen(true);
                }}
                className="min-h-11 bg-forest text-primary-foreground"
              >
                <Plus className="size-4" /> Create Coupon
              </Button>
            </div>
            <section className={`${panel} divide-y`}>
              {overview.coupons.length === 0 ? (
                <div className="p-6">
                  <EmptyState icon={Ticket} title="No coupons yet" description="Create a subscription coupon code above." />
                </div>
              ) : (
                overview.coupons.map((c) => {
                  const statusLabel = couponStatusLabel(c);
                  return (
                    <div key={c.id} className="flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-mono font-semibold">{c.code}</p>
                          <StatusBadge tone={statusLabel === "available" ? "good" : statusLabel === "expired" ? "warn" : "neutral"}>
                            {statusLabel}
                          </StatusBadge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {formatCouponOffer(c)} · {c.planId ? displayPlanName(c.planId) : "Any plan"}
                          {c.billingInterval ? ` (${c.billingInterval})` : ""} · {c.usedCount}/{c.maxUses} used
                          {c.expiresAt ? ` · Expires ${new Date(c.expiresAt).toLocaleDateString("en-IN")}` : ""}
                        </p>
                        {c.note ? <p className="text-[11px] text-muted-foreground">{c.note}</p> : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingCouponId(c.id);
                            setNewCouponCode(c.code);
                            setNewCouponType(c.discountType);
                            setNewCouponValue(String(c.discountValue));
                            setNewCouponPlan((c.planId as "growth" | "pro" | "enterprise" | null) ?? "any");
                            setNewCouponInterval(c.billingInterval ?? "any");
                            setNewCouponDays(String(c.durationDays));
                            setNewCouponSingleUse(c.isSingleUse);
                            setNewCouponMaxUses(String(c.maxUses));
                            setNewCouponExpiresAt(c.expiresAt ? c.expiresAt.slice(0, 10) : "");
                            setNewCouponNote(c.note ?? "");
                            setCreateCouponOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            toggleCouponMutation.mutate({ couponId: c.id, isActive: !c.isActive })
                          }
                        >
                          {c.isActive ? "Disable" : "Enable"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-danger"
                          onClick={() => deleteCouponMutation.mutate(c.id)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </TabsContent>

          <TabsContent value="plans" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {overview.plans.length === 0 ? (
              <section className={`${panel} col-span-full p-6`}>
                <EmptyState icon={Ticket} title="No plans found" description="Subscription plans from Supabase will appear here." />
              </section>
            ) : (
              overview.plans.map((p) => (
                <section key={p.id} className={`${panel} space-y-2 p-4 text-sm`}>
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {inr(p.priceMonthlyInr)}/mo · {inr(p.priceYearlyInr)}/yr
                  </p>
                  <p className="text-xs">
                    Products: {p.productLimit ?? "Unlimited"} · AI credits:{" "}
                    {p.aiLimit < 0 ? "Unlimited" : p.aiLimit}
                  </p>
                </section>
              ))
            )}
          </TabsContent>

          <TabsContent value="orders">
            <section className={`${panel} overflow-x-auto`}>
              {overview.recentOrders.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={ShoppingBag}
                    title="No orders yet"
                    description="Live orders from merchant storefronts will appear here."
                  />
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Store</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {overview.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-4 py-3 font-medium">#{o.orderNumber}</td>
                        <td className="px-4 py-3">{o.storeName}</td>
                        <td className="px-4 py-3 uppercase text-xs">{o.paymentMethod}</td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={o.paymentStatus === "paid" ? "good" : "neutral"}>
                            {o.paymentStatus}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right">{inr(o.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </TabsContent>
        </Tabs>
      ) : null}

      <Dialog open={extendTarget !== null} onOpenChange={(o) => !o && setExtendTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Activate / Set Plan</DialogTitle>
            <DialogDescription>Update plan for {extendTarget?.storeName ?? ""}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field id="adm-plan" label="Plan">
              <Select value={extendPlan} onValueChange={(v) => setExtendPlan(v as typeof extendPlan)}>
                <SelectTrigger id="adm-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">Free</SelectItem>
                  <SelectItem value="starter">Starter</SelectItem>
                  <SelectItem value="growth">Growth</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="adm-days" label="Duration (days)">
              <Input
                id="adm-days"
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
              disabled={setPlanMutation.isPending}
              onClick={() => {
                if (!extendTarget) return;
                setPlanMutation.mutate({
                  ownerId: extendTarget.ownerId,
                  planId: extendPlan,
                  durationDays: Math.max(1, Number(extendDays) || 30),
                });
              }}
              className="bg-forest text-primary-foreground"
            >
              {setPlanMutation.isPending ? "Saving…" : "Apply Plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDestructiveDialog
        open={suspendTarget !== null}
        onOpenChange={(o) => !o && setSuspendTarget(null)}
        title={`Suspend ${suspendTarget?.storeName ?? ""}?`}
        description="Temporarily pauses storefront checkout until reactivated."
        confirmLabel="Suspend store"
        showReason
        reasonLabel="Suspension reason"
        onConfirm={(reason) => {
          if (!suspendTarget) return;
          suspendMutation.mutate({
            ownerId: suspendTarget.ownerId,
            suspend: true,
            reason: reason ?? "",
          });
        }}
      />

      <Dialog
        open={createCouponOpen}
        onOpenChange={(open) => {
          setCreateCouponOpen(open);
          if (!open) setEditingCouponId(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingCouponId ? "Edit Subscription Coupon" : "Create Subscription Coupon"}</DialogTitle>
            <DialogDescription>
              {editingCouponId ? "Update promo code rules and limits." : "Issue a promo code for merchants."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field id="c-code" label={editingCouponId ? "Code" : "Code (blank = auto-generate)"}>
              <Input
                id="c-code"
                value={newCouponCode}
                onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                placeholder="Auto-generated if left blank"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="c-type" label="Discount type">
                <Select
                  value={newCouponType}
                  onValueChange={(v) => setNewCouponType(v as typeof newCouponType)}
                >
                  <SelectTrigger id="c-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="free_plan">Free activation</SelectItem>
                    <SelectItem value="percent">Percent discount</SelectItem>
                    <SelectItem value="fixed">Fixed INR discount</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {newCouponType !== "free_plan" ? (
                <Field id="c-val" label={newCouponType === "percent" ? "Percent (%)" : "Amount (₹)"}>
                  <Input
                    id="c-val"
                    type="number"
                    value={newCouponValue}
                    onChange={(e) => setNewCouponValue(e.target.value)}
                  />
                </Field>
              ) : (
                <Field id="c-days" label="Duration (days)">
                  <Input
                    id="c-days"
                    type="number"
                    min="1"
                    value={newCouponDays}
                    onChange={(e) => setNewCouponDays(e.target.value)}
                  />
                </Field>
              )}
            </div>
            {newCouponType !== "free_plan" ? (
              <Field id="c-days" label="Duration (days)">
                <Input
                  id="c-days"
                  type="number"
                  min="1"
                  value={newCouponDays}
                  onChange={(e) => setNewCouponDays(e.target.value)}
                />
              </Field>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field id="c-plan" label="Target plan">
                <Select
                  value={newCouponPlan}
                  onValueChange={(v) => setNewCouponPlan(v as typeof newCouponPlan)}
                >
                  <SelectTrigger id="c-plan">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any paid plan</SelectItem>
                    <SelectItem value="growth">Growth</SelectItem>
                    <SelectItem value="pro">Premium (Pro)</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="c-interval" label="Billing interval">
                <Select
                  value={newCouponInterval}
                  onValueChange={(v) => setNewCouponInterval(v as typeof newCouponInterval)}
                >
                  <SelectTrigger id="c-interval">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any interval</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field id="c-usage" label="Usage limit">
                <Select
                  value={newCouponSingleUse ? "single" : "multi"}
                  onValueChange={(v) => setNewCouponSingleUse(v === "single")}
                >
                  <SelectTrigger id="c-usage">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="single">Single-use (1 store)</SelectItem>
                    <SelectItem value="multi">Multi-use</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {!newCouponSingleUse ? (
                <Field id="c-max" label="Max uses">
                  <Input
                    id="c-max"
                    type="number"
                    min="1"
                    max="1000"
                    value={newCouponMaxUses}
                    onChange={(e) => setNewCouponMaxUses(e.target.value)}
                  />
                </Field>
              ) : (
                <Field id="c-exp" label="Expires on (optional)">
                  <Input
                    id="c-exp"
                    type="date"
                    value={newCouponExpiresAt}
                    onChange={(e) => setNewCouponExpiresAt(e.target.value)}
                  />
                </Field>
              )}
            </div>
            {!newCouponSingleUse ? (
              <Field id="c-exp" label="Expires on (optional)">
                <Input
                  id="c-exp"
                  type="date"
                  value={newCouponExpiresAt}
                  onChange={(e) => setNewCouponExpiresAt(e.target.value)}
                />
              </Field>
            ) : null}
            <Field id="c-note" label="Internal note (optional)">
              <Input
                id="c-note"
                value={newCouponNote}
                onChange={(e) => setNewCouponNote(e.target.value)}
                placeholder="Merchant promo / campaign note"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateCouponOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saveCouponMutation.isPending}
              onClick={() => saveCouponMutation.mutate()}
              className="bg-forest text-primary-foreground"
            >
              {saveCouponMutation.isPending ? "Saving…" : editingCouponId ? "Save Changes" : "Create Coupon"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
