import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  ExternalLink,
  Gift,
  LayoutGrid,
  Menu,
  MessageCircle,
  Package,
  Palette,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
  Users,
  Wallet,
  Wand2,
  CreditCard,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AssistantFab, AssistantSheet, DemoActions, GiftDialog } from "@/components/demo-tools";
import { UpgradeRequiredDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAccount } from "@/components/account";
import { getAiCreditsSummary } from "@/lib/ai.functions";
import { resolveStorefrontUrls, storefrontHost } from "@/lib/domain-rules";
import { listNotifications, markNotificationsRead } from "@/lib/notifications.functions";
import { getProductPlanUsage, getStoreSettings } from "@/lib/store.functions";
import { toast } from "sonner";

type NavPath =
  | "/dashboard"
  | "/products"
  | "/orders"
  | "/customers"
  | "/design"
  | "/ai-studio"
  | "/analytics"
  | "/whatsapp"
  | "/payments"
  | "/billing"
  | "/notifications"
  | "/settings"
  | "/admin";
type NavItem = { to: NavPath; icon: LucideIcon; label: string };
const profileNavItem: NavItem = { to: "/settings", icon: User, label: "Profile" };

const groups: { title: string; items: NavItem[] }[] = [
  {
    title: "Store Operations",
    items: [
      { to: "/dashboard", icon: LayoutGrid, label: "Overview" },
      { to: "/products", icon: Package, label: "Products" },
      { to: "/orders", icon: ShoppingBag, label: "Orders" },
      { to: "/customers", icon: Users, label: "Customers" },
    ],
  },
  {
    title: "Storefront & Growth",
    items: [
      { to: "/design", icon: Palette, label: "Edit Store" },
      { to: "/ai-studio", icon: Wand2, label: "STORVA AI" },
      { to: "/analytics", icon: BarChart3, label: "Analytics" },
      { to: "/whatsapp", icon: MessageCircle, label: "WhatsApp" },
    ],
  },
  {
    title: "Account & Plans",
    items: [
      { to: "/payments", icon: Wallet, label: "Payments" },
      { to: "/billing", icon: CreditCard, label: "Subscription & Plans" },
      { to: "/notifications", icon: Bell, label: "Notifications" },
    ],
  },
];
const admin: NavItem = { to: "/admin", icon: ShieldCheck, label: "Super Admin Panel" };
const routeLabels: Record<string, string> = {
  "/products/new": "Add product",
  "/onboarding": "Store setup",
  "/account": "Your profile",
  "/payments": "Payments",
  "/shipping": "Shipping",
  "/discounts": "Discounts",
  "/marketing": "Marketing",
  "/store": "Storefront",
  "/ai-studio": "STORVA AI",
};
type ShellNotification = {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};
function formatRelativeNotificationTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <div className="flex size-8 items-center justify-center rounded-lg bg-forest text-sm font-bold text-primary-foreground">
        S
      </div>
      <span className="text-[15px] font-semibold tracking-tight">STORVA</span>
    </div>
  );
}
function NavList({
  pathname,
  showAdmin,
  unreadNotifications,
  gift,
  close = () => {},
}: {
  pathname: string;
  showAdmin: boolean;
  unreadNotifications: number;
  gift: () => void;
  close?: () => void;
}) {
  const visibleGroups = showAdmin
    ? [...groups, { title: "Platform Admin", items: [admin] }]
    : groups;
  return (
    <nav aria-label="Main" className="space-y-5">
      <div>
        <Link
          to={profileNavItem.to}
          onClick={close}
          aria-current={pathname === profileNavItem.to ? "page" : undefined}
          className={cn(
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
            pathname === profileNavItem.to
              ? "bg-secondary font-medium text-foreground"
              : "text-muted-foreground hover:bg-secondary",
          )}
        >
          <profileNavItem.icon className={cn("size-4 shrink-0", pathname === profileNavItem.to && "text-forest")} />
          <span className="min-w-0 flex-1 truncate">{profileNavItem.label}</span>
        </Link>
      </div>
      {visibleGroups.map((g) => (
        <div key={g.title}>
          <p className="px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {g.title}
          </p>
          <div className="mt-1.5 space-y-0.5">
            {g.items.map((n) => (
              <div key={n.to}>
                <Link
                  to={n.to}
                  onClick={close}
                  aria-current={pathname === n.to ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    pathname === n.to
                      ? "bg-secondary font-medium text-foreground"
                      : "text-muted-foreground hover:bg-secondary",
                  )}
                >
                  <n.icon className={cn("size-4 shrink-0", pathname === n.to && "text-forest")} />
                  <span className="min-w-0 flex-1 truncate">{n.label}</span>
                  {n.to === "/notifications" && unreadNotifications > 0 && (
                    <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[11px] text-forest">
                      {unreadNotifications}
                    </span>
                  )}
                </Link>
              </div>
            ))}
            {g.title === "Account & Plans" && (
              <button
                type="button"
                onClick={() => {
                  close();
                  gift();
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"
              >
                <Gift className="size-4 shrink-0" />
                Gift Code
              </button>
            )}
          </div>
        </div>
      ))}
    </nav>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAccount();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const logout = () => {
    void signOut(isAdminRoute ? "/admin/login" : "/login").catch((error) =>
      toast.error(error instanceof Error ? error.message : "Unable to sign out"),
    );
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [stickyBarOpen, setStickyBarOpen] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const isTextField = (el: Element | null) => {
      if (!el) return false;
      if (el instanceof HTMLElement && el.isContentEditable) return true;
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
      if (el instanceof HTMLInputElement) {
        return !["checkbox", "radio", "range", "button", "submit", "file"].includes(el.type);
      }
      return false;
    };
    const onFocusIn = (e: FocusEvent) => setKeyboardOpen(isTextField(e.target as Element | null));
    const onFocusOut = () => {
      requestAnimationFrame(() => setKeyboardOpen(isTextField(document.activeElement)));
    };
    const checkOverlays = () => {
      setOverlayOpen(
        Boolean(
          document.querySelector(
            '[role="dialog"][data-state="open"], [data-vaul-drawer][data-state="open"]',
          ),
        ),
      );
      setStickyBarOpen(Boolean(document.querySelector('[data-sticky-action-bar="true"]')));
    };
    let rafId = 0;
    const scheduleCheck = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        checkOverlays();
      });
    };
    checkOverlays();
    const mo = new MutationObserver(scheduleCheck);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "data-sticky-action-bar"],
    });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      mo.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const dockHidden =
    isAdminRoute || keyboardOpen || overlayOpen || menuOpen || giftOpen || aiOpen || upgradeFeature !== null;
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const { data: shellMeta } = useQuery({
    queryKey: ["app-shell-meta", user?.id ?? "anon"],
    enabled: Boolean(user && hasSupabaseEnv),
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      const [storeRes, usageRes, notifRes, aiRes] = await Promise.allSettled([
        getStoreSettings(),
        getProductPlanUsage(),
        listNotifications(),
        getAiCreditsSummary(),
      ]);
      return {
        realStore:
          storeRes.status === "fulfilled" && storeRes.value?.store_slug
            ? {
                name: storeRes.value.store_name || "My Store",
                slug: storeRes.value.store_slug,
              }
            : null,
        planUsage: usageRes.status === "fulfilled" && usageRes.value ? usageRes.value : null,
        alerts:
          notifRes.status === "fulfilled" && Array.isArray(notifRes.value)
            ? (notifRes.value.slice(0, 5) as ShellNotification[])
            : [],
        showAdmin: aiRes.status === "fulfilled" && aiRes.value ? Boolean(aiRes.value.canManageAiConfig) : false,
      };
    },
  });
  const realStore = shellMeta?.realStore ?? null;
  const planUsage = shellMeta?.planUsage ?? null;
  const alerts = shellMeta?.alerts ?? [];
  const showAdmin = shellMeta?.showAdmin ?? false;
  const demoActionsValue = useMemo(
    () => ({
      openGift: () => setGiftOpen(true),
      openAI: () => setAiOpen(true),
      openUpgrade: (feature = "This feature") => setUpgradeFeature(feature),
    }),
    [],
  );
  const unreadAlerts = alerts.filter((a) => !a.read_at);
  const items = [...groups.flatMap((g) => g.items), ...(showAdmin ? [admin] : [])];
  const extraPages = [
    { to: "/products/new" as const, label: "Add product" },
    { to: "/shipping" as const, label: "Shipping" },
    { to: "/discounts" as const, label: "Discounts" },
    { to: "/marketing" as const, label: "Marketing" },
    { to: "/onboarding" as const, label: "Store setup" },
  ];
  const matches = [...items, ...extraPages].filter((n) =>
    n.label.toLowerCase().includes(query.toLowerCase()),
  );
  const currentLabel =
    items.find((n) => n.to === pathname)?.label ?? routeLabels[pathname] ?? "Overview";
  const openGift = demoActionsValue.openGift;
  const storeName = realStore?.name ?? "My Store";
  const storeSlug = realStore?.slug ?? null;
  const host = storeSlug ? storefrontHost(storeSlug) : "Setup pending";
  const shareUrl = storeSlug
    ? resolveStorefrontUrls({
        slug: storeSlug,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      }).primaryUrl
    : "";
  const copy = async () => {
    if (!shareUrl) {
      toast.info("Finish store setup to get your live link.");
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Store link copied");
    } catch {
      toast.info(`Store link: ${shareUrl}`);
    }
  };
  const markAllAlertsRead = async () => {
    const ids = unreadAlerts.map((a) => a.id);
    if (!ids.length) return;
    const now = new Date().toISOString();
    queryClient.setQueryData(
      ["app-shell-meta", user?.id ?? "anon"],
      (old: typeof shellMeta) =>
        old
          ? { ...old, alerts: old.alerts.map((a) => (a.read_at ? a : { ...a, read_at: now })) }
          : old,
    );
    if (user && hasSupabaseEnv) {
      await markNotificationsRead({ data: { ids } }).catch(() => undefined);
    }
  };
  const markOneAlertRead = async (id: string) => {
    const now = new Date().toISOString();
    queryClient.setQueryData(
      ["app-shell-meta", user?.id ?? "anon"],
      (old: typeof shellMeta) =>
        old
          ? {
              ...old,
              alerts: old.alerts.map((a) => (a.id === id ? { ...a, read_at: a.read_at ?? now } : a)),
            }
          : old,
    );
    if (user && hasSupabaseEnv) {
      await markNotificationsRead({ data: { ids: [id] } }).catch(() => undefined);
    }
  };
  const storeMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left">
          <span className="min-w-0">
            <span className="block text-[10px] text-muted-foreground">Store</span>
            <span className="block truncate text-sm font-medium">{storeName}</span>
            <span className="block truncate text-[10px] text-muted-foreground">{host}</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>{storeName}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {storeSlug ? (
          <>
            <DropdownMenuItem asChild>
              <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                Visit storefront
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={copy}>Copy store link</DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem asChild>
            <Link to="/onboarding">Complete store setup</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/settings">Store settings</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const usedProducts = planUsage?.used ?? 0;
  const limitProducts = planUsage?.limit ?? null;
  const usagePercent =
    limitProducts && limitProducts > 0
      ? Math.min(100, Math.round((usedProducts / limitProducts) * 100))
      : 0;
  return (
    <DemoActions.Provider value={demoActionsValue}>
      <div className="flex min-h-screen overflow-x-clip bg-background text-foreground">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r bg-surface px-4 py-6 lg:flex">
          <Brand />
          <div className="mt-6">{storeMenu}</div>
          <div className="mt-6">
            <NavList
              pathname={pathname}
              showAdmin={showAdmin}
              unreadNotifications={unreadAlerts.length}
              gift={openGift}
            />
          </div>
          <div className="mt-auto pt-6">
            <div className="rounded-xl bg-forest-soft p-4">
              <p className="text-sm font-medium text-forest">
                {planUsage ? `${planUsage.planName} plan` : "Store plan"}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {planUsage
                  ? limitProducts === null
                    ? `${usedProducts} products · Unlimited`
                    : `${usedProducts} / ${limitProducts} products`
                  : user
                    ? "Loading usage…"
                    : "Sign in to view usage"}
              </p>
              <div
                role="progressbar"
                aria-label="Product allowance"
                aria-valuenow={usedProducts}
                aria-valuemin={0}
                aria-valuemax={limitProducts ?? Math.max(usedProducts, 1)}
                className="mt-2 h-1.5 rounded-full bg-forest/15"
              >
                <div
                  className="h-full rounded-full bg-forest transition-all"
                  style={{ width: `${usagePercent}%` }}
                />
              </div>
              <Link to="/billing" className="mt-3 inline-block text-xs font-medium text-forest">
                Upgrade →
              </Link>
            </div>
            {user ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-3 w-full justify-start text-danger"
                onClick={logout}
              >
                Sign out
              </Button>
            ) : (
              <Button asChild variant="ghost" size="sm" className="mt-3 w-full justify-start">
                <Link to="/auth">Sign in</Link>
              </Button>
            )}
          </div>
        </aside>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-80 overflow-y-auto p-4">
            <SheetHeader className="pr-8">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetDescription className="sr-only">
                Your store and dashboard pages
              </SheetDescription>
              <Brand />
            </SheetHeader>
            <div className="mt-5">{storeMenu}</div>
            <div className="mt-5">
              <NavList
                pathname={pathname}
                showAdmin={showAdmin}
                unreadNotifications={unreadAlerts.length}
                gift={openGift}
                close={() => setMenuOpen(false)}
              />
            </div>
            {storeSlug ? (
              <Button asChild variant="outline" className="mt-6 w-full" onClick={() => setMenuOpen(false)}>
                <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                  Visit storefront
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="mt-6 w-full" onClick={() => setMenuOpen(false)}>
                <Link to="/onboarding">Complete store setup</Link>
              </Button>
            )}
            <Button
              variant="ghost"
              className="mt-2 w-full text-danger"
              onClick={logout}
              disabled={!user}
            >
              Sign out
            </Button>
          </SheetContent>
        </Sheet>
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-surface/95 px-[max(1rem,env(safe-area-inset-left))] py-3.5 pr-[max(1rem,env(safe-area-inset-right))] lg:bg-surface/85 lg:backdrop-blur-md short:py-1.5 sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] lg:px-10">
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 lg:hidden"
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
            >
              <Menu className="size-4" />
            </Button>
            <p className="hidden shrink-0 text-xs text-muted-foreground lg:block">
              Workspace /{" "}
              <span className="text-foreground">
                {currentLabel}
              </span>
            </p>
            <div className="relative min-w-0 max-w-md flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                aria-label="Search the dashboard"
                placeholder="Quick jump…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                className="h-9 w-full rounded-lg border bg-background pl-9 pr-2 text-sm"
              />
              {query.trim() && (
                <div className="absolute inset-x-0 top-full z-30 mt-2 min-w-56 rounded-lg border bg-popover p-1 shadow-md">
                  {matches.map((n) => (
                    <Link
                      key={n.label}
                      to={n.to}
                      onClick={() => setQuery("")}
                      className="block rounded px-3 py-2 text-sm hover:bg-secondary"
                    >
                      {n.label}
                    </Link>
                  ))}
                  {!matches.length && (
                    <p className="p-3 text-sm text-muted-foreground">No matches found.</p>
                  )}
                </div>
              )}
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Button
                asChild
                variant="outline"
                className="hidden rounded-full text-xs sm:inline-flex"
              >
                <Link to="/billing">
                  <Sparkles className="size-4 text-forest" />
                  Plans & Upgrade
                </Link>
              </Button>
              {storeSlug ? (
                <Button asChild variant="outline" className="hidden text-xs lg:inline-flex">
                  <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                    Live store
                    <ExternalLink className="size-3.5" />
                  </Link>
                </Button>
              ) : null}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative"
                    aria-label="Notifications"
                  >
                    <Bell className="size-4" />
                    {unreadAlerts.length > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-forest px-1 text-[10px] font-semibold text-primary-foreground">
                        {unreadAlerts.length}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-0">
                  <div className="flex items-center justify-between border-b px-4 py-3">
                    <p className="text-sm font-medium">Notifications</p>
                    {unreadAlerts.length > 0 ? (
                      <button className="text-xs text-forest" onClick={() => void markAllAlertsRead()}>
                        Mark all read
                      </button>
                    ) : null}
                  </div>
                  {alerts.length ? (
                    <ul className="divide-y">
                      {alerts.map((a) => {
                        const isUnread = !a.read_at;
                        return (
                          <li key={a.id}>
                            <button
                              type="button"
                              onClick={() => void markOneAlertRead(a.id)}
                              className={cn(
                                "w-full px-4 py-3 text-left text-sm transition-colors hover:bg-secondary/60",
                                isUnread && "bg-forest-soft",
                              )}
                            >
                              <p className="font-medium">{a.title}</p>
                              <p className="text-xs text-muted-foreground">{a.body}</p>
                              <p className="mt-1 text-[10px] text-muted-foreground">
                                {formatRelativeNotificationTime(a.created_at)}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="p-4 text-center text-xs text-muted-foreground">
                      No notifications yet.
                    </p>
                  )}
                  <Link
                    to="/notifications"
                    className="block border-t p-4 text-center text-xs text-forest"
                  >
                    See all & delivery log →
                  </Link>
                </PopoverContent>
              </Popover>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button aria-label="Account menu" className="flex items-center gap-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center">
                    <span className="flex size-8 items-center justify-center rounded-full bg-forest-soft text-xs font-medium text-forest">
                      {user?.email?.slice(0, 2).toUpperCase() ?? "S"}
                    </span>
                    <span className="hidden min-w-0 text-left xl:block">
                      <span className="block text-xs font-medium">{storeName}</span>
                      <span className="block text-[10px] text-muted-foreground">{host}</span>
                    </span>
                    <ChevronDown className="hidden size-3 text-muted-foreground sm:block" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel>
                    {user ? "Your account" : "Account"}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {user?.email ?? "Not signed in"}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {user && <DropdownMenuItem asChild><Link to="/account">Your profile</Link></DropdownMenuItem>}
                  <DropdownMenuItem asChild>
                    <Link to="/settings">Store Settings</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/billing">Subscription & Plans</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={openGift}>Gift Code</DropdownMenuItem>
                  {showAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin">Super Admin Panel</Link>
                    </DropdownMenuItem>
                  )}
                  {storeSlug ? (
                    <DropdownMenuItem asChild>
                      <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                        Visit live store
                      </Link>
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  {user ? <DropdownMenuItem className="text-danger" onSelect={logout}>Logout</DropdownMenuItem> : <DropdownMenuItem asChild><Link to="/auth">Sign in</Link></DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1600px] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] py-6 pb-[calc(140px+env(safe-area-inset-bottom))] short:py-3 short:pb-[calc(120px+env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] lg:px-10 lg:pb-10">
            {children}
            <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t pt-6 pr-14 text-xs text-muted-foreground lg:pr-0">
              <span>© 2026 STORVA · Small steps. Real possibilities.</span>
              <div className="flex gap-4">
                <Link to="/" className="hover:text-foreground pointer-coarse:py-2.5">Marketing site</Link>
                <Link to="/pricing" className="hover:text-foreground pointer-coarse:py-2.5">Pricing</Link>
                <Link to="/privacy" className="hover:text-foreground pointer-coarse:py-2.5">Privacy</Link>
              </div>
            </footer>
          </main>
        </div>
        {(() => {
          const dockItems = [
            groups[0]?.items[0],
            groups[0]?.items[1],
            groups[0]?.items[2],
            groups[1]?.items[0],
            groups[1]?.items[2],
          ].filter((n): n is NavItem => !!n);
          const activeIndex = dockItems.findIndex((n) =>
            pathname === n.to || pathname.startsWith(`${n.to}/`),
          );
          return (
            <nav
              aria-label="Mobile tabs"
              aria-hidden={dockHidden}
              className={cn(
                "fixed inset-x-[10px] bottom-[calc(10px+env(safe-area-inset-bottom))] z-30 h-[80px] w-[calc(100%-20px)] rounded-[28px] border border-[#D5E6DE] bg-white px-1 shadow-[0_8px_28px_-6px_rgba(18,55,47,0.16)] transition-[opacity,transform] duration-200 lg:hidden",
                dockHidden && "pointer-events-none translate-y-full opacity-0",
              )}
            >
              <div className="grid h-full grid-cols-5 items-center">
                {dockItems.map((n, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <Link
                      key={n.to}
                      to={n.to}
                      aria-label={n.label}
                      aria-current={isActive ? "page" : undefined}
                      tabIndex={dockHidden ? -1 : undefined}
                      className={cn(
                        "flex h-full min-h-[56px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-[20px] px-0.5 py-1.5 transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive ? "text-[#12372F]" : "text-[#5F756E] hover:text-[#12372F]",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex h-[34px] w-[48px] items-center justify-center rounded-full transition-all duration-200",
                          isActive
                            ? "scale-100 bg-[#12372F] text-white shadow-sm"
                            : "scale-95 bg-transparent text-[#5F756E]",
                        )}
                      >
                        <n.icon strokeWidth={1.85} className="size-[26px] shrink-0 transition-transform duration-200" />
                      </span>
                      <span
                        className={cn(
                          "whitespace-nowrap text-[12px] leading-none tracking-[-0.015em] transition-colors duration-200",
                          isActive ? "font-bold text-[#12372F]" : "font-medium text-[#5F756E]",
                        )}
                      >
                        {n.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </nav>
          );
        })()}
        <AssistantFab onClick={() => setAiOpen(true)} hidden={dockHidden || stickyBarOpen} />
        <GiftDialog open={giftOpen} onOpenChange={setGiftOpen} />
        <AssistantSheet open={aiOpen} onOpenChange={setAiOpen} />
        <UpgradeRequiredDialog
          open={upgradeFeature !== null}
          onOpenChange={(v) => !v && setUpgradeFeature(null)}
          feature={upgradeFeature ?? "This feature"}
        />
      </div>
    </DemoActions.Provider>
  );
}
