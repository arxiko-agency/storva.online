import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { AlertCircle, Check, ChevronDown, ChevronRight, Plus, RefreshCw, TriangleAlert, WifiOff, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ProductImageUploader } from "@/components/product-image-uploader";
import { ProductPreview } from "@/components/product-preview";
import { StorvaButton } from "@/components/storva-button";
import { formatMoney, productSchema } from "@/lib/order-rules";
import { GST_RATES } from "@/lib/pricing-rules";
import { classifySaveProblem, discountPercent, parseAmount, stockStatus } from "@/lib/product-form-rules";
import { cn } from "@/lib/utils";

/** The editable product form state. Unchanged from the original dialog so saving, validation and uploads behave the same. */
export type ProductDraft = {
  id?: string;
  title: string;
  description: string;
  price: string;
  stock: string;
  category: string;
  compareAtPrice: string;
  hsnCode: string;
  gstRate: string;
  sku: string;
  variants: string[];
  imagePath?: string;
  imageUrl: string | null;
};

type Props = {
  draft: ProductDraft;
  setDraft: (draft: ProductDraft) => void;
  /** An error from saving (server side). Field problems are shown under their own fields instead. */
  problem: string;
  busy: boolean;
  /** Categories already used in this store, offered as suggestions (free text is still allowed). */
  categories: string[];
  /** The store's low-stock alert level from notification settings; null when it could not be loaded. */
  lowStockThreshold: number | null;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
};

/* ---------- validation (uses the same productSchema the save uses, with friendly wording) ---------- */

type FieldKey = "title" | "description" | "price" | "compareAtPrice" | "gstRate" | "stock" | "hsnCode" | "category";
const FIELD_ORDER: [FieldKey, string][] = [
  ["title", "pe-title"], ["description", "pe-description"], ["price", "pe-price"], ["compareAtPrice", "pe-compare"],
  ["gstRate", "pe-gst"], ["stock", "pe-stock"], ["hsnCode", "pe-hsn"], ["category", "pe-category"],
];
const FALLBACK: Record<FieldKey, string> = {
  title: "Enter a product name.", description: "Check the description.", price: "Enter a valid selling price.", compareAtPrice: "Enter a valid compare-at price.",
  gstRate: "Choose a valid GST rate.", stock: "Enter a whole number for stock.", hsnCode: "HSN code must be 4–8 digits.", category: "Check the category.",
};
const LABEL: Record<FieldKey, string> = { title: "Product name", description: "Description", price: "Selling price", compareAtPrice: "Compare-at price", gstRate: "GST rate", stock: "Stock quantity", hsnCode: "HSN code", category: "Category" };
const KNOWN = new Set(["Enter a product name.", "Price cannot be negative.", "Stock cannot be negative.", "HSN code must be 4–8 digits.", "Choose a valid GST rate."]);

function validate(d: ProductDraft): Partial<Record<FieldKey, string>> {
  const errors: Partial<Record<FieldKey, string>> = {};
  if (d.price.trim() === "") errors.price = "Enter a selling price.";
  if (d.stock.trim() === "") errors.stock = "Enter a stock quantity.";
  const parsed = productSchema.safeParse({
    id: d.id, title: d.title, description: d.description, category: d.category,
    price: Number(d.price.trim() === "" ? 0 : d.price), stock: Number(d.stock.trim() === "" ? 0 : d.stock),
    compareAtPrice: d.compareAtPrice.trim() === "" ? null : Number(d.compareAtPrice),
    hsnCode: d.hsnCode, gstRate: d.gstRate === "" ? null : Number(d.gstRate),
    sku: d.sku, variants: d.variants,
    ...(d.imagePath !== undefined ? { imagePath: d.imagePath } : {}),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as FieldKey | undefined;
      if (!key || !(key in FALLBACK) || errors[key]) continue;
      errors[key] = KNOWN.has(issue.message) ? issue.message : key === "compareAtPrice" && /higher than/.test(issue.message) ? "Must be higher than the selling price." : FALLBACK[key];
    }
  }
  return errors;
}

/** True while the browser has a connection. Used only for a gentle notice; a save is still attempted either way. */
function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => { window.removeEventListener("online", onChange); window.removeEventListener("offline", onChange); };
}
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/** Keeps a price field to digits and at most two decimals, so a negative or malformed amount can't be typed or pasted. */
const cleanMoney = (v: string) => v.replace(/[^\d.]/g, "").replace(/^(\d*\.?\d{0,2}).*$/, "$1");
const cleanCount = (v: string) => v.replace(/\D/g, "");

/* ---------- styling ---------- */

const field = "h-11 rounded-xl border border-[#8EB69B]/25 bg-[#051F20]/65 px-3.5 text-base text-white shadow-none transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-[#8EB69B]/55 hover:border-[#8EB69B]/45 focus-visible:border-[#DAF1DE] focus-visible:bg-[#051F20]/85 focus-visible:ring-2 focus-visible:ring-[#8EB69B]/25 aria-invalid:border-red-400/70 aria-invalid:bg-red-950/25 aria-invalid:focus-visible:ring-red-400/25 motion-reduce:transition-none sm:h-10 sm:text-sm";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="sv-card min-w-0 !p-0 overflow-hidden">
      <header className="border-b border-[#8EB69B]/18 bg-[#051F20]/35 px-4 py-3.5 sm:px-5 sm:py-4">
        <h2 className="font-display text-[15px] font-semibold leading-tight text-white">{title}</h2>
        {description && <p className="mt-1 text-[13px] leading-snug text-[#8EB69B]">{description}</p>}
      </header>
      <div className="grid gap-4 p-4 sm:gap-5 sm:p-5">{children}</div>
    </section>
  );
}

function Field({ id, label, hint, error, optional, aside, children }: { id: string; label: string; hint?: ReactNode; error?: string; optional?: boolean; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-[#DAF1DE]">
          {label}
          {optional && <span className="ml-1.5 font-normal text-[#8EB69B]/75">Optional</span>}
        </label>
        {aside}
      </div>
      {children}
      {error
        ? <p id={`${id}-error`} className="text-xs leading-snug text-red-300">{error}</p>
        : hint ? <p className="text-xs leading-snug text-[#8EB69B]">{hint}</p> : null}
    </div>
  );
}

function Rupee({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
      {children}
    </div>
  );
}

export function ProductEditor({ draft, setDraft, problem, busy, categories, lowStockThreshold, onSubmit, onCancel }: Props) {
  const isEdit = !!draft.id;
  const snapshot = (d: ProductDraft) => JSON.stringify([d.title, d.description, d.price, d.stock, d.category, d.compareAtPrice, d.hsnCode, d.gstRate, d.sku, d.variants, d.imagePath ?? null, d.imageUrl]);
  const initial = useRef(snapshot(draft));
  const dirty = snapshot(draft) !== initial.current;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [variantInput, setVariantInput] = useState("");
  const lastNonZeroStock = useRef(Math.max(1, Number(draft.stock) || 1));
  const alertRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const online = useOnline();

  useEffect(() => { window.scrollTo({ top: 0 }); }, []);
  useEffect(() => { if (problem) alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [problem]);
  useEffect(() => {
    const qty = Number(draft.stock);
    if (Number.isFinite(qty) && qty > 0) lastNonZeroStock.current = qty;
  }, [draft.stock]);

  function addVariant(raw: string) {
    const val = raw.trim().slice(0, 40);
    if (!val) return;
    if (draft.variants.some((v) => v.toLowerCase() === val.toLowerCase()) || draft.variants.length >= 20) {
      setVariantInput("");
      return;
    }
    setDraft({ ...draft, variants: [...draft.variants, val] });
    setVariantInput("");
  }

  const errors = validate(draft);
  const err = (k: FieldKey): string | undefined => (attempted || touched[k] ? errors[k] : undefined);
  const errProp = (e?: string) => (e !== undefined ? { error: e } : {});
  /** Shared props that wire a control to its error message and mark it as visited. */
  const bind = (k: FieldKey, id: string, error?: string) => ({
    id,
    ...(error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {}),
    onBlur: () => setTouched(t => (t[k] ? t : { ...t, [k]: true })),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (uploading) return; // wait for the image upload to finish
    const firstInvalid = FIELD_ORDER.find(([k]) => errors[k]);
    if (firstInvalid) {
      setAttempted(true);
      const el = document.getElementById(firstInvalid[1]);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus({ preventScroll: true });
      return;
    }
    onSubmit(e);
    // Save errors from the server appear in the banner; bring it into view even if the text repeats.
    window.setTimeout(() => alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  }

  function requestCancel() {
    if (busy) return;
    if (dirty) setConfirmLeave(true);
    else onCancel();
  }

  const price = parseAmount(draft.price);
  const compare = parseAmount(draft.compareAtPrice);
  const compareTooLow = compare !== null && price !== null && compare <= price;
  const discount = discountPercent(price, compare);
  const stock = stockStatus(draft.stock, lowStockThreshold);
  const hasImage = !!draft.imageUrl && draft.imagePath !== "";
  const trimmedProblem = problem.trim();
  const saveProblem = trimmedProblem ? classifySaveProblem(trimmedProblem, online) : null;
  const invalidLabels = FIELD_ORDER.filter(([k]) => errors[k]).map(([k]) => LABEL[k]);
  const previewProps = { title: draft.title, category: draft.category, price: draft.price, compareAtPrice: draft.compareAtPrice, stock: draft.stock, sku: draft.sku, variants: draft.variants, imageUrl: draft.imageUrl, hasImage, lowStockThreshold };
  const isProductActive = (Number(draft.stock) || 0) > 0 || draft.stock.trim() === "";

  const compareError = err("compareAtPrice") ?? (compareTooLow ? "Must be higher than the selling price." : undefined);

  const cancelBtn = (cls = "") => <StorvaButton tone="cancel" disabled={busy} onClick={requestCancel} className={cls}>Cancel</StorvaButton>;
  const saveBtn = (cls = "") => (
    <StorvaButton type="submit" form="product-form" tone="primary" icon={<Check />} loading={busy || uploading} loadingText={busy ? "Saving…" : "Uploading image…"} className={cls}>
      {isEdit ? "Save changes" : "Save product"}
    </StorvaButton>
  );

  return (
    <main className="mx-auto max-w-6xl overflow-x-clip px-5 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <button type="button" onClick={requestCancel} className="rounded-sm transition-colors hover:text-foreground">Products</button>
            <ChevronRight className="size-3.5" aria-hidden />
            <span aria-current="page" className="font-medium text-foreground">{isEdit ? "Edit Product" : "Add Product"}</span>
          </nav>
          <h1 className="mt-3 font-display text-2xl font-semibold leading-tight sm:text-[28px]">{isEdit ? "Edit product" : "Add a new product"}</h1>
          <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
            {isEdit ? "Update this product's details, image, pricing and inventory." : "Add product details, images, pricing and inventory to your store."}
          </p>
        </div>
        <div className="hidden shrink-0 items-center gap-2.5 sm:flex">{cancelBtn()}{saveBtn()}</div>
      </header>

      {!online && saveProblem?.kind !== "network" && (
        <div role="status" className="mt-6 flex items-start gap-2.5 rounded-lg bg-[var(--gold)] px-4 py-3 text-sm text-[var(--gold-ink)]">
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p><b className="font-semibold">You're offline.</b> You can keep editing. Uploading an image or saving needs a connection.</p>
        </div>
      )}

      {saveProblem && (saveProblem.title || saveProblem.text) && (
        <div ref={alertRef} role="alert" className="mt-6 flex flex-wrap items-start gap-x-3 gap-y-3 rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-sm text-red-100">
          {saveProblem.kind === "network"
            ? <WifiOff className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden />
            : <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden />}
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-medium text-white">{saveProblem.title || "Could not save product"}</p>
            <p className="mt-0.5 text-red-200/90">{saveProblem.text || "Please check your inputs and try again."}</p>
          </div>
          {saveProblem.retryable && (
            <StorvaButton tone="secondary" size="sm" icon={<RefreshCw />} disabled={busy || uploading} onClick={() => formRef.current?.requestSubmit()} className="shrink-0">Try again</StorvaButton>
          )}
        </div>
      )}

      {attempted && invalidLabels.length > 0 && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <p><b className="font-semibold">Fix {invalidLabels.length === 1 ? "1 field" : `${invalidLabels.length} fields`} to save.</b> <span className="text-muted-foreground">{invalidLabels.join(", ")}.</span></p>
        </div>
      )}

      <form ref={formRef} id="product-form" noValidate onSubmit={handleSubmit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main column */}
        <div className="grid min-w-0 content-start gap-6">
          <Section title="Basic information" description="The name, description and category shoppers see on your shop page.">
            <Field id="pe-title" label="Product name" {...errProp(err("title"))}>
              <Input {...bind("title", "pe-title", err("title"))} required maxLength={200} placeholder="e.g. Hand-poured soy candle" className={field} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
            </Field>
            <Field id="pe-description" label="Description" optional aside={<span className="text-xs tabular-nums text-[#8EB69B]">{draft.description.length}/5000</span>}>
              <Textarea id="pe-description" rows={5} maxLength={5000} placeholder="Materials, size, care instructions, what makes it special…" className={cn(field, "h-auto min-h-28 py-2.5 leading-relaxed sm:h-auto")} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} />
            </Field>
            <Field id="pe-category" label="Category" optional hint="Pick an existing category or type a new one.">
              <Input {...bind("category", "pe-category", err("category"))} maxLength={80} list="pe-categories" placeholder="e.g. Home decor" className={field} value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })} />
              <datalist id="pe-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
            </Field>
          </Section>

          <Section title="Product image" description="Shown on your shop page and in the preview.">
            <ProductImageUploader
              hasImage={hasImage}
              imageUrl={draft.imageUrl}
              onUploaded={(path, previewUrl) => setDraft({ ...draft, imagePath: path, imageUrl: previewUrl })}
              onRemove={() => setDraft({ ...draft, imagePath: "", imageUrl: null })}
              onBusyChange={setUploading}
            />
          </Section>

          <Section title="Pricing" description="Set what shoppers pay and how this product is taxed.">
            <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
              <Field id="pe-price" label="Selling price" {...errProp(err("price"))} hint={price !== null ? <span className="tabular-nums">Shown as {formatMoney(price)}</span> : "The amount shoppers pay, in rupees."}>
                <Rupee><Input {...bind("price", "pe-price", err("price"))} required type="text" inputMode="decimal" autoComplete="off" maxLength={11} placeholder="0.00" className={cn(field, "pl-7 tabular-nums")} value={draft.price} onChange={e => setDraft({ ...draft, price: cleanMoney(e.target.value) })} /></Rupee>
              </Field>
              <Field
                id="pe-compare"
                label="Compare-at price"
                optional
                {...errProp(compareError)}
                hint={compare !== null ? <span className="tabular-nums">Shown as {formatMoney(compare)}</span> : "The original price, shown crossed out."}
              >
                <Rupee><Input {...bind("compareAtPrice", "pe-compare", compareError)} type="text" inputMode="decimal" autoComplete="off" maxLength={11} placeholder="0.00" className={cn(field, "pl-7 tabular-nums")} value={draft.compareAtPrice} onChange={e => setDraft({ ...draft, compareAtPrice: cleanMoney(e.target.value) })} /></Rupee>
              </Field>
            </div>

            {discount > 0 && compare !== null && price !== null && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-[#8EB69B]/25 bg-[#235347]/35 px-3.5 py-2.5 text-[13px] text-[#DAF1DE]">
                <span className="rounded-full bg-[#DAF1DE] px-2.5 py-0.5 text-[11px] font-bold text-[#051F20]">{discount}% off</span>
                <span className="tabular-nums">Shoppers see <b className="font-semibold text-white">{formatMoney(price)}</b> <s className="text-[#8EB69B]">{formatMoney(compare)}</s></span>
                <span className="tabular-nums text-[#8EB69B]">They save {formatMoney(compare - price)}</span>
              </div>
            )}

            <div className="grid gap-4 border-t border-[#8EB69B]/18 pt-4 sm:grid-cols-2 sm:gap-5 sm:pt-5">
              <Field id="pe-gst" label="GST rate" {...errProp(err("gstRate"))} hint="Store default uses the rate from your store settings.">
                <div className="relative">
                  <select {...bind("gstRate", "pe-gst", err("gstRate"))} className={cn(field, "w-full appearance-none pr-9 outline-none")} value={draft.gstRate} onChange={e => setDraft({ ...draft, gstRate: e.target.value })}>
                    <option value="">Store default</option>
                    {GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
                  </select>
                  <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#8EB69B]" />
                </div>
              </Field>
              <Field id="pe-hsn" label="HSN code" optional {...errProp(err("hsnCode"))} hint="4 to 8 digits, used on GST invoices.">
                <Input {...bind("hsnCode", "pe-hsn", err("hsnCode"))} inputMode="numeric" maxLength={8} placeholder="e.g. 6109" className={field} value={draft.hsnCode} onChange={e => setDraft({ ...draft, hsnCode: e.target.value.replace(/\D/g, "") })} />
              </Field>
            </div>
          </Section>

          <Section title="Product variants" description="Sizes, colours or pack options (e.g. Small, Medium, 500ml).">
            <Field id="pe-variants" label="Variant options" optional hint="Press Enter or click Add to include an option badge.">
              <div className="flex gap-2">
                <Input
                  id="pe-variants"
                  maxLength={40}
                  placeholder="e.g. Medium, Forest Green, 250g"
                  className={cn(field, "flex-1")}
                  value={variantInput}
                  onChange={(e) => setVariantInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addVariant(variantInput);
                    }
                  }}
                />
                <StorvaButton
                  type="button"
                  tone="secondary"
                  icon={<Plus className="size-4" />}
                  onClick={() => addVariant(variantInput)}
                >
                  Add
                </StorvaButton>
              </div>
              {draft.variants.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {draft.variants.map((v) => (
                    <span
                      key={v}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#8EB69B]/30 bg-[#163832] px-3 py-1 text-xs font-medium text-[#DAF1DE]"
                    >
                      <span>{v}</span>
                      <button
                        type="button"
                        aria-label={`Remove variant ${v}`}
                        onClick={() => setDraft({ ...draft, variants: draft.variants.filter((item) => item !== v) })}
                        className="rounded-full p-0.5 text-[#8EB69B] transition-colors hover:bg-[#235347] hover:text-white"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </Field>
          </Section>
        </div>

        {/* Side column */}
        <aside className="flex min-w-0 flex-col gap-6">
          <Section title="Product status">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Product status">
              <button
                type="button"
                role="radio"
                aria-checked={isProductActive}
                onClick={() => {
                  if ((Number(draft.stock) || 0) <= 0) {
                    setDraft({ ...draft, stock: String(lastNonZeroStock.current) });
                  }
                }}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition-all",
                  isProductActive
                    ? "border-[#DAF1DE]/45 bg-gradient-to-br from-[#235347] to-[#163832] text-white shadow-sm"
                    : "border-[#8EB69B]/20 bg-[#051F20]/45 text-[#8EB69B] hover:border-[#8EB69B]/40 hover:text-white",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className={cn("size-2 rounded-full", isProductActive ? "bg-[#DAF1DE]" : "bg-[#8EB69B]/45")} />
                  Active
                </span>
                <span className="mt-0.5 block text-[11px] opacity-80">Orderable live</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!isProductActive}
                onClick={() => setDraft({ ...draft, stock: "0" })}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition-all",
                  !isProductActive
                    ? "border-red-400/45 bg-red-950/50 text-red-100 shadow-sm"
                    : "border-[#8EB69B]/20 bg-[#051F20]/45 text-[#8EB69B] hover:border-[#8EB69B]/40 hover:text-white",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className={cn("size-2 rounded-full", !isProductActive ? "bg-red-300" : "bg-[#8EB69B]/45")} />
                  Paused
                </span>
                <span className="mt-0.5 block text-[11px] opacity-80">Out of stock</span>
              </button>
            </div>
          </Section>

          <Section title="Inventory & SKU">
            <Field id="pe-stock" label="Stock quantity" {...errProp(err("stock"))} hint="Stock quantity automatically updates when orders are placed.">
              <Input {...bind("stock", "pe-stock", err("stock"))} required type="text" inputMode="numeric" autoComplete="off" maxLength={7} placeholder="0" className={cn(field, "tabular-nums")} value={draft.stock} onChange={e => setDraft({ ...draft, stock: cleanCount(e.target.value) })} />
            </Field>
            <Field id="pe-sku" label="SKU (Stock Keeping Unit)" optional hint="Internal product identifier for your catalog.">
              <Input id="pe-sku" maxLength={40} placeholder="e.g. CANDLE-SOY-01" className={cn(field, "font-mono uppercase")} value={draft.sku} onChange={e => setDraft({ ...draft, sku: e.target.value })} />
            </Field>
            {stock.kind === "out" && (
              <p className="flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-950/35 px-3 py-2.5 text-[13px] leading-snug text-red-200">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden />
                <span><b className="font-semibold">Out of stock.</b> Shoppers can&apos;t order this product until you add stock.</span>
              </p>
            )}
            {stock.kind === "low" && (
              <p className="flex items-start gap-2 rounded-xl border border-[#DAF1DE]/30 bg-[#235347]/40 px-3 py-2.5 text-[13px] leading-snug text-[#DAF1DE]">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span><b className="font-semibold">Low stock.</b> {stock.detail}, at or below your alert level of {lowStockThreshold}. You can change this in notification settings.</span>
              </p>
            )}
          </Section>

          {/* Small screens: the preview sits below the form fields. Large screens show it beside them (below). */}
          <div className="lg:hidden">
            <Section title="Preview" description="A quick look at how this product appears in your shop.">
              <ProductPreview {...previewProps} />
            </Section>
          </div>

          {/* Preview and save actions stay in view on large screens. Small screens use the bottom bar instead. */}
          <div className="hidden gap-6 lg:sticky lg:top-20 lg:grid">
            <Section title="Preview" description="A quick look at how this product appears in your shop.">
              <ProductPreview {...previewProps} />
            </Section>
            <div className="sv-card grid gap-2.5 p-4">
              {saveBtn("w-full")}
              {cancelBtn("w-full")}
            </div>
          </div>
        </aside>

        {/* Small screens: keep the actions reachable comfortably above the floating bottom dock. */}
        <div className="sticky bottom-[82px] z-20 -mx-5 flex items-center gap-2.5 rounded-t-2xl border-t border-[#8EB69B]/20 bg-[#051F20]/92 px-5 py-3 backdrop-blur-xl sm:hidden">
          {cancelBtn("flex-1")}{saveBtn("flex-[2]")}
        </div>
      </form>

      <AlertDialog open={confirmLeave} onOpenChange={setConfirmLeave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>You have unsaved changes to this product. If you leave now, they will be lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmLeave(false); onCancel(); }}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
      }
