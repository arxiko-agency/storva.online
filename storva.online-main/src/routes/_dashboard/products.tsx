import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  ExternalLink,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Minus,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState, ErrorState, PageHeader, panel, StatusBadge } from "@/components/dash";
import { BulkEditDialog, ConfirmDestructiveDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { type Product } from "@/lib/commerce";
import { toSaveInput, toUiProduct, type UiProduct } from "@/components/product-editor";
import {
  bulkDeleteProducts,
  bulkUpdateProducts,
  getProductPlanUsage,
  getStoreSettings,
  listProducts,
  saveProduct,
  setProductActive,
  updateStoreSettings,
} from "@/lib/store.functions";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

const DEFAULT_CATEGORIES = ["Textiles", "Brassware", "Woodwork", "Home scent", "Pottery"];
type Category = string;
type InvFilter = "All" | "In stock" | "Low stock" | "Out of stock";
type SortBy =
  | "Newest"
  | "Recently updated"
  | "Price: Low to High"
  | "Price: High to Low"
  | "Name"
  | "Stock"
  | "Stock: High to Low";

const productsOptions = queryOptions({
  queryKey: ["products"],
  queryFn: async () => (await listProducts()).map(toUiProduct),
});
const PAGE_SIZE = 12;

function StockBadge({ stock }: { stock: number }) {
  if (stock === 0) return <StatusBadge tone="bad">Out of stock</StatusBadge>;
  if (stock < 10) return <StatusBadge tone="warn">Low · {stock} left</StatusBadge>;
  return <StatusBadge tone="good">{stock} in stock</StatusBadge>;
}

function ProductsError({ error, reset }: { error: unknown; reset?: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await qc.resetQueries({ queryKey: ["products"] });
      await qc.refetchQueries({ queryKey: ["products"] });
      reset?.();
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <ErrorState
      title="Unable to load products"
      description={error instanceof Error ? error.message : "Please try again."}
      onRetry={() => void handleRetry()}
      retrying={retrying}
    />
  );
}

export const Route = createFileRoute("/_dashboard/products")({
  head: () =>
    pageHead(
      "Products",
      "Add, price and stock your catalogue, with GST rates per product.",
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(productsOptions),
  errorComponent: ProductsError,
  notFoundComponent: () => <p>Products not found.</p>,
  component: Products,
});

function Products() {
  const { data: products, isFetching } = useSuspenseQuery(productsOptions);
  const cache = useQueryClient();
  const save = useServerFn(saveProduct);
  const bulkUpdate = useServerFn(bulkUpdateProducts);
  const toggleActive = useServerFn(setProductActive);
  const remove = useServerFn(bulkDeleteProducts);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | Category>("All");
  const [inventory, setInventory] = useState<InvFilter>("All");
  const [sort, setSort] = useState<SortBy>("Newest");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<string[]>([]);
  const [quickPriceId, setQuickPriceId] = useState<string | null>(null);
  const [quickPriceVal, setQuickPriceVal] = useState("");
  const [saving, setSaving] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const usageQuery = useQuery({ queryKey: ["product-plan-usage"], queryFn: () => getProductPlanUsage() });
  const categoryOptions = useMemo(
    () => [...new Set([...DEFAULT_CATEGORIES, ...products.map((p) => p.category).filter(Boolean)])],
    [products],
  );

  const q = query.trim().toLowerCase();
  const filtered = products.filter((p) => {
    if (category !== "All" && p.category !== category) return false;
    if (inventory === "In stock" && p.stock < 10) return false;
    if (inventory === "Low stock" && (p.stock === 0 || p.stock >= 10)) return false;
    if (inventory === "Out of stock" && p.stock !== 0) return false;
    if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "Price: Low to High") return a.price - b.price;
    if (sort === "Price: High to Low") return b.price - a.price;
    if (sort === "Name") return a.name.localeCompare(b.name);
    if (sort === "Stock") return a.stock - b.stock;
    if (sort === "Stock: High to Low") return b.stock - a.stock;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const hasFilters = query !== "" || category !== "All" || inventory !== "All" || sort !== "Newest";

  const resetFilters = () => {
    setQuery("");
    setCategory("All");
    setInventory("All");
    setSort("Newest");
    setPage(1);
  };

  const toggleSelect = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const allPageSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  const saveQuickPrice = async (p: UiProduct) => {
    const nextPrice = Number(quickPriceVal);
    if (quickPriceVal.trim() === "" || Number.isNaN(nextPrice) || nextPrice < 0) {
      toast.error("Enter a valid price");
      return;
    }
    setSaving(true);
    try {
      await save({ data: toSaveInput(p, { price: nextPrice }) });
      await cache.invalidateQueries({ queryKey: ["products"] });
      setQuickPriceId(null);
      toast.success("Price updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update price");
    } finally {
      setSaving(false);
    }
  };

  const stepStock = async (p: UiProduct, delta: number) => {
    const nextStock = Math.max(0, p.stock + delta);
    if (nextStock === p.stock || saving) return;
    setSaving(true);
    try {
      await save({ data: toSaveInput(p, { stock: nextStock }) });
      await cache.invalidateQueries({ queryKey: ["products"] });
      toast.success(`Stock updated to ${nextStock}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update stock");
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (id: string, active: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      await toggleActive({ data: { id, active } });
      await cache.invalidateQueries({ queryKey: ["products"] });
      toast.success(active ? "Product is live on your store" : "Product hidden from your store");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change this product's visibility");
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSave = async (patch: {
    category?: Category;
    stock?: number;
    gst?: Product["gst"];
  }) => {
    if (!selected.length) return;
    setSaving(true);
    try {
      await bulkUpdate({
        data: {
          ids: selected,
          ...(patch.category !== undefined ? { category: patch.category } : {}),
          ...(patch.stock !== undefined ? { stockSet: patch.stock } : {}),
          ...(patch.gst !== undefined ? { gstRate: Number(patch.gst) } : {}),
        },
      });
      await cache.invalidateQueries({ queryKey: ["products"] });
      setBulkOpen(false);
      toast.success(`Updated ${selected.length} products`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update products");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selected.length) return;
    setSaving(true);
    try {
      await remove({ data: { ids: selected } });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["products"] }),
        cache.invalidateQueries({ queryKey: ["product-plan-usage"] }),
      ]);
      toast.success(`Deleted ${selected.length} product${selected.length === 1 ? "" : "s"}`);
      setSelected([]);
      setConfirmDeleteOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to delete products");
    } finally {
      setSaving(false);
    }
  };

  const usedCount = usageQuery.data?.used ?? products.length;
  const planLimit = usageQuery.data?.limit ?? null;
  const planName = usageQuery.data?.planName ?? "";
  const pct = planLimit ? Math.min(100, Math.round((usedCount / planLimit) * 100)) : 0;
  const atLimit = planLimit !== null && usedCount >= planLimit;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description={`${num(products.length)} products · ${num(products.filter((p) => p.stock < 10).length)} need restocking`}
      >
        {atLimit ? (
          <Button asChild variant="outline">
            <Link to="/billing">
              <Lock className="size-4" /> Limit reached ({usedCount}/{planLimit})
            </Link>
          </Button>
        ) : (
          <Button asChild className="bg-forest text-primary-foreground">
            <Link to="/products/new">
              <Plus className="size-4" /> Add product
            </Link>
          </Button>
        )}
      </PageHeader>

      {atLimit ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-xs">
          <span className="font-medium text-warning">
            Product limit reached ({usedCount}/{planLimit} on the {planName} plan). Upgrade to add more products.
          </span>
          <Button asChild size="sm" className="bg-forest text-primary-foreground">
            <Link to="/billing">Upgrade plan</Link>
          </Button>
        </section>
      ) : null}

      <QuickStoreSettings />

      <section className={`${panel} flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center`}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Plan usage{planName ? ` · ${planName} plan` : ""}</span>
            <span className="text-muted-foreground">{num(usedCount)}{planLimit !== null ? ` / ${num(planLimit)}` : ""} products{planLimit === null && usageQuery.data ? " · unlimited" : ""}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Product plan limit"
            aria-valuenow={usedCount}
            aria-valuemin={0}
            aria-valuemax={planLimit ?? usedCount}
            className="mt-2 h-1.5 rounded-full bg-secondary"
          >
            <div className="h-full rounded-full bg-forest transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <Link to="/billing" className="shrink-0 text-xs font-medium text-forest hover:underline">
          View upgrade options →
        </Link>
      </section>

      <section className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-52 sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search products"
            placeholder="Search products…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            className="bg-surface pl-9"
          />
        </div>
        <Select
          value={category}
          onValueChange={(v) => {
            setCategory(v as "All" | Category);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Category" className="w-full min-w-[130px] flex-1 bg-surface sm:w-36 sm:flex-none">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All categories</SelectItem>
            {categoryOptions.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={inventory}
          onValueChange={(v) => {
            setInventory(v as InvFilter);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Inventory status" className="w-full min-w-[130px] flex-1 bg-surface sm:w-40 sm:flex-none">
            <SelectValue placeholder="Inventory status" />
          </SelectTrigger>
          <SelectContent>
            {(["All", "In stock", "Low stock", "Out of stock"] as const).map((s) => (
              <SelectItem key={s} value={s}>
                {s === "All" ? "All stock" : s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as SortBy)}>
          <SelectTrigger aria-label="Sort products" className="w-full min-w-[140px] flex-1 bg-surface sm:w-44 sm:flex-none">
            <SelectValue placeholder="Sort" />
          </SelectTrigger>
          <SelectContent>
            {(
              [
                "Newest",
                "Recently updated",
                "Price: Low to High",
                "Price: High to Low",
                "Name",
                "Stock",
                "Stock: High to Low",
              ] as const
            ).map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div
          role="group"
          aria-label="Layout"
          className="flex items-center gap-1 rounded-lg bg-secondary p-1"
        >
          {(
            [
              ["grid", LayoutGrid, "Cards"],
              ["list", List, "List"],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              aria-label={`${label} view`}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                view === v ? "bg-surface shadow-xs text-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
        {hasFilters ? (
          <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
            Reset filters
          </Button>
        ) : null}
      </section>

      {selected.length > 0 ? (
        <div className="sticky top-16 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/20 bg-forest-soft px-4 py-3 shadow-sm">
          <p className="text-sm font-medium text-forest">{selected.length} selected</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setSelected(allPageSelected ? [] : rows.map((r) => r.id))
              }
            >
              {allPageSelected ? "Deselect" : "Select all"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
              Bulk edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              Delete selected
            </Button>
          </div>
        </div>
      ) : null}

      {isFetching && products.length === 0 ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <section className={panel}>
          <EmptyState
            icon={Package}
            title="Add your first product"
            description="Your catalogue is empty. Add your first product to start building your store."
          >
            <Button asChild className="bg-forest text-primary-foreground">
              <Link to="/products/new">Add your first product</Link>
            </Button>
          </EmptyState>
        </section>
      ) : rows.length === 0 ? (
        <section className={panel}>
          <EmptyState
            icon={Package}
            title="No products match"
            description="Try a different category, inventory status, or search term."
          >
            <Button variant="outline" onClick={resetFilters}>
              Reset filters
            </Button>
          </EmptyState>
        </section>
      ) : view === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {rows.map((p) => {
            const isChecked = selected.includes(p.id);
            const editingPrice = quickPriceId === p.id;
            return (
              <li
                key={p.id}
                className={cn(
                  panel,
                  "min-w-0 p-3 sm:p-4",
                  !p.active && "opacity-75",
                  isChecked && "ring-2 ring-forest",
                )}
              >
                <div className={cn("relative aspect-square rounded-lg p-2", p.tone)}>
                  <div className="flex items-start justify-between gap-1">
                    <Checkbox
                      aria-label={`Select ${p.name}`}
                      checked={isChecked}
                      onCheckedChange={() => toggleSelect(p.id)}
                      className="bg-surface"
                    />
                    <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      No photo
                    </span>
                  </div>
                  {p.stock === 0 ? (
                    <span className="absolute bottom-2 left-2 rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-medium text-danger">
                      Out of stock
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      to="/products/$id"
                      params={{ id: p.id }}
                      className="block truncate text-sm font-medium hover:text-forest"
                    >
                      {p.name}
                    </Link>
                    {editingPrice ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Quick price for ${p.name}`}
                          value={quickPriceVal}
                          onChange={(e) => setQuickPriceVal(e.target.value)}
                          className="h-7 w-24 text-xs"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7 text-forest"
                          disabled={saving}
                          aria-label="Save quick price"
                          onClick={() => saveQuickPrice(p)}
                        >
                          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          aria-label="Cancel quick price"
                          onClick={() => setQuickPriceId(null)}
                        >
                          <X className="size-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-0.5 flex items-center gap-1">
                        <span className="text-sm text-muted-foreground">{inr(p.price)}</span>
                        <button
                          type="button"
                          aria-label={`Quick edit price for ${p.name}`}
                          onClick={() => {
                            setQuickPriceId(p.id);
                            setQuickPriceVal(String(p.price));
                          }}
                          className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                        >
                          <Pencil className="size-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Decrease stock for ${p.name}`}
                      disabled={saving || p.stock === 0}
                      onClick={() => stepStock(p, -1)}
                      className="rounded border p-1 text-xs hover:bg-secondary disabled:opacity-40"
                    >
                      <Minus className="size-3" />
                    </button>
                    <StockBadge stock={p.stock} />
                    <button
                      type="button"
                      aria-label={`Increase stock for ${p.name}`}
                      disabled={saving}
                      onClick={() => stepStock(p, 1)}
                      className="rounded border p-1 text-xs hover:bg-secondary disabled:opacity-40"
                    >
                      <Plus className="size-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Link
                      to="/products/$id"
                      params={{ id: p.id }}
                      className="text-xs text-forest hover:underline"
                    >
                      Edit
                    </Link>
                    <button
                      type="button"
                      aria-label={`Delete ${p.name}`}
                      onClick={() => {
                        setSelected([p.id]);
                        setConfirmDeleteOpen(true);
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className={`${panel} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="w-10 px-4 py-3">
                  <Checkbox
                    aria-label="Select all products on page"
                    checked={allPageSelected}
                    onCheckedChange={() =>
                      setSelected(allPageSelected ? [] : rows.map((r) => r.id))
                    }
                  />
                </th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Stock</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-secondary/50">
                  <td className="px-4 py-3">
                    <Checkbox
                      aria-label={`Select ${p.name}`}
                      checked={selected.includes(p.id)}
                      onCheckedChange={() => toggleSelect(p.id)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      to="/products/$id"
                      params={{ id: p.id }}
                      className="flex items-center gap-3 font-medium hover:text-forest"
                    >
                      <span className={cn("size-10 shrink-0 rounded-lg", p.tone)} />
                      <span className="truncate">{p.name}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{p.category}</td>
                  <td className="px-4 py-3 font-medium">
                    {quickPriceId === p.id ? (
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          min="0"
                          value={quickPriceVal}
                          onChange={(e) => setQuickPriceVal(e.target.value)}
                          className="h-7 w-20 text-xs"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7 text-forest"
                          onClick={() => saveQuickPrice(p)}
                        >
                          <Check className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          onClick={() => setQuickPriceId(null)}
                        >
                          <X className="size-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickPriceId(p.id);
                          setQuickPriceVal(String(p.price));
                        }}
                        className="inline-flex items-center gap-1 hover:text-forest"
                      >
                        {inr(p.price)}
                        <Pencil className="size-3 text-muted-foreground" />
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Decrease stock for ${p.name}`}
                        onClick={() => stepStock(p, -1)}
                        className="rounded border p-0.5 hover:bg-secondary"
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="w-6 text-center">{p.stock}</span>
                      <button
                        type="button"
                        aria-label={`Increase stock for ${p.name}`}
                        onClick={() => stepStock(p, 1)}
                        className="rounded border p-0.5 hover:bg-secondary"
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {!p.active ? (
                      <StatusBadge>Draft</StatusBadge>
                    ) : (
                      <StockBadge stock={p.stock} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Switch
                        aria-label={`Show ${p.name} on store`}
                        checked={p.active}
                        onCheckedChange={(v) => setActive(p.id, v)}
                      />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${p.name}`}>
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link to="/products/$id" params={{ id: p.id }}>
                              Edit product
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setActive(p.id, !p.active)}>
                            {p.active ? "Move to Draft" : "Publish live"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-danger"
                            onSelect={() => {
                              setSelected([p.id]);
                              setConfirmDeleteOpen(true);
                            }}
                          >
                            <Trash2 className="size-3.5" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {sorted.length > PAGE_SIZE ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, sorted.length)}{" "}
            of {sorted.length}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span>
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
            </Button>
          </div>
        </div>
      ) : null}

      <BulkEditDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        count={selected.length}
        saving={saving}
        onApply={handleBulkSave}
      />

      <ConfirmDestructiveDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={`Delete ${selected.length} selected product(s)?`}
        description="This action permanently removes the selected items from your catalogue."
        confirmLabel={saving ? "Deleting…" : "Delete selected"}
        loading={saving}
        onConfirm={handleDeleteSelected}
      />
    </div>
  );
}


/** Store name, link and order-alert switch, saved to the merchant's real profile. */
function QuickStoreSettings() {
  const cache = useQueryClient();
  const saveSettings = useServerFn(updateStoreSettings);
  const { data, isLoading } = useQuery({ queryKey: ["store-settings"], queryFn: () => getStoreSettings() });
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [alerts, setAlerts] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setName(data.store_name ?? "");
    setSlug(data.store_slug ?? "");
    setAlerts(data.order_alerts ?? true);
  }, [data]);

  if (isLoading || !data) return null;

  const dirty =
    name !== (data.store_name ?? "") || slug !== (data.store_slug ?? "") || alerts !== (data.order_alerts ?? true);

  const submit = async () => {
    setBusy(true);
    try {
      await saveSettings({ data: { storeName: name, storeSlug: slug, orderAlerts: alerts } });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["store-settings"] }),
        cache.invalidateQueries({ queryKey: ["theme-editor"] }),
      ]);
      toast.success("Store settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your store settings.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${panel} grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center`}>
      <Input aria-label="Store name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Store name" />
      <div className="flex items-center gap-2 rounded-lg border bg-secondary/40 px-3 py-1 text-xs">
        <span className="shrink-0 font-mono text-muted-foreground">/shop/</span>
        <Input
          aria-label="Store link"
          value={slug}
          maxLength={40}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          className="h-7 min-w-0 flex-1 border-0 bg-transparent px-0 font-mono text-xs shadow-none focus-visible:ring-0"
        />
        {data.store_slug ? (
          <Link to="/shop/$slug" params={{ slug: data.store_slug }} className="shrink-0 text-forest">
            <ExternalLink className="size-3.5" />
          </Link>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-xs">
        <Switch checked={alerts} onCheckedChange={setAlerts} />
        Email me about every new order
      </label>
      <Button type="button" size="sm" variant="outline" disabled={busy || !dirty} onClick={() => void submit()}>
        {busy ? "Saving…" : "Save store settings"}
      </Button>
    </section>
  );
}
