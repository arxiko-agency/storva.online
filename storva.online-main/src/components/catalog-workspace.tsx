import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Plus, Pencil, Trash2, Save, RefreshCw, Package, X, ImageIcon, Search, LayoutGrid, List, ArrowUpRight, Lock, ChevronLeft, ChevronRight, Minus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { getStoreSettings, updateStoreSettings, listProducts, saveProduct, deleteProduct, bulkUpdateProducts, bulkDeleteProducts } from "@/lib/store.functions";
import { getBillingOverview } from "@/lib/billing.functions";
import { formatLimit } from "@/lib/plan-rules";
import { formatMoney, productSchema, storeSettingsSchema } from "@/lib/order-rules";
import { GST_RATES } from "@/lib/pricing-rules";
import { getNotificationPrefs } from "@/lib/notifications.functions";
import { ProductEditor, type ProductDraft } from "@/components/product-editor";
import { StorvaButton } from "@/components/storva-button";

type Product = Awaited<ReturnType<typeof listProducts>>[number];
type Draft = ProductDraft;
type SortKey = "title_asc" | "price_asc" | "price_desc" | "stock_asc" | "stock_desc" | "updated_desc";
const PAGE_SIZE = 12;
const empty: Draft = { title: "", description: "", price: "", stock: "", category: "", compareAtPrice: "", hsnCode: "", gstRate: "", sku: "", variants: [], imageUrl: null };

/** Placeholder cards/rows shown while the product catalog loads. */
function ProductListSkeleton({ viewMode }: { viewMode: "grid" | "list" }) {
  if (viewMode === "grid") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading products"
        className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="sv-card flex flex-col gap-3 p-3.5">
            <div className="sv-skel aspect-[4/3] w-full rounded-xl" />
            <div className="sv-skel h-4 w-3/4" />
            <div className="flex items-center justify-between">
              <div className="sv-skel h-3 w-1/3" />
              <div className="sv-skel h-4 w-16" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <ul aria-busy="true" aria-label="Loading products" className="mt-4 divide-y divide-[#8EB69B]/15 rounded-2xl border border-[#8EB69B]/20 bg-[#0B2B26]/70">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-3.5">
          <div className="sv-skel size-4 rounded" />
          <div className="sv-skel size-12 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="sv-skel h-4 w-2/5" />
            <div className="sv-skel h-3 w-1/4" />
          </div>
          <div className="sv-skel h-4 w-16" />
        </li>
      ))}
    </ul>
  );
}

function StoreSettings() {
  const get = useServerFn(getStoreSettings), update = useServerFn(updateStoreSettings);
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["store-settings"], queryFn: () => get() });
  const [name, setName] = useState(""), [slug, setSlug] = useState(""), [alerts, setAlerts] = useState(true), [saving, setSaving] = useState(false), [problem, setProblem] = useState("");
  useEffect(() => { if (data) { setName(data.store_name); setSlug(data.store_slug ?? ""); setAlerts(data.order_alerts); } }, [data]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setProblem("");
    const parsed = storeSettingsSchema.safeParse({ storeName: name, storeSlug: slug, orderAlerts: alerts });
    if (!parsed.success) { setProblem(parsed.error.issues[0]?.message ?? "Check the form."); return; }
    setSaving(true);
    try { await update({ data: parsed.data }); await client.invalidateQueries({ queryKey: ["store-settings"] }); toast.success("Store settings saved."); }
    catch (err) { setProblem(err instanceof Error ? err.message : "Could not save."); }
    finally { setSaving(false); }
  }
  if (isPending) return <div className="sv-card flex justify-center p-8"><Loader2 className="animate-spin text-[#DAF1DE]" /></div>;
  if (error || !data) return (
    <div role="alert" className="sv-card flex flex-wrap items-center justify-between gap-3 border-red-400/35 bg-red-950/30 text-sm text-red-200">
      <span>{error instanceof Error ? error.message : "Could not load your store settings."}</span>
      <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}><RefreshCw className="size-3.5" />Try again</Button>
    </div>
  );
  return <form onSubmit={save} className="sv-card grid gap-4 sm:grid-cols-2">
    <h2 className="font-display text-xl font-semibold text-white sm:col-span-2">Your store</h2>
    <label className="grid gap-2 text-sm text-[#DAF1DE]">Store name<Input value={name} maxLength={80} required onChange={e => setName(e.target.value)} /></label>
    <label className="grid gap-2 text-sm text-[#DAF1DE]">Shop link<div className="flex items-center gap-1"><span className="text-[#8EB69B]">/shop/</span><Input value={slug} maxLength={40} required onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} aria-describedby="slug-help" /></div><span id="slug-help" className="text-xs text-[#8EB69B]">Lowercase letters, numbers and hyphens.</span></label>
    <div className="flex items-start gap-3 sm:col-span-2"><Switch id="alerts" checked={alerts} onCheckedChange={setAlerts} /><label htmlFor="alerts" className="text-sm text-[#DAF1DE]"><span className="font-medium text-white">Email me about every new order</span><span className="block text-[#8EB69B]">{data.alertEmail ? <>Alerts go to <b>{data.alertEmail}</b>, sent from the connected Gmail account.</> : "Your account has no email address."}{!data.gmailConfigured && " Gmail is not connected, so alerts can't be sent yet."}</span></label></div>
    {problem && <p role="alert" className="text-sm text-red-300 sm:col-span-2">{problem}</p>}
    <div className="sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Save />}Save store settings</Button></div>
  </form>;
}

export function CatalogWorkspace() {
  const list = useServerFn(listProducts), save = useServerFn(saveProduct), remove = useServerFn(deleteProduct), bulkUpdate = useServerFn(bulkUpdateProducts), bulkRemove = useServerFn(bulkDeleteProducts);
  const getBilling = useServerFn(getBillingOverview);
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["products"], queryFn: () => list() });
  const billing = useQuery({ queryKey: ["billing"], queryFn: () => getBilling() });
  // The store's low-stock alert level, so the editor can warn when stock is at or below it. Optional: if it can't load, no warning is shown.
  const getPrefs = useServerFn(getNotificationPrefs);
  const prefs = useQuery({ queryKey: ["notification-prefs"], queryFn: () => getPrefs() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkStock, setBulkStock] = useState("");
  const [bulkGstRate, setBulkGstRate] = useState("");
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "in_stock" | "low_stock" | "out_of_stock">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("title_asc");
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const lowThreshold = prefs.data?.prefs.lowStockThreshold ?? 5;

  const activePlan = billing.data?.plans.find((p) => p.id === billing.data?.usage.plan_id);
  const productLimit = activePlan?.product_limit ?? null;
  const productsUsed = typeof data?.length === "number" ? data.length : Number(billing.data?.usage.products ?? 0);
  const atProductLimit = productLimit !== null && productsUsed >= productLimit;
  const usagePct = productLimit ? Math.min(100, Math.round((productsUsed / productLimit) * 100)) : 0;

  const categories = useMemo(
    () => Array.from(new Set((data ?? []).map((p) => p.category?.trim()).filter((c): c is string => Boolean(c)))).sort((a, b) => a.localeCompare(b)),
    [data],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data ?? []).filter((p) => {
      if (stockFilter === "out_of_stock" && p.stock > 0) return false;
      if (stockFilter === "low_stock" && (p.stock <= 0 || p.stock > lowThreshold)) return false;
      if (stockFilter === "in_stock" && p.stock <= 0) return false;
      if (categoryFilter !== "all" && (p.category?.trim() ?? "") !== categoryFilter) return false;
      if (!q) return true;
      return `${p.title} ${p.category ?? ""} ${p.hsn_code ?? ""} ${p.sku ?? ""} ${(p.variants ?? []).join(" ")}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === "price_asc") return a.price - b.price;
      if (sortBy === "price_desc") return b.price - a.price;
      if (sortBy === "stock_asc") return a.stock - b.stock;
      if (sortBy === "stock_desc") return b.stock - a.stock;
      if (sortBy === "updated_desc") return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      return a.title.localeCompare(b.title);
    });
  }, [data, search, stockFilter, categoryFilter, sortBy, lowThreshold]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedProducts = useMemo(
    () => filteredProducts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredProducts, safePage],
  );

  useEffect(() => {
    setPage(1);
  }, [search, stockFilter, categoryFilter, sortBy]);

  function edit(p?: Product) {
    if (!p && atProductLimit) {
      toast.error(`You have reached your ${activePlan?.name ?? "current"} limit (${productsUsed} / ${productLimit} products). Upgrade your plan to add more.`);
      return;
    }
    setProblem("");
    setDraft(p ? {
      id: p.id,
      title: p.title,
      description: p.description,
      price: String(p.price),
      stock: String(p.stock),
      category: p.category ?? "",
      compareAtPrice: p.compare_at_price === null ? "" : String(p.compare_at_price),
      hsnCode: p.hsn_code ?? "",
      gstRate: p.gst_rate === null ? "" : String(p.gst_rate),
      sku: p.sku ?? "",
      variants: p.variants ?? [],
      imageUrl: p.image_url,
    } : { ...empty });
  }
  async function adjustStock(p: Product, delta: number) {
    const nextStock = Math.max(0, p.stock + delta);
    if (nextStock === p.stock || stockBusyId) return;
    setStockBusyId(p.id);
    try {
      await bulkUpdate({ data: { ids: [p.id], stockSet: nextStock } });
      await client.invalidateQueries({ queryKey: ["products"] });
      toast.success(`Stock updated to ${nextStock}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update stock.");
    } finally {
      setStockBusyId(null);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!draft || busy) return; setProblem("");
    if (draft.price.trim() === "" || draft.stock.trim() === "") { setProblem("Enter a price and stock quantity."); return; }
    const parsed = productSchema.safeParse({
      id: draft.id,
      title: draft.title,
      description: draft.description,
      category: draft.category,
      price: Number(draft.price),
      stock: Number(draft.stock),
      compareAtPrice: draft.compareAtPrice.trim() === "" ? null : Number(draft.compareAtPrice),
      hsnCode: draft.hsnCode,
      gstRate: draft.gstRate === "" ? null : Number(draft.gstRate),
      sku: draft.sku,
      variants: draft.variants,
      ...(draft.imagePath !== undefined ? { imagePath: draft.imagePath } : {}),
    });
    if (!parsed.success) { setProblem(parsed.error.issues[0]?.message ?? "Check the form."); return; }
    setBusy(true);
    try {
      await save({ data: parsed.data });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["products"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
      toast.success(draft.id ? "Product updated successfully." : "Product added successfully.");
      setDraft(null);
      window.scrollTo({ top: 0 });
    }
    catch (err) { setProblem(err instanceof Error ? err.message : "Could not save this product."); }
    finally { setBusy(false); }
  }
  async function confirmDelete() {
    if (!deleting) return; setBusy(true);
    try {
      await remove({ data: { id: deleting.id } });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["products"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
      toast.success("Product deleted.");
      setDeleting(null);
    }
    catch (err) { toast.error(err instanceof Error ? err.message : "Could not delete."); }
    finally { setBusy(false); }
  }

  async function submitBulkEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedIds.size) return;
    setBusy(true);
    try {
      await bulkUpdate({
        data: {
          ids: Array.from(selectedIds),
          ...(bulkCategory.trim() ? { category: bulkCategory.trim() } : {}),
          ...(bulkStock.trim() ? { stockSet: Math.max(0, parseInt(bulkStock, 10) || 0) } : {}),
          ...(bulkGstRate !== "" ? { gstRate: Number(bulkGstRate) } : {}),
        },
      });
      await client.invalidateQueries({ queryKey: ["products"] });
      toast.success(`Updated ${selectedIds.size} products.`);
      setBulkModalOpen(false);
      setSelectedIds(new Set());
      setBulkCategory("");
      setBulkStock("");
      setBulkGstRate("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBulkDelete() {
    if (!selectedIds.size) return;
    setBusy(true);
    try {
      await bulkRemove({ data: { ids: Array.from(selectedIds) } });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["products"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
      toast.success(`Deleted ${selectedIds.size} products.`);
      setBulkDeleting(false);
      setSelectedIds(new Set());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk delete failed.");
    } finally {
      setBusy(false);
    }
  }

  if (draft) {
    return <ProductEditor draft={draft} setDraft={setDraft} problem={problem} busy={busy} categories={categories} lowStockThreshold={prefs.data?.prefs.lowStockThreshold ?? null} onSubmit={submit} onCancel={() => { setDraft(null); setProblem(""); }} />;
  }

  return <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
    <p className="text-xs font-semibold tracking-widest text-[#8EB69B]">CATALOG</p><h1 className="mb-6 font-display text-3xl font-semibold text-white">Store & products</h1>
    <StoreSettings />

    {/* Subscription Product Limit & Usage Progress Card */}
    <section className="sv-card mt-6" aria-label="Product plan usage">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#8EB69B]/30 bg-[#235347]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#DAF1DE]">
              {activePlan?.name ?? "Free"} plan
            </span>
            <p className="text-sm font-semibold text-white">
              Catalog capacity:{" "}
              <span className="tabular-nums text-[#DAF1DE]">
                {productsUsed.toLocaleString("en-IN")} / {formatLimit(productLimit)}
              </span>{" "}
              products
            </p>
          </div>
          {productLimit !== null && (
            <div className="mt-2.5 max-w-md">
              <div
                role="progressbar"
                aria-label="Product usage"
                aria-valuemin={0}
                aria-valuemax={productLimit}
                aria-valuenow={productsUsed}
                className="h-2 w-full overflow-hidden rounded-full bg-[#051F20]/80 ring-1 ring-[#8EB69B]/20"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    atProductLimit
                      ? "bg-gradient-to-r from-red-400 to-amber-300"
                      : usagePct >= 80
                        ? "bg-gradient-to-r from-[#8EB69B] to-[#DAF1DE]"
                        : "bg-gradient-to-r from-[#235347] via-[#8EB69B] to-[#DAF1DE]"
                  }`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-[#8EB69B]">
                {atProductLimit
                  ? `You've used all ${productLimit.toLocaleString("en-IN")} product slots in your ${activePlan?.name ?? "Free"} plan.`
                  : `${(productLimit - productsUsed).toLocaleString("en-IN")} slot${productLimit - productsUsed === 1 ? "" : "s"} remaining (${usagePct}% used).`}
              </p>
            </div>
          )}
        </div>
        <Button asChild size="sm" variant={atProductLimit ? "default" : "outline"}>
          <Link to="/billing">
            <span>{atProductLimit ? "Upgrade plan" : "Manage plan"}</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
        </Button>
      </div>
      {atProductLimit && (
        <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DAF1DE]/30 bg-gradient-to-r from-[#235347]/70 to-[#163832]/85 px-4 py-3 text-sm text-[#DAF1DE]">
          <p className="flex items-center gap-2">
            <Lock className="size-4 shrink-0 text-[#DAF1DE]" />
            <span>Product limit reached. Upgrade to unlock 100, 1,000, or unlimited product slots.</span>
          </p>
          <Button asChild size="sm">
            <Link to="/billing">View upgrade options</Link>
          </Button>
        </div>
      )}
    </section>

    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl font-semibold text-white">Products {data ? `(${data.length})` : ""}</h2>
          {pagedProducts.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds(selectedIds.size === filteredProducts.length ? new Set() : new Set(filteredProducts.map(p => p.id)))}
            >
              {selectedIds.size === filteredProducts.length ? "Deselect all" : "Select all"}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data && data.length > 0 && (
            <div
              className="inline-flex rounded-xl border border-[#8EB69B]/20 bg-[#0B2B26]/75 p-0.5"
              role="group"
              aria-label="Product view layout"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Card grid view"
                aria-pressed={viewMode === "grid"}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${viewMode === "grid" ? "bg-[#235347] text-white" : "text-[#8EB69B] hover:text-white"}`}
              >
                <LayoutGrid className="size-3.5" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="Compact list view"
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${viewMode === "list" ? "bg-[#235347] text-white" : "text-[#8EB69B] hover:text-white"}`}
              >
                <List className="size-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>
          )}
          {atProductLimit ? (
            <Button asChild variant="outline" className="border-[#DAF1DE]/40 text-[#DAF1DE] hover:bg-[#235347]">
              <Link to="/billing">
                <Lock className="size-4" />
                Limit reached ({productsUsed}/{productLimit})
              </Link>
            </Button>
          ) : (
            <StorvaButton tone="primary" icon={<Plus />} onClick={() => edit()}>Add product</StorvaButton>
          )}
        </div>
      </div>

      {data && data.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-56 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8EB69B]" />
              <Input
                aria-label="Search products"
                placeholder="Search name, SKU, category, variants…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {categories.length > 0 && (
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 rounded-xl border border-[#8EB69B]/25 bg-[#0B2B26] px-3 text-xs text-white"
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            )}
            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="h-9 rounded-xl border border-[#8EB69B]/25 bg-[#0B2B26] px-3 text-xs text-white"
            >
              <option value="title_asc">Sort: Name (A–Z)</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="stock_asc">Stock: Low to High</option>
              <option value="stock_desc">Stock: High to Low</option>
              <option value="updated_desc">Recently updated</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by inventory status">
            {([
              ["all", "All"],
              ["in_stock", "In stock"],
              ["low_stock", `Low (≤${lowThreshold})`],
              ["out_of_stock", "Out of stock"],
            ] as const).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={stockFilter === key ? "default" : "outline"}
                onClick={() => setStockFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8EB69B]/35 bg-[#163832]/80 p-3 text-sm">
          <span className="font-medium text-white">{selectedIds.size} product{selectedIds.size === 1 ? "" : "s"} selected</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setBulkModalOpen(true)}><Pencil className="size-4" />Bulk edit</Button>
            <Button size="sm" variant="outline" className="text-red-300 hover:text-red-200" onClick={() => setBulkDeleting(true)}><Trash2 className="size-4" />Delete selected</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}><X className="size-4" />Deselect</Button>
          </div>
        </div>
      )}

      {isPending ? <ProductListSkeleton viewMode={viewMode} />
        : error ? <div role="alert" className="mt-4 rounded-2xl border border-red-400/30 bg-red-950/35 p-4 text-red-200">{error.message} <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw />Try again</Button></div>
        : !data?.length ? (
          <div className="sv-empty-box mt-5">
            <div className="sv-empty-icon">
              <Package className="size-6" />
            </div>
            <p className="text-base font-semibold text-white">Your product catalog is empty</p>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#8EB69B]">
              Add your first product with photos, pricing, variants, stock, and GST details so shoppers can start ordering right away.
            </p>
            <div className="mt-5 flex justify-center">
              <StorvaButton tone="primary" icon={<Plus />} onClick={() => edit()}>Add your first product</StorvaButton>
            </div>
          </div>
        )
        : !filteredProducts.length ? (
          <div className="sv-empty-box mt-5 py-8">
            <div className="sv-empty-icon !size-11">
              <Search className="size-5" />
            </div>
            <p className="text-sm font-semibold text-white">No products match your search or filters</p>
            <p className="mt-1 text-xs text-[#8EB69B]">Try clearing your query or resetting stock and category filters.</p>
            <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => { setSearch(""); setStockFilter("all"); setCategoryFilter("all"); }}>Reset filters</Button>
          </div>
        )
        : viewMode === "grid" ? (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pagedProducts.map((p) => {
              const selected = selectedIds.has(p.id);
              const outOfStock = p.stock <= 0;
              const lowStock = !outOfStock && p.stock <= lowThreshold;
              const variants = p.variants ?? [];
              return (
                <article
                  key={p.id}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-gradient-to-br from-[#163832]/65 to-[#0B2B26]/85 backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#DAF1DE]/35 hover:shadow-[0_18px_36px_-18px_rgba(0,0,0,0.8)] ${selected ? "border-[#DAF1DE]/65 ring-1 ring-[#DAF1DE]/40" : "border-[#8EB69B]/20"}`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#051F20]/70">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#8EB69B]/60">
                        <ImageIcon className="size-8" />
                        <span className="text-[11px]">No photo</span>
                      </div>
                    )}
                    <label className="absolute left-2.5 top-2.5 flex size-7 cursor-pointer items-center justify-center rounded-lg border border-[#DAF1DE]/25 bg-[#051F20]/75 backdrop-blur-sm">
                      <input
                        type="checkbox"
                        className="size-4 cursor-pointer rounded accent-[#8EB69B]"
                        checked={selected}
                        onChange={(e) => {
                          const n = new Set(selectedIds);
                          if (e.target.checked) n.add(p.id);
                          else n.delete(p.id);
                          setSelectedIds(n);
                        }}
                        aria-label={`Select ${p.title}`}
                      />
                    </label>
                    <span
                      className={`absolute right-2.5 top-2.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${
                        outOfStock
                          ? "border-red-400/40 bg-red-950/80 text-red-200"
                          : lowStock
                            ? "border-[#DAF1DE]/40 bg-[#163832]/85 text-[#DAF1DE]"
                            : "border-[#8EB69B]/35 bg-[#051F20]/75 text-[#8EB69B]"
                      }`}
                    >
                      {outOfStock ? "Out of stock" : lowStock ? `Low · ${p.stock}` : `${p.stock} in stock`}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.category && (
                        <span className="inline-flex w-fit rounded-full border border-[#8EB69B]/20 bg-[#051F20]/50 px-2 py-0.5 text-[10.5px] font-medium text-[#8EB69B]">
                          {p.category}
                        </span>
                      )}
                      {p.sku && (
                        <span className="inline-flex w-fit rounded-md border border-[#8EB69B]/18 bg-[#051F20]/45 px-1.5 py-0.5 font-mono text-[10px] text-[#DAF1DE]/80">
                          {p.sku}
                        </span>
                      )}
                    </div>
                    <h3 className="line-clamp-2 text-sm font-semibold text-white">{p.title}</h3>
                    {variants.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {variants.slice(0, 3).map((v) => (
                          <span key={v} className="rounded-md border border-[#8EB69B]/22 bg-[#051F20]/45 px-1.5 py-0.5 text-[10px] text-[#DAF1DE]">
                            {v}
                          </span>
                        ))}
                        {variants.length > 3 && <span className="text-[10px] text-[#8EB69B]">+{variants.length - 3}</span>}
                      </div>
                    )}
                    <div className="mt-auto flex items-end justify-between gap-2 border-t border-[#8EB69B]/15 pt-3">
                      <div>
                        <p className="text-base font-bold text-[#DAF1DE]">{formatMoney(p.price)}</p>
                        {p.compare_at_price !== null && (
                          <s className="text-xs text-[#8EB69B]/75">{formatMoney(p.compare_at_price)}</s>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="mr-1 inline-flex items-center rounded-lg border border-[#8EB69B]/20 bg-[#051F20]/60">
                          <button
                            type="button"
                            disabled={stockBusyId === p.id || p.stock <= 0}
                            onClick={() => void adjustStock(p, -1)}
                            aria-label={`Decrease stock for ${p.title}`}
                            className="p-1.5 text-[#8EB69B] transition-colors hover:text-white disabled:opacity-35"
                          >
                            <Minus className="size-3" />
                          </button>
                          <span className="px-1.5 text-[11px] font-semibold tabular-nums text-[#DAF1DE]">{p.stock}</span>
                          <button
                            type="button"
                            disabled={stockBusyId === p.id}
                            onClick={() => void adjustStock(p, 1)}
                            aria-label={`Increase stock for ${p.title}`}
                            className="p-1.5 text-[#8EB69B] transition-colors hover:text-white disabled:opacity-35"
                          >
                            <Plus className="size-3" />
                          </button>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-lg hover:bg-[#235347]/70"
                          aria-label={`Edit ${p.title}`}
                          onClick={() => edit(p)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-lg text-red-300/80 hover:bg-red-950/45 hover:text-red-200"
                          aria-label={`Delete ${p.title}`}
                          onClick={() => setDeleting(p)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
        : <ul className="mt-4 divide-y divide-[#8EB69B]/15 rounded-2xl border border-[#8EB69B]/20 bg-[#0B2B26]/70 backdrop-blur-md">{pagedProducts.map(p => <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-[#163832]/45">
            <input
              type="checkbox"
              className="size-4 cursor-pointer rounded border-border accent-[#8EB69B]"
              checked={selectedIds.has(p.id)}
              onChange={e => {
                const n = new Set(selectedIds);
                if (e.target.checked) n.add(p.id);
                else n.delete(p.id);
                setSelectedIds(n);
              }}
              aria-label={`Select ${p.title}`}
            />
            {p.image_url ? <img src={p.image_url} alt="" loading="lazy" decoding="async" className="size-12 rounded-xl object-cover" /> : <div className="flex size-12 items-center justify-center rounded-xl bg-[#163832]"><ImageIcon className="size-5 text-[#8EB69B]" /></div>}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate font-medium text-white">{p.title}</p>
                {p.sku && <span className="rounded bg-[#051F20]/60 px-1.5 py-0.5 font-mono text-[10px] text-[#DAF1DE]">{p.sku}</span>}
              </div>
              <p className="text-xs text-[#8EB69B]">
                {p.category ? `${p.category} · ` : ""}
                {p.variants?.length ? `${p.variants.slice(0, 3).join(", ")} · ` : ""}
                {p.stock <= 0 ? <span className="font-medium text-red-300">Out of stock</span> : p.stock <= lowThreshold ? <span className="font-medium text-[#DAF1DE]">Low stock · {p.stock} left</span> : <span className="text-[#8EB69B]">{p.stock} in stock</span>}
              </p>
            </div>
            <div className="inline-flex items-center rounded-lg border border-[#8EB69B]/20 bg-[#051F20]/60">
              <button type="button" disabled={stockBusyId === p.id || p.stock <= 0} onClick={() => void adjustStock(p, -1)} aria-label={`Decrease stock for ${p.title}`} className="p-1.5 text-[#8EB69B] hover:text-white disabled:opacity-35"><Minus className="size-3" /></button>
              <span className="px-1.5 text-[11px] font-semibold tabular-nums text-[#DAF1DE]">{p.stock}</span>
              <button type="button" disabled={stockBusyId === p.id} onClick={() => void adjustStock(p, 1)} aria-label={`Increase stock for ${p.title}`} className="p-1.5 text-[#8EB69B] hover:text-white disabled:opacity-35"><Plus className="size-3" /></button>
            </div>
            <span className="text-right font-semibold text-[#DAF1DE]">{formatMoney(p.price)}{p.compare_at_price !== null && <s className="block text-xs font-normal text-[#8EB69B]">{formatMoney(p.compare_at_price)}</s>}</span>
            <Button variant="ghost" size="icon" aria-label={`Edit ${p.title}`} onClick={() => edit(p)}><Pencil /></Button>
            <Button variant="ghost" size="icon" aria-label={`Delete ${p.title}`} onClick={() => setDeleting(p)}><Trash2 /></Button>
          </li>)}</ul>}

      {filteredProducts.length > PAGE_SIZE && (
        <nav aria-label="Product pages" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#8EB69B]/18 bg-[#0B2B26]/70 px-4 py-3 text-xs text-[#8EB69B]">
          <span>
            Showing <strong className="text-white">{(safePage - 1) * PAGE_SIZE + 1}</strong>–
            <strong className="text-white">{Math.min(safePage * PAGE_SIZE, filteredProducts.length)}</strong> of{" "}
            <strong className="text-white">{filteredProducts.length}</strong> products
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="size-3.5" />
              Previous
            </Button>
            <span className="px-2 font-medium text-[#DAF1DE]">
              Page {safePage} of {totalPages}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </nav>
      )}
    </section>

    <AlertDialog open={!!deleting} onOpenChange={open => !open && setDeleting(null)}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Delete {deleting?.title}?</AlertDialogTitle><AlertDialogDescription>It disappears from your shop. Past orders keep their item details.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); confirmDelete(); }}>{busy && <Loader2 className="animate-spin" />}Delete</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Dialog open={bulkModalOpen} onOpenChange={open => !open && !busy && setBulkModalOpen(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Bulk edit {selectedIds.size} products</DialogTitle>
          <DialogDescription>Apply changes to all selected products. Leave fields blank to keep existing values.</DialogDescription>
        </DialogHeader>
        <form id="bulk-edit-form" onSubmit={submitBulkEdit} className="grid gap-4">
          <label className="grid gap-2 text-sm">
            Update category
            <Input
              maxLength={80}
              placeholder="e.g. Sarees, Beverages (blank keeps current)"
              value={bulkCategory}
              onChange={e => setBulkCategory(e.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm">
            Set stock quantity
            <Input
              type="number"
              min={0}
              step={1}
              placeholder="Set new stock quantity for all"
              value={bulkStock}
              onChange={e => setBulkStock(e.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm">
            GST rate
            <select
              className="h-9 rounded-md border border-input bg-background px-2"
              value={bulkGstRate}
              onChange={e => setBulkGstRate(e.target.value)}
            >
              <option value="">Do not change</option>
              {GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
            </select>
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setBulkModalOpen(false)}>Cancel</Button>
          <Button type="submit" form="bulk-edit-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />}Apply changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={bulkDeleting} onOpenChange={open => !open && !busy && setBulkDeleting(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {selectedIds.size} selected products?</AlertDialogTitle>
          <AlertDialogDescription>They will disappear from your shop. Past orders keep their item details. This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Keep products</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); confirmBulkDelete(); }}>
            {busy && <Loader2 className="animate-spin" />}Delete {selectedIds.size} products
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>;
}
