import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ChevronRight,
  GripVertical,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Field, panel, StatusBadge, ToggleRow } from "@/components/dash";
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
import { productSchema, type Product } from "@/lib/commerce";
import { bulkDeleteProducts, saveProduct, type listProducts } from "@/lib/store.functions";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";

const CATEGORIES: Product["category"][] = [
  "Textiles",
  "Brassware",
  "Woodwork",
  "Home scent",
  "Pottery",
];
const GST_RATES: Product["gst"][] = ["0", "5", "12", "18", "28"];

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
    category: (p.category ?? "") as Product["category"],
    gst: (GST_VALUES.includes(rate) ? rate : "12") as Product["gst"],
    active: true,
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
type ImageItem = { id: string; src: string; name: string };
type VariantOption = { id: string; name: string; values: string[]; draftValue: string };

function initialStatus(product?: Product): EditorStatus {
  if (!product) return "Orderable live";
  if (product.stock === 0) return "Out of stock";
  return "Orderable live";
}

export function ProductEditor({ product }: { product?: UiProduct }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const save = useServerFn(saveProduct);
  const remove = useServerFn(bulkDeleteProducts);

  const [title, setTitle] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.server?.description ?? "");
  const [status, setStatus] = useState<EditorStatus>(() => initialStatus(product));
  const [images, setImages] = useState<ImageItem[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [compareAt, setCompareAt] = useState(product?.server?.compare_at_price ? String(product.server.compare_at_price) : "");
  const [cost, setCost] = useState("");

  const [sku, setSku] = useState(product?.server?.sku ?? "");
  const [stock, setStock] = useState(product ? String(product.stock) : "10");
  const [trackInventory, setTrackInventory] = useState(true);

  const [hsn, setHsn] = useState(product?.server?.hsn_code ?? "");
  const [gstChoice, setGstChoice] = useState<"default" | Product["gst"]>(product?.gst ?? "default");
  const [category, setCategory] = useState<Product["category"]>(product?.category ?? "Textiles");

  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [emailOnOrder, setEmailOnOrder] = useState(true);
  const [variants, setVariants] = useState<VariantOption[]>([
    { id: "v1", name: "Size", values: ["Standard"], draftValue: "" },
  ]);

  const [errors, setErrors] = useState<{
    title?: string | undefined;
    price?: string | undefined;
    stock?: string | undefined;
  }>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [uploadState, setUploadState] = useState<"idle" | "uploading" | "error">("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadErrorDetail, setUploadErrorDetail] = useState("");
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const uploadTimerRef = useRef<number | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (uploadTimerRef.current !== null) window.clearInterval(uploadTimerRef.current);
    };
  }, []);

  const initialSnapshot = useMemo(
    () =>
      JSON.stringify({
        title: product?.name ?? "",
        description: product?.server?.description ?? "",
        status: initialStatus(product),
        price: product ? String(product.price) : "",
        compareAt: product?.server?.compare_at_price ? String(product.server.compare_at_price) : "",
        cost: "",
        sku: product?.server?.sku ?? "",
        stock: product ? String(product.stock) : "10",
        trackInventory: true,
        hsn: product?.server?.hsn_code ?? "",
        gstChoice: product?.gst ?? "default",
        category: product?.category ?? "Textiles",
        tags: [] as string[],
        emailOnOrder: true,
        variants: [{ id: "v1", name: "Size", values: ["Standard"] }],
        imagesCount: 0,
      }),
    [product],
  );

  const isDirty = useMemo(
    () =>
      JSON.stringify({
        title,
        description,
        status,
        price,
        compareAt,
        cost,
        sku,
        stock,
        trackInventory,
        hsn,
        gstChoice,
        category,
        tags,
        emailOnOrder,
        variants: variants.map(({ id, name, values }) => ({ id, name, values })),
        imagesCount: images.length,
      }) !== initialSnapshot,
    [
      title,
      description,
      status,
      price,
      compareAt,
      cost,
      sku,
      stock,
      trackInventory,
      hsn,
      gstChoice,
      category,
      tags,
      emailOnOrder,
      variants,
      images.length,
      initialSnapshot,
    ],
  );

  const addImageFiles = (files: FileList | null, targetReplaceId: string | null = null) => {
    if (!files?.length) return;
    const validFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (validFiles.length === 0) return;
    if (offlineMode) {
      setUploadState("error");
      setUploadErrorDetail(
        `NetworkError: Navigator offline while attempting multipart POST for "${validFiles[0]?.name}" (${validFiles[0]?.size ?? 0} bytes).`,
      );
      return;
    }
    if (uploadTimerRef.current !== null) window.clearInterval(uploadTimerRef.current);
    setUploadState("uploading");
    setUploadProgress(18);
    setUploadErrorDetail("");
    uploadTimerRef.current = window.setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 100) {
          if (uploadTimerRef.current !== null) {
            window.clearInterval(uploadTimerRef.current);
            uploadTimerRef.current = null;
          }
          validFiles.forEach((file) => {
            const reader = new FileReader();
            reader.onload = () => {
              const item = {
                id: targetReplaceId ?? `${Date.now()}-${Math.random()}`,
                src: String(reader.result),
                name: file.name,
              };
              setImages((list) =>
                targetReplaceId
                  ? list.map((x) => (x.id === targetReplaceId ? item : x))
                  : [...list, item],
              );
            };
            reader.readAsDataURL(file);
          });
          setUploadState("idle");
          setReplaceTargetId(null);
          toast.success(targetReplaceId ? "Image replaced" : "Image uploaded");
          return 100;
        }
        return prev + 28;
      });
    }, 120);
  };

  const cancelUpload = () => {
    if (uploadTimerRef.current !== null) {
      window.clearInterval(uploadTimerRef.current);
      uploadTimerRef.current = null;
    }
    setUploadState("idle");
    setUploadProgress(0);
    setReplaceTargetId(null);
  };

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    setImages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      if (!item) return prev;
      copy.splice(to, 0, item);
      return copy;
    });
  };

  const addTag = () => {
    const clean = tagDraft.trim();
    if (!clean || tags.includes(clean)) {
      setTagDraft("");
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagDraft("");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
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
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const effectiveGst: Product["gst"] = gstChoice === "default" ? "12" : gstChoice;
    const parsed = productSchema.safeParse({
      name: title.trim(),
      price: parsedPrice,
      stock: effectiveStock,
      category,
      gst: effectiveGst,
    });
    if (!parsed.success) {
      toast.error("Check the highlighted fields before saving.");
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const compareNum = Number(compareAt);
      await save({
        data: {
          ...(product ? { id: product.id } : {}),
          title: parsed.data.name,
          description: description.trim(),
          price: parsed.data.price,
          stock: parsed.data.stock,
          category: parsed.data.category,
          compareAtPrice: compareNum > parsed.data.price ? compareNum : null,
          hsnCode: hsn.trim(),
          gstRate: Number(parsed.data.gst),
          sku: sku.trim(),
          variants: product?.server?.variants ?? [],
        },
      });
      await cache.invalidateQueries({ queryKey: ["products"] });
      toast.success(product ? "Product updated" : "Product created");
      await navigate({ to: "/products" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to save product");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!product || deleting) return;
    setDeleting(true);
    try {
      await remove({ data: { ids: [product.id] } });
      await cache.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product deleted");
      await navigate({ to: "/products" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to delete product");
    } finally {
      setDeleting(false);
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
      {offlineMode ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs font-medium text-warning"
        >
          <WifiOff className="size-4 shrink-0" />
          <span>
            You're offline. You can keep editing. Uploading an image or saving needs a connection.
          </span>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Link to="/products" className="hover:text-foreground">
              Products
            </Link>
            <ChevronRight className="size-3.5" />
            <span className="text-foreground">{title.trim() || "New product"}</span>
          </nav>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {product ? product.name : "Add product"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={offlineMode ? "default" : "outline"}
            size="sm"
            onClick={() => setOfflineMode((v) => !v)}
          >
            <WifiOff className="size-3.5" /> {offlineMode ? "Offline demo on" : "Offline demo"}
          </Button>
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
          <Button type="submit" disabled={saving} className="bg-forest text-primary-foreground">
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : "Save"}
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
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Images</h2>
                <p className="text-xs text-muted-foreground">Optional · drag thumbnails to reorder.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-xs text-danger"
                  onClick={() => {
                    setUploadState("error");
                    setUploadErrorDetail(
                      "StorageUploadError: 503 Service Unavailable at POST /storage/v1/object/product-images (demo).",
                    );
                  }}
                >
                  Simulate error
                </Button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-secondary">
                  <ImagePlus className="size-3.5" />
                  Add photo
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => addImageFiles(e.target.files)}
                  />
                </label>
              </div>
            </div>
            <input
              ref={replaceInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => addImageFiles(e.target.files, replaceTargetId)}
            />
            {uploadState === "uploading" ? (
              <div className="space-y-2 rounded-xl border bg-secondary/30 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium">Uploading image… {Math.min(100, uploadProgress)}%</span>
                  <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={cancelUpload}>
                    Cancel upload
                  </Button>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-forest transition-all"
                    style={{ width: `${Math.min(100, uploadProgress)}%` }}
                  />
                </div>
              </div>
            ) : null}
            {uploadState === "error" ? (
              <div role="alert" className="space-y-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-xs">
                <div className="flex items-center gap-2 font-medium text-danger">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>Image upload failed. Check your connection and try again.</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-surface text-xs"
                    onClick={() => {
                      if (offlineMode) {
                        toast.error("Still offline");
                        return;
                      }
                      setUploadState("idle");
                      toast.success("Upload retried cleanly");
                    }}
                  >
                    <RefreshCw className="size-3" /> Retry upload
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-surface text-xs"
                    onClick={() => {
                      setReplaceTargetId(null);
                      replaceInputRef.current?.click();
                    }}
                  >
                    Choose another image
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => setUploadState("idle")}
                  >
                    Dismiss
                  </Button>
                </div>
                <details className="text-[11px] text-muted-foreground">
                  <summary className="cursor-pointer font-medium">Technical details</summary>
                  <p className="mt-1 font-mono">{uploadErrorDetail || "ERR_CONNECTION_RESET"}</p>
                </details>
              </div>
            ) : null}
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addImageFiles(e.dataTransfer.files);
              }}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-8 text-center hover:bg-secondary/70"
            >
              <ImagePlus className="size-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">Drop product photos here, or click to browse</p>
              <p className="mt-1 text-xs text-muted-foreground">PNG, JPG or WebP · Demo uploader</p>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => addImageFiles(e.target.files)}
              />
            </label>
            {images.length > 0 ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((img, i) => (
                  <li
                    key={img.id}
                    draggable
                    onDragStart={() => setDragIndex(i)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null) moveImage(dragIndex, i);
                      setDragIndex(null);
                    }}
                    className="group relative overflow-hidden rounded-lg border bg-secondary"
                  >
                    <img src={img.src} alt={img.name} className="aspect-square w-full object-cover" />
                    <div className="flex items-center justify-between bg-surface/95 px-2 py-1 text-[10px]">
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <GripVertical className="size-3 cursor-grab" /> #{i + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setReplaceTargetId(img.id);
                          replaceInputRef.current?.click();
                        }}
                        className="font-medium text-forest hover:underline"
                      >
                        Replace image
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${img.name}`}
                        onClick={() => setImages((prev) => prev.filter((x) => x.id !== img.id))}
                        className="text-danger"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Pricing</h2>
            <div className="grid gap-4 sm:grid-cols-3">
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
                hint={
                  previewCompare > 0
                    ? `Shown as ${inr(previewCompare)} struck through`
                    : "Optional"
                }
              >
                <Input
                  id="prod-compare"
                  type="number"
                  min="0"
                  step="0.01"
                  value={compareAt}
                  onChange={(e) => setCompareAt(e.target.value)}
                  placeholder="1999"
                />
              </Field>
              <Field id="prod-cost" label="Cost per item (₹)" hint="Optional · private">
                <Input
                  id="prod-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="820"
                />
              </Field>
            </div>
            {discountPct > 0 ? (
              <div className="rounded-lg border border-forest/20 bg-forest-soft px-3 py-2 text-xs font-medium text-forest">
                {discountPct}% off · Shoppers see {inr(previewPrice)} · They save{" "}
                {inr(savingsAmount)}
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
            <ToggleRow
              id="track-inv"
              title="Track inventory"
              description="Automatically reduce stock when an order is placed."
              checked={trackInventory}
              onChange={setTrackInventory}
            />
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">GST &amp; tax</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="prod-hsn" label="HSN code" hint="Optional · printed on GST invoices">
                <Input
                  id="prod-hsn"
                  value={hsn}
                  onChange={(e) => setHsn(e.target.value)}
                  placeholder="e.g. 6304"
                />
              </Field>
              <Field id="prod-gst" label="GST rate">
                <Select
                  value={gstChoice}
                  onValueChange={(v) => setGstChoice(v as "default" | Product["gst"])}
                >
                  <SelectTrigger id="prod-gst" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Store default (12%)</SelectItem>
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

          <section className={`${panel} space-y-4 p-5`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Variants</h2>
                <p className="text-xs text-muted-foreground">Optional · sizes, finishes or colours.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    { id: `v-${Date.now()}`, name: "Colour", values: [], draftValue: "" },
                  ])
                }
              >
                <Plus className="size-3.5" /> Add option
              </Button>
            </div>
            <div className="space-y-4">
              {variants.map((v) => (
                <div key={v.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label="Option name"
                      value={v.name}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((x) => (x.id === v.id ? { ...x, name: e.target.value } : x)),
                        )
                      }
                      placeholder="Option name (e.g. Size)"
                      className="max-w-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${v.name || "option"}`}
                      onClick={() => setVariants((prev) => prev.filter((x) => x.id !== v.id))}
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {v.values.map((val) => (
                      <span
                        key={val}
                        className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs"
                      >
                        {val}
                        <button
                          type="button"
                          aria-label={`Remove ${val}`}
                          onClick={() =>
                            setVariants((prev) =>
                              prev.map((x) =>
                                x.id === v.id
                                  ? { ...x, values: x.values.filter((item) => item !== val) }
                                  : x,
                              ),
                            )
                          }
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                    <div className="flex items-center gap-1">
                      <Input
                        value={v.draftValue}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((x) =>
                              x.id === v.id ? { ...x, draftValue: e.target.value } : x,
                            ),
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const clean = v.draftValue.trim();
                            if (!clean) return;
                            setVariants((prev) =>
                              prev.map((x) =>
                                x.id === v.id && !x.values.includes(clean)
                                  ? { ...x, values: [...x.values, clean], draftValue: "" }
                                  : { ...x, draftValue: "" },
                              ),
                            );
                          }
                        }}
                        placeholder="Add value + Enter"
                        className="h-7 w-36 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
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
            <Field id="prod-cat" label="Category">
              <Select value={category} onValueChange={(v) => setCategory(v as Product["category"])}>
                <SelectTrigger id="prod-cat" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="prod-tags" label="Tags" hint="Optional · press Enter to add">
              <Input
                id="prod-tags"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="festive, handwoven…"
              />
              {tags.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-xs text-forest"
                    >
                      {t}
                      <button
                        type="button"
                        aria-label={`Remove tag ${t}`}
                        onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
            </Field>
            <ToggleRow
              id="email-on-order"
              title="Email me about every new order"
              description="Instant merchant email when this product sells."
              checked={emailOnOrder}
              onChange={setEmailOnOrder}
            />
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
                {images[0] ? (
                  <img
                    src={images[0].src}
                    alt={title || "Product preview"}
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="rounded-full bg-surface/90 px-2.5 py-1 text-[11px] text-muted-foreground">
                    No photo
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{title.trim() || "Untitled product"}</p>
                  <p className="text-xs text-muted-foreground">{category}</p>
                </div>
                <StatusBadge
                  tone={previewStock === 0 ? "bad" : "good"}
                >
                  {previewStock === 0 ? "Out of stock" : "In stock"}
                </StatusBadge>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-semibold">{inr(previewPrice)}</span>
                {previewCompare > 0 ? (
                  <span className="text-xs text-muted-foreground line-through">
                    {inr(previewCompare)}
                  </span>
                ) : null}
              </div>
            </div>
          </section>

          {product ? (
            <section className="rounded-xl border border-danger/30 bg-danger-soft/40 p-5">
              <h2 className="font-semibold text-danger">Danger zone</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Deleting removes this product from your catalogue permanently.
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

      <div className="fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 border-t bg-surface/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <span className="text-xs text-muted-foreground">
          {isDirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving} className="bg-forest text-primary-foreground">
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <ConfirmDestructiveDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard your changes?"
        description="You have unsaved product edits. Leaving this page will lose those changes."
        confirmLabel="Discard changes"
        onConfirm={() => {
          setDiscardOpen(false);
          void navigate({ to: "/products" });
        }}
      />
    </form>
  );
}
