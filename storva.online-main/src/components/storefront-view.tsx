import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Facebook,
  Heart,
  Instagram,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Truck,
  X as XIcon,
  Youtube,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { googleFontsHref, readableOn, safeHref, type NavLink, type Theme, type ThemeSection } from "@/lib/theme-rules";
import { getPhotoTemplateMeta, type PhotoTemplateMeta, type TemplateBlueprintId } from "@/lib/template-catalog";
import { formatMoney } from "@/lib/order-rules";

export type SFProduct = {
  id: string;
  title: string;
  description: string;
  price: number;
  compare_at_price: number | null;
  category: string | null;
  image_path: string | null;
  available: number;
  variants?: string[];
};
export type SelectTarget = string;

type Props = {
  storeName: string;
  theme: Theme;
  products: SFProduct[];
  images: Record<string, string>;
  mode: "live" | "preview";
  selected?: SelectTarget | null;
  onSelect?: (target: SelectTarget) => void;
  cart: Record<string, number>;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  accountAction?: ReactNode;
  trackOrderAction?: ReactNode;
  afterSections?: ReactNode;
  onSetQty: (p: SFProduct, qty: number) => void;
  onBuyNow?: (p: SFProduct, variant?: string) => void;
  selectedVariants?: Record<string, string>;
  onSelectVariant?: (productId: string, variant: string) => void;
  onProductView?: (p: SFProduct) => void;
  notice?: ReactNode;
  page?: string | null;
  onPage?: (slug: string | null) => void;
};

const RADIUS = { none: "0px", small: "0.5rem", large: "1.25rem" } as const;
const SHAPE = { square: "aspect-square", portrait: "aspect-[3/4]", landscape: "aspect-[4/3]" } as const;
const CLAMP = { 1: "line-clamp-1", 2: "line-clamp-2", 3: "line-clamp-3" } as const;
const CARD = {
  bordered: "border border-sf-border bg-sf-surface",
  shadow: "bg-sf-surface [box-shadow:var(--sf-card-shadow)]",
  flat: "bg-transparent",
} as const;
const SHADOWS = {
  none: "none",
  soft: "0 4px 16px -4px rgb(0 0 0 / 0.08)",
  elevated: "0 14px 32px -10px rgb(0 0 0 / 0.16)",
} as const;
const SECTION_PY = { compact: "py-8", normal: "py-12", airy: "py-16 @2xl:py-20" } as const;
const LOGO_HEIGHT = { sm: "h-7", md: "h-9", lg: "h-12" } as const;
const TITLE_SIZE = { sm: "text-sm", base: "text-base", lg: "text-lg" } as const;
const TITLE_WEIGHT = { medium: "font-medium", semibold: "font-semibold", bold: "font-bold" } as const;
const BTN_SHAPE = { theme: "rounded-sf", pill: "rounded-full", square: "rounded-none" } as const;
const HOVER_CARD = {
  none: "",
  lift: "transition-transform duration-200 hover:-translate-y-1",
  zoom: "group",
  glow: "transition-shadow duration-200 hover:ring-2 hover:ring-sf-primary/40",
} as const;
const ANIM_CLASS = { none: "", fade: "sf-anim-fade", slide: "sf-anim-slide" } as const;

export function themeStyle(theme: Theme): CSSProperties {
  const c = theme.colors;
  const btnBg = theme.grid.buttonColor || c.primary;
  return {
    "--sf-primary": c.primary,
    "--sf-on-primary": readableOn(c.primary),
    "--sf-secondary": c.secondary ?? c.surface,
    "--sf-bg": c.background,
    "--sf-surface": c.surface,
    "--sf-text": c.text,
    "--sf-muted": c.muted,
    "--sf-accent": c.accent,
    "--sf-on-accent": readableOn(c.accent),
    "--sf-font-heading": `"${theme.fonts.heading}", ui-sans-serif, system-ui, sans-serif`,
    "--sf-font-body": `"${theme.fonts.body}", ui-sans-serif, system-ui, sans-serif`,
    "--sf-radius": RADIUS[theme.radius],
    "--sf-card-shadow": SHADOWS[theme.layout.shadow],
    "--sf-img-bg": theme.grid.imageBackground || undefined,
    "--sf-btn-bg": btnBg,
    "--sf-btn-fg": readableOn(btnBg),
  } as CSSProperties;
}

export function StorefrontView(props: Props) {
  const { theme, products, images, mode, selected, onSelect } = props;
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [detail, setDetail] = useState<SFProduct | null>(null);
  const preview = mode === "preview";
  const activePage = props.page ? theme.pages.find((p) => p.slug === props.page) ?? null : null;
  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort(),
    [products],
  );

  const tplMeta = useMemo(
    () => getPhotoTemplateMeta(theme.layout.blueprint || theme.preset),
    [theme.layout.blueprint, theme.preset],
  );
  const blueprint: TemplateBlueprintId = tplMeta?.blueprint ?? "classic";

  const selectable = (target: SelectTarget) =>
    preview && onSelect
      ? {
          className: `sf-selectable ${selected === target ? "sf-selected" : ""}`,
          onClickCapture: (e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            onSelect(target);
          },
        }
      : { className: "" };

  function scrollTo(id: string) {
    if (preview) return;
    document.getElementById(`sf-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function followLink(link: NavLink) {
    setMenuOpen(false);
    if (link.type === "section") {
      if (activePage) {
        props.onPage?.(null);
        setTimeout(() => scrollTo(link.target), 50);
      } else scrollTo(link.target);
    } else if (link.type === "page") props.onPage?.(link.target);
    else if (link.type === "category") {
      props.onPage?.(null);
      setCategory(link.target || null);
      const first = theme.sections.find((s) => s.type === "products" && s.enabled);
      if (first) scrollTo(first.id);
    } else if (!preview) {
      const h = safeHref(link.target);
      if (h) window.open(h, "_blank", "noopener,noreferrer");
    }
  }
  function cta(hrefValue: string) {
    const h = safeHref(hrefValue);
    if (!h || preview) return;
    if (h.startsWith("#")) scrollTo(h.slice(1));
    else window.location.href = h;
  }
  function viewProduct(p: SFProduct) {
    setDetail(p);
    props.onProductView?.(p);
  }

  const logo = theme.header.showLogo && theme.header.logoPath ? images[theme.header.logoPath] : null;
  const h = theme.header;
  const navLinks = theme.nav.links;
  const logoClass = `${LOGO_HEIGHT[h.logoSize ?? "md"]} w-auto max-w-[10rem] object-contain`;
  const brand = (
    <span className="flex min-w-0 items-center gap-2.5">
      {logo ? (
        <img src={logo} alt={props.storeName} decoding="async" className={logoClass} />
      ) : (
        <Store className="size-6 shrink-0 text-sf-primary" aria-hidden />
      )}
      {(h.showStoreName !== false || !logo) && (
        <span className="sf-heading truncate text-xl font-bold tracking-tight">{props.storeName}</span>
      )}
    </span>
  );
  const effectiveHeaderStyle = h.logoPosition === "center" && h.style === "classic" ? "centered" : h.style;
  const cartButton = h.showCart && (
    <button
      type="button"
      onClick={props.onOpenCart}
      aria-label={`Cart, ${props.cartCount} items`}
      className={`inline-flex h-10 items-center gap-2 ${BTN_SHAPE[theme.grid.buttonShape]} bg-sf-primary px-4 text-sm font-medium text-sf-on-primary shadow-sm transition-opacity hover:opacity-90`}
    >
      <ShoppingBag className="size-4" />
      {props.cartCount > 0 ? `${props.cartCount} · ${formatMoney(props.cartTotal)}` : "Cart"}
    </button>
  );
  const searchButton = h.showSearch && (
    <button
      type="button"
      aria-label="Search products"
      onClick={() => setSearchOpen((o) => !o)}
      className="inline-flex size-10 items-center justify-center rounded-sf text-sf-text hover:bg-sf-border"
    >
      <Search className="size-5" />
    </button>
  );

  const isPillNav = blueprint === "espresso_pillars" || blueprint === "organic_furniture";
  const nav =
    navLinks.length > 0 &&
    (theme.nav.style === "bar" ? (
      <nav
        aria-label="Shop menu"
        className={`flex flex-wrap items-center gap-x-5 gap-y-1 text-sm ${
          isPillNav ? "rounded-full border border-sf-border bg-sf-surface/80 px-5 py-1.5 backdrop-blur" : ""
        }`}
      >
        {navLinks.map((l) => (
          <button key={l.id} type="button" onClick={() => followLink(l)} className="font-medium text-sf-text hover:text-sf-primary">
            {l.label}
          </button>
        ))}
      </nav>
    ) : (
      <div className="relative">
        <button
          type="button"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          className="inline-flex size-10 items-center justify-center rounded-sf hover:bg-sf-border"
        >
          <Menu className="size-5" />
        </button>
        {menuOpen && (
          <nav
            aria-label="Shop menu"
            className="absolute left-0 top-11 z-30 grid min-w-48 rounded-sf border border-sf-border bg-sf-surface p-2 shadow-lg"
          >
            {navLinks.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => followLink(l)}
                className="rounded-sf px-3 py-2 text-left text-sm hover:bg-sf-border"
              >
                {l.label}
              </button>
            ))}
            {props.trackOrderAction && (
              <div className="mt-1 border-t border-sf-border pt-1.5" onClick={() => setMenuOpen(false)}>
                {props.trackOrderAction}
              </div>
            )}
          </nav>
        )}
      </div>
    ));

  const isMarketplaceHeader = blueprint === "marketplace_carousel" || blueprint === "fresh_deals";
  const isDarkAnnouncement =
    blueprint === "athletic_drops" ||
    blueprint === "tech_curved" ||
    blueprint === "street_bold" ||
    blueprint === "pop_floating" ||
    blueprint === "urban_concrete";

  return (
    <div
      className={`storefront @container min-h-full ${
        blueprint === "bento_editorial" ? "p-2 @2xl:p-4" : ""
      }`}
      style={themeStyle(theme)}
      data-scale={theme.fonts.scale}
      data-blueprint={blueprint}
    >
      <link rel="stylesheet" href={googleFontsHref(theme.fonts)} precedence="default" />
      <div
        {...selectable("header")}
        className={`${selectable("header").className} ${h.sticky && !preview ? "sticky top-0 z-20" : ""}`}
      >
        {h.announcement.enabled && h.announcement.text && (
          <p
            className="px-4 py-2 text-center text-xs font-semibold tracking-wide sm:text-sm"
            style={
              isDarkAnnouncement
                ? { backgroundColor: "#0f0f10", color: "#ffffff" }
                : { backgroundColor: "var(--sf-primary)", color: "var(--sf-on-primary)" }
            }
          >
            {h.announcement.href && safeHref(h.announcement.href) && !preview ? (
              <a href={safeHref(h.announcement.href)!} className="underline-offset-4 hover:underline">
                {h.announcement.text}
              </a>
            ) : (
              h.announcement.text
            )}
          </p>
        )}
        <header
          className={`border-b border-sf-border bg-sf-surface/95 backdrop-blur supports-[backdrop-filter]:bg-sf-surface/85 ${
            blueprint === "bento_editorial" ? "rounded-t-2xl border-x border-t" : ""
          }`}
        >
          {effectiveHeaderStyle === "centered" ? (
            <div className="mx-auto grid max-w-6xl gap-3 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1">
                  {theme.nav.style === "menu" ? nav : searchButton}
                  {props.trackOrderAction}
                  {props.accountAction}
                </div>
                <div className="flex justify-center">{brand}</div>
                <div className="flex w-28 justify-end">{cartButton}</div>
              </div>
              {theme.nav.style === "bar" && navLinks.length > 0 && <div className="flex justify-center">{nav}</div>}
              {theme.nav.style === "menu" && h.showSearch && <div className="flex justify-center">{searchButton}</div>}
            </div>
          ) : (
            <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="flex min-w-0 items-center gap-6">
                {theme.nav.style === "menu" && nav}
                {brand}
                {h.style === "classic" && theme.nav.style === "bar" && !isMarketplaceHeader && (
                  <div className="hidden @2xl:block">{nav}</div>
                )}
              </div>
              {isMarketplaceHeader && h.showSearch && (
                <div className="hidden flex-1 max-w-md @2xl:block">
                  <div className="relative">
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search products, categories and more…"
                      aria-label="Search products"
                      className="h-10 w-full rounded-full border border-sf-border bg-sf-bg pl-4 pr-10 text-sm text-sf-text outline-none focus:border-sf-primary"
                    />
                    <Search className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-sf-muted" />
                  </div>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                {h.style === "minimal" && theme.nav.style === "bar" && (
                  <div className="mr-3 hidden @2xl:block">{nav}</div>
                )}
                {searchButton}
                {props.trackOrderAction}
                {props.accountAction}
                {cartButton}
              </div>
              {theme.nav.style === "bar" && navLinks.length > 0 && (
                <div className={`w-full ${isMarketplaceHeader ? "border-t border-sf-border/70 pt-2" : "@2xl:hidden"}`}>
                  {nav}
                </div>
              )}
            </div>
          )}
          {searchOpen && (
            <div className="mx-auto max-w-6xl px-5 pb-4">
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products"
                aria-label="Search products"
                className="h-11 w-full rounded-sf border border-sf-border bg-sf-bg px-4 text-sf-text outline-none focus:border-sf-primary"
              />
            </div>
          )}
        </header>
      </div>

      <main className={blueprint === "bento_editorial" ? "overflow-hidden rounded-b-2xl border-x border-b border-sf-border bg-sf-surface" : ""}>
        {props.notice && <div className="mx-auto max-w-6xl px-5 pt-6">{props.notice}</div>}
        {activePage ? (
          <article id="sf-page" className="mx-auto max-w-3xl px-5 py-12">
            <button
              type="button"
              onClick={() => props.onPage?.(null)}
              className="mb-6 inline-flex items-center gap-1 text-sm text-sf-primary"
            >
              <ArrowLeft className="size-4" />
              Back to shop
            </button>
            <h1 className="text-3xl font-bold">{activePage.title}</h1>
            <div className="mt-6 grid gap-4 leading-relaxed">
              {activePage.body
                .split(/\n{2,}/)
                .filter(Boolean)
                .map((para, i) => (
                  <p key={i} className="whitespace-pre-line text-sf-text">
                    {para}
                  </p>
                ))}
            </div>
          </article>
        ) : (
          theme.sections
            .filter((s) => s.enabled)
            .map((s) => (
              <section
                key={s.id}
                id={`sf-${s.id}`}
                {...selectable(s.id)}
                className={`${selectable(s.id).className} ${ANIM_CLASS[theme.layout.animation]}`}
              >
                <SectionBlock
                  section={s}
                  {...props}
                  blueprint={blueprint}
                  tplMeta={tplMeta}
                  query={query}
                  category={category}
                  setCategory={setCategory}
                  categories={categories}
                  onCta={cta}
                  onView={viewProduct}
                  onJump={() => {
                    const first = theme.sections.find((x) => (x.type === "products" || x.type === "featured") && x.enabled);
                    if (first) scrollTo(first.id);
                  }}
                />
              </section>
            ))
        )}
        {!activePage && !theme.sections.some((s) => s.enabled) && (
          <p className="py-24 text-center text-sf-muted">This shop is being set up.</p>
        )}
        {props.afterSections}
      </main>

      <div {...selectable("footer")}>
        <Footer
          theme={theme}
          storeName={props.storeName}
          preview={preview}
          blueprint={blueprint}
          onPage={(slug) => {
            props.onPage?.(slug);
            if (!preview) window.scrollTo({ top: 0 });
          }}
        />
      </div>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="storefront max-h-[90vh] overflow-y-auto sm:max-w-2xl" style={themeStyle(theme)}>
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="sf-heading text-2xl">{detail.title}</DialogTitle>
                <DialogDescription className="text-sf-muted">{detail.category || "Product details"}</DialogDescription>
              </DialogHeader>
              <div className="grid gap-6 sm:grid-cols-2">
                <ProductImage p={detail} images={images} theme={theme} />
                <div className="grid content-start gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Price p={detail} theme={theme} large />
                    {detail.compare_at_price !== null && detail.compare_at_price > detail.price && (
                      <span className="rounded-full bg-sf-accent px-2.5 py-0.5 text-xs font-semibold text-sf-on-accent">
                        Save {Math.round((1 - detail.price / detail.compare_at_price) * 100)}%
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium">
                    {detail.available > 5 ? (
                      <span className="inline-flex items-center rounded-full border border-sf-border bg-sf-bg px-2.5 py-1 text-sf-primary">
                        In stock ({detail.available} available)
                      </span>
                    ) : detail.available > 0 ? (
                      <span className="inline-flex items-center rounded-full border border-sf-border bg-sf-bg px-2.5 py-1 text-amber-700">
                        Low stock · Only {detail.available} left
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-sf-border bg-sf-bg px-2.5 py-1 text-sf-muted">
                        Out of stock
                      </span>
                    )}
                  </p>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-sf-muted">
                    {detail.description || "No description yet."}
                  </p>
                  {detail.variants && detail.variants.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-sf-muted">Select option / variant</p>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.variants.map((v) => {
                          const currentVar = props.selectedVariants?.[detail.id] ?? detail.variants![0];
                          const active = currentVar === v;
                          return (
                            <button
                              key={v}
                              type="button"
                              onClick={() => props.onSelectVariant?.(detail.id, v)}
                              className={`rounded-sf border px-3 py-1.5 text-xs font-medium transition ${
                                active
                                  ? "border-sf-primary bg-sf-primary text-sf-on-primary"
                                  : "border-sf-border bg-sf-bg text-sf-text hover:border-sf-primary"
                              }`}
                            >
                              {v}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <QtyControl p={detail} theme={theme} qty={props.cart[detail.id] ?? 0} onSetQty={props.onSetQty} addLabel="Add to Cart" />
                    {props.onBuyNow && detail.available > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const chosen = props.selectedVariants?.[detail.id] ?? detail.variants?.[0];
                          setDetail(null);
                          props.onBuyNow?.(detail, chosen);
                        }}
                        className={`inline-flex h-11 items-center justify-center ${BTN_SHAPE[theme.grid.buttonShape]} border border-sf-primary px-5 text-sm font-semibold text-sf-primary transition hover:bg-sf-primary hover:text-sf-on-primary`}
                      >
                        Buy Now
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type BlockProps = Props & {
  section: ThemeSection;
  blueprint: TemplateBlueprintId;
  tplMeta: PhotoTemplateMeta | null;
  query: string;
  category: string | null;
  setCategory: (c: string | null) => void;
  categories: string[];
  onCta: (h: string) => void;
  onView: (p: SFProduct) => void;
  onJump: () => void;
};

function TrustStrip({ badges }: { badges: { title: string; sub: string }[] }) {
  const icons = [Truck, RotateCcw, ShieldCheck, CheckCircle2];
  return (
    <div className="border-y border-sf-border bg-sf-surface/80">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-5 py-5 @2xl:grid-cols-4">
        {badges.slice(0, 4).map((b, i) => {
          const Icon = icons[i % icons.length]!;
          return (
            <div key={b.title} className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-sf-border bg-sf-secondary text-sf-primary">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-sf-text">{b.title}</p>
                <p className="truncate text-[11px] text-sf-muted">{b.sub}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SectionBlock(b: BlockProps) {
  const s = b.section,
    t = b.theme,
    bp = b.blueprint;
  const py = SECTION_PY[t.layout.sectionSpacing];
  const img = s.imagePath ? b.images[s.imagePath] : null;
  const spotlight = b.products.slice(0, 3);
  const ctaBtn = s.ctaLabel && (
    <button
      type="button"
      onClick={() => b.onCta(s.ctaHref)}
      className={`mt-6 inline-flex h-11 items-center gap-2 ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 font-medium text-sf-on-primary transition-opacity hover:opacity-90`}
    >
      {s.ctaLabel}
    </button>
  );

  switch (s.type) {
    case "hero": {
      const trust = b.tplMeta?.trustBadges ?? [];
      const isWatermarkHero =
        bp === "architectural_serif" ||
        bp === "studio_watermark" ||
        bp === "street_bold" ||
        bp === "urban_concrete" ||
        bp === "monochrome_bands" ||
        bp === "organic_furniture";
      const isBentoHero = bp === "bento_editorial";
      const isMarketplaceHero =
        bp === "marketplace_carousel" || bp === "pop_floating" || bp === "fresh_deals" || bp === "cafe_sage";
      const isTechHero = bp === "alpine_techgrid" || bp === "tech_curved";

      if (isWatermarkHero) {
        const watermarkLabel = (b.storeName || b.tplMeta?.brandSample || "STORVA").toUpperCase();
        return (
          <>
            <div className="relative overflow-hidden border-b border-sf-border" style={{ backgroundColor: "var(--sf-secondary)" }}>
              {img && <img src={img} alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover opacity-35" />}
              <div className="relative mx-auto max-w-6xl px-5 py-14 @2xl:py-20">
                <div className="pointer-events-none select-none overflow-hidden text-center">
                  <p className="sf-heading truncate text-6xl font-black tracking-tighter opacity-15 @lg:text-8xl @3xl:text-[9rem]">
                    {watermarkLabel}
                  </p>
                </div>
                <div className="-mt-6 grid items-end gap-6 @2xl:grid-cols-[1.2fr_1fr]">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-sf-primary">
                      {b.tplMeta?.brandSample ? `NEW COLLECTION · ${b.storeName}` : "FEATURED COLLECTION"}
                    </p>
                    <h1 className="sf-heading mt-2 text-3xl font-bold leading-tight text-sf-text @2xl:text-5xl">
                      {s.title || b.storeName}
                    </h1>
                    {s.subtitle && <p className="mt-3 max-w-xl text-base text-sf-muted">{s.subtitle}</p>}
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      {s.ctaLabel && (
                        <button
                          type="button"
                          onClick={() => b.onCta(s.ctaHref)}
                          className={`inline-flex h-11 items-center gap-2 ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 text-sm font-semibold text-sf-on-primary transition-opacity hover:opacity-90`}
                        >
                          {s.ctaLabel} <ArrowUpRight className="size-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  {spotlight.length > 0 && (
                    <div className="grid grid-cols-3 gap-2.5">
                      {spotlight.map((p) => {
                        const pImg = p.image_path ? b.images[p.image_path] : null;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => b.onView(p)}
                            className="group overflow-hidden rounded-sf border border-sf-border bg-sf-surface p-2 text-left shadow-sm transition hover:-translate-y-0.5"
                          >
                            <div className="aspect-square w-full overflow-hidden rounded bg-sf-secondary">
                              {pImg ? (
                                <img src={pImg} alt={p.title} className="size-full object-cover" />
                              ) : (
                                <div className="flex size-full items-center justify-center text-sf-muted">
                                  <ShoppingBag className="size-5 opacity-40" />
                                </div>
                              )}
                            </div>
                            <p className="mt-1.5 truncate text-[11px] font-semibold text-sf-text">{p.title}</p>
                            <p className="text-[11px] font-bold text-sf-primary">{formatMoney(p.price)}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
            {trust.length > 0 && <TrustStrip badges={trust} />}
          </>
        );
      }

      if (isBentoHero) {
        const heroCard = spotlight[0];
        return (
          <>
            <div className="mx-auto max-w-6xl px-4 py-6 @2xl:px-6 @2xl:py-10">
              <div
                className="relative grid gap-6 overflow-hidden rounded-3xl border border-sf-border p-6 @2xl:grid-cols-[1.2fr_0.9fr] @2xl:p-12"
                style={{ backgroundColor: "var(--sf-secondary)" }}
              >
                {img && <img src={img} alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover opacity-20" />}
                <div className="relative z-10 flex flex-col justify-between">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sf-border bg-sf-surface px-3 py-1 text-xs font-semibold text-sf-text">
                      <Sparkles className="size-3.5 text-sf-primary" /> {b.storeName}
                    </span>
                    <h1 className="sf-heading mt-4 text-3xl font-bold leading-tight text-sf-text @2xl:text-5xl">
                      {s.title || b.storeName}
                    </h1>
                    {s.subtitle && <p className="mt-4 max-w-lg text-base text-sf-muted">{s.subtitle}</p>}
                  </div>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    {s.ctaLabel && (
                      <button
                        type="button"
                        onClick={() => b.onCta(s.ctaHref)}
                        className={`inline-flex h-11 items-center gap-2 ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 text-sm font-semibold text-sf-on-primary`}
                      >
                        {s.ctaLabel} <ArrowUpRight className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative z-10 flex flex-col justify-between gap-4">
                  {heroCard ? (
                    <button
                      type="button"
                      onClick={() => b.onView(heroCard)}
                      className="rounded-2xl border border-sf-border bg-sf-surface p-4 text-left shadow-md transition hover:-translate-y-0.5"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-sf-primary">
                        <span>Featured Pick</span>
                        <span>→</span>
                      </div>
                      <p className="mt-2 font-semibold text-sf-text">{heroCard.title}</p>
                      <p className="text-sm font-bold text-sf-primary">{formatMoney(heroCard.price)}</p>
                    </button>
                  ) : null}
                  <blockquote className="rounded-2xl border border-sf-border bg-sf-surface/90 p-4 text-xs leading-relaxed text-sf-muted">
                    “Crafted to turn your everyday routine into a calm, thoughtful experience.”
                  </blockquote>
                </div>
              </div>
            </div>
            {trust.length > 0 && <TrustStrip badges={trust} />}
          </>
        );
      }

      if (isMarketplaceHero || isTechHero) {
        return (
          <>
            <div className="mx-auto max-w-6xl px-4 py-5 @2xl:px-5 @2xl:py-8">
              <div
                className={`relative overflow-hidden border border-sf-border p-6 @2xl:p-12 ${
                  bp === "tech_curved" ? "rounded-b-[2.5rem] rounded-t-xl" : "rounded-3xl"
                }`}
                style={{ backgroundColor: "var(--sf-secondary)" }}
              >
                {img && <img src={img} alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover" />}
                <div
                  className={`relative grid items-center gap-8 @2xl:grid-cols-[1.25fr_1fr] ${img ? "rounded-2xl bg-black/55 p-5 text-white backdrop-blur-xs" : ""}`}
                  style={img ? undefined : { color: readableOn(t.colors.secondary || t.colors.surface) }}
                >
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sf-accent px-3 py-1 text-xs font-bold text-sf-on-accent">
                      {bp === "fresh_deals" ? "FRESH DAILY PICKS" : bp === "alpine_techgrid" ? "TECHNICAL SERIES" : "FEATURED SEASON"}
                    </span>
                    <h1 className="sf-heading mt-4 text-3xl font-bold leading-tight @2xl:text-5xl">
                      {s.title || b.storeName}
                    </h1>
                    {s.subtitle && (
                      <p className={`mt-3 max-w-xl text-base ${img ? "text-white/90" : "opacity-85"}`}>
                        {s.subtitle}
                      </p>
                    )}
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      {s.ctaLabel && (
                        <button
                          type="button"
                          onClick={() => b.onCta(s.ctaHref)}
                          className={`inline-flex h-11 items-center gap-2 ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 text-sm font-semibold text-sf-on-primary shadow-sm hover:opacity-90`}
                        >
                          {s.ctaLabel} <ArrowUpRight className="size-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  {spotlight.length > 0 && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {spotlight.slice(0, 2).map((p) => {
                        const pImg = p.image_path ? b.images[p.image_path] : null;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => b.onView(p)}
                            className="flex items-center gap-3 rounded-2xl border border-sf-border bg-sf-surface p-3 text-left text-sf-text shadow-sm transition hover:-translate-y-0.5"
                          >
                            <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-sf-secondary">
                              {pImg ? (
                                <img src={pImg} alt={p.title} className="size-full object-cover" />
                              ) : (
                                <div className="flex size-full items-center justify-center text-sf-muted">
                                  <ShoppingBag className="size-5 opacity-40" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold">{p.title}</p>
                              <p className="mt-0.5 text-xs font-semibold text-sf-primary">{formatMoney(p.price)}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
            {trust.length > 0 && <TrustStrip badges={trust} />}
          </>
        );
      }

      return (
        <>
          <div className="relative overflow-hidden" style={{ backgroundColor: img ? "#051F20" : "var(--sf-secondary)", color: img ? "#ffffff" : readableOn(t.colors.secondary || t.colors.surface) }}>
            {img && <img src={img} alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover" />}
            <div
              className={`relative mx-auto max-w-6xl px-5 ${
                t.layout.sectionSpacing === "compact"
                  ? "py-12 @2xl:py-16"
                  : t.layout.sectionSpacing === "airy"
                    ? "py-20 @2xl:py-28"
                    : "py-16 @2xl:py-24"
              } ${img ? "text-white" : ""}`}
              style={img ? { background: "linear-gradient(95deg, rgb(5 31 32 / 0.82), rgb(5 31 32 / 0.45), rgb(0 0 0 / 0.2))" } : undefined}
            >
              <h1 className="max-w-2xl text-4xl font-bold leading-tight @2xl:text-5xl">{s.title || b.storeName}</h1>
              {s.subtitle && <p className={`mt-4 max-w-xl text-lg ${img ? "text-white/90" : "opacity-85"}`}>{s.subtitle}</p>}
              {ctaBtn}
            </div>
          </div>
          {trust.length > 0 && <TrustStrip badges={trust} />}
        </>
      );
    }

    case "products": {
      const q = b.query.trim().toLowerCase();
      const cat = b.category ?? (s.category || null);
      const list = b.products.filter(
        (p) =>
          (!cat || p.category === cat) &&
          (!q || `${p.title} ${p.description} ${p.category ?? ""}`.toLowerCase().includes(q)),
      );
      return <ProductGrid section={s} list={list} b={b} activeCategory={b.category} />;
    }

    case "featured": {
      const picked =
        s.productIds.length > 0
          ? s.productIds.map((id) => b.products.find((p) => p.id === id)).filter((p): p is SFProduct => !!p)
          : b.products.slice(0, s.limit);
      return <ProductGrid section={s} list={picked} b={b} activeCategory={null} isFeatured />;
    }

    case "categories": {
      const useCircles =
        bp === "marketplace_carousel" ||
        bp === "beauty_editorial" ||
        bp === "fresh_deals" ||
        bp === "lavender_story" ||
        bp === "linen_lookbook";
      const useDarkStrip =
        bp === "architectural_serif" || bp === "street_bold" || bp === "urban_concrete" || bp === "obsidian_atelier";
      const useBento = bp === "bento_editorial" || bp === "organic_furniture";

      return (
        <div className={useDarkStrip ? "bg-[#111111] text-white" : ""}>
          <div className={`mx-auto max-w-6xl px-5 ${py}`}>
            {s.title && <h2 className="mb-6 text-2xl font-semibold">{s.title}</h2>}
            {b.categories.length ? (
              useCircles ? (
                <div className="grid grid-cols-3 gap-4 @lg:grid-cols-6">
                  {b.categories.map((c) => {
                    const count = b.products.filter((p) => p.category === c).length;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          b.setCategory(c);
                          b.onJump();
                        }}
                        className="group flex flex-col items-center gap-2 text-center"
                      >
                        <span className="flex size-16 items-center justify-center rounded-full border border-sf-border bg-sf-secondary text-lg font-bold text-sf-primary transition group-hover:scale-105 group-hover:border-sf-primary">
                          {c.charAt(0).toUpperCase()}
                        </span>
                        <span className="text-xs font-semibold text-sf-text group-hover:text-sf-primary">{c}</span>
                        <span className="text-[10px] text-sf-muted">{count} items</span>
                      </button>
                    );
                  })}
                </div>
              ) : useDarkStrip ? (
                <div className="grid gap-3 @2xl:grid-cols-3">
                  {b.categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        b.setCategory(c);
                        b.onJump();
                      }}
                      className="flex items-center justify-between rounded-sf border border-white/15 bg-white/5 p-5 text-left transition hover:bg-white/10"
                    >
                      <div>
                        <p className="text-base font-bold uppercase tracking-wide text-white">{c}</p>
                        <p className="mt-1 text-xs text-white/70">
                          {b.products.filter((p) => p.category === c).length} products · Shop now →
                        </p>
                      </div>
                      <ArrowUpRight className="size-4 text-white/80" />
                    </button>
                  ))}
                </div>
              ) : useBento ? (
                <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
                  {b.categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        b.setCategory(c);
                        b.onJump();
                      }}
                      className="flex flex-col justify-between rounded-2xl border border-sf-border bg-sf-secondary p-5 text-left transition hover:-translate-y-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded-full border border-sf-border bg-sf-surface px-2.5 py-0.5 text-xs font-medium text-sf-text">
                          ( {c.toLowerCase()} )
                        </span>
                        <ArrowUpRight className="size-4 text-sf-primary" />
                      </div>
                      <span className="mt-6 text-xs text-sf-muted">
                        {b.products.filter((p) => p.category === c).length} products
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
                  {b.categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        b.setCategory(c);
                        b.onJump();
                      }}
                      className={`rounded-sf p-5 text-left font-medium ${CARD[t.grid.cardStyle]} ${HOVER_CARD[t.grid.hoverEffect]} hover:text-sf-primary`}
                    >
                      {c}
                      <span className="block text-xs text-sf-muted">
                        {b.products.filter((p) => p.category === c).length} products
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <p className={useDarkStrip ? "text-white/70" : "text-sf-muted"}>
                Categories appear here once products have one.
              </p>
            )}
          </div>
        </div>
      );
    }

    case "banner": {
      const isSplitEditorial =
        bp === "beauty_editorial" ||
        bp === "botanical_clean" ||
        bp === "lavender_story" ||
        bp === "obsidian_atelier" ||
        bp === "linen_lookbook" ||
        bp === "street_bold" ||
        bp === "urban_concrete";

      if (isSplitEditorial) {
        return (
          <div className={`mx-auto max-w-6xl px-5 ${py}`}>
            <div
              className="grid overflow-hidden rounded-sf border border-sf-border bg-sf-secondary @2xl:grid-cols-2"
              style={{ color: readableOn(t.colors.secondary || t.colors.surface) }}
            >
              <div className="flex flex-col justify-center p-8 @2xl:p-12">
                <p className="text-xs font-bold uppercase tracking-widest opacity-80">LIMITED TIME OFFER</p>
                <h2 className="sf-heading mt-2 text-2xl font-bold @2xl:text-3xl">{s.title}</h2>
                {s.body && <p className="mt-3 text-sm leading-relaxed opacity-85">{s.body}</p>}
                {s.ctaLabel && (
                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={() => b.onCta(s.ctaHref)}
                      className={`inline-flex h-11 items-center gap-2 ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 text-sm font-semibold text-sf-on-primary`}
                    >
                      {s.ctaLabel} <ArrowUpRight className="size-4" />
                    </button>
                  </div>
                )}
              </div>
              <div className="relative min-h-52 bg-sf-primary/10">
                {img ? (
                  <img src={img} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center p-8 text-center">
                    <div>
                      <p className="sf-heading text-3xl font-bold text-sf-primary">{b.storeName}</p>
                      <p className="mt-1 text-xs text-sf-muted">Curated Seasonal Edit</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="relative overflow-hidden bg-sf-accent text-sf-on-accent">
          {img && <img src={img} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover opacity-20" />}
          <div className="relative mx-auto flex max-w-6xl flex-col items-start gap-2 px-5 py-10 @2xl:flex-row @2xl:items-center @2xl:justify-between">
            <div>
              <h2 className="text-2xl font-semibold">{s.title}</h2>
              {s.body && <p className="mt-1 opacity-90">{s.body}</p>}
            </div>
            {s.ctaLabel && (
              <button
                type="button"
                onClick={() => b.onCta(s.ctaHref)}
                className={`inline-flex h-11 items-center ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 font-medium text-sf-on-primary`}
              >
                {s.ctaLabel}
              </button>
            )}
          </div>
        </div>
      );
    }

    case "text":
      return (
        <div className={`mx-auto max-w-3xl px-5 ${py}`}>
          {s.title && <h2 className="text-2xl font-semibold">{s.title}</h2>}
          {img && <img src={img} alt="" loading="lazy" decoding="async" className="mt-6 w-full rounded-sf object-cover" />}
          <p className="mt-4 whitespace-pre-line text-sf-muted">{s.body}</p>
          {ctaBtn}
        </div>
      );

    case "testimonials":
      return (
        <div className={`mx-auto max-w-6xl px-5 ${py}`}>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            {s.title && <h2 className="text-2xl font-semibold">{s.title}</h2>}
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-sf-primary">
              <Star className="size-3.5 fill-current" /> 4.9 / 5 Verified Store Rating
            </div>
          </div>
          <div className="grid gap-4 @2xl:grid-cols-3">
            {s.items.map((i, idx) => (
              <figure key={i.id} className={`rounded-sf p-5 ${CARD[t.grid.cardStyle]}`}>
                {bp === "espresso_pillars" && (
                  <span className="mb-2 inline-block font-mono text-xs font-bold text-sf-primary">0{idx + 1}</span>
                )}
                <blockquote className="text-sm leading-relaxed">“{i.body}”</blockquote>
                <figcaption className="mt-3 text-sm font-semibold text-sf-primary">{i.title}</figcaption>
              </figure>
            ))}
          </div>
          {!s.items.length && <p className="text-sf-muted">Add customer quotes in the designer.</p>}
        </div>
      );

    case "faq":
      return (
        <div className={`mx-auto max-w-3xl px-5 ${py}`}>
          {s.title && <h2 className="mb-6 text-2xl font-semibold">{s.title}</h2>}
          <div className="divide-y divide-sf-border border-y border-sf-border">
            {s.items.map((i) => (
              <details key={i.id} className="group py-4">
                <summary className="cursor-pointer list-none font-medium">{i.title}</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-sf-muted">{i.body}</p>
              </details>
            ))}
          </div>
          {!s.items.length && <p className="text-sf-muted">Add questions and answers in the designer.</p>}
        </div>
      );

    case "contact": {
      const f = t.footer;
      return (
        <div className={`mx-auto max-w-6xl px-5 ${py}`}>
          <h2 className="text-2xl font-semibold">{s.title || "Contact us"}</h2>
          {s.body && <p className="mt-2 text-sf-muted">{s.body}</p>}
          <ul className="mt-5 grid gap-3 text-sm @2xl:grid-cols-3">
            {f.phone && (
              <li className="flex items-center gap-2">
                <Phone className="size-4 text-sf-primary" />
                <a href={`tel:${f.phone}`}>{f.phone}</a>
              </li>
            )}
            {f.email && (
              <li className="flex items-center gap-2">
                <Mail className="size-4 text-sf-primary" />
                <a href={`mailto:${f.email}`}>{f.email}</a>
              </li>
            )}
            {f.socials.whatsapp && (
              <li className="flex items-center gap-2">
                <MessageCircle className="size-4 text-sf-primary" />
                <a href={`https://wa.me/${f.socials.whatsapp}`} target="_blank" rel="noreferrer">
                  WhatsApp us
                </a>
              </li>
            )}
            {f.address && (
              <li className="flex items-center gap-2 @2xl:col-span-3">
                <MapPin className="size-4 shrink-0 text-sf-primary" />
                {f.address}
              </li>
            )}
          </ul>
          {!f.phone && !f.email && !f.address && !f.socials.whatsapp && (
            <p className="mt-3 text-sm text-sf-muted">Add your phone, email or address in the footer settings.</p>
          )}
        </div>
      );
    }
  }
}

function ProductGrid({
  section,
  list,
  b,
  activeCategory,
  isFeatured,
}: {
  section: ThemeSection;
  list: SFProduct[];
  b: BlockProps;
  activeCategory: string | null;
  isFeatured?: boolean;
}) {
  const g = b.theme.grid;
  const f = b.theme.fonts;
  const py = SECTION_PY[b.theme.layout.sectionSpacing];
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<"featured" | "price-asc" | "price-desc">("featured");
  const railRef = useRef<HTMLUListElement>(null);
  const sorted = useMemo(() => {
    if (isFeatured || sort === "featured") return list;
    return [...list].sort((x, y) => (sort === "price-asc" ? x.price - y.price : y.price - x.price));
  }, [list, sort, isFeatured]);
  const perPage = isFeatured ? section.limit : g.perPage;
  const isCarousel = g.layout === "carousel";
  const isList = g.layout === "list" && !isFeatured;
  const isCompact = g.cardDensity === "compact" || (!isList && g.columnsMobile >= 2);
  const shown = isCarousel ? sorted : sorted.slice(0, page * perPage);
  const showFilterBar = !isFeatured && !section.category && b.categories.length > 0;

  function slideCarousel(dir: -1 | 1) {
    const el = railRef.current;
    if (!el) return;
    const distance = Math.max(240, Math.round(el.clientWidth * 0.8));
    el.scrollBy({ left: dir * distance, behavior: "smooth" });
  }

  const desktopGap = isCompact ? "gap-2.5 sm:gap-3.5" : "gap-4 sm:gap-5";
  const carouselCardWidth =
    g.columnsDesktop >= 5
      ? "w-[46.5%] shrink-0 snap-start @lg:w-[31.5%] @3xl:w-[19%]"
      : g.columnsDesktop === 4
        ? "w-[46.5%] shrink-0 snap-start @lg:w-[31.5%] @3xl:w-[23.8%]"
        : g.columnsDesktop === 2
          ? "w-[46.5%] shrink-0 snap-start @lg:w-[48.5%]"
          : "w-[46.5%] shrink-0 snap-start @lg:w-[31.5%]";

  return (
    <div className={`mx-auto max-w-6xl px-4 sm:px-5 ${py}`}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>{section.title && <h2 className="text-xl font-semibold sm:text-2xl">{section.title}</h2>}</div>
        <div className="flex flex-wrap items-center gap-2">
          {activeCategory && (
            <button
              type="button"
              onClick={() => b.setCategory(null)}
              className="inline-flex items-center gap-1 rounded-full border border-sf-border px-3 py-1 text-sm"
            >
              {activeCategory}
              <XIcon className="size-3" aria-label="Clear category" />
            </button>
          )}
          {!isFeatured && list.length > 1 && (
            <select
              aria-label="Sort products"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as typeof sort);
                setPage(1);
              }}
              className="h-9 rounded-sf border border-sf-border bg-sf-surface px-3 text-xs font-medium text-sf-text outline-none focus:border-sf-primary"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          )}
          {isCarousel && shown.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => slideCarousel(-1)}
                aria-label="Previous products"
                className="inline-flex size-8 items-center justify-center rounded-full border border-sf-border bg-sf-surface text-sf-text transition-colors hover:border-sf-primary"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => slideCarousel(1)}
                aria-label="Next products"
                className="inline-flex size-8 items-center justify-center rounded-full border border-sf-border bg-sf-surface text-sf-text transition-colors hover:border-sf-primary"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>
      {showFilterBar && (
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          <button
            type="button"
            onClick={() => {
              b.setCategory(null);
              setPage(1);
            }}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              !activeCategory
                ? "border-sf-primary bg-sf-primary text-sf-on-primary"
                : "border-sf-border bg-sf-surface text-sf-text hover:border-sf-primary"
            }`}
          >
            All products
          </button>
          {b.categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                b.setCategory(c === activeCategory ? null : c);
                setPage(1);
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeCategory === c
                  ? "border-sf-primary bg-sf-primary text-sf-on-primary"
                  : "border-sf-border bg-sf-surface text-sf-text hover:border-sf-primary"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      {!sorted.length ? (
        <p className="py-10 text-center text-sf-muted">
          {b.products.length ? "No products match." : "This shop has no products yet."}
        </p>
      ) : (
        <ul
          ref={railRef}
          className={
            isCarousel
              ? `flex snap-x snap-mandatory overflow-x-auto pb-2 [scrollbar-width:thin] ${desktopGap}`
              : isList
                ? "grid gap-3"
                : `grid grid-cols-[repeat(var(--cols-m),minmax(0,1fr))] ${desktopGap} @lg:grid-cols-2 @3xl:grid-cols-[repeat(var(--cols-d),minmax(0,1fr))]`
          }
          style={
            isList || isCarousel
              ? undefined
              : ({ "--cols-m": g.columnsMobile, "--cols-d": g.columnsDesktop } as CSSProperties)
          }
        >
          {shown.map((p) => (
            <li
              key={p.id}
              className={`flex ${
                isCarousel
                  ? `flex-col ${carouselCardWidth}`
                  : isList
                    ? "flex-row items-center gap-3 p-2.5 sm:gap-4 sm:p-3"
                    : "flex-col"
              } overflow-hidden rounded-sf transition-all ${CARD[g.cardStyle]} ${HOVER_CARD[g.hoverEffect]}`}
            >
              <button
                type="button"
                onClick={() => b.onView(p)}
                className={`relative block text-left ${
                  isList ? (isCompact ? "w-20 shrink-0 overflow-hidden rounded-sf sm:w-28" : "w-28 shrink-0 overflow-hidden rounded-sf sm:w-36") : ""
                }`}
                aria-label={`View ${p.title}`}
              >
                <ProductImage p={p} images={b.images} theme={b.theme} />
                {g.showSaleBadge && p.compare_at_price !== null && p.compare_at_price > p.price && (
                  <span
                    className={`absolute rounded-full bg-sf-accent font-semibold text-sf-on-accent ${
                      isCompact ? "left-2 top-2 px-2 py-0.5 text-[10px]" : "left-3 top-3 px-2.5 py-1 text-xs"
                    }`}
                  >
                    {Math.round((1 - p.price / p.compare_at_price) * 100)}% off
                  </span>
                )}
                {p.available <= 0 ? (
                  <span
                    className={`absolute rounded-full bg-black/75 font-medium text-white ${
                      isCompact ? "right-2 top-2 px-2 py-0.5 text-[10px]" : "right-3 top-3 px-2.5 py-1 text-[11px]"
                    }`}
                  >
                    Out of stock
                  </span>
                ) : p.available <= 5 ? (
                  <span
                    className={`absolute rounded-full bg-sf-surface/90 font-medium text-sf-text shadow-sm ${
                      isCompact ? "right-2 top-2 px-2 py-0.5 text-[10px]" : "right-3 top-3 px-2.5 py-1 text-[11px]"
                    }`}
                  >
                    Only {p.available} left
                  </span>
                ) : (
                  <span className="pointer-events-none absolute right-2 top-2 hidden rounded-full bg-sf-surface/85 p-1 text-sf-muted @lg:inline-flex">
                    <Heart className="size-3" />
                  </span>
                )}
              </button>
              <div
                className={`flex flex-1 flex-col ${isCompact ? "gap-1.5" : "gap-2"} ${
                  isList
                    ? "min-w-0 py-0.5"
                    : g.cardStyle === "flat"
                      ? isCompact
                        ? "pt-2"
                        : "pt-3"
                      : isCompact
                        ? "p-2.5 sm:p-3.5"
                        : "p-4"
                }`}
              >
                {p.category && (
                  <p className={`truncate uppercase tracking-wide text-sf-muted ${isCompact ? "text-[10px]" : "text-xs"}`}>
                    {p.category}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => b.onView(p)}
                  className={`text-left leading-snug ${isCompact ? "text-xs sm:text-sm" : TITLE_SIZE[f.productTitleSize]} ${TITLE_WEIGHT[f.productTitleWeight]} ${CLAMP[g.titleLines as 1 | 2 | 3]}`}
                >
                  {p.title}
                </button>
                {isList && p.description && <p className="line-clamp-2 text-xs text-sf-muted">{p.description}</p>}
                {p.variants && p.variants.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {p.variants.slice(0, 3).map((v) => {
                      const active = (b.selectedVariants?.[p.id] ?? p.variants![0]) === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => b.onSelectVariant?.(p.id, v)}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                            active
                              ? "border-sf-primary bg-sf-primary/12 text-sf-primary"
                              : "border-sf-border bg-sf-bg text-sf-muted hover:border-sf-primary"
                          }`}
                        >
                          {v}
                        </button>
                      );
                    })}
                    {p.variants.length > 3 && (
                      <button
                        type="button"
                        onClick={() => b.onView(p)}
                        className="text-[10px] font-medium text-sf-muted underline-offset-2 hover:underline"
                      >
                        +{p.variants.length - 3}
                      </button>
                    )}
                  </div>
                )}
                <div className={`mt-auto flex flex-wrap items-center justify-between gap-1.5 ${isCompact ? "pt-1" : "pt-2"}`}>
                  <Price p={p} theme={b.theme} compact={isCompact} />
                  <div className="flex items-center gap-1">
                    <QtyControl p={p} theme={b.theme} qty={b.cart[p.id] ?? 0} onSetQty={b.onSetQty} compact />
                    {b.onBuyNow && p.available > 0 && (
                      <button
                        type="button"
                        onClick={() => b.onBuyNow?.(p, b.selectedVariants?.[p.id] ?? p.variants?.[0])}
                        className={`inline-flex ${isCompact ? "h-8 px-2 text-[11px] sm:h-9 sm:px-2.5 sm:text-xs" : "h-9 px-3 text-xs"} items-center ${BTN_SHAPE[g.buttonShape]} border border-sf-primary font-semibold text-sf-primary transition hover:bg-sf-primary hover:text-sf-on-primary`}
                      >
                        Buy Now
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!isFeatured && !isCarousel && shown.length < sorted.length && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setPage((n) => n + 1)}
            className={`h-11 ${BTN_SHAPE[g.buttonShape]} border border-sf-border px-6 font-medium transition-colors hover:border-sf-primary`}
          >
            Show more ({sorted.length - shown.length})
          </button>
        </div>
      )}
    </div>
  );
}

function ProductImage({ p, images, theme }: { p: SFProduct; images: Record<string, string>; theme: Theme }) {
  const url = p.image_path ? images[p.image_path] : null;
  const [broken, setBroken] = useState(false);
  const zoom = theme.grid.hoverEffect === "zoom" ? "transition-transform duration-300 group-hover:scale-105" : "";
  return (
    <div
      className={`${SHAPE[theme.grid.imageShape]} w-full overflow-hidden bg-[#F2F9F4]`}
      style={{ backgroundColor: "var(--sf-img-bg, #F2F9F4)" }}
    >
      {url && !broken ? (
        <img
          src={url}
          alt={p.title}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className={`size-full ${theme.grid.imageFit === "cover" ? "object-cover" : "object-contain"} ${zoom}`}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-sf-muted">
          <ShoppingBag className="size-8 opacity-40" aria-hidden />
        </div>
      )}
    </div>
  );
}

function Price({ p, theme, large, compact }: { p: SFProduct; theme: Theme; large?: boolean; compact?: boolean }) {
  const sale = p.compare_at_price !== null && p.compare_at_price > p.price;
  const ps = theme.grid.priceStyle;
  const cls = large
    ? "text-2xl font-semibold"
    : ps === "accent"
      ? `${compact ? "text-xs sm:text-sm" : ""} font-semibold text-sf-primary`
      : ps === "pill"
        ? `inline-flex items-center rounded-full px-2 py-0.5 ${compact ? "text-xs" : "text-sm"} font-semibold`
        : `${compact ? "text-xs sm:text-sm" : ""} font-semibold`;
  const pillStyle = !large && ps === "pill" ? { backgroundColor: "var(--sf-secondary)" } : undefined;
  return (
    <span className={cls} style={pillStyle}>
      {formatMoney(p.price)}
      {sale && theme.grid.showSaleBadge && (
        <s className="ml-1.5 text-[11px] font-normal text-sf-muted">{formatMoney(p.compare_at_price!)}</s>
      )}
    </span>
  );
}

function QtyControl({
  p,
  theme,
  qty,
  onSetQty,
  compact,
  addLabel = "Add",
}: {
  p: SFProduct;
  theme: Theme;
  qty: number;
  onSetQty: (p: SFProduct, q: number) => void;
  compact?: boolean;
  addLabel?: string;
}) {
  const shape = BTN_SHAPE[theme.grid.buttonShape];
  const bs = theme.grid.buttonStyle;
  const style: CSSProperties | undefined =
    bs === "solid"
      ? { backgroundColor: "var(--sf-btn-bg)", color: "var(--sf-btn-fg)" }
      : bs === "outline"
        ? { border: "1px solid var(--sf-btn-bg)", color: "var(--sf-btn-bg)", backgroundColor: "transparent" }
        : { backgroundColor: "var(--sf-secondary)", color: "var(--sf-text)" };
  if (p.available <= 0) return <span className="text-xs text-sf-muted">Out of stock</span>;
  if (qty > 0)
    return (
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Remove one ${p.title}`}
          onClick={() => onSetQty(p, qty - 1)}
          className={`inline-flex ${compact ? "size-7 sm:size-8" : "size-9"} items-center justify-center ${shape} border border-sf-border`}
        >
          <Minus className="size-3.5" />
        </button>
        <span className="w-5 text-center text-xs sm:text-sm" aria-live="polite">
          {qty}
        </span>
        <button
          type="button"
          aria-label={`Add one ${p.title}`}
          disabled={qty >= p.available}
          onClick={() => onSetQty(p, qty + 1)}
          className={`inline-flex ${compact ? "size-7 sm:size-8" : "size-9"} items-center justify-center ${shape} border border-sf-border disabled:opacity-40`}
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    );
  return (
    <button
      type="button"
      onClick={() => onSetQty(p, 1)}
      style={style}
      className={`inline-flex items-center gap-1 ${shape} font-medium transition-opacity hover:opacity-90 ${
        compact ? "h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm" : "h-11 px-6"
      }`}
    >
      <Plus className="size-3.5 sm:size-4" />
      {addLabel}
    </button>
  );
}

function Footer({
  theme,
  storeName,
  preview,
  blueprint,
  onPage,
}: {
  theme: Theme;
  storeName: string;
  preview: boolean;
  blueprint: TemplateBlueprintId;
  onPage: (slug: string) => void;
}) {
  const f = theme.footer;
  const socials = (
    [
      ["instagram", Instagram, "Instagram"],
      ["facebook", Facebook, "Facebook"],
      ["youtube", Youtube, "YouTube"],
      ["x", XIcon, "X"],
    ] as const
  )
    .map(([k, Icon, label]) => ({ href: safeHref(f.socials[k]), Icon, label }))
    .filter((s) => s.href);
  const year = new Date().getFullYear();
  const links = f.links.map((l) => ({ ...l, href: safeHref(l.url) })).filter((l) => l.href);
  const pages = theme.pages.filter((p) => p.showInFooter);
  const pageLink = (p: (typeof pages)[number], cls: string) => (
    <button key={p.id} type="button" onClick={() => onPage(p.slug)} className={cls}>
      {p.title}
    </button>
  );
  const baseCopy = f.copyright.trim() || `© ${year} ${storeName}`;
  const copyText = /storva/i.test(baseCopy) ? baseCopy : `${baseCopy} · Powered by STORVA`;
  const useDarkFooter =
    blueprint === "marketplace_carousel" ||
    blueprint === "athletic_drops" ||
    blueprint === "fresh_deals" ||
    blueprint === "linen_lookbook" ||
    blueprint === "urban_concrete";
  const copy = <p className={`text-xs ${useDarkFooter ? "text-white/75" : "text-sf-muted"}`}>{copyText}</p>;
  const a = (href: string) =>
    preview ? { href: undefined } : { href, target: href.startsWith("http") ? "_blank" : undefined, rel: "noreferrer" };

  if (f.style === "simple")
    return (
      <footer className="border-t border-sf-border bg-sf-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6">
          {copy}
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {pages.map((p) => pageLink(p, "hover:text-sf-primary"))}
            {links.map((l) => (
              <a key={l.id} {...a(l.href!)} className="hover:text-sf-primary">
                {l.label}
              </a>
            ))}
            {socials.map((s) => (
              <a key={s.label} {...a(s.href!)} aria-label={s.label} className="hover:text-sf-primary">
                <s.Icon className="size-4" />
              </a>
            ))}
          </div>
        </div>
      </footer>
    );

  return (
    <footer
      className={`border-t ${useDarkFooter ? "border-white/10 text-white" : "border-sf-border bg-sf-surface"}`}
      style={useDarkFooter ? { backgroundColor: "var(--sf-primary)" } : undefined}
    >
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 @2xl:grid-cols-3">
        <div>
          <p className="sf-heading text-lg font-bold">{storeName}</p>
          {f.about && <p className={`mt-2 text-sm ${useDarkFooter ? "text-white/80" : "text-sf-muted"}`}>{f.about}</p>}
          {socials.length > 0 && (
            <div className="mt-4 flex gap-3">
              {socials.map((s) => (
                <a
                  key={s.label}
                  {...a(s.href!)}
                  aria-label={s.label}
                  className={`inline-flex size-9 items-center justify-center rounded-full border ${
                    useDarkFooter ? "border-white/25 text-white hover:bg-white/10" : "border-sf-border hover:text-sf-primary"
                  }`}
                >
                  <s.Icon className="size-4" />
                </a>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="font-semibold">Contact</p>
          <ul className={`mt-2 grid gap-1.5 text-sm ${useDarkFooter ? "text-white/80" : "text-sf-muted"}`}>
            {f.phone && <li>{f.phone}</li>}
            {f.email && <li>{f.email}</li>}
            {f.socials.whatsapp && <li>WhatsApp: +{f.socials.whatsapp}</li>}
            {f.address && <li>{f.address}</li>}
            {!f.phone && !f.email && !f.address && !f.socials.whatsapp && <li>—</li>}
          </ul>
        </div>
        <div>
          <p className="font-semibold">Links</p>
          <ul className="mt-2 grid gap-1.5 text-sm">
            {pages.map((p) => (
              <li key={p.id}>
                {pageLink(p, `text-left ${useDarkFooter ? "text-white/80 hover:text-white" : "text-sf-muted hover:text-sf-primary"}`)}
              </li>
            ))}
            {links.map((l) => (
              <li key={l.id}>
                <a {...a(l.href!)} className={useDarkFooter ? "text-white/80 hover:text-white" : "text-sf-muted hover:text-sf-primary"}>
                  {l.label}
                </a>
              </li>
            ))}
            {!links.length && !pages.length && <li className={useDarkFooter ? "text-white/60" : "text-sf-muted"}>—</li>}
          </ul>
        </div>
      </div>
      <div className={`mx-auto max-w-6xl border-t px-5 py-4 ${useDarkFooter ? "border-white/15" : "border-sf-border"}`}>{copy}</div>
    </footer>
  );
}
