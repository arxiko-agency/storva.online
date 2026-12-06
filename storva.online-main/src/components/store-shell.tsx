import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  ChartNoAxesCombined,
  Palette,
  MessageCircle,
  CreditCard,
  Bell,
  Settings,
  LogOut,
  Loader2,
  ExternalLink,
  ChevronDown,
  Menu,
  X,
  ShieldCheck,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { getIsPlatformAdmin } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { Brand } from "@/components/storva-brand";
import { NotificationBell } from "@/components/notification-bell";
import { StorvaAiAssistant } from "@/components/storva-ai-assistant";
import { isMobileVerified } from "@/lib/mobile-verification";
import { isPlaceholderSlug, resolveStorefrontUrls, storefrontHost } from "@/lib/domain-rules";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import "./storva-dashboard.css";

const NAV = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/products", label: "Products", icon: Package },
  { to: "/orders", label: "Orders", icon: ShoppingBag },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/design", label: "Edit Store", icon: Palette },
  { to: "/analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { to: "/whatsapp", label: "WhatsApp", icon: MessageCircle },
  { to: "/billing", label: "Subscription & Plans", icon: CreditCard },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

const TOP_NAV = [NAV[0], NAV[1], NAV[2], NAV[4], NAV[5], NAV[3]];
const TAB_NAV = [NAV[0], NAV[1], NAV[2], NAV[4], NAV[5]];

const SIDEBAR_GROUPS = [
  {
    heading: "Store Operations",
    items: NAV.slice(0, 4),
  },
  {
    heading: "Storefront & Growth",
    items: NAV.slice(4, 7),
  },
  {
    heading: "Account & Plans",
    items: NAV.slice(7, 10),
  },
] as const;

/** First letter of the signed-in Google/email account (name first, then email), so the avatar follows the account. */
function accountInitialOf(user: { email?: string | null; phone?: string | null; user_metadata?: Record<string, unknown> | null } | null | undefined): string {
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [isStoreSuspended, setIsStoreSuspended] = useState(false);
  const checkAdminFn = useServerFn(getIsPlatformAdmin);
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    document.documentElement.classList.add("sv-dark");
    return () => {
      document.documentElement.classList.remove("sv-dark");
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
    if (ready && !signedIn) {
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
        if (data.user && !isMobileVerified(data.user)) {
          void navigate({ to: "/verify-mobile", search: { redirect: location.href }, replace: true });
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

  if (!ready || !signedIn || mobileState !== "ok") {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#051F20] px-6 text-center text-[#DAF1DE]"
        role="status"
        aria-live="polite"
      >
        {loadFailed ? (
          <>
            <p className="text-sm text-[#DAF1DE]">We could not load your store. Check your connection and try again.</p>
            <Button onClick={() => window.location.reload()}>Try again</Button>
            <Button asChild variant="link" className="text-[#8EB69B]">
              <a href="/login">Go to sign in</a>
            </Button>
          </>
        ) : (
          <Loader2 className="size-7 animate-spin text-[#8EB69B]" />
        )}
      </div>
    );
  }

  const isCurrent = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`);
  const activeRoute = NAV.find((n) => isCurrent(n.to));
  const liveStoreUrl = storeSlug
    ? resolveStorefrontUrls({
        slug: storeSlug,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      }).primaryUrl
    : null;

  return (
    <div className="sv">
      <header className="sv-top print-hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileMenuOpen}
          className="inline-flex size-9 items-center justify-center rounded-xl border border-[#8EB69B]/25 bg-[#163832]/65 text-[#DAF1DE] transition-all hover:border-[#8EB69B]/55 hover:bg-[#235347]/80 hover:text-white active:scale-95 lg:hidden"
        >
          {mobileMenuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
        </button>

        <Link to="/dashboard" aria-label="STORVA dashboard" className="sv-logo">
          <Brand tone="inverse" />
        </Link>

        {activeRoute && (
          <div className="hidden items-center gap-2 rounded-full border border-[#8EB69B]/18 bg-[#0B2B26]/70 px-3 py-1 text-xs lg:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[#8EB69B]" aria-hidden="true" />
            <span className="text-[#8EB69B]">Workspace</span>
            <span className="text-[#8EB69B]/45">/</span>
            <span className="font-semibold text-white">{activeRoute.label}</span>
          </div>
        )}

        <nav className="sv-nav" aria-label="Store navigation">
          {TOP_NAV.map((n) => (
            <Link key={n.to} to={n.to} className={isCurrent(n.to) ? "on" : ""} aria-current={isCurrent(n.to) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="sv-top-actions">
          {liveStoreUrl && (
            <a
              href={liveStoreUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-full border border-[#8EB69B]/30 bg-gradient-to-r from-[#163832]/85 to-[#235347]/75 px-3.5 py-1.5 text-xs font-medium text-[#DAF1DE] shadow-sm transition-all hover:border-[#DAF1DE]/45 hover:from-[#235347] hover:to-[#163832] hover:text-white active:scale-95 sm:inline-flex"
            >
              <span>Live store</span>
              <ExternalLink className="size-3" />
            </a>
          )}

          <NotificationBell />

          <DropdownMenu>
            <DropdownMenuTrigger className="sv-profile" aria-label="Account menu">
              <span className="sv-avatar" aria-hidden="true">
                {accountInitial || storeName.charAt(0).toUpperCase()}
              </span>
              <span className="sv-who">
                <strong>{storeName}</strong>
                <small>{storeSlug ? storefrontHost(storeSlug) : accountLabel}</small>
              </span>
              <ChevronDown className="size-3.5 text-[#8EB69B]" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="truncate font-normal text-[#8EB69B]">{accountLabel}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {NAV.map((n) => (
                <DropdownMenuItem asChild key={n.to}>
                  <Link
                    to={n.to}
                    aria-current={isCurrent(n.to) ? "page" : undefined}
                    className={isCurrent(n.to) ? "bg-[#235347]/65 font-semibold text-white" : ""}
                  >
                    <n.icon />
                    {n.label}
                  </Link>
                </DropdownMenuItem>
              ))}
              {isPlatformAdmin && (
                <DropdownMenuItem asChild>
                  <Link
                    to="/admin"
                    aria-current={isCurrent("/admin") ? "page" : undefined}
                    className={isCurrent("/admin") ? "bg-[#235347]/65 font-semibold text-white" : ""}
                  >
                    <ShieldCheck />
                    Admin Panel
                  </Link>
                </DropdownMenuItem>
              )}
              {liveStoreUrl && (
                <DropdownMenuItem asChild>
                  <a href={liveStoreUrl} target="_blank" rel="noreferrer">
                    <ExternalLink />
                    View live store
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void signOut()} className="text-red-300 focus:text-red-200">
                <LogOut />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden print-hidden">
          <div
            className="absolute inset-0 bg-[#051F20]/80 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-[#8EB69B]/20 bg-gradient-to-b from-[#0B2B26] to-[#051F20] p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#8EB69B]/15 pb-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{storeName}</p>
                <p className="truncate text-xs text-[#8EB69B]">{storeSlug ? storefrontHost(storeSlug) : accountLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close drawer"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-[#8EB69B]/20 bg-[#163832]/70 text-[#DAF1DE] hover:bg-[#235347]"
              >
                <X className="size-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-5 overflow-y-auto" aria-label="Mobile drawer navigation">
              {SIDEBAR_GROUPS.map((group) => (
                <div key={group.heading} className="sv-sidebar-group">
                  <p className="sv-sidebar-heading">{group.heading}</p>
                  <div className="space-y-1">
                    {group.items.map((n) => (
                      <Link
                        key={n.to}
                        to={n.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`sv-sidebar-link ${isCurrent(n.to) ? "on" : ""}`}
                        aria-current={isCurrent(n.to) ? "page" : undefined}
                      >
                        <n.icon />
                        <span>{n.label}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            {liveStoreUrl && (
              <a
                href={liveStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#8EB69B]/30 bg-gradient-to-r from-[#235347] to-[#163832] px-3 py-2.5 text-xs font-semibold text-white"
              >
                <span>Open live store</span>
                <ExternalLink className="size-3.5" />
              </a>
            )}
          </aside>
        </div>
      )}

      <div className="sv-shell-body">
        <aside className="sv-sidebar print-hidden" aria-label="Workspace sidebar">
          <div className="mb-5 rounded-2xl border border-[#8EB69B]/20 bg-gradient-to-br from-[#163832]/75 to-[#0B2B26]/85 p-3.5 shadow-inner">
            <div className="flex items-center gap-2.5">
              <span className="sv-avatar" aria-hidden="true">
                {accountInitial || storeName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{storeName}</p>
                <p className="truncate text-[11px] text-[#8EB69B]">
                  {storeSlug ? storefrontHost(storeSlug) : "Active merchant"}
                </p>
              </div>
            </div>
            {liveStoreUrl && (
              <a
                href={liveStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex items-center justify-between rounded-xl border border-[#8EB69B]/20 bg-[#051F20]/45 px-2.5 py-1.5 text-[11px] font-medium text-[#DAF1DE] transition-colors hover:border-[#8EB69B]/45 hover:bg-[#235347]/45 hover:text-white"
              >
                <span>Visit storefront</span>
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>

          <nav className="flex-1" aria-label="Sidebar navigation">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.heading} className="sv-sidebar-group">
                <p className="sv-sidebar-heading">{group.heading}</p>
                <div className="space-y-1">
                  {group.items.map((n) => (
                    <Link
                      key={n.to}
                      to={n.to}
                      className={`sv-sidebar-link ${isCurrent(n.to) ? "on" : ""}`}
                      aria-current={isCurrent(n.to) ? "page" : undefined}
                    >
                      <n.icon />
                      <span>{n.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {isPlatformAdmin && (
              <div className="sv-sidebar-group">
                <p className="sv-sidebar-heading">Platform Admin</p>
                <Link
                  to="/admin"
                  className={`sv-sidebar-link ${isCurrent("/admin") ? "on" : ""}`}
                  aria-current={isCurrent("/admin") ? "page" : undefined}
                >
                  <ShieldCheck />
                  <span>Admin Panel</span>
                </Link>
              </div>
            )}
          </nav>

          <div className="mt-5 border-t border-[#8EB69B]/15 pt-3">
            <button
              type="button"
              onClick={() => void signOut()}
              className="sv-sidebar-link w-full text-left text-[#DAF1DE]/80 hover:border-red-400/25 hover:bg-red-950/35 hover:text-red-200"
            >
              <LogOut />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        <div className="sv-main-col">
          <main className="dashboard-content sv-content">
            {isStoreSuspended && (
              <div role="alert" className="mb-4 rounded-xl border border-red-400/35 bg-red-950/40 px-4 py-3 text-xs text-red-100">
                <strong className="font-semibold">Store paused by STORVA Administration:</strong> Public storefront access and checkout are temporarily suspended. Check your Notifications or contact support.
              </div>
            )}
            <div key={location.pathname} className="workspace-slot sv-page-enter">
              {children}
            </div>
            <footer className="dashboard-footer print-hidden">
              <span>© 2026 STORVA</span>
              <span>Small steps. Real possibilities.</span>
            </footer>
          </main>
        </div>
      </div>

      <nav className="sv-tabs print-hidden" aria-label="Bottom dock navigation">
        {TAB_NAV.map((n) => (
          <Link key={n.to} to={n.to} className={isCurrent(n.to) ? "on" : ""} aria-current={isCurrent(n.to) ? "page" : undefined}>
            <n.icon />
            <span>{n.label}</span>
          </Link>
        ))}
      </nav>
      <StorvaAiAssistant />
    </div>
  );
}
