import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Save,
  RefreshCw,
  Package,
  X,
  ImageIcon,
  Search,
  LayoutGrid,
  List,
  Lock,
  ChevronLeft,
  ChevronRight,
  Minus,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  listProducts,
  saveProduct,
  deleteProduct,
  bulkUpdateProducts,
  bulkDeleteProducts,
} from "@/lib/store.functions";
import { getBillingOverview } from "@/lib/billing.functions";
import { formatLimit } from "@/lib/plan-rules";
import { formatMoney, productSchema } from "@/lib/order-rules";
import { GST_RATES } from "@/lib/pricing-rules";
import { getNotificationPrefs } from "@/lib/notifications.functions";
import { ProductEditor, type ProductDraft } from "@/components/product-editor";
import { StorvaButton } from "@/components/storva-button";

type Product = Awaited<ReturnType<typeof listProducts>>[number];
type Draft = ProductDraft;
type SortKey = "title_asc" | "price_asc" | "price_desc" | "stock_asc" | "stock_desc" | "updated_desc";
const PAGE_SIZE = 12;
const empty: Draft = {
  title: "",
  description: "",
  price: "",
  stock: "",
  category: "",
  compareAtPrice: "",
  hsnCode: "",
  gstRate: "",
  sku: "",
  variants: [],
  imageUrl: null,
};

function ProductListSkeleton({ viewMode }: { viewMode: "grid" | "list" }) {
  if (viewMode === "grid") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading products"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="sv-card flex flex-col gap-3 p-3.5">
            <div className="sv-skel aspect-[4/3] w-full rounded-lg" />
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
    <div aria-busy="true" aria-label="Loading products" className="sv-card space-y-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="sv-skel h-12 w-full" />
      ))}
    </div>
  );
}

export function CatalogWorkspace() {
  const list = useServerFn(listProducts);
  const save = useServerFn(saveProduct);
  const remove = useServerFn(deleteProduct);
  const bulkUpdate = useServerFn(bulkUpdateProducts);
  const bulkRemove = useServerFn(bulkDeleteProducts);
  const getBilling = useServerFn(getBillingOverview);
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["products"], queryFn: () => list() });
  const billing = useQuery({ queryKey: ["billing"], queryFn: () => getBilling() });
  const getPrefs = useServerFn(getNotificationPrefs);
  const prefs = useQuery({ queryKey: ["notification-prefs"], queryFn: () => getPrefs() });

  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [quickPriceEdit, setQuickPriceEdit] = useState<{ id: string; value: string } | null>(null);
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
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const lowThreshold = prefs.data?.prefs.lowStockThreshold ?? 5;

  const activePlan = billing.data?.plans.find((p) => p.id === billing.data?.usage.plan_id);
  const productLimit = activePlan?.product_limit ?? null;
  const productsUsed = typeof data?.length === "number" ? data.length : Number(billing.data?.usage.products ?? 0);
  const atProductLimit = productLimit !== null && productsUsed >= productLimit;

  const categories = useMemo(
    () => Array.from(new Set((data ?? []).map((p) => p.category?.trim()).filter((c): c is string => Boolean(c)))).sort((a, b) => a.localeCompare(b)),
    [data],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = (data ?? []).filter((p) => {
      if (stockFilter === "out_of_stock" && p.stock > 0) return false;
      if (stockFilter === "low_stock" && (p.stock <= 0 || p.stock > lowThreshold)) return false;
      if (stockFilter === "in_stock" && p.stock <= 0) return false;
      if (categoryFilter !== "all" && (p.category?.trim() ?? "") !== categoryFilter) return false;
      if (!q) return true;
      return `${p.title} ${p.category ?? ""} ${p.hsn_code ?? ""} ${p.sku ?? ""} ${(p.variants ?? []).join(" ")}`.toLowerCase().includes(q);
    });
    return [...filtered].sort((a, b) => {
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
    setDraft(
      p
        ? {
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
          }
        : { ...empty },
    );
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

  async function saveQuickPrice(p: Product) {
    if (!quickPriceEdit || quickPriceEdit.id !== p.id || stockBusyId) return;
    const val = Number(quickPriceEdit.value);
    if (!Number.isFinite(val) || val < 0 || val > 10_000_000) {
      toast.error("Enter a valid non-negative price.");
      return;
    }
    setStockBusyId(p.id);
    try {
      await bulkUpdate({ data: { ids: [p.id], priceSet: val } });
      await client.invalidateQueries({ queryKey: ["products"] });
      setQuickPriceEdit(null);
      toast.success(`Price updated to ${formatMoney(val)}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update price.");
    } finally {
      setStockBusyId(null);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    setProblem("");
    if (draft.price.trim() === "" || draft.stock.trim() === "") {
      setProblem("Enter a price and stock quantity.");
      return;
    }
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
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "Check the form.");
      return;
    }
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
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not save this product.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await remove({ data: { id: deleting.id } });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["products"] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
      toast.success("Product deleted.");
      setDeleting(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete.");
    } finally {
      setBusy(false);
    }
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
    return (
      <ProductEditor
        draft={draft}
        setDraft={setDraft}
        problem={problem}
        busy={busy}
        categories={categories}
        lowStockThreshold={prefs.data?.prefs.lowStockThreshold ?? null}
        onSubmit={submit}
        onCancel={() => {
          setDraft(null);
          setProblem("");
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with small catalog capacity text line and primary Add product button top right */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">
            Products {data ? `(${data.length})` : ""}
          </h1>
          <p className="mt-1 text-xs text-[#616161]">
            Catalog capacity:{" "}
            <span className="font-medium tabular-nums text-[#1A1A1A]">
              {productsUsed.toLocaleString("en-IN")} / {formatLimit(productLimit)}
            </span>{" "}
            ({activePlan?.name ?? "Free"} plan)
            {atProductLimit ? (
              <>
                {" · "}
                <Link to="/billing" className="font-medium text-[#1A1A1A] underline underline-offset-2">
                  Limit reached — Upgrade
                </Link>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {atProductLimit ? (
            <Button asChild variant="outline" className="min-h-[44px] border-[#E3E3E3] bg-white text-[#1A1A1A] sm:min-h-[36px]">
              <Link to="/billing">
                <Lock className="size-4" />
                Upgrade to add ({productsUsed}/{productLimit})
              </Link>
            </Button>
          ) : (
            <StorvaButton tone="primary" icon={<Plus />} onClick={() => edit()}>
              Add product
            </StorvaButton>
          )}
        </div>
      </header>

      {/* Main Card Container */}
      <section className="sv-card !p-0 overflow-hidden">
        {/* Stock filter underlined tabs + View toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E3E3] px-4 pt-2">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none" role="tablist" aria-label="Filter by inventory status">
            {(
              [
                ["all", "All"],
                ["in_stock", "In stock"],
                ["low_stock", `Low (≤${lowThreshold})`],
                ["out_of_stock", "Out of stock"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={stockFilter === key}
                onClick={() => setStockFilter(key)}
                className={`sv-tab-btn ${stockFilter === key ? "on" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>

          {data && data.length > 0 && (
            <div className="mb-1.5 inline-flex rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-0.5" role="group" aria-label="Product view layout">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="Table view"
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === "list" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                }`}
              >
                <List className="size-3.5" />
                <span className="hidden sm:inline">Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === "grid" ? "bg-white text-[#1A1A1A] shadow-2xs" : "text-[#616161] hover:text-[#1A1A1A]"
                }`}
              >
                <LayoutGrid className="size-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
            </div>
          )}
        </div>

        {/* Search, Category & Sort Toolbar */}
        {data && data.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E3E3E3] bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A8A8A]" />
                <Input
                  aria-label="Search products"
                  placeholder="Search name, SKU, category…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-10 border-[#E3E3E3] bg-white pl-9 text-sm text-[#1A1A1A] placeholder:text-[#8A8A8A] sm:h-9"
                />
              </div>
              {categories.length > 0 && (
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-10 rounded-lg border border-[#E3E3E3] bg-white px-3 text-xs font-medium text-[#1A1A1A] sm:h-9"
                >
                  <option value="all">All categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-10 rounded-lg border border-[#E3E3E3] bg-white px-3 text-xs font-medium text-[#1A1A1A] sm:h-9"
              >
                <option value="title_asc">Sort: Name (A–Z)</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="stock_asc">Stock: Low to High</option>
                <option value="stock_desc">Stock: High to Low</option>
                <option value="updated_desc">Recently updated</option>
              </select>
            </div>

            {pagedProducts.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-[#616161] hover:text-[#1A1A1A]"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.size === filteredProducts.length ? new Set() : new Set(filteredProducts.map((p) => p.id)),
                  )
                }
              >
                {selectedIds.size === filteredProducts.length ? "Deselect all" : "Select all"}
              </Button>
            )}
          </div>
        )}

        {/* Bulk Selection Bar */}
        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E3E3] bg-[#F6F6F7] px-4 py-2.5 text-sm">
            <span className="font-medium text-[#1A1A1A]">
              {selectedIds.size} product{selectedIds.size === 1 ? "" : "s"} selected
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setBulkModalOpen(true)}>
                <Pencil className="size-3.5" />
                Bulk edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-[#991B1B] hover:bg-[#FEE2E2]"
                onClick={() => setBulkDeleting(true)}
              >
                <Trash2 className="size-3.5" />
                Delete selected
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
                <X className="size-3.5" />
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* Content */}
        {isPending ? (
          <div className="p-4">
            <ProductListSkeleton viewMode={viewMode} />
          </div>
        ) : error ? (
          <div role="alert" className="m-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
            {error.message}{" "}
            <Button variant="outline" size="sm" className="ml-2" onClick={() => refetch()}>
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          </div>
        ) : !data?.length ? (
          <div className="p-10 text-center">
            <div className="sv-empty-icon">
              <Package className="size-5" />
            </div>
            <p className="text-sm font-semibold text-[#1A1A1A]">Your product catalog is empty</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#616161]">
              Add your first product with photos, pricing, variants, stock, and GST details.
            </p>
            <div className="mt-5 flex justify-center">
              <StorvaButton tone="primary" icon={<Plus />} onClick={() => edit()}>
                Add product
              </StorvaButton>
            </div>
          </div>
        ) : !filteredProducts.length ? (
          <div className="p-10 text-center">
            <div className="sv-empty-icon">
              <Search className="size-5" />
            </div>
            <p className="text-sm font-semibold text-[#1A1A1A]">No products match your search or filters</p>
            <p className="mt-1 text-xs text-[#616161]">Try clearing your query or resetting filters.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => {
                setSearch("");
                setStockFilter("all");
                setCategoryFilter("all");
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pagedProducts.map((p) => {
              const selected = selectedIds.has(p.id);
              const outOfStock = p.stock <= 0;
              const lowStock = !outOfStock && p.stock <= lowThreshold;
              const variants = p.variants ?? [];
              return (
                <article
                  key={p.id}
                  className={`group flex flex-col overflow-hidden rounded-[10px] border bg-white transition-colors ${
                    selected ? "border-[#1A1A1A] ring-1 ring-[#1A1A1A]" : "border-[#E3E3E3] hover:border-[#C9CCCF]"
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F6F6F7]">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#8A8A8A]">
                        <ImageIcon className="size-7" />
                        <span className="text-[11px]">No photo</span>
                      </div>
                    )}
                    <label className="absolute left-2.5 top-2.5 flex size-7 cursor-pointer items-center justify-center rounded-md border border-[#E3E3E3] bg-white shadow-2xs">
                      <input
                        type="checkbox"
                        className="size-4 cursor-pointer rounded accent-[#1A1A1A]"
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
                      className={`absolute right-2.5 top-2.5 ${
                        outOfStock
                          ? "sv-pill sv-pill-danger"
                          : lowStock
                            ? "sv-pill sv-pill-warn"
                            : "sv-pill sv-pill-success"
                      }`}
                    >
                      {outOfStock ? "Out of stock" : lowStock ? `Low · ${p.stock}` : `In stock · ${p.stock}`}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-2 p-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.category && (
                        <span className="rounded bg-[#F6F6F7] px-1.5 py-0.5 text-[11px] font-medium text-[#616161]">
                          {p.category}
                        </span>
                      )}
                      {p.sku && (
                        <span className="rounded bg-[#F6F6F7] px-1.5 py-0.5 font-mono text-[10px] text-[#616161]">
                          {p.sku}
                        </span>
                      )}
                    </div>
                    <h3 className="line-clamp-2 text-sm font-semibold text-[#1A1A1A]">{p.title}</h3>
                    {variants.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {variants.slice(0, 3).map((v) => (
                          <span key={v} className="rounded border border-[#E3E3E3] bg-[#F6F6F7] px-1.5 py-0.5 text-[10px] text-[#616161]">
                            {v}
                          </span>
                        ))}
                        {variants.length > 3 && <span className="text-[10px] text-[#8A8A8A]">+{variants.length - 3}</span>}
                      </div>
                    )}
                    <div className="mt-auto flex items-end justify-between gap-2 border-t border-[#E3E3E3] pt-3">
                      <div>
                        {quickPriceEdit?.id === p.id ? (
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              aria-label={`Quick price for ${p.title}`}
                              value={quickPriceEdit.value}
                              onChange={(e) => setQuickPriceEdit({ id: p.id, value: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void saveQuickPrice(p);
                                }
                                if (e.key === "Escape") setQuickPriceEdit(null);
                              }}
                              className="h-7 w-20 px-2 text-xs"
                              autoFocus
                            />
                            <button
                              type="button"
                              aria-label={`Save price for ${p.title}`}
                              disabled={stockBusyId === p.id}
                              onClick={() => void saveQuickPrice(p)}
                              className="rounded bg-[#1A1A1A] p-1 text-white hover:bg-[#303030]"
                            >
                              <Check className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel quick price edit"
                              onClick={() => setQuickPriceEdit(null)}
                              className="rounded p-1 text-[#616161] hover:text-[#1A1A1A]"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setQuickPriceEdit({ id: p.id, value: String(p.price) })}
                            title="Quick edit price"
                            className="group/price inline-flex items-center gap-1 text-left text-sm font-semibold text-[#1A1A1A]"
                          >
                            <span>{formatMoney(p.price)}</span>
                            <Pencil className="size-2.5 text-[#8A8A8A] opacity-0 transition-opacity group-hover/price:opacity-100" />
                          </button>
                        )}
                        {p.compare_at_price !== null && (
                          <s className="block text-xs text-[#8A8A8A]">{formatMoney(p.compare_at_price)}</s>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <div className="inline-flex items-center rounded-md border border-[#E3E3E3] bg-white">
                          <button
                            type="button"
                            disabled={stockBusyId === p.id || p.stock <= 0}
                            onClick={() => void adjustStock(p, -1)}
                            aria-label={`Decrease stock for ${p.title}`}
                            className="p-1 text-[#616161] hover:text-[#1A1A1A] disabled:opacity-35"
                          >
                            <Minus className="size-3" />
                          </button>
                          <span className="px-1.5 text-xs font-medium tabular-nums text-[#1A1A1A]">{p.stock}</span>
                          <button
                            type="button"
                            disabled={stockBusyId === p.id}
                            onClick={() => void adjustStock(p, 1)}
                            aria-label={`Increase stock for ${p.title}`}
                            className="p-1 text-[#616161] hover:text-[#1A1A1A] disabled:opacity-35"
                          >
                            <Plus className="size-3" />
                          </button>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-[#616161] hover:text-[#1A1A1A]"
                          aria-label={`Edit ${p.title}`}
                          onClick={() => edit(p)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-[#616161] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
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
        ) : (
          <>
            {/* Desktop Shopify-style Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-xs font-medium text-[#616161]">
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        className="size-4 cursor-pointer rounded accent-[#1A1A1A]"
                        checked={pagedProducts.length > 0 && pagedProducts.every((p) => selectedIds.has(p.id))}
                        onChange={(e) => {
                          const n = new Set(selectedIds);
                          for (const p of pagedProducts) {
                            if (e.target.checked) n.add(p.id);
                            else n.delete(p.id);
                          }
                          setSelectedIds(n);
                        }}
                        aria-label="Select visible products"
                      />
                    </th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Inventory</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5 text-right">Price</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E3E3]">
                  {pagedProducts.map((p) => {
                    const outOfStock = p.stock <= 0;
                    const lowStock = !outOfStock && p.stock <= lowThreshold;
                    return (
                      <tr key={p.id} className="bg-white transition-colors hover:bg-[#F6F6F7]">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            className="size-4 cursor-pointer rounded accent-[#1A1A1A]"
                            checked={selectedIds.has(p.id)}
                            onChange={(e) => {
                              const n = new Set(selectedIds);
                              if (e.target.checked) n.add(p.id);
                              else n.delete(p.id);
                              setSelectedIds(n);
                            }}
                            aria-label={`Select ${p.title}`}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {p.image_url ? (
                              <img src={p.image_url} alt="" loading="lazy" decoding="async" className="size-10 shrink-0 rounded-md border border-[#E3E3E3] object-cover" />
                            ) : (
                              <div className="flex size-10 shrink-0 items-center justify-center rounded-md border border-[#E3E3E3] bg-[#F6F6F7]">
                                <ImageIcon className="size-4 text-[#8A8A8A]" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <button type="button" onClick={() => edit(p)} className="truncate font-medium text-[#1A1A1A] hover:underline">
                                {p.title}
                              </button>
                              {p.sku && <p className="font-mono text-[11px] text-[#616161]">{p.sku}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              outOfStock
                                ? "sv-pill sv-pill-danger"
                                : lowStock
                                  ? "sv-pill sv-pill-warn"
                                  : "sv-pill sv-pill-success"
                            }
                          >
                            {outOfStock ? "Out of stock" : lowStock ? "Low stock" : "In stock"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="inline-flex items-center rounded-md border border-[#E3E3E3] bg-white">
                            <button
                              type="button"
                              disabled={stockBusyId === p.id || p.stock <= 0}
                              onClick={() => void adjustStock(p, -1)}
                              aria-label={`Decrease stock for ${p.title}`}
                              className="p-1.5 text-[#616161] hover:text-[#1A1A1A] disabled:opacity-35"
                            >
                              <Minus className="size-3" />
                            </button>
                            <span className="px-2 text-xs font-medium tabular-nums text-[#1A1A1A]">{p.stock}</span>
                            <button
                              type="button"
                              disabled={stockBusyId === p.id}
                              onClick={() => void adjustStock(p, 1)}
                              aria-label={`Increase stock for ${p.title}`}
                              className="p-1.5 text-[#616161] hover:text-[#1A1A1A] disabled:opacity-35"
                            >
                              <Plus className="size-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#616161]">{p.category || "—"}</td>
                        <td className="px-4 py-3 text-right">
                          {quickPriceEdit?.id === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                aria-label={`Quick price for ${p.title}`}
                                value={quickPriceEdit.value}
                                onChange={(e) => setQuickPriceEdit({ id: p.id, value: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void saveQuickPrice(p);
                                  }
                                  if (e.key === "Escape") setQuickPriceEdit(null);
                                }}
                                className="h-7 w-20 px-2 text-xs"
                                autoFocus
                              />
                              <button
                                type="button"
                                aria-label={`Save price for ${p.title}`}
                                onClick={() => void saveQuickPrice(p)}
                                className="rounded bg-[#1A1A1A] p-1 text-white"
                              >
                                <Check className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Cancel quick price edit"
                                onClick={() => setQuickPriceEdit(null)}
                                className="rounded p-1 text-[#616161]"
                              >
                                <X className="size-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setQuickPriceEdit({ id: p.id, value: String(p.price) })}
                              title="Quick edit price"
                              className="font-medium tabular-nums text-[#1A1A1A] hover:underline"
                            >
                              {formatMoney(p.price)}
                              {p.compare_at_price !== null && (
                                <s className="block text-xs font-normal text-[#8A8A8A]">{formatMoney(p.compare_at_price)}</s>
                              )}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-[#616161] hover:text-[#1A1A1A]"
                              aria-label={`Edit ${p.title}`}
                              onClick={() => edit(p)}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-[#616161] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                              aria-label={`Delete ${p.title}`}
                              onClick={() => setDeleting(p)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact List Cards */}
            <ul className="divide-y divide-[#E3E3E3] md:hidden">
              {pagedProducts.map((p) => {
                const outOfStock = p.stock <= 0;
                const lowStock = !outOfStock && p.stock <= lowThreshold;
                return (
                  <li key={p.id} className="flex items-center gap-3 p-4">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 cursor-pointer rounded accent-[#1A1A1A]"
                      checked={selectedIds.has(p.id)}
                      onChange={(e) => {
                        const n = new Set(selectedIds);
                        if (e.target.checked) n.add(p.id);
                        else n.delete(p.id);
                        setSelectedIds(n);
                      }}
                      aria-label={`Select ${p.title}`}
                    />
                    {p.image_url ? (
                      <img src={p.image_url} alt="" loading="lazy" decoding="async" className="size-12 shrink-0 rounded-lg border border-[#E3E3E3] object-cover" />
                    ) : (
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-[#F6F6F7]">
                        <ImageIcon className="size-5 text-[#8A8A8A]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => edit(p)} className="block w-full truncate text-left text-sm font-medium text-[#1A1A1A]">
                        {p.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold tabular-nums text-[#1A1A1A]">{formatMoney(p.price)}</span>
                        <span
                          className={
                            outOfStock
                              ? "sv-pill sv-pill-danger"
                              : lowStock
                                ? "sv-pill sv-pill-warn"
                                : "sv-pill sv-pill-success"
                          }
                        >
                          {outOfStock ? "Out of stock" : `${p.stock} in stock`}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="min-h-[44px] min-w-[44px] text-[#616161]"
                      aria-label={`Edit ${p.title}`}
                      onClick={() => edit(p)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {/* Pagination */}
        {filteredProducts.length > PAGE_SIZE && (
          <nav
            aria-label="Product pages"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E3E3] bg-white px-4 py-3 text-xs text-[#616161]"
          >
            <span>
              Showing <strong className="text-[#1A1A1A]">{(safePage - 1) * PAGE_SIZE + 1}</strong>–
              <strong className="text-[#1A1A1A]">{Math.min(safePage * PAGE_SIZE, filteredProducts.length)}</strong> of{" "}
              <strong className="text-[#1A1A1A]">{filteredProducts.length}</strong> products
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
              <span className="px-2 font-medium text-[#1A1A1A]">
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

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.title}?</AlertDialogTitle>
            <AlertDialogDescription>It disappears from your shop. Past orders keep their item details.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {busy && <Loader2 className="animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={bulkModalOpen} onOpenChange={(open) => !open && !busy && setBulkModalOpen(false)}>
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
                onChange={(e) => setBulkCategory(e.target.value)}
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
                onChange={(e) => setBulkStock(e.target.value)}
              />
            </label>
            <label className="grid gap-2 text-sm">
              GST rate
              <select
                className="h-9 rounded-md border border-[#E3E3E3] bg-white px-2 text-sm text-[#1A1A1A]"
                value={bulkGstRate}
                onChange={(e) => setBulkGstRate(e.target.value)}
              >
                <option value="">Do not change</option>
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}%
                  </option>
                ))}
              </select>
            </label>
          </form>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setBulkModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="bulk-edit-form" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Save />}Apply changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={bulkDeleting} onOpenChange={(open) => !open && !busy && setBulkDeleting(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedIds.size} selected products?</AlertDialogTitle>
            <AlertDialogDescription>
              They will disappear from your shop. Past orders keep their item details. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep products</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                confirmBulkDelete();
              }}
            >
              {busy && <Loader2 className="animate-spin" />}Delete {selectedIds.size} products
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
