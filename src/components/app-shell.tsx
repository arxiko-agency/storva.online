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
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
  Wand2,
  CreditCard,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { demo } from "@/components/dash";
import { AssistantFab, AssistantSheet, DemoActions, GiftDialog } from "@/components/demo-tools";
import { UpgradeRequiredDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
import { toast } from "sonner";

type NavPath =
  | "/"
  | "/products"
  | "/orders"
  | "/customers"
  | "/design"
  | "/ai-studio"
  | "/analytics"
  | "/whatsapp"
  | "/billing"
  | "/notifications"
  | "/settings"
  | "/admin";
type NavItem = { to: NavPath; icon: LucideIcon; label: string; badge?: string };
const groups: { title: string; items: NavItem[] }[] = [
  {
    title: "Store Operations",
    items: [
      { to: "/", icon: LayoutGrid, label: "Overview" },
      { to: "/products", icon: Package, label: "Products" },
      { to: "/orders", icon: ShoppingBag, label: "Orders", badge: "12" },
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
      { to: "/billing", icon: CreditCard, label: "Subscription & Plans" },
      { to: "/notifications", icon: Bell, label: "Notifications", badge: "3" },
      { to: "/settings", icon: Settings, label: "Settings" },
    ],
  },
];
const admin: NavItem = { to: "/admin", icon: ShieldCheck, label: "Super Admin Panel" };
const SHOW_PENDING_ORDERS_DOT = true;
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
const alerts = [
  { title: "New order #1048", body: "Ananya Iyer paid ₹3,398 by UPI", time: "4 min ago" },
  { title: "Low stock", body: "Sandalwood Candle has 4 left", time: "1 hr ago" },
  { title: "Payment received", body: "₹18,420 settled to your account", time: "Today, 9:10am" },
  { title: "WhatsApp sent", body: "Your order update was delivered", time: "Yesterday" },
  { title: "Theme published", body: "Your new storefront is ready to preview", time: "Yesterday" },
];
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
  gift,
  close = () => {},
}: {
  pathname: string;
  showAdmin: boolean;
  gift: () => void;
  close?: () => void;
}) {
  const visibleGroups = showAdmin
    ? [...groups, { title: "Platform Admin", items: [admin] }]
    : groups;
  return (
    <nav aria-label="Main" className="space-y-5">
      {visibleGroups.map((g) => (
        <div key={g.title}>
          <p className="px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {g.title}
          </p>
          <div className="mt-1.5 space-y-0.5">
            {g.items.map((n) => (
              <div key={n.to}>
                {n.to === "/settings" && (
                  <button
                    onClick={() => {
                      close();
                      gift();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"
                  >
                    <Gift className="size-4" />
                    Gift Code
                  </button>
                )}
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
                  {n.badge && (
                    <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[11px] text-forest">
                      {n.badge}
                    </span>
                  )}
                </Link>
              </div>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAccount();
  const logout = () => { void signOut().catch(error => toast.error(error instanceof Error ? error.message : "Unable to sign out")); };
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [menuOpen, setMenuOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);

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
    };
    checkOverlays();
    const mo = new MutationObserver(checkOverlays);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state"],
    });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      mo.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const dockHidden =
    keyboardOpen || overlayOpen || menuOpen || giftOpen || aiOpen || upgradeFeature !== null;
  const [showAdmin, setShowAdmin] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const [unreadIds, setUnreadIds] = useState<number[]>([0, 1, 2]);
  const [query, setQuery] = useState("");
  const [store, setStore] = useState("Field & Hearth");
  const items = [...groups.flatMap((g) => g.items), ...(showAdmin ? [admin] : [])];
  const extraPages = [
    { to: "/products/new" as const, label: "Add product" },
    { to: "/payments" as const, label: "Payments" },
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
  const records = [
    { label: "Order #1048 · Ananya Iyer", to: "/orders" as const },
    { label: "Sandalwood Candle · Low stock", to: "/products" as const },
    { label: "Ananya Iyer · Customer", to: "/customers" as const },
  ].filter((r) => r.label.toLowerCase().includes(query.toLowerCase()));
  const openGift = () => setGiftOpen(true);
  const storeSlug = store === "Field & Hearth" ? "fieldandhearth" : "quietstudio";
  const host = `${storeSlug}.storva.shop`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`https://${host}`);
      demo("Store link copied");
    } catch {
      demo("Copy unavailable here. Store link: " + host);
    }
  };
  const storeMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left">
          <span className="min-w-0">
            <span className="block text-[10px] text-muted-foreground">Store</span>
            <span className="block truncate text-sm font-medium">{store}</span>
            <span className="block truncate text-[10px] text-muted-foreground">{host}</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Switch store · demo</DropdownMenuLabel>
        {["Field & Hearth", "Quiet Studio"].map((s) => (
          <DropdownMenuItem key={s} onSelect={() => setStore(s)}>
            <Check className={cn("size-4", store !== s && "opacity-0")} />
            {s}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/shop/$slug" params={{ slug: storeSlug }}>
            Visit storefront
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={copy}>Copy store link</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <DemoActions.Provider
      value={{
        openGift,
        openAI: () => setAiOpen(true),
        openUpgrade: (feature = "This feature") => setUpgradeFeature(feature),
      }}
    >
      <div className="flex min-h-screen bg-background text-foreground">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r bg-surface px-4 py-6 lg:flex">
          <Brand />
          <div className="mt-6">{storeMenu}</div>
          <div className="mt-6">
            <NavList pathname={pathname} showAdmin={showAdmin} gift={openGift} />
          </div>
          <div className="mt-auto pt-6">
            <div className="rounded-xl bg-forest-soft p-4">
              <p className="text-sm font-medium text-forest">Free plan</p>
              <p className="mt-2 text-xs text-muted-foreground">8 / 25 products</p>
              <div
                role="progressbar"
                aria-label="Product allowance"
                aria-valuenow={8}
                aria-valuemin={0}
                aria-valuemax={25}
                className="mt-2 h-1.5 rounded-full bg-forest/15"
              >
                <div className="h-full w-[32%] rounded-full bg-forest" />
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
                gift={openGift}
                close={() => setMenuOpen(false)}
              />
            </div>
            <Button asChild variant="outline" className="mt-6 w-full" onClick={() => setMenuOpen(false)}>
              <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                Visit storefront
              </Link>
            </Button>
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
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-surface/80 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-10">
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
                  {[...matches, ...records].map((n) => (
                    <Link
                      key={n.label}
                      to={n.to}
                      onClick={() => setQuery("")}
                      className="block rounded px-3 py-2 text-sm hover:bg-secondary"
                    >
                      {n.label}
                    </Link>
                  ))}
                  {!matches.length && !records.length && (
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
              <Button asChild variant="outline" className="hidden text-xs lg:inline-flex">
                <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                  Live store
                  <ExternalLink className="size-3.5" />
                </Link>
              </Button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative"
                    aria-label="Notifications"
                  >
                    <Bell className="size-4" />
                    {unreadIds.length > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-forest px-1 text-[10px] font-semibold text-primary-foreground">
                        {unreadIds.length}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-0">
                  <div className="flex items-center justify-between border-b px-4 py-3">
                    <p className="text-sm font-medium">Notifications</p>
                    <button className="text-xs text-forest" onClick={() => setUnreadIds([])}>
                      Mark all read
                    </button>
                  </div>
                  <ul className="divide-y">
                    {alerts.map((a, i) => {
                      const isUnread = unreadIds.includes(i);
                      return (
                        <li key={a.title}>
                          <button
                            type="button"
                            onClick={() =>
                              setUnreadIds((ids) => ids.filter((id) => id !== i))
                            }
                            className={cn(
                              "w-full px-4 py-3 text-left text-sm transition-colors hover:bg-secondary/60",
                              isUnread && "bg-forest-soft",
                            )}
                          >
                            <p className="font-medium">{a.title}</p>
                            <p className="text-xs text-muted-foreground">{a.body}</p>
                            <p className="mt-1 text-[10px] text-muted-foreground">{a.time}</p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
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
                  <button aria-label="Account menu" className="flex items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full bg-forest-soft text-xs font-medium text-forest">
                      {user?.email?.slice(0, 2).toUpperCase() ?? "S"}
                    </span>
                    <span className="hidden min-w-0 text-left xl:block">
                      <span className="block text-xs font-medium">{store}</span>
                      <span className="block text-[10px] text-muted-foreground">{host}</span>
                    </span>
                    <ChevronDown className="hidden size-3 text-muted-foreground sm:block" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel>
                    {user ? "Your account" : "Demo workspace"}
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
                  <DropdownMenuCheckboxItem checked={showAdmin} onCheckedChange={setShowAdmin}>
                    Show admin items
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem checked={suspended} onCheckedChange={setSuspended}>
                    Simulate suspended store
                  </DropdownMenuCheckboxItem>
                  {showAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin">Super Admin Panel</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link to="/shop/$slug" params={{ slug: storeSlug }}>
                      Preview live store
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {user ? <DropdownMenuItem className="text-danger" onSelect={logout}>Logout</DropdownMenuItem> : <DropdownMenuItem asChild><Link to="/auth">Sign in</Link></DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          {suspended ? (
            <div
              role="alert"
              className="border-b border-danger/30 bg-danger-soft px-4 py-2.5 text-xs font-medium text-danger sm:px-6 lg:px-10"
            >
              Store paused by STORVA Administration. Contact support or clear pending verification to restore public checkout.
            </div>
          ) : null}
          <main className="mx-auto w-full max-w-[1600px] px-4 py-6 pb-[calc(104px+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pb-10">
            {children}
            <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t pt-6 text-xs text-muted-foreground">
              <span>© 2026 STORVA · Small steps. Real possibilities.</span>
              <div className="flex gap-4">
                <Link to="/landing" className="hover:text-foreground">Marketing site</Link>
                <Link to="/pricing" className="hover:text-foreground">Pricing</Link>
                <Link to="/privacy" className="hover:text-foreground">Privacy</Link>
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
            n.to === "/" ? pathname === "/" : pathname === n.to || pathname.startsWith(`${n.to}/`),
          );
          return (
            <nav
              aria-label="Mobile tabs"
              aria-hidden={dockHidden}
              className={cn(
                "sv-dock-enter fixed left-[12px] right-[12px] bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 h-[74px] rounded-[28px] border border-border bg-surface/90 p-1.5 backdrop-blur-xl shadow-[0_18px_40px_-16px_rgba(15,36,25,0.28),0_2px_8px_-2px_rgba(15,36,25,0.08),inset_0_1px_0_rgba(255,255,255,0.8)] transition-[opacity,transform] duration-200 lg:hidden",
                dockHidden && "pointer-events-none translate-y-[120%] opacity-0",
              )}
            >
              <div className="relative grid h-full grid-cols-5 items-center">
                {activeIndex >= 0 ? (
                  <span
                    aria-hidden="true"
                    className="sv-dock-indicator pointer-events-none absolute inset-y-0 left-0 w-1/5 rounded-[20px] border border-forest/20 bg-forest-soft shadow-[inset_0_1px_2px_rgba(15,36,25,0.08)]"
                    style={{
                      transform: `translateX(${activeIndex * 100}%)`,
                      transition: "transform 300ms cubic-bezier(.2,.8,.2,1)",
                    }}
                  />
                ) : null}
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
                        "relative z-10 flex h-full flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive ? "font-semibold text-forest" : "font-medium text-muted-foreground",
                      )}
                    >
                      <span className="relative inline-flex items-center justify-center">
                        <n.icon
                          strokeWidth={1.75}
                          className={cn(
                            "size-6 shrink-0 transition-transform duration-200",
                            isActive && "scale-[1.06]",
                          )}
                        />
                        {n.to === "/orders" && SHOW_PENDING_ORDERS_DOT ? (
                          <span
                            aria-hidden="true"
                            className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-forest ring-2 ring-surface"
                          />
                        ) : null}
                      </span>
                      <span className="whitespace-nowrap text-[11px] leading-tight sm:text-[12px]">
                        {n.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </nav>
          );
        })()}
        <AssistantFab onClick={() => setAiOpen(true)} />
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
