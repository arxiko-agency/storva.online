import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Home,
  ShoppingBag,
  Package,
  Users,
  BarChart3,
  Store,
  CreditCard,
  Settings,
  LogOut,
  Loader2,
  ExternalLink,
  X,
  ShieldCheck,
  Sparkles,
  Ticket,
  CheckCircle2,
  MessageCircle,
  Bell,
} from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { getIsPlatformAdmin } from "@/lib/admin.functions";
import { validateSubscriptionCoupon, redeemSubscriptionCoupon } from "@/lib/billing.functions";
import { getStoreSettings } from "@/lib/store.functions";
import { supabase } from "@/integrations/supabase/client";
import { Brand } from "@/components/storva-brand";
import { NotificationBell } from "@/components/notification-bell";
import { StorvaAiAssistant } from "@/components/storva-ai-assistant";
import { isMobileVerified } from "@/lib/mobile-verification";
import { isPlaceholderSlug, resolveStorefrontUrls, storefrontHost } from "@/lib/domain-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import "./storva-dashboard.css";

const PRIMARY_NAV = [
  { to: "/dashboard", label: "Home", icon: Home },
  { to: "/orders", label: "Orders", icon: ShoppingBag },
  { to: "/products", label: "Products", icon: Package },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
] as const;

const CHANNEL_NAV = [{ to: "/design", label: "Online Store", icon: Store }] as const;

const ACCOUNT_NAV = [
  { to: "/billing", label: "Plan & Billing", icon: CreditCard },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

const TAB_NAV = [
  { to: "/dashboard", label: "Overview", icon: Home },
  { to: "/products", label: "Products", icon: Package },
  { to: "/orders", label: "Orders", icon: ShoppingBag },
  { to: "/design", label: "Edit Store", icon: Store },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
] as const;

/** First letter of the signed-in Google/email account (name first, then email), so the avatar follows the account. */
function accountInitialOf(
  user:
    | {
        email?: string | null;
        phone?: string | null;
        user_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined,
): string {
  const meta = user?.user_metadata ?? {};
  const candidates = [meta["full_name"], meta["name"], user?.email, user?.phone];
  for (const c of candidates) {
    if (typeof c === "string") {
      const ch = c.trim().match(/[\p{L}\p{N}]/u)?.[0];
      if (ch) return ch.toUpperCase();
    }
  }
  return "M";
}

export function StoreShell({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [accountLabel, setAccountLabel] = useState<string>("Merchant");
  const [accountInitial, setAccountInitial] = useState<string>("");
  const [storeName, setStoreName] = useState("My Store");
  const [storeSlug, setStoreSlug] = useState<string | null>(null);
  const [mobileState, setMobileState] = useState<"checking" | "ok">("checking");
  const [loadFailed, setLoadFailed] = useState(false);
  const [aiHelpOpen, setAiHelpOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftCode, setGiftCode] = useState("");
  const [giftPreview, setGiftPreview] = useState<{
    valid: true;
    code: string;
    offerLabel: string;
    planId: string | null;
    billingInterval: string | null;
    finalAmountPaise: number;
    isFreeActivation: boolean;
  } | null>(null);
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftError, setGiftError] = useState("");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [isStoreSuspended, setIsStoreSuspended] = useState(false);
  const checkAdminFn = useServerFn(getIsPlatformAdmin);
  const getStoreSettingsFn = useServerFn(getStoreSettings);
  const validateCouponFn = useServerFn(validateSubscriptionCoupon);
  const redeemCouponFn = useServerFn(redeemSubscriptionCoupon);
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    document.documentElement.classList.add("sv-merchant");
    return () => {
      document.documentElement.classList.remove("sv-merchant");
    };
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const user = data.session?.user;
        setSignedIn(!!user);
        setAccountLabel(user?.email || user?.phone || "Merchant");
        setAccountInitial(accountInitialOf(user));
        setReady(true);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      setSignedIn(!!user);
      setAccountLabel(user?.email || user?.phone || "Merchant");
      setAccountInitial(accountInitialOf(user));
      setReady(true);
      if (!session) client.clear();
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  useEffect(() => {
    // location.href changes while we are leaving; without this check the effect redirects again and again.
    if (ready && !signedIn && location.pathname !== "/login") {
      void navigate({ to: "/login", search: { redirect: location.href }, replace: true });
    }
  }, [ready, signedIn, navigate, location.href]);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        if (data.user && !isMobileVerified(data.user) && window.location.pathname !== "/verify-mobile") {
          void navigate({
            to: "/verify-mobile",
            search: { redirect: location.href },
            replace: true,
          });
          return;
        }
        setMobileState("ok");
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    supabase
      .from("profiles")
      .select("store_name, store_slug")
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        if (data.store_name) setStoreName(data.store_name);
        setStoreSlug(isPlaceholderSlug(data.store_slug) ? null : (data.store_slug ?? null));
      });
    void checkAdminFn()
      .then((res) => {
        if (!active) return;
        setIsPlatformAdmin(Boolean(res?.isAdmin));
        setIsStoreSuspended(Boolean(res?.isSuspended));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [signedIn, checkAdminFn]);

  const storeSettingsQuery = useQuery({
    queryKey: ["store-settings"],
    queryFn: () => getStoreSettingsFn(),
    enabled: signedIn && mobileState === "ok",
    staleTime: 60_000,
    retry: false,
  });
  const storeLogoUrl = storeSettingsQuery.data?.logoUrl ?? null;
  const resolvedStoreName = storeSettingsQuery.data?.store_name || storeName;

  const loading = !ready || !signedIn || mobileState !== "ok";

  // Never spin forever: after 15 seconds offer a retry instead.
  useEffect(() => {
    if (!loading) {
      setLoadFailed(false);
      return;
    }
    const timer = window.setTimeout(() => setLoadFailed(true), 15000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  async function signOut() {
    await client.cancelQueries();
    client.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/login", replace: true });
  }

  function openGiftModal() {
    setGiftError("");
    setGiftPreview(null);
    setGiftOpen(true);
  }

  async function handleValidateGiftCode() {
    const clean = giftCode.trim().toUpperCase();
    if (!clean) {
      setGiftError("Enter your gift or coupon code first.");
      return;
    }
    setGiftError("");
    setGiftBusy(true);
    try {
      const res = await validateCouponFn({
        data: { code: clean },
      });
      setGiftPreview({
        valid: true,
        code: res.code,
        offerLabel: res.offerLabel,
        planId: res.planId,
        billingInterval: res.billingInterval,
        finalAmountPaise: res.finalAmountPaise,
        isFreeActivation: res.isFreeActivation,
      });
    } catch (err) {
      setGiftPreview(null);
      setGiftError(err instanceof Error ? err.message : "Could not verify gift code.");
    } finally {
      setGiftBusy(false);
    }
  }

  async function handleRedeemGiftCode(e: React.FormEvent) {
    e.preventDefault();
    const clean = giftCode.trim().toUpperCase();
    if (!clean) {
      setGiftError("Enter your gift or coupon code.");
      return;
    }
    setGiftError("");
    setGiftBusy(true);
    try {
      const res = await redeemCouponFn({
        data: { code: clean },
      });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["billing"] }),
        client.invalidateQueries({ queryKey: ["ai-credits"] }),
        client.invalidateQueries({ queryKey: ["ai-design-sessions"] }),
        client.invalidateQueries({ queryKey: ["ai-history"] }),
        client.invalidateQueries({ queryKey: ["theme-editor"] }),
        client.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
      toast.success(
        res.activated_immediately
          ? `Gift code ${res.code} redeemed! Paid plan, AI tools & templates are now active.`
          : `Gift code ${res.code} applied! Complete plan payment on Billing to finish.`,
      );
      setGiftCode("");
      setGiftPreview(null);
      setGiftOpen(false);
      if (!res.activated_immediately) {
        void navigate({ to: "/billing" });
      }
    } catch (err) {
      setGiftError(err instanceof Error ? err.message : "Could not redeem gift code.");
    } finally {
      setGiftBusy(false);
    }
  }

  if (!ready || !signedIn || mobileState !== "ok") {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F6F6F7] px-6 text-center text-[#1A1A1A]"
        role="status"
        aria-live="polite"
      >
        {loadFailed ? (
          <>
            <p className="text-sm text-[#616161]">
              We could not load your store. Check your connection and try again.
            </p>
            <Button onClick={() => window.location.reload()}>Try again</Button>
            <Button asChild variant="link" className="text-[#1A1A1A]">
              <a href="/login">Go to sign in</a>
            </Button>
          </>
        ) : (
          <Loader2 className="size-6 animate-spin text-[#1A1A1A]" />
        )}
      </div>
    );
  }

  const isCurrent = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`);
  const rawStoreUrl = storeSlug
    ? resolveStorefrontUrls({
        slug: storeSlug,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      }).primaryUrl
    : null;
  const liveStoreUrl = rawStoreUrl
    ? `${rawStoreUrl}${rawStoreUrl.includes("?") ? "&" : "?"}preview=1`
    : null;

  const renderNavLinks = (onNavigate?: () => void) => (
    <div className="flex flex-1 flex-col gap-5">
      <div className="space-y-0.5">
        {PRIMARY_NAV.map((n) => (
          <Link
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            className={`sv-sidebar-link ${isCurrent(n.to) ? "on" : ""}`}
            aria-current={isCurrent(n.to) ? "page" : undefined}
          >
            <n.icon aria-hidden="true" />
            <span>{n.label}</span>
          </Link>
        ))}
      </div>

      <div className="space-y-0.5 border-t border-[#E3E3E3] pt-3">
        <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8A8A8A]">
          Sales channels
        </p>
        {CHANNEL_NAV.map((n) => (
          <Link
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            className={`sv-sidebar-link ${isCurrent(n.to) ? "on" : ""}`}
            aria-current={isCurrent(n.to) ? "page" : undefined}
          >
            <n.icon aria-hidden="true" />
            <span>{n.label}</span>
          </Link>
        ))}
      </div>

      <div className="space-y-0.5 border-t border-[#E3E3E3] pt-3">
        {ACCOUNT_NAV.map((n) => (
          <Link
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            className={`sv-sidebar-link ${isCurrent(n.to) ? "on" : ""}`}
            aria-current={isCurrent(n.to) ? "page" : undefined}
          >
            <n.icon aria-hidden="true" />
            <span>{n.label}</span>
          </Link>
        ))}
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            setAiHelpOpen(true);
          }}
          className="sv-sidebar-link w-full text-left"
        >
          <Sparkles aria-hidden="true" />
          <span>AI Help</span>
        </button>
        {isPlatformAdmin && (
          <Link
            to="/admin"
            onClick={onNavigate}
            className={`sv-sidebar-link ${isCurrent("/admin") ? "on" : ""}`}
            aria-current={isCurrent("/admin") ? "page" : undefined}
          >
            <ShieldCheck aria-hidden="true" />
            <span>Admin</span>
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="sv">
      <header className="sv-top print-hidden">
        <div className="sv-top-left">
          <DropdownMenu>
            <DropdownMenuTrigger className="sv-avatar-trigger" aria-label="Account menu">
              <span className="sv-avatar" aria-hidden="true">
                {storeLogoUrl ? (
                  <img src={storeLogoUrl} alt="" className="size-full object-cover" />
                ) : (
                  accountInitial || resolvedStoreName.charAt(0).toUpperCase()
                )}
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-64 rounded-[10px] border border-[#E3E3E3] bg-white p-1.5 text-[#1A1A1A] shadow-md"
            >
              <DropdownMenuLabel className="px-3 py-2">
                <p className="truncate text-sm font-semibold text-[#1A1A1A]">{resolvedStoreName}</p>
                <p className="truncate text-xs font-normal text-[#616161]">
                  {storeSlug ? storefrontHost(storeSlug) : accountLabel}
                </p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="my-1 bg-[#E3E3E3]" />
              <DropdownMenuItem
                asChild
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Link to="/customers">
                  <Users className="size-[18px] shrink-0 text-[#616161]" />
                  <span>Customers</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Link to="/whatsapp">
                  <MessageCircle className="size-[18px] shrink-0 text-[#616161]" />
                  <span>WhatsApp</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Link to="/notifications">
                  <Bell className="size-[18px] shrink-0 text-[#616161]" />
                  <span>Notifications</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Link to="/billing">
                  <CreditCard className="size-[18px] shrink-0 text-[#616161]" />
                  <span>Plan &amp; Billing</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Link to="/settings">
                  <Settings className="size-[18px] shrink-0 text-[#616161]" />
                  <span>Settings</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={openGiftModal}
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Ticket className="size-[18px] shrink-0 text-[#616161]" />
                <span>Redeem Gift Code</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setAiHelpOpen(true)}
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
              >
                <Sparkles className="size-[18px] shrink-0 text-[#616161]" />
                <span>AI Help</span>
              </DropdownMenuItem>
              {isPlatformAdmin && (
                <DropdownMenuItem
                  asChild
                  className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
                >
                  <Link to="/admin">
                    <ShieldCheck className="size-[18px] shrink-0 text-[#616161]" />
                    <span>Admin Panel</span>
                  </Link>
                </DropdownMenuItem>
              )}
              {liveStoreUrl && (
                <DropdownMenuItem
                  asChild
                  className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#1A1A1A]"
                >
                  <a href={liveStoreUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-[18px] shrink-0 text-[#616161]" />
                    <span>View store</span>
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator className="my-1 bg-[#E3E3E3]" />
              <DropdownMenuItem
                onSelect={() => void signOut()}
                className="min-h-[44px] cursor-pointer gap-2.5 rounded-[8px] px-3 text-sm text-[#D72C0D] focus:bg-[#FEF2F2] focus:text-[#D72C0D]"
              >
                <LogOut className="size-[18px] shrink-0" />
                <span>Sign out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Link
            to="/dashboard"
            aria-label="STORVA home"
            className="flex min-w-0 items-center gap-2.5"
          >
            <Brand showWordmark={true} />
            <span className="hidden h-4 w-px bg-[#E3E3E3] sm:inline-block" aria-hidden="true" />
            <span className="hidden max-w-[180px] truncate text-sm font-medium text-[#616161] sm:inline">
              {resolvedStoreName}
            </span>
          </Link>
        </div>

        <div className="sv-top-actions">
          <Link
            to="/billing"
            className="hidden items-center gap-1 rounded-[10px] border border-[#E3E3E3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1A1A1A] transition-colors hover:bg-[#F6F6F7] lg:inline-flex"
          >
            Upgrade
          </Link>

          <NotificationBell />
        </div>
      </header>

      <div className="sv-shell-body">
        <aside className="sv-sidebar print-hidden" aria-label="Sidebar navigation">
          <nav className="flex flex-1 flex-col" aria-label="Main navigation">
            {renderNavLinks()}
          </nav>

          <div className="mt-4 space-y-1 border-t border-[#E3E3E3] pt-3">
            {liveStoreUrl && (
              <a href={liveStoreUrl} target="_blank" rel="noreferrer" className="sv-sidebar-link">
                <ExternalLink aria-hidden="true" />
                <span>View store</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="sv-sidebar-link w-full text-left hover:text-[#991B1B]"
            >
              <LogOut aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        <div className="sv-main-col">
          <main className="sv-content">
            {isStoreSuspended && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]"
              >
                <strong className="font-semibold">Store paused by STORVA Administration:</strong>{" "}
                Public storefront access and checkout are temporarily suspended. Check your
                Notifications or contact support.
              </div>
            )}
            <div key={location.pathname}>{children}</div>
            <footer className="sv-footer print-hidden">
              <span>© 2026 STORVA</span>
              <span>Merchant Admin</span>
            </footer>
          </main>
        </div>
      </div>

      {giftOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gift-code-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-[10px] border border-[#E3E3E3] bg-white p-6 text-[#1A1A1A] shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-[10px] border border-[#E3E3E3] bg-[#F6F6F7] text-[#1A1A1A]">
                  <Ticket className="size-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="gift-code-modal-title" className="text-base font-semibold text-[#1A1A1A]">
                    Redeem Gift / Coupon Code
                  </h2>
                  <p className="text-xs text-[#616161]">
                    Single-use promotional &amp; paid plan unlock codes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGiftOpen(false)}
                aria-label="Close gift code modal"
                className="rounded-[10px] p-1.5 text-[#616161] transition-colors hover:bg-[#F6F6F7] hover:text-[#1A1A1A]"
              >
                <X className="size-[18px]" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRedeemGiftCode(e)} className="mt-5 space-y-4">
              <label className="block space-y-1.5 text-xs font-medium text-[#1A1A1A]">
                <span>Gift or Coupon Code</span>
                <Input
                  value={giftCode}
                  onChange={(e) => {
                    setGiftCode(e.target.value.toUpperCase());
                    setGiftPreview(null);
                  }}
                  placeholder="e.g. STORVA-PRO-2026"
                  className="rounded-[10px] border-[#E3E3E3] bg-white font-mono uppercase tracking-wider text-[#1A1A1A]"
                  autoFocus
                />
              </label>

              {giftPreview && (
                <div className="flex items-start gap-2 rounded-[10px] border border-[#E3E3E3] bg-[#F6F6F7] p-3 text-xs text-[#1A1A1A]">
                  <CheckCircle2 className="mt-0.5 size-[18px] shrink-0 text-[#1A1A1A]" />
                  <div>
                    <p className="font-semibold">
                      {giftPreview.code} verified · {giftPreview.offerLabel}
                    </p>
                    <p className="mt-0.5 text-[#616161]">
                      {giftPreview.isFreeActivation
                        ? `Activates ${(giftPreview.planId ?? "growth").toUpperCase()} (${giftPreview.billingInterval ?? "monthly"}) immediately at ₹0.`
                        : `Discounted total: ₹${(giftPreview.finalAmountPaise / 100).toLocaleString("en-IN")} on checkout.`}
                    </p>
                  </div>
                </div>
              )}

              {giftError && (
                <p
                  role="alert"
                  className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]"
                >
                  {giftError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={giftBusy}
                  onClick={() => void handleValidateGiftCode()}
                  className="rounded-[10px] border-[#E3E3E3] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
                >
                  Check Code
                </Button>
                <Button
                  type="submit"
                  disabled={giftBusy || !giftCode.trim()}
                  className="rounded-[10px] bg-[#1A1A1A] px-4 text-xs text-white hover:bg-[#303030]"
                >
                  {giftBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Ticket className="size-4" />
                  )}
                  Apply &amp; Redeem
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <nav className="sv-tabs print-hidden" aria-label="Bottom navigation">
        {TAB_NAV.map((n) => (
          <Link
            key={n.to}
            to={n.to}
            className={`sv-tab ${isCurrent(n.to) ? "on" : ""}`}
            aria-current={isCurrent(n.to) ? "page" : undefined}
          >
            <n.icon aria-hidden="true" />
            <span>{n.label}</span>
          </Link>
        ))}
      </nav>

      <StorvaAiAssistant open={aiHelpOpen} onOpenChange={setAiHelpOpen} />
    </div>
  );
}
