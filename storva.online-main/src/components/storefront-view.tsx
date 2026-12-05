import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ShoppingBag, Search, Menu, Minus, Plus, Instagram, Facebook, Youtube, MessageCircle, Mail, Phone, MapPin, X as XIcon, Store, ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { googleFontsHref, readableOn, safeHref, type Theme, type ThemeSection, type NavLink } from "@/lib/theme-rules";
import { formatMoney } from "@/lib/order-rules";

export type SFProduct = { id: string; title: string; description: string; price: number; compare_at_price: number | null; category: string | null; image_path: string | null; available: number };
export type SelectTarget = string; // section id, "header" or "footer"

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
  afterSections?: ReactNode;
  onSetQty: (p: SFProduct, qty: number) => void;
  onProductView?: (p: SFProduct) => void;
  notice?: ReactNode;
  /** Slug of the shop page being shown (About, policies…), or null for the main shop. */
  page?: string | null;
  onPage?: (slug: string | null) => void;
};

const RADIUS = { none: "0px", small: "0.5rem", large: "1.25rem" } as const;
const SHAPE = { square: "aspect-square", portrait: "aspect-[3/4]", landscape: "aspect-[4/3]" } as const;
const CLAMP = { 1: "line-clamp-1", 2: "line-clamp-2", 3: "line-clamp-3" } as const;
const CARD = { bordered: "border border-sf-border bg-sf-surface", shadow: "bg-sf-surface [box-shadow:var(--sf-card-shadow)]", flat: "bg-transparent" } as const;
const SHADOWS = { none: "none", soft: "0 4px 16px -4px rgb(0 0 0 / 0.08)", elevated: "0 14px 32px -10px rgb(0 0 0 / 0.16)" } as const;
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
  const activePage = props.page ? theme.pages.find(p => p.slug === props.page) ?? null : null;
  const categories = useMemo(() => [...new Set(products.map(p => p.category).filter((c): c is string => !!c))].sort(), [products]);

  const selectable = (target: SelectTarget) => preview && onSelect
    ? { className: `sf-selectable ${selected === target ? "sf-selected" : ""}`, onClickCapture: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); onSelect(target); } }
    : { className: "" };

  function scrollTo(id: string) {
    if (preview) return;
    document.getElementById(`sf-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function followLink(link: NavLink) {
    setMenuOpen(false);
    if (link.type === "section") { if (activePage) { props.onPage?.(null); setTimeout(() => scrollTo(link.target), 50); } else scrollTo(link.target); }
    else if (link.type === "page") props.onPage?.(link.target);
    else if (link.type === "category") { props.onPage?.(null); setCategory(link.target || null); const first = theme.sections.find(s => s.type === "products" && s.enabled); if (first) scrollTo(first.id); }
    else if (!preview) { const h = safeHref(link.target); if (h) window.open(h, "_blank", "noopener,noreferrer"); }
  }
  function cta(hrefValue: string) {
    const h = safeHref(hrefValue);
    if (!h || preview) return;
    if (h.startsWith("#")) scrollTo(h.slice(1)); else window.location.href = h;
  }
  function viewProduct(p: SFProduct) { setDetail(p); props.onProductView?.(p); }

  const logo = theme.header.showLogo && theme.header.logoPath ? images[theme.header.logoPath] : null;
  const h = theme.header;
  const navLinks = theme.nav.links;
  const logoClass = `${LOGO_HEIGHT[h.logoSize ?? "md"]} w-auto max-w-[10rem] object-contain`;
  const brand = <span className="flex min-w-0 items-center gap-2.5">{logo ? <img src={logo} alt={props.storeName} decoding="async" className={logoClass} /> : <Store className="size-6 shrink-0 text-sf-primary" aria-hidden />}{(h.showStoreName !== false || !logo) && <span className="sf-heading truncate text-xl font-bold">{props.storeName}</span>}</span>;
  const effectiveHeaderStyle = h.logoPosition === "center" && h.style === "classic" ? "centered" : h.style;
  const cartButton = h.showCart && <button type="button" onClick={props.onOpenCart} aria-label={`Cart, ${props.cartCount} items`} className={`inline-flex h-10 items-center gap-2 ${BTN_SHAPE[theme.grid.buttonShape]} bg-sf-primary px-4 text-sm font-medium text-sf-on-primary shadow-sm transition-opacity hover:opacity-90`}><ShoppingBag className="size-4" />{props.cartCount > 0 ? `${props.cartCount} · ${formatMoney(props.cartTotal)}` : "Cart"}</button>;
  const searchButton = h.showSearch && <button type="button" aria-label="Search products" onClick={() => setSearchOpen(o => !o)} className="inline-flex size-10 items-center justify-center rounded-sf text-sf-text hover:bg-sf-border"><Search className="size-5" /></button>;
  const nav = navLinks.length > 0 && (theme.nav.style === "bar"
    ? <nav aria-label="Shop menu" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">{navLinks.map(l => <button key={l.id} type="button" onClick={() => followLink(l)} className="text-sf-text hover:text-sf-primary">{l.label}</button>)}</nav>
    : <div className="relative"><button type="button" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)} className="inline-flex size-10 items-center justify-center rounded-sf hover:bg-sf-border"><Menu className="size-5" /></button>
        {menuOpen && <nav aria-label="Shop menu" className="absolute left-0 top-11 z-30 grid min-w-48 rounded-sf border border-sf-border bg-sf-surface p-2 shadow-lg">{navLinks.map(l => <button key={l.id} type="button" onClick={() => followLink(l)} className="rounded-sf px-3 py-2 text-left text-sm hover:bg-sf-border">{l.label}</button>)}</nav>}</div>);

  return <div className="storefront @container min-h-full" style={themeStyle(theme)} data-scale={theme.fonts.scale}>
    <link rel="stylesheet" href={googleFontsHref(theme.fonts)} precedence="default" />
    <div {...selectable("header")} className={`${selectable("header").className} ${h.sticky && !preview ? "sticky top-0 z-20" : ""}`}>
      {h.announcement.enabled && h.announcement.text && <p className="bg-sf-accent px-4 py-2 text-center text-sm font-medium text-sf-on-accent">{h.announcement.href && safeHref(h.announcement.href) && !preview ? <a href={safeHref(h.announcement.href)!} className="underline-offset-4 hover:underline">{h.announcement.text}</a> : h.announcement.text}</p>}
      <header className="border-b border-sf-border bg-sf-surface/95 backdrop-blur supports-[backdrop-filter]:bg-sf-surface/85">
        {effectiveHeaderStyle === "centered"
          ? <div className="mx-auto grid max-w-6xl gap-3 px-5 py-4"><div className="flex items-center justify-between gap-3"><div className="w-28 flex items-center gap-1">{theme.nav.style === "menu" ? nav : searchButton}{props.accountAction}</div><div className="flex justify-center">{brand}</div><div className="flex w-28 justify-end">{cartButton}</div></div>{theme.nav.style === "bar" && navLinks.length > 0 && <div className="flex justify-center">{nav}</div>}{theme.nav.style === "menu" && h.showSearch && <div className="flex justify-center">{searchButton}</div>}</div>
          : <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3"><div className="flex min-w-0 items-center gap-6">{theme.nav.style === "menu" && nav}{brand}{h.style === "classic" && theme.nav.style === "bar" && <div className="hidden @2xl:block">{nav}</div>}</div><div className="flex items-center gap-1.5">{h.style === "minimal" && theme.nav.style === "bar" && <div className="mr-3 hidden @2xl:block">{nav}</div>}{searchButton}{props.accountAction}{cartButton}</div>{theme.nav.style === "bar" && navLinks.length > 0 && <div className="w-full @2xl:hidden">{nav}</div>}</div>}
        {searchOpen && <div className="mx-auto max-w-6xl px-5 pb-4"><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search products" aria-label="Search products" className="h-11 w-full rounded-sf border border-sf-border bg-sf-bg px-4 text-sf-text outline-none focus:border-sf-primary" /></div>}
      </header>
    </div>

    <main>
      {props.notice && <div className="mx-auto max-w-6xl px-5 pt-6">{props.notice}</div>}
      {activePage ? <article id="sf-page" className="mx-auto max-w-3xl px-5 py-12">
        <button type="button" onClick={() => props.onPage?.(null)} className="mb-6 inline-flex items-center gap-1 text-sm text-sf-primary"><ArrowLeft className="size-4" />Back to shop</button>
        <h1 className="text-3xl font-bold">{activePage.title}</h1>
        <div className="mt-6 grid gap-4 leading-relaxed">{activePage.body.split(/\n{2,}/).filter(Boolean).map((para, i) => <p key={i} className="whitespace-pre-line text-sf-text">{para}</p>)}</div>
      </article>
      : theme.sections.filter(s => s.enabled).map(s => <section key={s.id} id={`sf-${s.id}`} {...selectable(s.id)} className={`${selectable(s.id).className} ${ANIM_CLASS[theme.layout.animation]}`}>
        <SectionBlock section={s} {...props} query={query} category={category} setCategory={setCategory} categories={categories} onCta={cta} onView={viewProduct} onJump={() => { const first = theme.sections.find(x => (x.type === "products" || x.type === "featured") && x.enabled); if (first) scrollTo(first.id); }} />
      </section>)}
      {!activePage && !theme.sections.some(s => s.enabled) && <p className="py-24 text-center text-sf-muted">This shop is being set up.</p>}
      {props.afterSections}
    </main>

    <div {...selectable("footer")}><Footer theme={theme} storeName={props.storeName} preview={preview} onPage={slug => { props.onPage?.(slug); if (!preview) window.scrollTo({ top: 0 }); }} /></div>

    <Dialog open={!!detail} onOpenChange={o => !o && setDetail(null)}>
      <DialogContent className="storefront max-h-[90vh] overflow-y-auto sm:max-w-2xl" style={themeStyle(theme)}>
        {detail && <>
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
              <p className="whitespace-pre-line text-sm leading-relaxed text-sf-muted">{detail.description || "No description yet."}</p>
              <div className="pt-1">
                <QtyControl p={detail} theme={theme} qty={props.cart[detail.id] ?? 0} onSetQty={props.onSetQty} />
              </div>
            </div>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}

type BlockProps = Props & { section: ThemeSection; query: string; category: string | null; setCategory: (c: string | null) => void; categories: string[]; onCta: (h: string) => void; onView: (p: SFProduct) => void; onJump: () => void };

function SectionBlock(b: BlockProps) {
  const s = b.section, t = b.theme;
  const py = SECTION_PY[t.layout.sectionSpacing];
  const img = s.imagePath ? b.images[s.imagePath] : null;
  const ctaBtn = s.ctaLabel && <button type="button" onClick={() => b.onCta(s.ctaHref)} className={`mt-6 inline-flex h-11 items-center ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 font-medium text-sf-on-primary transition-opacity hover:opacity-90`}>{s.ctaLabel}</button>;
  switch (s.type) {
    case "hero":
      return <div className="relative overflow-hidden" style={{ backgroundColor: img ? undefined : "var(--sf-secondary)" }}>
        {img && <img src={img} alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover" />}
        <div className={`relative mx-auto max-w-6xl px-5 ${t.layout.sectionSpacing === "compact" ? "py-12 @2xl:py-16" : t.layout.sectionSpacing === "airy" ? "py-20 @2xl:py-28" : "py-16 @2xl:py-24"} ${img ? "text-white" : ""}`} style={img ? { background: "linear-gradient(90deg, rgb(0 0 0 / 0.58), rgb(0 0 0 / 0.12))" } : undefined}>
          <h1 className="max-w-2xl text-4xl font-bold leading-tight @2xl:text-5xl">{s.title || b.storeName}</h1>
          {s.subtitle && <p className={`mt-4 max-w-xl text-lg ${img ? "" : "text-sf-muted"}`}>{s.subtitle}</p>}{ctaBtn}
        </div>
      </div>;
    case "products": {
      const q = b.query.trim().toLowerCase();
      const cat = b.category ?? (s.category || null);
      const list = b.products.filter(p => (!cat || p.category === cat) && (!q || `${p.title} ${p.description} ${p.category ?? ""}`.toLowerCase().includes(q)));
      return <ProductGrid section={s} list={list} b={b} activeCategory={b.category} />;
    }
    case "featured": {
      const picked = s.productIds.length > 0
        ? s.productIds.map(id => b.products.find(p => p.id === id)).filter((p): p is SFProduct => !!p)
        : b.products.slice(0, s.limit);
      return <ProductGrid section={s} list={picked} b={b} activeCategory={null} isFeatured />;
    }
    case "categories":
      return <div className={`mx-auto max-w-6xl px-5 ${py}`}>{s.title && <h2 className="mb-6 text-2xl font-semibold">{s.title}</h2>}
        {b.categories.length ? <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">{b.categories.map(c => <button key={c} type="button" onClick={() => { b.setCategory(c); b.onJump(); }} className={`rounded-sf p-5 text-left font-medium ${CARD[t.grid.cardStyle]} ${HOVER_CARD[t.grid.hoverEffect]} hover:text-sf-primary`}>{c}<span className="block text-xs text-sf-muted">{b.products.filter(p => p.category === c).length} products</span></button>)}</div>
          : <p className="text-sf-muted">Categories appear here once products have one.</p>}</div>;
    case "banner":
      return <div className="relative overflow-hidden bg-sf-accent text-sf-on-accent">{img && <img src={img} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover opacity-20" />}<div className="relative mx-auto flex max-w-6xl flex-col items-start gap-2 px-5 py-10 @2xl:flex-row @2xl:items-center @2xl:justify-between"><div><h2 className="text-2xl font-semibold">{s.title}</h2>{s.body && <p className="mt-1 opacity-90">{s.body}</p>}</div>{s.ctaLabel && <button type="button" onClick={() => b.onCta(s.ctaHref)} className={`inline-flex h-11 items-center ${BTN_SHAPE[t.grid.buttonShape]} bg-sf-primary px-6 font-medium text-sf-on-primary`}>{s.ctaLabel}</button>}</div></div>;
    case "text":
      return <div className={`mx-auto max-w-3xl px-5 ${py}`}>{s.title && <h2 className="text-2xl font-semibold">{s.title}</h2>}{img && <img src={img} alt="" loading="lazy" decoding="async" className="mt-6 w-full rounded-sf object-cover" />}<p className="mt-4 whitespace-pre-line text-sf-muted">{s.body}</p>{ctaBtn}</div>;
    case "testimonials":
      return <div className={`mx-auto max-w-6xl px-5 ${py}`}>{s.title && <h2 className="mb-6 text-2xl font-semibold">{s.title}</h2>}<div className="grid gap-4 @2xl:grid-cols-3">{s.items.map(i => <figure key={i.id} className={`rounded-sf p-5 ${CARD[t.grid.cardStyle]}`}><blockquote className="text-sm">“{i.body}”</blockquote><figcaption className="mt-3 text-sm font-semibold text-sf-primary">{i.title}</figcaption></figure>)}</div>{!s.items.length && <p className="text-sf-muted">Add customer quotes in the designer.</p>}</div>;
    case "faq":
      return <div className={`mx-auto max-w-3xl px-5 ${py}`}>{s.title && <h2 className="mb-6 text-2xl font-semibold">{s.title}</h2>}<div className="divide-y divide-sf-border border-y border-sf-border">{s.items.map(i => <details key={i.id} className="group py-4"><summary className="cursor-pointer list-none font-medium">{i.title}</summary><p className="mt-2 whitespace-pre-line text-sm text-sf-muted">{i.body}</p></details>)}</div>{!s.items.length && <p className="text-sf-muted">Add questions and answers in the designer.</p>}</div>;
    case "contact": {
      const f = t.footer;
      return <div className={`mx-auto max-w-6xl px-5 ${py}`}><h2 className="text-2xl font-semibold">{s.title || "Contact us"}</h2>{s.body && <p className="mt-2 text-sf-muted">{s.body}</p>}
        <ul className="mt-5 grid gap-3 text-sm @2xl:grid-cols-3">{f.phone && <li className="flex items-center gap-2"><Phone className="size-4 text-sf-primary" /><a href={`tel:${f.phone}`}>{f.phone}</a></li>}{f.email && <li className="flex items-center gap-2"><Mail className="size-4 text-sf-primary" /><a href={`mailto:${f.email}`}>{f.email}</a></li>}{f.socials.whatsapp && <li className="flex items-center gap-2"><MessageCircle className="size-4 text-sf-primary" /><a href={`https://wa.me/${f.socials.whatsapp}`} target="_blank" rel="noreferrer">WhatsApp us</a></li>}{f.address && <li className="flex items-center gap-2 @2xl:col-span-3"><MapPin className="size-4 shrink-0 text-sf-primary" />{f.address}</li>}</ul>
        {!f.phone && !f.email && !f.address && !f.socials.whatsapp && <p className="mt-3 text-sm text-sf-muted">Add your phone, email or address in the footer settings.</p>}</div>;
    }
  }
}

function ProductGrid({ section, list, b, activeCategory, isFeatured }: { section: ThemeSection; list: SFProduct[]; b: BlockProps; activeCategory: string | null; isFeatured?: boolean }) {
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

  return <div className={`mx-auto max-w-6xl px-4 sm:px-5 ${py}`}>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>{section.title && <h2 className="text-xl font-semibold sm:text-2xl">{section.title}</h2>}</div>
      <div className="flex flex-wrap items-center gap-2">
        {activeCategory && <button type="button" onClick={() => b.setCategory(null)} className="inline-flex items-center gap-1 rounded-full border border-sf-border px-3 py-1 text-sm">{activeCategory}<XIcon className="size-3" aria-label="Clear category" /></button>}
        {!isFeatured && list.length > 1 && (
          <select aria-label="Sort products" value={sort} onChange={e => { setSort(e.target.value as typeof sort); setPage(1); }} className="h-9 rounded-sf border border-sf-border bg-sf-surface px-3 text-xs font-medium text-sf-text outline-none focus:border-sf-primary">
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        )}
        {isCarousel && shown.length > 1 && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => slideCarousel(-1)} aria-label="Previous products" className="inline-flex size-8 items-center justify-center rounded-full border border-sf-border bg-sf-surface text-sf-text transition-colors hover:border-sf-primary">
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" onClick={() => slideCarousel(1)} aria-label="Next products" className="inline-flex size-8 items-center justify-center rounded-full border border-sf-border bg-sf-surface text-sf-text transition-colors hover:border-sf-primary">
              <ChevronRight className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
    {showFilterBar && (
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <button type="button" onClick={() => { b.setCategory(null); setPage(1); }} className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${!activeCategory ? "border-sf-primary bg-sf-primary text-sf-on-primary" : "border-sf-border bg-sf-surface text-sf-text hover:border-sf-primary"}`}>
          All products
        </button>
        {b.categories.map(c => (
          <button key={c} type="button" onClick={() => { b.setCategory(c === activeCategory ? null : c); setPage(1); }} className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${activeCategory === c ? "border-sf-primary bg-sf-primary text-sf-on-primary" : "border-sf-border bg-sf-surface text-sf-text hover:border-sf-primary"}`}>
            {c}
          </button>
        ))}
      </div>
    )}
    {!sorted.length ? <p className="py-10 text-center text-sf-muted">{b.products.length ? "No products match." : "This shop has no products yet."}</p>
      : <ul
          ref={railRef}
          className={
            isCarousel
              ? `flex snap-x snap-mandatory overflow-x-auto pb-2 [scrollbar-width:thin] ${desktopGap}`
              : isList
                ? "grid gap-3"
                : `grid grid-cols-[repeat(var(--cols-m),minmax(0,1fr))] ${desktopGap} @lg:grid-cols-2 @3xl:grid-cols-[repeat(var(--cols-d),minmax(0,1fr))]`
          }
          style={isList || isCarousel ? undefined : { "--cols-m": g.columnsMobile, "--cols-d": g.columnsDesktop } as CSSProperties}
        >
        {shown.map(p => <li key={p.id} className={`flex ${isCarousel ? `flex-col ${carouselCardWidth}` : isList ? "flex-row items-center gap-3 p-2.5 sm:gap-4 sm:p-3" : "flex-col"} overflow-hidden rounded-sf transition-all ${CARD[g.cardStyle]} ${HOVER_CARD[g.hoverEffect]}`}>
          <button type="button" onClick={() => b.onView(p)} className={`relative block text-left ${isList ? (isCompact ? "w-20 shrink-0 overflow-hidden rounded-sf sm:w-28" : "w-28 shrink-0 overflow-hidden rounded-sf sm:w-36") : ""}`} aria-label={`View ${p.title}`}>
            <ProductImage p={p} images={b.images} theme={b.theme} />
            {g.showSaleBadge && p.compare_at_price !== null && p.compare_at_price > p.price && <span className={`absolute rounded-full bg-sf-accent font-semibold text-sf-on-accent ${isCompact ? "left-2 top-2 px-2 py-0.5 text-[10px]" : "left-3 top-3 px-2.5 py-1 text-xs"}`}>{Math.round((1 - p.price / p.compare_at_price) * 100)}% off</span>}
            {p.available <= 0 ? (
              <span className={`absolute rounded-full bg-black/75 font-medium text-white ${isCompact ? "right-2 top-2 px-2 py-0.5 text-[10px]" : "right-3 top-3 px-2.5 py-1 text-[11px]"}`}>Out of stock</span>
            ) : p.available <= 5 ? (
              <span className={`absolute rounded-full bg-sf-surface/90 font-medium text-sf-text shadow-sm ${isCompact ? "right-2 top-2 px-2 py-0.5 text-[10px]" : "right-3 top-3 px-2.5 py-1 text-[11px]"}`}>Only {p.available} left</span>
            ) : null}
          </button>
          <div className={`flex flex-1 flex-col ${isCompact ? "gap-1.5" : "gap-2"} ${isList ? "min-w-0 py-0.5" : g.cardStyle === "flat" ? (isCompact ? "pt-2" : "pt-3") : isCompact ? "p-2.5 sm:p-3.5" : "p-4"}`}>
            {p.category && <p className={`truncate uppercase tracking-wide text-sf-muted ${isCompact ? "text-[10px]" : "text-xs"}`}>{p.category}</p>}
            <button type="button" onClick={() => b.onView(p)} className={`text-left leading-snug ${isCompact ? "text-xs sm:text-sm" : TITLE_SIZE[f.productTitleSize]} ${TITLE_WEIGHT[f.productTitleWeight]} ${CLAMP[g.titleLines as 1 | 2 | 3]}`}>{p.title}</button>
            {isList && p.description && <p className="line-clamp-2 text-xs text-sf-muted">{p.description}</p>}
            <div className={`mt-auto flex flex-wrap items-center justify-between gap-1.5 ${isCompact ? "pt-1" : "pt-2"}`}><Price p={p} theme={b.theme} compact={isCompact} /><QtyControl p={p} theme={b.theme} qty={b.cart[p.id] ?? 0} onSetQty={b.onSetQty} compact /></div>
          </div>
        </li>)}
      </ul>}
    {!isFeatured && !isCarousel && shown.length < sorted.length && <div className="mt-8 flex justify-center"><button type="button" onClick={() => setPage(n => n + 1)} className={`h-11 ${BTN_SHAPE[g.buttonShape]} border border-sf-border px-6 font-medium transition-colors hover:border-sf-primary`}>Show more ({sorted.length - shown.length})</button></div>}
  </div>;
}

function ProductImage({ p, images, theme }: { p: SFProduct; images: Record<string, string>; theme: Theme }) {
  const url = p.image_path ? images[p.image_path] : null;
  const [broken, setBroken] = useState(false);
  const zoom = theme.grid.hoverEffect === "zoom" ? "transition-transform duration-300 group-hover:scale-105" : "";
  return (
    <div className={`${SHAPE[theme.grid.imageShape]} w-full overflow-hidden bg-[#F2F9F4]`} style={{ backgroundColor: "var(--sf-img-bg, #F2F9F4)" }}>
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
  return <span className={cls} style={pillStyle}>{formatMoney(p.price)}{sale && theme.grid.showSaleBadge && <s className="ml-1.5 text-[11px] font-normal text-sf-muted">{formatMoney(p.compare_at_price!)}</s>}</span>;
}

function QtyControl({ p, theme, qty, onSetQty, compact }: { p: SFProduct; theme: Theme; qty: number; onSetQty: (p: SFProduct, q: number) => void; compact?: boolean }) {
  const shape = BTN_SHAPE[theme.grid.buttonShape];
  const bs = theme.grid.buttonStyle;
  const style: CSSProperties | undefined = bs === "solid"
    ? { backgroundColor: "var(--sf-btn-bg)", color: "var(--sf-btn-fg)" }
    : bs === "outline"
      ? { border: "1px solid var(--sf-btn-bg)", color: "var(--sf-btn-bg)", backgroundColor: "transparent" }
      : { backgroundColor: "var(--sf-secondary)", color: "var(--sf-text)" };
  if (p.available <= 0) return <span className="text-xs text-sf-muted">Out of stock</span>;
  if (qty > 0) return <div className="flex items-center gap-1"><button type="button" aria-label={`Remove one ${p.title}`} onClick={() => onSetQty(p, qty - 1)} className={`inline-flex ${compact ? "size-7 sm:size-8" : "size-9"} items-center justify-center ${shape} border border-sf-border`}><Minus className="size-3.5" /></button><span className="w-5 text-center text-xs sm:text-sm" aria-live="polite">{qty}</span><button type="button" aria-label={`Add one ${p.title}`} disabled={qty >= p.available} onClick={() => onSetQty(p, qty + 1)} className={`inline-flex ${compact ? "size-7 sm:size-8" : "size-9"} items-center justify-center ${shape} border border-sf-border disabled:opacity-40`}><Plus className="size-3.5" /></button></div>;
  return <button type="button" onClick={() => onSetQty(p, 1)} style={style} className={`inline-flex items-center gap-1 ${shape} font-medium transition-opacity hover:opacity-90 ${compact ? "h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm" : "h-11 px-6"}`}><Plus className="size-3.5 sm:size-4" />Add</button>;
}

function Footer({ theme, storeName, preview, onPage }: { theme: Theme; storeName: string; preview: boolean; onPage: (slug: string) => void }) {
  const f = theme.footer;
  const socials = ([["instagram", Instagram, "Instagram"], ["facebook", Facebook, "Facebook"], ["youtube", Youtube, "YouTube"], ["x", XIcon, "X"]] as const)
    .map(([k, Icon, label]) => ({ href: safeHref(f.socials[k]), Icon, label })).filter(s => s.href);
  const year = new Date().getFullYear();
  const links = f.links.map(l => ({ ...l, href: safeHref(l.url) })).filter(l => l.href);
  const pages = theme.pages.filter(p => p.showInFooter);
  const pageLink = (p: (typeof pages)[number], cls: string) => <button key={p.id} type="button" onClick={() => onPage(p.slug)} className={cls}>{p.title}</button>;
  const baseCopy = f.copyright.trim() || `© ${year} ${storeName}`;
  const copyText = /storva/i.test(baseCopy) ? baseCopy : `${baseCopy} · Powered by STORVA`;
  const copy = <p className="text-xs text-sf-muted">{copyText}</p>;
  const a = (href: string) => (preview ? { href: undefined } : { href, target: href.startsWith("http") ? "_blank" : undefined, rel: "noreferrer" });
  if (f.style === "simple") return <footer className="border-t border-sf-border bg-sf-surface"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6">{copy}<div className="flex flex-wrap items-center gap-4 text-sm">{pages.map(p => pageLink(p, "hover:text-sf-primary"))}{links.map(l => <a key={l.id} {...a(l.href!)} className="hover:text-sf-primary">{l.label}</a>)}{socials.map(s => <a key={s.label} {...a(s.href!)} aria-label={s.label} className="hover:text-sf-primary"><s.Icon className="size-4" /></a>)}</div></div></footer>;
  return <footer className="border-t border-sf-border bg-sf-surface"><div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 @2xl:grid-cols-3">
    <div><p className="sf-heading text-lg font-bold">{storeName}</p>{f.about && <p className="mt-2 text-sm text-sf-muted">{f.about}</p>}{socials.length > 0 && <div className="mt-4 flex gap-3">{socials.map(s => <a key={s.label} {...a(s.href!)} aria-label={s.label} className="inline-flex size-9 items-center justify-center rounded-full border border-sf-border hover:text-sf-primary"><s.Icon className="size-4" /></a>)}</div>}</div>
    <div><p className="font-semibold">Contact</p><ul className="mt-2 grid gap-1.5 text-sm text-sf-muted">{f.phone && <li>{f.phone}</li>}{f.email && <li>{f.email}</li>}{f.socials.whatsapp && <li>WhatsApp: +{f.socials.whatsapp}</li>}{f.address && <li>{f.address}</li>}{!f.phone && !f.email && !f.address && !f.socials.whatsapp && <li>—</li>}</ul></div>
    <div><p className="font-semibold">Links</p><ul className="mt-2 grid gap-1.5 text-sm">{pages.map(p => <li key={p.id}>{pageLink(p, "text-left text-sf-muted hover:text-sf-primary")}</li>)}{links.map(l => <li key={l.id}><a {...a(l.href!)} className="text-sf-muted hover:text-sf-primary">{l.label}</a></li>)}{!links.length && !pages.length && <li className="text-sf-muted">—</li>}</ul></div>
  </div><div className="mx-auto max-w-6xl border-t border-sf-border px-5 py-4">{copy}</div></footer>;
}
