import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Field, panel, StatusBadge } from "@/components/dash";
import { ConfirmDestructiveDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Product } from "@/lib/commerce";
import { inr } from "@/lib/format";
import { discardUploadedImage, uploadProductImage } from "@/lib/product-image-upload";
import { deleteProduct, listProducts, saveProduct } from "@/lib/store.functions";
import { cn } from "@/lib/utils";

const DEFAULT_CATEGORIES = ["Textiles", "Brassware", "Woodwork", "Home scent", "Pottery"];
// Rates the backend accepts for products.
const GST_RATES = ["0", "0.25", "3", "5", "12", "18", "28"];
const STORE_DEFAULT_GST = 12;
const MAX_VARIANTS = 20;

export type ServerProduct = Awaited<ReturnType<typeof listProducts>>[number];
export type UiProduct = Product & { server?: ServerProduct };

const GST_VALUES = ["0", "5", "12", "18", "28"];

export function toUiProduct(p: ServerProduct): UiProduct {
  const rate = p.gst_rate === null ? "" : String(p.gst_rate);
  return {
    id: p.id,
    name: p.title,
    price: p.price,
    stock: p.stock,
    category: p.category ?? "",
    gst: (GST_VALUES.includes(rate) ? rate : "12") as Product["gst"],
    active: p.is_active ?? true,
    tone: "bg-forest-soft",
    server: p,
  };
}

/** Full save payload for an existing product, preserving fields the caller does not change. */
export function toSaveInput(
  p: UiProduct,
  o: { name?: string; price?: number; stock?: number; category?: string; gst?: Product["gst"] } = {},
) {
  const s = p.server;
  const price = o.price ?? p.price;
  const compare = s?.compare_at_price ?? null;
  return {
    id: p.id,
    title: o.name ?? p.name,
    description: s?.description ?? "",
    price,
    stock: o.stock ?? p.stock,
    category: o.category ?? p.category,
    compareAtPrice: compare !== null && compare > price ? compare : null,
    hsnCode: s?.hsn_code ?? "",
    gstRate: o.gst !== undefined ? Number(o.gst) : (s?.gst_rate ?? null),
    sku: s?.sku ?? "",
    variants: s?.variants ?? [],
  };
}

type EditorStatus = "Orderable live" | "Out of stock";

function initialStatus(product?: UiProduct): EditorStatus {
  return product && product.stock === 0 ? "Out of stock" : "Orderable live";
}

const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function ProductEditor({ product }: { product?: UiProduct }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const save = useServerFn(saveProduct);
  const remove = useServerFn(deleteProduct);

  // Categories already used in this store (same cache the Products page uses).
  const { data: allProducts } = useQuery({
    queryKey: ["products"],
    queryFn: async () => (await listProducts()).map(toUiProduct),
  });
  const categoryOptions = useMemo(
    () => [...new Set([...DEFAULT_CATEGORIES, ...(allProducts ?? []).map((p) => p.category).filter(Boolean)])],
    [allProducts],
  );

  const initial = useMemo(
    () => ({
      title: product?.name ?? "",
      description: product?.server?.description ?? "",
      status: initialStatus(product),
      price: product ? String(product.price) : "",
      compareAt: product?.server?.compare_at_price ? String(product.server.compare_at_price) : "",
      sku: product?.server?.sku ?? "",
      stock: product ? String(product.stock) : "10",
      hsn: product?.server?.hsn_code ?? "",
      gst: product?.server?.gst_rate != null ? String(product.server.gst_rate) : "default",
      category: product?.category ?? "",
      variants: product?.server?.variants ?? [],
    }),
    [product],
  );

  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [status, setStatus] = useState<EditorStatus>(initial.status);
  const [price, setPrice] = useState(initial.price);
  const [compareAt, setCompareAt] = useState(initial.compareAt);
  const [sku, setSku] = useState(initial.sku);
  const [stock, setStock] = useState(initial.stock);
  const [hsn, setHsn] = useState(initial.hsn);
  const [gstChoice, setGstChoice] = useState(initial.gst);
  const [category, setCategory] = useState(initial.category);
  const [variants, setVariants] = useState<string[]>(initial.variants);
  const [variantDraft, setVariantDraft] = useState("");

  // Photo: `photoPath` is undefined when unchanged, "" when removed, or the storage path of a new upload.
  const [photoPath, setPhotoPath] = useState<string | undefined>(undefined);
  const [photoUrl, setPhotoUrl] = useState<string | null>(product?.server?.image_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [errors, setErrors] = useState<{
    title?: string;
    price?: string;
    compare?: string;
    stock?: string;
    hsn?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const isDirty =
    photoPath !== undefined ||
    JSON.stringify({ title, description, status, price, compareAt, sku, stock, hsn, gst: gstChoice, category, variants }) !==
      JSON.stringify(initial);

  /** Removes a photo that was uploaded in this session but never attached to a saved product. */
  const dropPendingUpload = async () => {
    if (photoPath) await discardUploadedImage(photoPath);
  };

  const handleFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || uploading) return;
    setUploading(true);
    setUploadError("");
    try {
      const uploaded = await uploadProductImage(file);
      await dropPendingUpload();
      setPhotoPath(uploaded.path);
      setPhotoUrl(URL.createObjectURL(file));
    } catch (e) {
      setUploadError(errMsg(e, "Could not upload the photo."));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removePhoto = async () => {
    await dropPendingUpload();
    // Only mark an existing saved photo for removal; a fresh product just has nothing to save.
    setPhotoPath(product?.server?.image_url ? "" : undefined);
    setPhotoUrl(null);
  };

  const addVariant = () => {
    const clean = variantDraft.trim().slice(0, 40);
    setVariantDraft("");
    if (!clean || variants.includes(clean) || variants.length >= MAX_VARIANTS) return;
    setVariants((prev) => [...prev, clean]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    const nextErrors: typeof errors = {};
    if (!title.trim()) nextErrors.title = "Enter a product title.";
    const parsedPrice = Number(price);
    if (price.trim() === "" || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      nextErrors.price = "Enter a valid price in rupees.";
    }
    const effectiveStock = status === "Out of stock" ? 0 : Number(stock);
    if (stock.trim() === "" || !Number.isInteger(effectiveStock) || effectiveStock < 0) {
      nextErrors.stock = "Enter a whole-number stock count (0 or more).";
    }
    const compareNum = compareAt.trim() === "" ? null : Number(compareAt);
    if (compareNum !== null && (Number.isNaN(compareNum) || compareNum <= parsedPrice)) {
      nextErrors.compare = "Compare-at must be higher than the price, or leave it empty.";
    }
    if (hsn.trim() !== "" && !/^\d{4,8}$/.test(hsn.trim())) nextErrors.hsn = "HSN code must be 4–8 digits.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await save({
        data: {
          ...(product ? { id: product.id } : {}),
          title: title.trim(),
          description: description.trim(),
          price: parsedPrice,
          stock: effectiveStock,
          category: category.trim(),
          compareAtPrice: compareNum,
          hsnCode: hsn.trim(),
          gstRate: gstChoice === "default" ? STORE_DEFAULT_GST : Number(gstChoice),
          sku: sku.trim(),
          variants,
          ...(photoPath !== undefined ? { imagePath: photoPath } : {}),
        },
      });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["products"] }),
        cache.invalidateQueries({ queryKey: ["product-plan-usage"] }),
      ]);
      toast.success(product ? "Product updated" : "Product created");
      await navigate({ to: "/products" });
    } catch (err) {
      toast.error(errMsg(err, "Unable to save product"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!product || deleting) return;
    setDeleting(true);
    try {
      await remove({ data: { id: product.id } });
      await dropPendingUpload();
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["products"] }),
        cache.invalidateQueries({ queryKey: ["product-plan-usage"] }),
      ]);
      toast.success("Product deleted");
      await navigate({ to: "/products" });
    } catch (err) {
      toast.error(errMsg(err, "Unable to delete product"));
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const previewPrice = Number(price) > 0 ? Number(price) : 0;
  const previewCompare = Number(compareAt) > previewPrice ? Number(compareAt) : 0;
  const previewStock = status === "Out of stock" ? 0 : Number(stock) || 0;
  const discountPct =
    previewCompare > previewPrice && previewPrice > 0
      ? Math.round(((previewCompare - previewPrice) / previewCompare) * 100)
      : 0;
  const savingsAmount = previewCompare > previewPrice ? previewCompare - previewPrice : 0;

  const handleCancel = () => {
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    void navigate({ to: "/products" });
  };

  return (
    <form onSubmit={handleSave} noValidate className="space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Link to="/products" className="hover:text-foreground">
              Products
            </Link>
            <ChevronRight className="size-3.5" />
            <span className="text-foreground">{title.trim() || "New product"}</span>
          </nav>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{product ? product.name : "Add product"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={status} onValueChange={(v) => setStatus(v as EditorStatus)}>
            <SelectTrigger aria-label="Product status" className="w-44 bg-surface">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Orderable live">Orderable live</SelectItem>
              <SelectItem value="Out of stock">Out of stock</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={handleCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || uploading} className="bg-forest text-primary-foreground">
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : product ? "Save" : "Add product"}
          </Button>
          {isDirty ? (
            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">
              Unsaved changes
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <section className={`${panel} space-y-4 p-5`}>
            <Field id="prod-title" label="Title">
              <Input
                id="prod-title"
                value={title}
                maxLength={200}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder="e.g. Linen Throw"
              />
              {errors.title ? (
                <p role="alert" className="text-xs text-danger">
                  {errors.title}
                </p>
              ) : null}
            </Field>
            <Field
              id="prod-desc"
              label="Description"
              hint={`Optional · shown on your storefront product page · ${description.length}/5000`}
            >
              <Textarea
                id="prod-desc"
                rows={4}
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Handwoven cotton-linen throw with raw fringe edges…"
              />
            </Field>
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <div>
              <h2 className="font-semibold">Photo</h2>
              <p className="text-xs text-muted-foreground">
                Optional · JPG, PNG, WebP or GIF up to 5 MB. Uploaded to your store and shown on your storefront.
              </p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              aria-label="Upload product photo"
              onChange={(e) => void handleFile(e.target.files)}
            />
            {uploadError ? (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
                {uploadError}
              </p>
            ) : null}
            {photoUrl ? (
              <div className="flex items-center gap-4">
                <img src={photoUrl} alt={title || "Product photo"} className="size-28 rounded-lg border object-cover" />
                <div className="flex flex-col items-start gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                    {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
                    {uploading ? "Uploading…" : "Replace photo"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="text-danger" disabled={uploading} onClick={() => void removePhoto()}>
                    <Trash2 className="size-3.5" /> Remove photo
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFile(e.dataTransfer.files);
                }}
                className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-8 text-center hover:bg-secondary/70 disabled:opacity-60"
              >
                {uploading ? <Loader2 className="size-6 animate-spin text-muted-foreground" /> : <ImagePlus className="size-6 text-muted-foreground" />}
                <p className="mt-2 text-sm font-medium">{uploading ? "Uploading…" : "Drop a product photo here, or click to browse"}</p>
              </button>
            )}
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Pricing</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="prod-price"
                label="Price (₹)"
                {...(previewPrice > 0 ? { hint: `Shown as ${inr(previewPrice)}` } : {})}
              >
                <Input
                  id="prod-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    if (errors.price) setErrors((prev) => ({ ...prev, price: undefined }));
                  }}
                  placeholder="1499"
                />
                {errors.price ? (
                  <p role="alert" className="text-xs text-danger">
                    {errors.price}
                  </p>
                ) : null}
              </Field>
              <Field
                id="prod-compare"
                label="Compare-at (₹)"
                hint={previewCompare > 0 ? `Shown as ${inr(previewCompare)} struck through` : "Optional"}
              >
                <Input
                  id="prod-compare"
                  type="number"
                  min="0"
                  step="0.01"
                  value={compareAt}
                  onChange={(e) => {
                    setCompareAt(e.target.value);
                    if (errors.compare) setErrors((prev) => ({ ...prev, compare: undefined }));
                  }}
                  placeholder="1999"
                />
                {errors.compare ? (
                  <p role="alert" className="text-xs text-danger">
                    {errors.compare}
                  </p>
                ) : null}
              </Field>
            </div>
            {discountPct > 0 ? (
              <div className="rounded-lg border border-forest/20 bg-forest-soft px-3 py-2 text-xs font-medium text-forest">
                {discountPct}% off · Shoppers see {inr(previewPrice)} · They save {inr(savingsAmount)}
              </div>
            ) : null}
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Inventory</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="prod-sku" label="SKU" hint="Optional">
                <Input
                  id="prod-sku"
                  value={sku}
                  maxLength={40}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="FH-THRW-01"
                />
              </Field>
              <Field id="prod-stock" label="Stock quantity">
                <Input
                  id="prod-stock"
                  type="number"
                  min="0"
                  step="1"
                  value={status === "Out of stock" ? "0" : stock}
                  disabled={status === "Out of stock"}
                  onChange={(e) => {
                    setStock(e.target.value);
                    if (errors.stock) setErrors((prev) => ({ ...prev, stock: undefined }));
                  }}
                />
                {errors.stock ? (
                  <p role="alert" className="text-xs text-danger">
                    {errors.stock}
                  </p>
                ) : null}
              </Field>
            </div>
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">GST &amp; tax</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="prod-hsn" label="HSN code" hint="Optional · 4–8 digits · printed on GST invoices">
                <Input
                  id="prod-hsn"
                  value={hsn}
                  inputMode="numeric"
                  maxLength={8}
                  onChange={(e) => {
                    setHsn(e.target.value);
                    if (errors.hsn) setErrors((prev) => ({ ...prev, hsn: undefined }));
                  }}
                  placeholder="e.g. 6304"
                />
                {errors.hsn ? (
                  <p role="alert" className="text-xs text-danger">
                    {errors.hsn}
                  </p>
                ) : null}
              </Field>
              <Field id="prod-gst" label="GST rate">
                <Select value={gstChoice} onValueChange={setGstChoice}>
                  <SelectTrigger id="prod-gst" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Store default ({STORE_DEFAULT_GST}%)</SelectItem>
                    {GST_RATES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}% GST
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </section>

          <section className={`${panel} space-y-3 p-5`}>
            <div>
              <h2 className="font-semibold">Variants</h2>
              <p className="text-xs text-muted-foreground">
                Optional · choices shoppers pick from, such as sizes or colours. Press Enter to add.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {variants.map((val) => (
                <span key={val} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs">
                  {val}
                  <button
                    type="button"
                    aria-label={`Remove ${val}`}
                    onClick={() => setVariants((prev) => prev.filter((item) => item !== val))}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <Input
                aria-label="Add variant"
                value={variantDraft}
                maxLength={40}
                disabled={variants.length >= MAX_VARIANTS}
                onChange={(e) => setVariantDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addVariant();
                  }
                }}
                placeholder="e.g. Small"
                className="h-7 w-36 text-xs"
              />
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={addVariant}>
                <Plus className="size-3" /> Add
              </Button>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Organisation</h2>
            <Field id="prod-status-side" label="Status">
              <Select value={status} onValueChange={(v) => setStatus(v as EditorStatus)}>
                <SelectTrigger id="prod-status-side" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Orderable live">Orderable live</SelectItem>
                  <SelectItem value="Out of stock">Out of stock</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="prod-cat" label="Category" hint="Pick one or type a new category.">
              <Input
                id="prod-cat"
                list="prod-cat-list"
                value={category}
                maxLength={80}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Textiles"
              />
              <datalist id="prod-cat-list">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
          </section>

          <section className={`${panel} space-y-3 p-5`}>
            <h2 className="text-sm font-semibold">Live product preview</h2>
            <div className="rounded-lg border p-3">
              <div
                className={cn(
                  "flex aspect-square items-center justify-center overflow-hidden rounded-lg",
                  product?.tone ?? "bg-forest-soft",
                )}
              >
                {photoUrl ? (
                  <img src={photoUrl} alt={title || "Product preview"} className="size-full object-cover" />
                ) : (
                  <span className="rounded-full bg-surface/90 px-2.5 py-1 text-[11px] text-muted-foreground">
                    No photo
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{title.trim() || "Untitled product"}</p>
                  <p className="text-xs text-muted-foreground">{category.trim() || "No category"}</p>
                </div>
                <StatusBadge tone={previewStock === 0 ? "bad" : "good"}>
                  {previewStock === 0 ? "Out of stock" : "In stock"}
                </StatusBadge>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-semibold">{inr(previewPrice)}</span>
                {previewCompare > 0 ? (
                  <span className="text-xs text-muted-foreground line-through">{inr(previewCompare)}</span>
                ) : null}
              </div>
            </div>
          </section>

          {product ? (
            <section className="rounded-xl border border-danger/30 bg-danger-soft/40 p-5">
              <h2 className="font-semibold text-danger">Danger zone</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Deleting removes this product and its photo from your catalogue permanently.
              </p>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="mt-4"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="size-3.5" /> Delete product
              </Button>
              <ConfirmDestructiveDialog
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                title={`Delete ${product.name}?`}
                description="This permanently removes the product from your catalogue. Existing order history is kept."
                confirmLabel={deleting ? "Deleting…" : "Delete product"}
                loading={deleting}
                onConfirm={handleDelete}
              />
            </section>
          ) : null}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(106px+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 border-t bg-surface/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <span className="text-xs text-muted-foreground">{isDirty ? "Unsaved changes" : "No changes"}</span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving || uploading} className="bg-forest text-primary-foreground">
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {saving ? "Saving…" : product ? "Save" : "Add product"}
          </Button>
        </div>
      </div>

      <ConfirmDestructiveDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard your changes?"
        description="You have unsaved product edits. Leaving this page will lose those changes."
        confirmLabel="Discard changes"
        onConfirm={async () => {
          setDiscardOpen(false);
          await dropPendingUpload();
          void navigate({ to: "/products" });
        }}
      />
    </form>
  );
}
