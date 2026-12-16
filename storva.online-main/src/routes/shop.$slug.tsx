import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  Truck,
  User,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { Field, StatusBadge } from "@/components/dash";
import { StorefrontCustomerPortal } from "@/components/storefront-customer-portal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { buildUpiDeepLinks, validateUpiUtr } from "@/lib/bank-account-rules";
import { FONT_STACKS } from "@/lib/design-adapter";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { formatPaymentStatus } from "@/lib/order-rules";
import { checkoutSchema } from "@/lib/order-rules";
import { quoteOrder, type CommerceSettings } from "@/lib/pricing-rules";
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";
import { googleFontsHref, readableHeroHeadingColor, readableOn } from "@/lib/theme-rules";
import {
  failStorefrontPayment,
  getStorefront,
  placeOrder,
  verifyHostedPaymentReturn,
  verifyStorefrontPayment,
  type Storefront,
  type StorefrontProduct,
} from "@/lib/store.functions";
import {
  cancelOrderAsCustomer,
  saveGuestRef,
  useGuestOrders,
  type StorefrontOrderRecord,
} from "@/lib/storefront-orders";
import { cn } from "@/lib/utils";

type ShopProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  compareAtPrice?: number;
  gstRate: number | null;
  stock: number;
  tone: string;
  description: string;
  variants: string[];
  imageUrl?: string;
};
const TONES = ["bg-forest-soft", "bg-warning-soft", "bg-secondary", "bg-accent", "bg-muted"];
const toShopProduct = (p: StorefrontProduct, i: number, images: Record<string, string>): ShopProduct => ({
  id: p.id,
  name: p.title,
  category: p.category || "Other",
  price: p.price,
  ...(p.compare_at_price && p.compare_at_price > p.price ? { compareAtPrice: p.compare_at_price } : {}),
  gstRate: p.gst_rate,
  stock: p.available,
  tone: TONES[i % TONES.length]!,
  description: p.description,
  variants: p.variants ?? [],
  ...(p.image_path && images[p.image_path] ? { imageUrl: images[p.image_path]! } : {}),
});

type PayMethodKey = "upi" | "bank_transfer" | "custom" | "international" | "paypal" | "cod";

const PAY_METHOD_LABELS: Record<PayMethodKey, string> = {
  upi: "UPI Payment",
  bank_transfer: "Bank transfer",
  custom: "Manual payment",
  international: "International Cards",
  paypal: "PayPal",
  cod: "Cash on Delivery",
};

type CashfreeFactory = (opts: { mode: "production" | "sandbox" }) => {
  checkout: (opts: { paymentSessionId: string; redirectTarget: string }) => Promise<unknown>;
};

async function loadCashfreeSdk(): Promise<CashfreeFactory> {
  const w = window as unknown as { Cashfree?: CashfreeFactory };
  if (w.Cashfree) return w.Cashfree;
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Cashfree checkout."));
    document.head.appendChild(s);
  });
  if (!w.Cashfree) throw new Error("Cashfree checkout failed to initialize.");
  return w.Cashfree;
}

type PaytmCheckoutJs = {
  init: (config: Record<string, unknown>) => Promise<unknown>;
  invoke: () => void;
};

async function loadPaytmSdk(host: string, mid: string): Promise<PaytmCheckoutJs> {
  const w = window as unknown as { Paytm?: { CheckoutJS?: PaytmCheckoutJs } };
  if (w.Paytm?.CheckoutJS) return w.Paytm.CheckoutJS;
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${host}/merchantpgpui/checkoutjs/merchants/${encodeURIComponent(mid)}.js`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Paytm checkout."));
    document.head.appendChild(s);
  });
  if (!w.Paytm?.CheckoutJS) throw new Error("Paytm checkout failed to initialize.");
  return w.Paytm.CheckoutJS;
}

type CartItem = { product: ShopProduct; variant: string; qty: number };
type SavedAddress = {
  id: string;
  label: string;
  name: string;
  phone: string;
  house: string;
  street: string;
  area: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
};

const INDIAN_STATES = [
  "Andhra Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra",
  "Odisha", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

const storeQuery = (slug: string) =>
  queryOptions({
    queryKey: ["storefront", slug.toLowerCase()],
    queryFn: () => getStorefront({ data: { slug } }),
  });

export const Route = createFileRoute("/shop/$slug")({
  validateSearch: (search: Record<string, unknown>): {
    verifying?: string;
    order_id?: string;
    provider?: string;
    ref?: string;
    payment_cancelled?: string;
  } => ({
    ...(typeof search["verifying"] === "string" ? { verifying: search["verifying"] } : {}),
    ...(typeof search["order_id"] === "string" ? { order_id: search["order_id"] } : {}),
    ...(typeof search["provider"] === "string" ? { provider: search["provider"] } : {}),
    ...(typeof search["ref"] === "string" ? { ref: search["ref"] } : {}),
    ...(typeof search["payment_cancelled"] === "string" ? { payment_cancelled: search["payment_cancelled"] } : {}),
  }),
  head: () => pageHead("Storefront", "Shop online on STORVA."),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(storeQuery(params.slug)),
  component: StorefrontPage,
});

function StorefrontPage() {
  const { slug } = Route.useParams();
  const { data: store } = useSuspenseQuery(storeQuery(slug));
  if (!store) {
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <Store className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 text-2xl font-semibold">Shop not found</h1>
        <p className="mt-2 text-muted-foreground">Check the link you were given.</p>
      </main>
    );
  }
  return <StorefrontView slug={slug} store={store} />;
}

function StorefrontView({ slug, store }: { slug: string; store: Storefront }) {
  const search = Route.useSearch();
  const client = useQueryClient();
  const submit = useServerFn(placeOrder);
  const verifyPayment = useServerFn(verifyStorefrontPayment);
  const verifyHostedReturn = useServerFn(verifyHostedPaymentReturn);
  const failPayment = useServerFn(failStorefrontPayment);
  const products = store.products.map((p, i) => toShopProduct(p, i, store.images));
  const storefrontFontsHref = googleFontsHref(store.theme.fonts);
  useEffect(() => {
    if (typeof document === "undefined") return;
    let link = document.getElementById("sv-storefront-fonts") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = "sv-storefront-fonts";
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.href !== storefrontFontsHref) link.href = storefrontFontsHref;
  }, [storefrontFontsHref]);

  const theme = store.theme;
  const titleSizePx = theme.fonts.titleSizePx ?? 28;
  const textSizePx = theme.fonts.textSizePx ?? 15;
  const headingFontStack = FONT_STACKS[theme.fonts.heading] ?? `'${theme.fonts.heading}', sans-serif`;
  const bodyFontStack = FONT_STACKS[theme.fonts.body] ?? `'${theme.fonts.body}', sans-serif`;
  const heroBg = theme.colors.secondary && theme.colors.secondary !== theme.colors.background
    ? theme.colors.secondary
    : theme.colors.primary;
  const heroHeadingColor = readableHeroHeadingColor(heroBg, theme.colors.text);
  const heroMutedColor =
    readableOn(heroBg) === "#ffffff" ? "rgba(255,255,255,0.86)" : "rgba(17,17,17,0.78)";
  const storefrontStyleVars = {
    "--background": theme.colors.background,
    "--surface": theme.colors.surface,
    "--card": theme.colors.surface,
    "--foreground": theme.colors.text,
    "--card-foreground": theme.colors.text,
    "--muted-foreground": theme.colors.muted,
    "--forest": theme.colors.primary,
    "--forest-soft": theme.colors.secondary,
    "--primary-foreground": readableOn(theme.colors.primary),
    "--sv-title-size": `${titleSizePx}px`,
    "--sv-text-size": `${textSizePx}px`,
    "--sv-font-heading": headingFontStack,
    "--sv-font-body": bodyFontStack,
    fontFamily: bodyFontStack,
    fontSize: `${textSizePx}px`,
  } as React.CSSProperties;
  const meta = {
    name: store.store_name,
    category: "Online store",
    tagline: store.theme.footer.about?.trim() || "Shop online with UPI and Cash on Delivery.",
    phone: store.sellerContact.phoneDisplay || store.sellerContact.phoneE164,
    email: store.sellerContact.email,
    address: store.sellerContact.address,
    upiId: store.directUpi?.upiId ?? "",
  };
  const commerce = store.commerce as CommerceSettings;
  const customMethodName = (commerce.custom_method_name ?? "").trim();

  const availableMethods: Array<{
    id: string;
    key: PayMethodKey;
    upiMode?: "gateway" | "direct";
    label: string;
    note?: string;
  }> = [];
  if (store.upiConfigured && store.gatewayConfigured) {
    availableMethods.push({
      id: "upi_gateway",
      key: "upi",
      upiMode: "gateway",
      label: "UPI / Online Payment",
      note: "UPI (apps / QR), Visa, Mastercard, RuPay cards, netbanking, wallets & pay later",
    });
  }
  if (store.bankTransferConfigured) {
    availableMethods.push({
      id: "bank_transfer",
      key: "bank_transfer",
      label: "Bank transfer",
      note: "IMPS / NEFT / RTGS · seller confirms bank credit",
    });
  }
  if (store.customMethodConfigured && customMethodName) {
    availableMethods.push({
      id: "custom",
      key: "custom",
      label: customMethodName,
      note: "Manual verification",
    });
  }
  if (store.internationalConfigured) {
    availableMethods.push({
      id: "international",
      key: "international",
      label: "International Cards",
      note: store.paymentCurrency,
    });
  }
  if (store.paypalConfigured) {
    availableMethods.push({
      id: "paypal",
      key: "paypal",
      label: "PayPal",
      note: store.paymentCurrency === "EUR" ? "EUR" : "USD",
    });
  }
  if (commerce.cod_enabled !== false) {
    availableMethods.push({ id: "cod", key: "cod", label: "Cash on Delivery" });
  }

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<"featured" | "price_asc" | "price_desc">("featured");
  const [layout, setLayout] = useState<"grid" | "list" | "carousel">("grid");

  const [selectedVariant, setSelectedVariant] = useState<Record<string, string>>({});
  const [detailProduct, setDetailProduct] = useState<ShopProduct | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<"cart" | "address" | "payment">("cart");

  const [portalOpen, setPortalOpen] = useState(false);
  const { orders, refresh: refreshOrders } = useGuestOrders(slug);
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const [confirmingBanner, setConfirmingBanner] = useState(false);
  const [confirmingError, setConfirmingError] = useState("");
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [placedNotice, setPlacedNotice] = useState<StorefrontOrderRecord | null>(null);
  const [copiedTrackingLink, setCopiedTrackingLink] = useState(false);

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [saveAddress, setSaveAddress] = useState(true);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    house: "",
    street: "",
    area: "",
    landmark: "",
    city: "",
    state: store.commerce.business_state && INDIAN_STATES.includes(store.commerce.business_state) ? store.commerce.business_state : "Karnataka",
    pincode: "",
    label: "Home",
    instructions: "",
  });

  const [payOptionId, setPayOptionId] = useState<string>(() => availableMethods[0]?.id ?? "cod");
  const activeOption = availableMethods.find((m) => m.id === payOptionId) ?? availableMethods[0] ?? {
    id: "cod",
    key: "cod" as const,
    label: "Cash on Delivery",
  };
  const payMethod = activeOption.key;
  const [utrInput, setUtrInput] = useState("");
  const [upiQr, setUpiQr] = useState<string | null>(null);
  const [upiAttempted, setUpiAttempted] = useState(false);
  const [upiFallbackOpen, setUpiFallbackOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"name" | "phone" | "email" | "house" | "city" | "state" | "pincode" | "utr", string>>
  >({});

  const activeMethodLabel = activeOption.label || PAY_METHOD_LABELS[payMethod];

  const categories = ["All", ...new Set(products.map((p) => p.category))];

  const filteredProducts = products.filter((p) => {
    if (category !== "All" && p.category !== category) return false;
    if (query.trim() && !p.name.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  }).sort((a, b) => {
    if (sort === "price_asc") return a.price - b.price;
    if (sort === "price_desc") return b.price - a.price;
    return 0;
  });

  const variantFor = (p: ShopProduct) => selectedVariant[p.id] ?? p.variants[0] ?? "Standard";

  const addToCart = (p: ShopProduct, qtyDelta = 1) => {
    if (p.stock === 0) return;
    const v = variantFor(p);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === p.id && i.variant === v);
      if (idx >= 0) {
        const nextQty = Math.min(p.stock, Math.max(0, prev[idx]!.qty + qtyDelta));
        if (nextQty === 0) return prev.filter((_, k) => k !== idx);
        return prev.map((item, k) => (k === idx ? { ...item, qty: nextQty } : item));
      }
      if (qtyDelta <= 0) return prev;
      return [...prev, { product: p, variant: v, qty: Math.min(p.stock, qtyDelta) }];
    });
  };

  const cartQtyFor = (p: ShopProduct) => {
    const v = variantFor(p);
    return cart.find((i) => i.product.id === p.id && i.variant === v)?.qty ?? 0;
  };

  const cartCount = cart.reduce((s, i) => s + i.qty, 0);
  const subtotal = cart.reduce((s, i) => s + i.product.price * i.qty, 0);
  const quote = quoteOrder(
    cart.map((i) => ({ price: i.product.price, quantity: i.qty, gstRate: i.product.gstRate })),
    commerce,
    form.state,
    { paymentMethod: payMethod, pincode: form.pincode },
  );
  const shippingFee = cart.length === 0 ? 0 : quote.shipping;
  const codFee = cart.length === 0 ? 0 : quote.codFee;
  const grandTotal = cart.length === 0 ? 0 : quote.total;

  const cartFingerprint =
    cart.map((i) => `${i.product.id}:${i.qty}:${i.variant}`).sort().join("|") + `:${activeOption.id}`;
  const ckStorageKey = `storva_ck_${slug}_${cartFingerprint}`;
  const draftStorageKey = `storva_checkout_draft_${slug}`;
  const draftRestoredRef = useRef(false);

  const validateAddressCandidate = (candidate: typeof form) => {
    const errors: Partial<Record<"name" | "phone" | "email" | "house" | "city" | "state" | "pincode", string>> = {};
    const line1 = [candidate.house, candidate.street, candidate.area]
      .map((v) => v.trim())
      .filter(Boolean)
      .join(", ");
    if (line1.length < 2) {
      errors.house = "Enter your house, flat, building, or street address.";
    }
    const parsedCustomer = checkoutSchema.shape.customer.safeParse({
      name: candidate.name.trim(),
      phone: candidate.phone,
      email: candidate.email.trim(),
      line1: line1 || "x",
      line2: candidate.landmark.trim(),
      city: candidate.city.trim(),
      state: candidate.state.trim() || "Karnataka",
      pincode: candidate.pincode.trim(),
    });
    if (!parsedCustomer.success) {
      for (const issue of parsedCustomer.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key === "line1") {
          if (!errors.house) errors.house = issue.message;
        } else if (
          (key === "name" || key === "phone" || key === "email" || key === "city" || key === "state" || key === "pincode") &&
          !errors[key]
        ) {
          errors[key] = issue.message;
        }
      }
    }
    const q = quoteOrder(
      cart.map((i) => ({ price: i.product.price, quantity: i.qty, gstRate: i.product.gstRate })),
      commerce,
      candidate.state,
      { paymentMethod: payMethod, pincode: candidate.pincode },
    );
    if (!q.deliverable && !errors.state) {
      errors.state = `Sorry, this shop does not deliver to ${candidate.state} yet.`;
    }
    return {
      ok: Object.keys(errors).length === 0 && parsedCustomer.success,
      errors,
      line1,
      parsedCustomer: parsedCustomer.success ? parsedCustomer.data : null,
    };
  };

  const persistCheckoutDraft = (overrides?: {
    checkoutStep?: "cart" | "address" | "payment";
    payOptionId?: string;
    utrInput?: string;
    cartOpen?: boolean;
    upiAttempted?: boolean;
  }) => {
    if (typeof window === "undefined") return;
    const stepVal = overrides?.checkoutStep ?? checkoutStep;
    const payVal = overrides?.payOptionId ?? payOptionId;
    const utrVal = overrides?.utrInput ?? utrInput;
    const openVal = overrides?.cartOpen ?? cartOpen;
    const attemptedVal = overrides?.upiAttempted ?? upiAttempted;
    const hasContent =
      cart.length > 0 ||
      Boolean(form.name.trim() || form.phone.trim() || form.house.trim() || form.street.trim() || utrVal.trim());
    if (!hasContent) {
      try {
        window.sessionStorage.removeItem(draftStorageKey);
      } catch {
        /* ignore */
      }
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        /* ignore */
      }
      return;
    }
    const payload = JSON.stringify({
      cart: cart.map((i) => ({ productId: i.product.id, variant: i.variant, qty: i.qty })),
      form,
      checkoutStep: stepVal,
      payOptionId: payVal,
      utrInput: utrVal,
      cartOpen: openVal,
      upiAttempted: attemptedVal,
      updatedAt: Date.now(),
    });
    try {
      window.sessionStorage.setItem(draftStorageKey, payload);
    } catch {
      /* ignore */
    }
    try {
      window.localStorage.setItem(draftStorageKey, payload);
    } catch {
      /* ignore */
    }
  };

  // Preserve cart, delivery address, and UTR across mobile UPI app switches (Google Pay / PhonePe / Paytm).
  useEffect(() => {
    if (typeof window === "undefined" || draftRestoredRef.current) return;
    draftRestoredRef.current = true;
    try {
      let raw = window.sessionStorage.getItem(draftStorageKey);
      if (!raw) raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsedDraft = JSON.parse(raw) as {
        cart?: { productId: string; variant: string; qty: number }[];
        form?: Partial<typeof form>;
        checkoutStep?: "cart" | "address" | "payment" | "details";
        payOptionId?: string;
        utrInput?: string;
        cartOpen?: boolean;
        upiAttempted?: boolean;
        updatedAt?: number;
      };
      if (parsedDraft.updatedAt && Date.now() - parsedDraft.updatedAt > 24 * 60 * 60 * 1000) {
        window.sessionStorage.removeItem(draftStorageKey);
        window.localStorage.removeItem(draftStorageKey);
        return;
      }
      if (Array.isArray(parsedDraft.cart) && parsedDraft.cart.length > 0 && cart.length === 0) {
        const rebuilt: CartItem[] = [];
        for (const item of parsedDraft.cart) {
          const match = products.find((p) => p.id === item.productId);
          if (match && item.qty > 0) {
            rebuilt.push({
              product: match,
              variant: item.variant || "Standard",
              qty: Math.min(match.stock > 0 ? match.stock : item.qty, item.qty),
            });
          }
        }
        if (rebuilt.length > 0) setCart(rebuilt);
      }
      const nextForm = parsedDraft.form ? { ...form, ...parsedDraft.form } : form;
      if (parsedDraft.form) {
        setForm(nextForm);
      }
      if (parsedDraft.payOptionId && availableMethods.some((m) => m.id === parsedDraft.payOptionId)) {
        setPayOptionId(parsedDraft.payOptionId);
      }
      if (typeof parsedDraft.utrInput === "string") setUtrInput(parsedDraft.utrInput);
      if (parsedDraft.upiAttempted) setUpiAttempted(true);
      if (parsedDraft.checkoutStep === "payment") {
        setCheckoutStep(validateAddressCandidate(nextForm).ok ? "payment" : "address");
      } else if (parsedDraft.checkoutStep === "address" || parsedDraft.checkoutStep === "details") {
        setCheckoutStep("address");
      }
      if (parsedDraft.cartOpen) setCartOpen(true);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  useEffect(() => {
    if (typeof window === "undefined" || !draftRestoredRef.current) return;
    persistCheckoutDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey, cart, form, checkoutStep, payOptionId, utrInput, cartOpen, upiAttempted]);

  const clearStoredCheckoutKey = () => {
    setCheckoutKey(null);
    try {
      sessionStorage.removeItem(ckStorageKey);
    } catch {
      /* ignore */
    }
  };

  const directUpiLinks = useMemo(() => {
    if (!meta.upiId || grandTotal <= 0) return null;
    return buildUpiDeepLinks({
      upiId: meta.upiId,
      payeeName: store.directUpi?.payeeName || meta.name,
      amount: grandTotal,
      note: store.directUpi?.note || `Order at ${meta.name}`,
    });
  }, [meta.upiId, meta.name, store.directUpi?.payeeName, store.directUpi?.note, grandTotal]);

  useEffect(() => {
    if (!cartOpen || checkoutStep !== "payment" || activeOption.id !== "upi_direct" || !directUpiLinks) {
      return;
    }
    let alive = true;
    import("qrcode")
      .then((m) => m.toDataURL(directUpiLinks.upiUri, { width: 320, margin: 2 }))
      .then((url) => {
        if (alive) setUpiQr(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [cartOpen, checkoutStep, activeOption.id, directUpiLinks]);

  useEffect(() => {
    if (search.payment_cancelled === "1" && search.order_id) {
      setConfirmingBanner(false);
      setConfirmingError("Payment was cancelled before completion. Any reserved stock will be released shortly.");
      return;
    }
    if (search.verifying !== "1" || !search.order_id || !search.provider) return;
    const provider = search.provider;
    if (provider !== "phonepe" && provider !== "cashfree" && provider !== "paypal" && provider !== "paytm") return;
    let alive = true;
    setConfirmingBanner(true);
    setConfirmingError("");

    const pendingStorageKey = `storva_pending_${search.order_id}`;
    verifyHostedReturn({
      data: {
        slug,
        orderId: search.order_id,
        provider,
        gatewayOrderId: search.ref,
        source: "storefront",
      },
    })
      .then((res) => {
        if (!alive) return;
        if (res.status === "paid") {
          let pendingMeta: {
            customerName?: string;
            phone?: string;
            email?: string;
            address?: string;
            methodLabel?: string;
            items?: { name: string; variant?: string; qty: number; price: number }[];
            ckKey?: string;
          } = {};
          try {
            const raw = sessionStorage.getItem(pendingStorageKey);
            if (raw) pendingMeta = JSON.parse(raw);
            sessionStorage.removeItem(pendingStorageKey);
            if (pendingMeta.ckKey) sessionStorage.removeItem(pendingMeta.ckKey);
          } catch {
            /* ignore */
          }
          const phone = pendingMeta.phone ?? "";
          if (phone) saveGuestRef(slug, { orderId: res.orderId, phone });
          const record: StorefrontOrderRecord = {
            id: res.orderId,
            orderNumber: `#${res.orderNumber}`,
            placedAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
            customerName: pendingMeta.customerName ?? "",
            phone,
            email: pendingMeta.email ?? "",
            address: pendingMeta.address ?? "",
            paymentMethod: pendingMeta.methodLabel ?? PAY_METHOD_LABELS[res.paymentMethod],
            paymentStatus: "Paid",
            paymentStatusLabel: "Paid",
            ...(res.trackingToken ? { trackingToken: res.trackingToken } : {}),
            stage: "confirmed",
            items: pendingMeta.items ?? [],
            total: res.total,
          };
          setPlacedNotice(record);
          setConfirmingBanner(false);
          setCart([]);
          setCartOpen(false);
          void refreshOrders();
          void client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
          toast.success(`Payment confirmed! Order ${record.orderNumber} placed.`);
          if (typeof window !== "undefined") {
            window.history.replaceState({}, "", `/shop/${slug}`);
          }
        } else if (res.status === "failed") {
          setConfirmingBanner(false);
          setConfirmingError("Payment failed or was cancelled. Any reserved stock has been released so you can try again.");
          try {
            const raw = sessionStorage.getItem(pendingStorageKey);
            const parsedPending = raw ? (JSON.parse(raw) as { ckKey?: string }) : null;
            if (parsedPending?.ckKey) sessionStorage.removeItem(parsedPending.ckKey);
            sessionStorage.removeItem(pendingStorageKey);
          } catch {
            /* ignore */
          }
        }
      })
      .catch((err) => {
        if (!alive) return;
        setConfirmingError(err instanceof Error ? err.message : "Could not verify payment right now.");
      });
    return () => {
      alive = false;
    };
  }, [search.verifying, search.order_id, search.provider, search.ref, search.payment_cancelled, slug, verifyHostedReturn, refreshOrders, client]);

  const focusFirstFieldError = (
    errors: Partial<Record<"name" | "phone" | "email" | "house" | "city" | "state" | "pincode" | "utr", string>>,
  ) => {
    const fieldIdMap: Array<[keyof typeof errors, string]> = [
      ["name", "co-name"],
      ["phone", "co-phone"],
      ["email", "co-email"],
      ["house", "co-house"],
      ["city", "co-city"],
      ["state", "co-state"],
      ["pincode", "co-pin"],
      ["utr", "co-utr"],
    ];
    for (const [k, domId] of fieldIdMap) {
      if (errors[k]) {
        const el = document.getElementById(domId);
        el?.focus();
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        break;
      }
    }
  };

  const handleContinueToPayment = () => {
    const check = validateAddressCandidate(form);
    if (!check.ok) {
      setFieldErrors(check.errors);
      const firstMsg = Object.values(check.errors)[0] ?? "Check the delivery address fields.";
      setCheckoutError(firstMsg);
      focusFirstFieldError(check.errors);
      return;
    }
    setFieldErrors({});
    setCheckoutError("");
    setCheckoutStep("payment");
  };

  const triggerUpiAppLaunch = () => {
    setUpiAttempted(true);
    setUpiFallbackOpen(false);
    persistCheckoutDraft({ checkoutStep: "payment", upiAttempted: true });
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        if (document.visibilityState === "visible") {
          setUpiFallbackOpen(true);
        }
      }, 900);
    }
  };

  const checkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || submittingRef.current) return;

    const addrCheck = validateAddressCandidate(form);
    if (!addrCheck.ok || !addrCheck.parsedCustomer) {
      setFieldErrors(addrCheck.errors);
      const firstMsg = Object.values(addrCheck.errors)[0] ?? "Check the delivery address fields.";
      setCheckoutError(firstMsg);
      setCheckoutStep("address");
      window.setTimeout(() => focusFirstFieldError(addrCheck.errors), 50);
      return;
    }
    const line1 = addrCheck.line1;
    setCheckoutError("");

    let key = checkoutKey;
    if (!key) {
      try {
        key = sessionStorage.getItem(ckStorageKey);
      } catch {
        key = null;
      }
    }
    if (!key) key = crypto.randomUUID();
    setCheckoutKey(key);
    try {
      sessionStorage.setItem(ckStorageKey, key);
    } catch {
      /* ignore */
    }
    const variantNotes = cart.filter((i) => i.variant !== "Standard").map((i) => `${i.product.name} (${i.variant})`);
    const notes = [form.instructions.trim(), variantNotes.length ? `Variants: ${variantNotes.join(", ")}` : ""]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500);
    const method = payMethod;
    const parsed = checkoutSchema.safeParse({
      slug,
      checkoutKey: key,
      customer: {
        name: addrCheck.parsedCustomer.name,
        phone: addrCheck.parsedCustomer.phone,
        email: addrCheck.parsedCustomer.email ?? "",
        line1,
        line2: form.landmark.trim(),
        city: addrCheck.parsedCustomer.city,
        state: addrCheck.parsedCustomer.state,
        pincode: addrCheck.parsedCustomer.pincode,
      },
      notes,
      paymentMethod: method,
      items: cart.map((i) => ({ productId: i.product.id, quantity: i.qty })),
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check the delivery form.";
      setCheckoutError(msg);
      setCheckoutStep("address");
      return;
    }
    if (!quote.deliverable) {
      const msg = `Sorry, this shop does not deliver to ${form.state} yet.`;
      setFieldErrors({ state: msg });
      setCheckoutError(msg);
      setCheckoutStep("address");
      return;
    }
    if (method === "cod" && !quote.codAvailable) {
      setCheckoutError("Cash on delivery is not available for this order total or PIN code. Choose an online or manual payment option instead.");
      return;
    }
    if (activeOption.id === "upi_direct") {
      const utrCheck = validateUpiUtr(utrInput);
      if (!utrCheck.ok) {
        setFieldErrors({ utr: utrCheck.error });
        setCheckoutError(utrCheck.error);
        document.getElementById("co-utr")?.focus();
        return;
      }
    } else if (activeOption.key === "bank_transfer" && utrInput.trim().length < 6) {
      const msg = "Enter your 6+ character UTR / IMPS / NEFT transaction reference after sending payment.";
      setFieldErrors({ utr: msg });
      setCheckoutError(msg);
      document.getElementById("co-utr")?.focus();
      return;
    }
    setFieldErrors({});

    if (saveAddress) {
      const nextAddr: SavedAddress = {
        id: editingAddrId ?? `addr-${Date.now()}`,
        label: form.label || "Home",
        name: form.name,
        phone: form.phone,
        house: form.house,
        street: form.street,
        area: form.area,
        landmark: form.landmark,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
      };
      setAddresses((prev) =>
        editingAddrId
          ? prev.map((a) => (a.id === editingAddrId ? nextAddr : a))
          : [nextAddr, ...prev.slice(0, 3)],
      );
    }

    const items = cart.map((i) => ({ name: i.product.name, variant: i.variant, qty: i.qty, price: i.product.price }));
    const address = `${line1}, ${form.city}, ${form.state} ${form.pincode}`;
    const finish = (
      r: { orderId: string; orderNumber: number; total: number; trackingToken?: string },
      paid: boolean,
      utrRef?: string,
    ) => {
      const paymentStatusLabel = paid
        ? "Paid"
        : formatPaymentStatus(method, "pending");
      const record: StorefrontOrderRecord = {
        id: r.orderId,
        orderNumber: `#${r.orderNumber}`,
        placedAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
        customerName: parsed.data.customer.name,
        phone: parsed.data.customer.phone,
        email: parsed.data.customer.email ?? "",
        address,
        paymentMethod: activeMethodLabel,
        paymentStatus: paid ? "Paid" : method === "cod" ? "COD" : "Pending",
        paymentStatusLabel,
        ...(r.trackingToken ? { trackingToken: r.trackingToken } : {}),
        ...(utrRef ? { utrReference: utrRef } : {}),
        stage: paid ? "confirmed" : "placed",
        items,
        total: r.total,
      };
      saveGuestRef(slug, { orderId: r.orderId, phone: parsed.data.customer.phone });
      setPlacedNotice(record);
      setCart([]);
      setCartOpen(false);
      setCheckoutStep("cart");
      clearStoredCheckoutKey();
      try {
        sessionStorage.removeItem(draftStorageKey);
      } catch {
        /* ignore */
      }
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        /* ignore */
      }
      setUtrInput("");
      setUpiAttempted(false);
      setUpiFallbackOpen(false);
      setFieldErrors({});
      setConfirmingBanner(false);
      void refreshOrders();
      void client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
      toast.success(`Order ${record.orderNumber} placed!`);
    };

    submittingRef.current = true;
    setBusy(true);
    try {
      const result = await submit({
        data: {
          ...parsed.data,
          source: "storefront",
          upiReference: utrInput.replace(/\s+/g, "").trim(),
          ...(method === "upi" && activeOption.upiMode ? { upiMode: activeOption.upiMode } : {}),
        },
      });

      if (result.paymentMethod === "cod") {
        finish(result, false);
        return;
      }
      if ("alreadyPaid" in result) {
        finish(result, true);
        return;
      }
      if ("directUpi" in result) {
        finish(result, false, result.directUpi.upiReference);
        return;
      }
      if (result.paymentMethod === "bank_transfer" || result.paymentMethod === "custom") {
        finish(result, false, result.reference);
        return;
      }
      if (!("provider" in result)) {
        return;
      }

      const savePendingContext = () => {
        try {
          sessionStorage.setItem(
            `storva_pending_${result.orderId}`,
            JSON.stringify({
              customerName: parsed.data.customer.name,
              phone: parsed.data.customer.phone,
              email: parsed.data.customer.email ?? "",
              address,
              methodLabel: activeMethodLabel,
              items,
              ckKey: ckStorageKey,
            }),
          );
        } catch {
          /* ignore */
        }
      };

      if (result.provider === "phonepe" || result.provider === "paypal") {
        savePendingContext();
        window.location.assign(result.hostedCheckoutUrl);
        return;
      }

      if (result.provider === "cashfree") {
        savePendingContext();
        const CashfreeCtor = await loadCashfreeSdk();
        const cf = CashfreeCtor({ mode: result.cashfreeMode === "live" ? "production" : "sandbox" });
        await cf.checkout({ paymentSessionId: result.cashfreeSessionId, redirectTarget: "_self" });
        return;
      }

      if (result.provider === "paytm") {
        savePendingContext();
        const checkoutJs = await loadPaytmSdk(result.paytmHost, result.paytmMid);
        await checkoutJs.init({
          root: "",
          flow: "DEFAULT",
          data: {
            orderId: result.gatewayOrderId,
            token: result.paytmTxnToken,
            tokenType: "TXN_TOKEN",
            amount: result.amount,
          },
          handler: {
            notifyMerchant: (eventName: string) => {
              if (eventName === "APP_CLOSED") {
                setCheckoutError("Paytm checkout was closed before payment completed.");
                clearStoredCheckoutKey();
                setBusy(false);
                submittingRef.current = false;
              }
            },
          },
        });
        checkoutJs.invoke();
        return;
      }

      if (result.provider !== "razorpay") return;
      const rzResult = result;
      const Rz = await loadRazorpayCheckout();
      let settled = false;
      const title = activeMethodLabel;
      const instance = new Rz({
        key: rzResult.razorpayKeyId,
        amount: rzResult.amountPaise,
        currency: rzResult.paymentMethod === "international" ? store.paymentCurrency : "INR",
        name: store.store_name,
        description: `Order #${rzResult.orderNumber} · ${title}`,
        order_id: rzResult.razorpayOrderId,
        prefill: {
          name: parsed.data.customer.name,
          contact: `+91${parsed.data.customer.phone}`,
          ...(parsed.data.customer.email ? { email: parsed.data.customer.email } : {}),
        },
        config: {
          display:
            rzResult.paymentMethod === "international"
              ? { blocks: { intl: { name: "International Cards", instruments: [{ method: "card" }] } }, sequence: ["block.intl"], preferences: { show_default_blocks: true } }
              : rzResult.paymentMethod === "paypal"
                ? { blocks: { paypal: { name: "Pay with PayPal", instruments: [{ method: "wallet", wallets: ["paypal"] }] } }, sequence: ["block.paypal"], preferences: { show_default_blocks: false } }
                : { preferences: { show_default_blocks: true } },
        },
        handler: async (resp: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          settled = true;
          setConfirmingBanner(true);
          try {
            const verified = await verifyPayment({
              data: {
                slug,
                orderId: rzResult.orderId,
                razorpayOrderId: resp.razorpay_order_id || rzResult.razorpayOrderId,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
                source: "storefront",
              },
            });
            finish({ orderId: rzResult.orderId, orderNumber: verified.orderNumber, total: verified.total, trackingToken: verified.trackingToken }, true);
          } catch (err) {
            setConfirmingBanner(false);
            setCheckoutError(err instanceof Error ? err.message : "Confirming your payment, do not pay again.");
            clearStoredCheckoutKey();
          } finally {
            setBusy(false);
            submittingRef.current = false;
          }
        },
        modal: {
          ondismiss: async () => {
            if (settled) return;
            try {
              const res = await failPayment({
                data: { orderId: rzResult.orderId, razorpayOrderId: rzResult.razorpayOrderId, reason: `${title} checkout closed before completion.` },
              });
              if (res.status === "captured" || res.status === "already_paid") {
                finish({ orderId: rzResult.orderId, orderNumber: res.orderNumber, total: res.total, trackingToken: rzResult.trackingToken }, true);
              } else {
                setCheckoutError(`${title} payment was cancelled. No payment was captured — you can retry or choose another method.`);
                clearStoredCheckoutKey();
              }
            } catch {
              setCheckoutError(`${title} payment was not completed. Please try again.`);
              clearStoredCheckoutKey();
            } finally {
              setBusy(false);
              submittingRef.current = false;
            }
          },
        },
      });
      instance.on("payment.failed", (resp) => {
        setCheckoutError(resp.error?.description ?? `${title} payment failed. You can retry.`);
      });
      instance.open();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not place your order. Please try again.";
      if (/utr|23505|12-digit|transaction reference/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, utr: msg }));
        document.getElementById("co-utr")?.focus();
      } else if (/delivery address/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, house: msg }));
        setCheckoutStep("address");
      }
      setCheckoutError(msg);
      void client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
      setBusy(false);
      submittingRef.current = false;
    }
  };

  return (
    <div
      data-sv-storefront="live"
      className="min-h-screen bg-background text-foreground"
      style={storefrontStyleVars}
    >
      <div className="bg-forest px-4 py-1.5 text-center text-xs text-primary-foreground">
        {availableMethods.map((m) => m.label).slice(0, 3).join(" · ") || "Secure Checkout"}
      </div>

      <header className="sticky top-0 z-20 border-b bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-lg bg-forest text-xs font-bold text-primary-foreground">
              {meta.name.slice(0, 1)}
            </span>
            <div>
              <p className="text-sm font-semibold leading-tight">{meta.name}</p>
              <p className="text-[11px] text-muted-foreground">{meta.category}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Toggle product search"
              onClick={() => setSearchOpen((v) => !v)}
            >
              <Search className="size-4" />
            </Button>
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
              <Link to="/shop/$slug/orders" params={{ slug }}>
                Track Order
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPortalOpen(true)}
            >
              <User className="size-3.5" />
              <span className="hidden sm:inline">Account / Orders</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-forest text-primary-foreground"
              onClick={() => {
                setCheckoutStep("cart");
                setCartOpen(true);
              }}
            >
              <ShoppingCart className="size-4" />
              <span>{cartCount}</span>
              {subtotal > 0 ? <span className="hidden sm:inline">· {inr(subtotal)}</span> : null}
            </Button>
          </div>
        </div>

        {searchOpen ? (
          <div className="border-t bg-surface px-4 py-3">
            <div className="mx-auto max-w-md">
              <Input
                aria-label="Search store products"
                placeholder={`Search ${meta.name}…`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        ) : null}
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-6 pb-24 sm:px-6">
        {confirmingBanner ? (
          <section role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
            <p className="font-semibold">Confirming your payment, do not pay again.</p>
            <p className="mt-1 text-xs text-amber-900">
              We are verifying payment status directly with the payment provider. This takes only a few seconds.
            </p>
          </section>
        ) : null}
        {confirmingError ? (
          <section role="alert" className="space-y-3 rounded-2xl border border-danger/30 bg-danger-soft p-5 text-sm text-danger">
            <div>
              <p className="font-semibold">Payment attention needed</p>
              <p className="mt-1 text-xs">{confirmingError}</p>
            </div>
            {cart.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {meta.upiId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="bg-surface text-foreground"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(meta.upiId);
                        toast.success("UPI ID copied");
                      } catch {
                        toast.error(`UPI ID: ${meta.upiId}`);
                      }
                    }}
                  >
                    <Copy className="size-3.5" /> Copy UPI ID
                  </Button>
                ) : null}
                {availableMethods.some((m) => m.id === "cod") ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="bg-surface text-foreground"
                    onClick={() => {
                      setPayOptionId("cod");
                      setConfirmingError("");
                      setCheckoutStep(validateAddressCandidate(form).ok ? "payment" : "address");
                      setCartOpen(true);
                    }}
                  >
                    Cash on Delivery
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
        {placedNotice ? (
          <section className="space-y-4 rounded-2xl border border-forest/25 bg-forest-soft p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2 className="size-5 text-forest" />
                  <h2 className="text-lg font-semibold text-forest">
                    Order {placedNotice.orderNumber} placed!
                  </h2>
                  <StatusBadge tone={placedNotice.paymentStatus === "Paid" ? "good" : "warn"}>
                    {placedNotice.paymentStatusLabel}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Order ID: {placedNotice.id} · {placedNotice.paymentMethod}
                  {placedNotice.utrReference ? ` · Ref/UTR: ${placedNotice.utrReference}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPlacedNotice(null)}
                >
                  Continue shopping
                </Button>
                <Button asChild size="sm" className="bg-forest text-primary-foreground">
                  <Link
                    to="/shop/$slug/orders"
                    params={{ slug }}
                    search={{ t: placedNotice.trackingToken ?? "" }}
                  >
                    Track Order Status
                  </Link>
                </Button>
              </div>
            </div>
            {placedNotice.trackingToken ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest/20 bg-surface px-4 py-2.5 text-xs">
                <span className="text-muted-foreground">
                  Private tracking link (bookmark or save to check status safely):
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const url =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/shop/${slug}/orders?t=${encodeURIComponent(placedNotice.trackingToken!)}`
                        : `/shop/${slug}/orders?t=${encodeURIComponent(placedNotice.trackingToken!)}`;
                    await navigator.clipboard?.writeText(url).catch(() => {});
                    setCopiedTrackingLink(true);
                    toast.success("Private tracking link copied");
                    setTimeout(() => setCopiedTrackingLink(false), 1800);
                  }}
                >
                  {copiedTrackingLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy tracking link
                </Button>
              </div>
            ) : null}
            <div className="grid gap-4 rounded-xl bg-surface p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="font-medium uppercase tracking-wider text-muted-foreground">
                  Items ordered
                </p>
                <ul className="mt-2 space-y-1">
                  {placedNotice.items.map((item, idx) => (
                    <li key={idx} className="flex justify-between">
                      <span>
                        {item.name} ({item.variant}) × {item.qty}
                      </span>
                      <span className="font-medium">{inr(item.price * item.qty)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between border-t pt-1.5 font-semibold">
                    <span>Total</span>
                    <span>{inr(placedNotice.total)}</span>
                  </li>
                </ul>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="font-medium uppercase tracking-wider text-muted-foreground">
                    Delivery details
                  </p>
                  <p className="mt-2 font-medium">{placedNotice.customerName}</p>
                  <p className="text-muted-foreground">{placedNotice.phone}</p>
                  <p className="text-muted-foreground">{placedNotice.address}</p>
                </div>
                {(meta.phone || meta.email) ? (
                  <div>
                    <p className="font-medium uppercase tracking-wider text-muted-foreground">
                      Seller support
                    </p>
                    {meta.phone ? <p className="mt-1 text-muted-foreground">{meta.phone}</p> : null}
                    {meta.email ? <p className="text-muted-foreground">{meta.email}</p> : null}
                  </div>
                ) : null}
              </div>
            </div>
            {store.refundPolicy ? (
              <div className="rounded-xl bg-surface px-4 py-3 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Refund policy</p>
                <p className="mt-0.5 whitespace-pre-line">{store.refundPolicy}</p>
              </div>
            ) : null}
          </section>
        ) : null}

        <section
          className="grid gap-6 rounded-2xl p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:items-center"
          style={{ backgroundColor: heroBg, color: heroHeadingColor }}
        >
          <div>
            <p className="text-xs uppercase tracking-widest opacity-80">Featured Collection</p>
            <h1
              className="mt-2 font-semibold tracking-tight leading-[1.12]"
              style={{
                fontFamily: headingFontStack,
                fontSize: `var(--sv-title-size, ${titleSizePx}px)`,
                color: heroHeadingColor,
              }}
            >
              Slow goods for quiet homes.
            </h1>
            <p className="mt-3 max-w-md" style={{ color: heroMutedColor, fontSize: `var(--sv-text-size, ${textSizePx}px)` }}>
              {meta.tagline}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold"
                style={{
                  backgroundColor: theme.colors.primary,
                  color: readableOn(theme.colors.primary),
                }}
              >
                <ShoppingBag className="size-4" /> Shop collection
              </a>
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium hover:opacity-85"
                style={{
                  borderColor: readableOn(heroBg) === "#ffffff" ? "rgba(255,255,255,0.35)" : "rgba(17,17,17,0.25)",
                  color: heroHeadingColor,
                }}
              >
                Merchant dashboard →
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {products.slice(0, 3).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDetailProduct(p)}
                className="rounded-xl bg-surface/95 p-2.5 text-left text-foreground transition hover:scale-[1.02]"
              >
                <div className={cn("relative aspect-square overflow-hidden rounded-lg", p.tone)}>
                  {p.imageUrl ? <img src={p.imageUrl} alt={p.name} className="absolute inset-0 size-full object-cover" /> : null}
                </div>
                <p className="mt-2 truncate text-[11px] font-medium">{p.name}</p>
                <p className="text-[11px] font-semibold text-forest">{inr(p.price)}</p>
              </button>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: ShieldCheck, label: "100% Authentic Craft" },
            { icon: Truck, label: Number(commerce.free_shipping_above) > 0 ? `Free shipping ${inr(Number(commerce.free_shipping_above))}+` : "Delivery across India" },
            { icon: Sparkles, label: "Direct UPI & COD" },
            { icon: Package, label: "Dispatched in 24 hrs" },
          ].map((b) => (
            <div
              key={b.label}
              className="flex items-center gap-2.5 rounded-xl border bg-surface px-3.5 py-3 text-xs font-medium"
            >
              <b.icon className="size-4 shrink-0 text-forest" />
              <span>{b.label}</span>
            </div>
          ))}
        </section>

        <section id="catalog" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                    category === c
                      ? "border-forest bg-forest text-primary-foreground"
                      : "bg-surface text-muted-foreground hover:bg-secondary",
                  )}
                >
                  {c === "All" ? "All products" : c}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <Select
                value={sort}
                onValueChange={(v) => setSort(v as "featured" | "price_asc" | "price_desc")}
              >
                <SelectTrigger aria-label="Sort products" className="h-8 w-44 bg-surface text-xs">
                  <SlidersHorizontal className="mr-1.5 size-3.5" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="featured">Featured</SelectItem>
                  <SelectItem value="price_asc">Price: Low to High</SelectItem>
                  <SelectItem value="price_desc">Price: High to Low</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1 rounded-lg bg-secondary p-1">
                {(
                  [
                    ["grid", LayoutGrid],
                    ["list", List],
                  ] as const
                ).map(([l, Icon]) => (
                  <button
                    key={l}
                    type="button"
                    aria-label={`${l} layout`}
                    onClick={() => setLayout(l)}
                    className={cn(
                      "rounded-md p-1.5",
                      layout === l ? "bg-surface shadow-xs" : "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className={cn(
              layout === "list"
                ? "space-y-3"
                : "grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4",
            )}
          >
            {filteredProducts.map((p) => {
              const qty = cartQtyFor(p);
              const offPct =
                p.compareAtPrice && p.compareAtPrice > p.price
                  ? Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100)
                  : 0;

              return (
                <article
                  key={p.id}
                  className={cn(
                    "rounded-xl border bg-surface p-3.5 transition hover:shadow-sm",
                    layout === "list" && "flex flex-col gap-4 sm:flex-row sm:items-center",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setDetailProduct(p)}
                    className={cn(
                      "relative block overflow-hidden rounded-lg text-left",
                      p.tone,
                      layout === "list" ? "size-28 shrink-0" : "aspect-square w-full",
                    )}
                  >
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="absolute inset-0 size-full object-cover" />
                    ) : null}
                    {offPct > 0 ? (
                      <span className="absolute left-2 top-2 rounded-full bg-forest px-2 py-0.5 text-[10px] font-medium text-primary-foreground">
                        {offPct}% OFF
                      </span>
                    ) : null}
                    {p.stock === 0 ? (
                      <span className="absolute bottom-2 left-2 rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-medium text-danger">
                        Out of stock
                      </span>
                    ) : p.stock <= 5 ? (
                      <span className="absolute bottom-2 left-2 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-medium text-warning">
                        Only {p.stock} left
                      </span>
                    ) : null}
                  </button>

                  <div className="mt-3 min-w-0 flex-1 sm:mt-0">
                    <p className="text-[11px] text-muted-foreground">{p.category}</p>
                    <button
                      type="button"
                      onClick={() => setDetailProduct(p)}
                      className="mt-0.5 block truncate text-left text-sm font-semibold hover:text-forest"
                    >
                      {p.name}
                    </button>
                    {layout === "list" ? (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {p.description}
                      </p>
                    ) : null}

                    <div className="mt-2 flex flex-wrap gap-1">
                      {p.variants.slice(0, 3).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setSelectedVariant((prev) => ({ ...prev, [p.id]: v }))}
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px]",
                            variantFor(p) === v
                              ? "border-forest bg-forest-soft font-medium text-forest"
                              : "text-muted-foreground",
                          )}
                        >
                          {v}
                        </button>
                      ))}
                    </div>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-sm font-semibold">{inr(p.price)}</span>
                      {p.compareAtPrice ? (
                        <span className="text-xs text-muted-foreground line-through">
                          {inr(p.compareAtPrice)}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3 flex items-center gap-1.5">
                      {p.stock === 0 ? (
                        <Button type="button" size="sm" variant="outline" disabled className="w-full">
                          Sold out
                        </Button>
                      ) : qty > 0 ? (
                        <div className="flex flex-1 items-center justify-between rounded-lg border px-2 py-1 text-xs">
                          <button
                            type="button"
                            aria-label={`Decrease ${p.name}`}
                            onClick={() => addToCart(p, -1)}
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <span className="font-semibold">{qty}</span>
                          <button
                            type="button"
                            aria-label={`Increase ${p.name}`}
                            onClick={() => addToCart(p, 1)}
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="flex-1 text-xs"
                          onClick={() => addToCart(p, 1)}
                        >
                          Add
                        </Button>
                      )}
                      {p.stock > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          className="bg-forest text-xs text-primary-foreground"
                          onClick={() => {
                            if (qty === 0) addToCart(p, 1);
                            setCheckoutStep("address");
                            setCartOpen(true);
                          }}
                        >
                          Buy now
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border bg-surface p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Customer reviews</h2>
              <StatusBadge tone="good">4.9 / 5 Verified</StatusBadge>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <blockquote className="rounded-lg bg-secondary/50 p-3">
                “The Block-print Dohar is even softer in person. Delivered to Pune in 3 days.”
                <footer className="mt-1 text-muted-foreground">— Meera, Pune</footer>
              </blockquote>
              <blockquote className="rounded-lg bg-secondary/50 p-3">
                “Loved the brass diya packaging and quick UPI checkout.”
                <footer className="mt-1 text-muted-foreground">— Karthik, Chennai</footer>
              </blockquote>
            </div>
          </div>

          <div className="rounded-xl border bg-surface p-6">
            <h2 className="font-semibold">Contact seller</h2>
            <p className="mt-1 text-xs text-muted-foreground">{meta.address}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <a href={`tel:${meta.phone.replace(/\s+/g, "")}`}>
                  <Phone className="size-3.5" /> Call seller
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a
                  href={`https://wa.me/${meta.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="size-3.5" /> WhatsApp seller
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={`mailto:${meta.email}`}>
                  <Mail className="size-3.5" /> Email seller
                </a>
              </Button>
              <Button asChild size="sm" className="bg-forest text-primary-foreground">
                <Link to="/shop/$slug/orders" params={{ slug }}>
                  Track my orders
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      {cartCount > 0 && !cartOpen ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-surface p-3 shadow-lg sm:hidden">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium">{cartCount} item(s) in cart</p>
              <p className="text-sm font-semibold">{inr(subtotal)}</p>
            </div>
            <Button
              type="button"
              size="sm"
              className="bg-forest text-primary-foreground"
              onClick={() => {
                setCheckoutStep("address");
                setCartOpen(true);
              }}
            >
              Checkout →
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={detailProduct !== null} onOpenChange={(o) => !o && setDetailProduct(null)}>
        <DialogContent className="sm:max-w-lg">
          {detailProduct ? (
            <>
              <DialogHeader>
                <DialogTitle>{detailProduct.name}</DialogTitle>
                <DialogDescription>{detailProduct.category}</DialogDescription>
              </DialogHeader>
              <div className={cn("relative aspect-video overflow-hidden rounded-xl", detailProduct.tone)}>
                {detailProduct.imageUrl ? <img src={detailProduct.imageUrl} alt={detailProduct.name} className="absolute inset-0 size-full object-cover" /> : null}
              </div>
              <p className="text-sm text-muted-foreground">{detailProduct.description}</p>
              <div className="flex flex-wrap gap-1.5">
                {detailProduct.variants.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() =>
                      setSelectedVariant((prev) => ({ ...prev, [detailProduct.id]: v }))
                    }
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs",
                      variantFor(detailProduct) === v
                        ? "border-forest bg-forest text-primary-foreground"
                        : "",
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between border-t pt-4">
                <div>
                  <span className="text-lg font-semibold">{inr(detailProduct.price)}</span>
                  {detailProduct.compareAtPrice ? (
                    <span className="ml-2 text-xs text-muted-foreground line-through">
                      {inr(detailProduct.compareAtPrice)}
                    </span>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={detailProduct.stock === 0}
                    onClick={() => {
                      addToCart(detailProduct, 1);
                      toast.success("Added to cart");
                    }}
                  >
                    Add to cart
                  </Button>
                  <Button
                    type="button"
                    disabled={detailProduct.stock === 0}
                    className="bg-forest text-primary-foreground"
                    onClick={() => {
                      addToCart(detailProduct, 1);
                      setDetailProduct(null);
                      setCheckoutStep("address");
                      setCartOpen(true);
                    }}
                  >
                    Buy now
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>
              {checkoutStep === "cart"
                ? `Your cart (${cartCount})`
                : checkoutStep === "address"
                  ? "Step 1 of 2 · Delivery address"
                  : "Step 2 of 2 · Payment"}
            </SheetTitle>
            <SheetDescription>{meta.name}</SheetDescription>
          </SheetHeader>

          {cart.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              <ShoppingCart className="mx-auto mb-3 size-8 text-forest" />
              Your cart is empty.
            </div>
          ) : checkoutStep === "cart" ? (
            <div className="mt-5 space-y-5">
              <ul className="divide-y rounded-xl border">
                {cart.map((item) => (
                  <li
                    key={`${item.product.id}-${item.variant}`}
                    className="flex items-center gap-3 p-3 text-sm"
                  >
                    <div className={cn("size-12 shrink-0 rounded-lg", item.product.tone)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.variant} · {inr(item.product.price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVariant((p) => ({ ...p, [item.product.id]: item.variant }));
                          addToCart(item.product, -1);
                        }}
                        className="rounded border p-1"
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-medium">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVariant((p) => ({ ...p, [item.product.id]: item.variant }));
                          addToCart(item.product, 1);
                        }}
                        className="rounded border p-1"
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="space-y-2 rounded-xl border bg-secondary/30 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Items subtotal (incl. GST)</span>
                  <span>{inr(subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Shipping</span>
                  <span>{shippingFee ? inr(shippingFee) : "Free"}</span>
                </div>
                <div className="flex justify-between border-t pt-2 text-sm font-semibold">
                  <span>Total</span>
                  <span>{inr(grandTotal)}</span>
                </div>
              </div>

              <Button
                type="button"
                className="min-h-11 w-full bg-forest text-primary-foreground"
                onClick={() => {
                  setCheckoutError("");
                  setFieldErrors({});
                  setCheckoutStep("address");
                }}
              >
                Continue to delivery address
              </Button>
            </div>
          ) : checkoutStep === "address" ? (
            <div className="mt-4 space-y-5 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-forest-soft px-3 py-2">
                <span>Checking out as guest</span>
                <button
                  type="button"
                  onClick={() => setPortalOpen(true)}
                  className="font-medium text-forest hover:underline"
                >
                  Sign in / Google / OTP
                </button>
              </div>

              {addresses.length > 0 ? (
                <div className="space-y-2">
                  <p className="font-medium">Saved delivery addresses</p>
                  <div className="space-y-2">
                    {addresses.map((addr) => (
                      <div
                        key={addr.id}
                        className="flex items-start justify-between gap-2 rounded-lg border p-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAddrId(addr.id);
                            setFieldErrors({});
                            setCheckoutError("");
                            setForm({
                              ...form,
                              name: addr.name,
                              phone: addr.phone,
                              house: addr.house,
                              street: addr.street,
                              area: addr.area,
                              landmark: addr.landmark,
                              city: addr.city,
                              state: addr.state,
                              pincode: addr.pincode,
                              label: addr.label,
                            });
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="font-medium">
                            <MapPin className="mr-1 inline size-3 text-forest" />
                            {addr.label} · {addr.name}
                          </p>
                          <p className="truncate text-muted-foreground">
                            {addr.house}, {addr.area}, {addr.city} {addr.pincode}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label="Edit address"
                          onClick={() => {
                            setEditingAddrId(addr.id);
                            setFieldErrors({});
                            setCheckoutError("");
                            setForm({
                              ...form,
                              name: addr.name,
                              phone: addr.phone,
                              house: addr.house,
                              street: addr.street,
                              area: addr.area,
                              landmark: addr.landmark,
                              city: addr.city,
                              state: addr.state,
                              pincode: addr.pincode,
                              label: addr.label,
                            });
                          }}
                        >
                          <Pencil className="size-3.5 text-muted-foreground" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete address"
                          onClick={() =>
                            setAddresses((prev) => prev.filter((x) => x.id !== addr.id))
                          }
                        >
                          <Trash2 className="size-3.5 text-danger" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="co-name" label="Full name *" error={fieldErrors.name}>
                  <Input
                    id="co-name"
                    value={form.name}
                    onChange={(e) => {
                      setForm({ ...form, name: e.target.value });
                      if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-phone" label="Mobile number *" error={fieldErrors.phone}>
                  <Input
                    id="co-phone"
                    inputMode="tel"
                    placeholder="10-digit mobile number"
                    value={form.phone}
                    onChange={(e) => {
                      setForm({ ...form, phone: e.target.value });
                      if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-email" label="Email (optional)" error={fieldErrors.email}>
                  <Input
                    id="co-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => {
                      setForm({ ...form, email: e.target.value });
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-house" label="House / building & street address *" error={fieldErrors.house}>
                  <Input
                    id="co-house"
                    placeholder="Flat / House No., Building, Street"
                    value={form.house}
                    onChange={(e) => {
                      setForm({ ...form, house: e.target.value });
                      if (fieldErrors.house) setFieldErrors((p) => ({ ...p, house: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-street" label="Street name">
                  <Input
                    id="co-street"
                    value={form.street}
                    onChange={(e) => {
                      setForm({ ...form, street: e.target.value });
                      if (fieldErrors.house) setFieldErrors((p) => ({ ...p, house: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-area" label="Area / locality">
                  <Input
                    id="co-area"
                    value={form.area}
                    onChange={(e) => {
                      setForm({ ...form, area: e.target.value });
                      if (fieldErrors.house) setFieldErrors((p) => ({ ...p, house: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-city" label="City *" error={fieldErrors.city}>
                  <Input
                    id="co-city"
                    value={form.city}
                    onChange={(e) => {
                      setForm({ ...form, city: e.target.value });
                      if (fieldErrors.city) setFieldErrors((p) => ({ ...p, city: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-state" label="State *" error={fieldErrors.state}>
                  <Select
                    value={form.state}
                    onValueChange={(v) => {
                      setForm({ ...form, state: v });
                      if (fieldErrors.state) setFieldErrors((p) => ({ ...p, state: undefined }));
                    }}
                  >
                    <SelectTrigger id="co-state">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INDIAN_STATES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="co-pin" label="PIN code *" error={fieldErrors.pincode}>
                  <Input
                    id="co-pin"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit PIN code"
                    value={form.pincode}
                    onChange={(e) => {
                      setForm({ ...form, pincode: e.target.value });
                      if (fieldErrors.pincode) setFieldErrors((p) => ({ ...p, pincode: undefined }));
                    }}
                  />
                </Field>
                <Field id="co-label" label="Address label">
                  <Select
                    value={form.label}
                    onValueChange={(v) => setForm({ ...form, label: v })}
                  >
                    <SelectTrigger id="co-label">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Home">Home</SelectItem>
                      <SelectItem value="Work">Work</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Textarea
                rows={2}
                placeholder="Delivery instructions (optional)"
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              />

              <label className="flex items-center gap-2">
                <Checkbox
                  checked={saveAddress}
                  onCheckedChange={(v) => setSaveAddress(Boolean(v))}
                />
                <span>
                  {editingAddrId
                    ? "Update saved address"
                    : "Save this delivery address for future orders"}
                </span>
              </label>

              {checkoutError ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {checkoutError}
                </p>
              ) : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCheckoutStep("cart")}
                  className="min-h-11 w-full sm:w-auto"
                >
                  Back to cart
                </Button>
                <Button
                  type="button"
                  onClick={handleContinueToPayment}
                  className="min-h-11 w-full bg-forest text-primary-foreground sm:flex-1"
                >
                  Continue to payment
                </Button>
              </div>
            </div>
          ) : (
            <form className="mt-4 space-y-5 text-xs" onSubmit={checkout} noValidate>
              <div className="flex items-start justify-between gap-3 rounded-xl border bg-secondary/40 p-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-foreground">
                    Delivering to {form.name} · {form.phone}
                  </p>
                  <p className="text-muted-foreground">
                    {[form.house, form.street, form.area, form.landmark].map((v) => v.trim()).filter(Boolean).join(", ")},{" "}
                    {form.city}, {form.state} {form.pincode}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => {
                    setCheckoutError("");
                    setCheckoutStep("address");
                  }}
                >
                  Edit
                </Button>
              </div>

              <div className="space-y-2 border-t pt-3">
                <p className="font-medium">Payment method</p>
                {availableMethods.length === 0 ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    This store has no payment methods enabled right now. Contact the seller to complete your order.
                  </p>
                ) : null}
                {availableMethods.map((m) => (
                  <label
                    key={m.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-3",
                      activeOption.id === m.id && "border-forest bg-forest-soft/50",
                    )}
                  >
                    <span className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="payMethod"
                        className="mt-0.5"
                        checked={activeOption.id === m.id}
                        onChange={() => {
                          setPayOptionId(m.id);
                          setCheckoutError("");
                          setFieldErrors((p) => ({ ...p, utr: undefined }));
                        }}
                      />
                      <span>
                        <span className="block font-medium">{m.label}</span>
                        {m.note ? <span className="block text-[11px] text-muted-foreground">{m.note}</span> : null}
                      </span>
                    </span>
                    {m.key === "cod" ? (
                      <span className="text-xs text-muted-foreground">
                        {quote.codFee > 0 ? `+${inr(quote.codFee)} fee` : "No fee"}
                      </span>
                    ) : null}
                  </label>
                ))}

                {activeOption.key === "cod" && !quote.codAvailable ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Cash on Delivery is unavailable for this PIN code or order amount. Choose another payment method.
                  </p>
                ) : null}

                {activeOption.id === "upi_direct" && meta.upiId && directUpiLinks ? (
                  <div className="space-y-3 rounded-xl border bg-secondary/40 p-3 text-center">
                    <p className="font-medium">
                      Pay {inr(grandTotal)} to {store.directUpi?.payeeName || meta.name}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">{meta.upiId}</p>
                    {store.directUpi?.note ? (
                      <p className="text-xs text-muted-foreground">{store.directUpi.note}</p>
                    ) : null}
                    {upiQr ? (
                      <img
                        src={upiQr}
                        alt="UPI QR code"
                        className="mx-auto size-36 rounded-lg border bg-surface p-1.5"
                      />
                    ) : null}
                    <div className="flex flex-wrap justify-center gap-2">
                      <a
                        href={directUpiLinks.googlePayUri}
                        onClick={triggerUpiAppLaunch}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                      >
                        <ExternalLink className="size-3.5" /> Pay via Google Pay
                      </a>
                      <a
                        href={directUpiLinks.upiUri}
                        onClick={triggerUpiAppLaunch}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-surface px-3 py-2 text-xs font-medium text-foreground transition hover:bg-secondary"
                      >
                        <ExternalLink className="size-3.5" /> Other UPI Apps
                      </a>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-2.5 text-left",
                        upiFallbackOpen || upiAttempted
                          ? "border-amber-300 bg-amber-50/80"
                          : "border-border bg-surface/80",
                      )}
                    >
                      <p className="text-[11px] font-medium text-foreground">
                        {upiFallbackOpen
                          ? "UPI app did not open or payment failed? Use another option:"
                          : "App didn't open or payment failed?"}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-10"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(meta.upiId);
                              toast.success("UPI ID copied");
                            } catch {
                              toast.error(`Copy failed. UPI ID: ${meta.upiId}`);
                            }
                          }}
                        >
                          <Copy className="size-3.5" /> Copy UPI ID
                        </Button>
                        {availableMethods.some((m) => m.id === "cod") ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-10"
                            onClick={() => {
                              setPayOptionId("cod");
                              setCheckoutError("");
                              setFieldErrors((p) => ({ ...p, utr: undefined }));
                            }}
                          >
                            Switch to Cash on Delivery
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-left">
                      <div className="flex items-center justify-between">
                        <label htmlFor="co-utr" className="font-medium text-foreground">
                          12-digit UPI UTR / Reference number *
                        </label>
                        <span className="text-[11px] text-muted-foreground">
                          {utrInput.replace(/\s+/g, "").length}/12 digits
                        </span>
                      </div>
                      <Input
                        id="co-utr"
                        inputMode="numeric"
                        maxLength={24}
                        placeholder="Enter 12-digit UTR number (e.g. 412345678901)"
                        value={utrInput}
                        onChange={(e) => {
                          setUtrInput(e.target.value.replace(/\s+/g, ""));
                          if (fieldErrors.utr) setFieldErrors((p) => ({ ...p, utr: undefined }));
                          if (checkoutError) setCheckoutError("");
                        }}
                      />
                      {fieldErrors.utr ? (
                        <p role="alert" className="text-xs font-medium text-danger">
                          {fieldErrors.utr}
                        </p>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Reused UTRs are blocked automatically. STORVA never asks for your UPI PIN or OTP. Your order will be saved as{" "}
                      <span className="font-medium text-foreground">Payment pending verification</span> until the seller confirms receipt in their bank.
                    </p>
                  </div>
                ) : null}

                {activeOption.key === "bank_transfer" ? (
                  <div className="space-y-3 rounded-xl border bg-secondary/40 p-3 text-xs">
                    <p className="font-semibold text-foreground">Bank transfer details (IMPS / NEFT / RTGS)</p>
                    {store.bankTransferAccount ? (
                      <div className="space-y-2 rounded-lg border bg-surface p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {store.bankTransferAccount.bankName || "Merchant Bank"}
                          </span>
                          <span className="rounded bg-secondary px-2 py-0.5 text-[10px] capitalize text-muted-foreground">
                            {store.bankTransferAccount.accountType}
                          </span>
                        </div>
                        <p className="text-muted-foreground">
                          Account name:{" "}
                          <span className="font-medium text-foreground">
                            {store.bankTransferAccount.accountHolderName}
                          </span>
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-muted-foreground">
                            Account no:{" "}
                            <strong className="font-mono text-foreground">
                              {store.bankTransferAccount.accountNumber}
                            </strong>
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 px-2.5 text-[11px]"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(store.bankTransferAccount!.accountNumber);
                                toast.success("Account number copied");
                              } catch {
                                toast.error(`Account number: ${store.bankTransferAccount!.accountNumber}`);
                              }
                            }}
                          >
                            <Copy className="size-3" /> Copy account
                          </Button>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-muted-foreground">
                            IFSC:{" "}
                            <strong className="font-mono text-foreground">
                              {store.bankTransferAccount.ifscCode}
                            </strong>
                            {store.bankTransferAccount.branch ? ` · ${store.bankTransferAccount.branch}` : ""}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 px-2.5 text-[11px]"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(store.bankTransferAccount!.ifscCode);
                                toast.success("IFSC code copied");
                              } catch {
                                toast.error(`IFSC: ${store.bankTransferAccount!.ifscCode}`);
                              }
                            }}
                          >
                            <Copy className="size-3" /> Copy IFSC
                          </Button>
                        </div>
                        {store.bankTransferAccount.upiId ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-muted-foreground">
                              UPI ID: <strong className="text-foreground">{store.bankTransferAccount.upiId}</strong>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 px-2.5 text-[11px]"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(store.bankTransferAccount!.upiId);
                                  toast.success("UPI ID copied");
                                } catch {
                                  toast.error(`UPI ID: ${store.bankTransferAccount!.upiId}`);
                                }
                              }}
                            >
                              <Copy className="size-3" /> Copy UPI
                            </Button>
                          </div>
                        ) : null}
                        {(store.bankTransferAccount.instructions || commerce.bank_transfer_instructions || "").trim() ? (
                          <p className="whitespace-pre-line border-t pt-2 text-[11px] text-muted-foreground">
                            {(store.bankTransferAccount.instructions || commerce.bank_transfer_instructions || "").trim()}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="whitespace-pre-line text-muted-foreground">
                        {(commerce.bank_transfer_instructions ?? "").trim() || "Transfer the order total to the seller's bank account and enter your transaction reference below."}
                      </p>
                    )}
                    <div className="space-y-1.5">
                      <Input
                        id="co-utr"
                        className="min-h-11"
                        placeholder="Enter IMPS / NEFT / UTR reference (min 6 chars)"
                        value={utrInput}
                        onChange={(e) => {
                          setUtrInput(e.target.value);
                          if (fieldErrors.utr) setFieldErrors((p) => ({ ...p, utr: undefined }));
                        }}
                      />
                      {fieldErrors.utr ? (
                        <p role="alert" className="text-xs font-medium text-danger">
                          {fieldErrors.utr}
                        </p>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Order stays in <span className="font-medium text-foreground">Payment pending verification</span> until confirmed by the seller. Reused references are blocked.
                    </p>
                  </div>
                ) : null}

                {activeOption.key === "custom" ? (
                  <div className="space-y-2.5 rounded-xl border bg-secondary/40 p-3 text-xs">
                    <p className="font-medium text-foreground">{customMethodName} instructions</p>
                    {store.customMethodQrUrl ? (
                      <img
                        src={store.customMethodQrUrl}
                        alt={`${customMethodName} payment QR`}
                        className="mx-auto max-h-40 rounded-lg border bg-surface p-1.5 object-contain"
                      />
                    ) : null}
                    <p className="whitespace-pre-line text-muted-foreground">
                      {(commerce.custom_method_instructions ?? "").trim() || "Follow the seller's instructions and share your payment reference below."}
                    </p>
                    <Input
                      id="co-utr"
                      className="min-h-11"
                      placeholder="Optional transaction / payment reference (min 6 chars)"
                      value={utrInput}
                      onChange={(e) => {
                        setUtrInput(e.target.value);
                        if (fieldErrors.utr) setFieldErrors((p) => ({ ...p, utr: undefined }));
                      }}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Order stays in <span className="font-medium text-foreground">Payment pending verification</span> until confirmed by the seller.
                    </p>
                  </div>
                ) : null}

                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3.5 shrink-0 text-forest" />
                  <span>
                    {activeOption.key === "cod" || activeOption.id === "upi_direct" || activeOption.key === "bank_transfer" || activeOption.key === "custom"
                      ? "STORVA never sees or stores card numbers, CVV, UPI PINs or OTPs."
                      : "Redirects to official provider checkout. Card numbers, CVV and UPI PINs are never handled by STORVA."}
                  </span>
                </p>
              </div>

              {checkoutError ? (
                <div role="alert" className="space-y-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
                  <p className="font-medium">{checkoutError}</p>
                  <div className="flex flex-wrap gap-2">
                    {meta.upiId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 bg-surface text-foreground"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(meta.upiId);
                            toast.success("UPI ID copied");
                          } catch {
                            toast.error(`Copy failed. UPI ID: ${meta.upiId}`);
                          }
                        }}
                      >
                        <Copy className="size-3" /> Copy UPI ID
                      </Button>
                    ) : null}
                    {activeOption.key !== "cod" && availableMethods.some((m) => m.id === "cod") ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 bg-surface text-foreground"
                        onClick={() => {
                          setPayOptionId("cod");
                          setCheckoutError("");
                          setFieldErrors((p) => ({ ...p, utr: undefined }));
                        }}
                      >
                        Cash on Delivery
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setCheckoutError("");
                    setCheckoutStep("address");
                  }}
                  className="min-h-11 w-full sm:w-auto"
                >
                  Back to address
                </Button>
                <Button
                  type="submit"
                  disabled={busy || availableMethods.length === 0}
                  className="min-h-11 w-full bg-forest text-primary-foreground sm:flex-1"
                >
                  <Check className="size-3.5" />
                  {busy
                    ? "Processing…"
                    : activeOption.key === "cod"
                      ? `Place COD order · ${inr(grandTotal)}`
                      : activeOption.id === "upi_direct" || activeOption.key === "bank_transfer" || activeOption.key === "custom"
                        ? `Place order · ${inr(grandTotal)}`
                        : `Pay ${inr(grandTotal)}`}
                </Button>
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>

      <StorefrontCustomerPortal
        open={portalOpen}
        onOpenChange={setPortalOpen}
        slug={slug}
        storeName={meta.name}
        sellerPhone={meta.phone}
        orders={orders}
        checkoutOpen={cartOpen && checkoutStep !== "cart"}
        onCancelOrder={async (orderId, reason) => {
          try {
            await cancelOrderAsCustomer(slug, orderId, reason);
            toast.success("Order cancelled");
            await refreshOrders();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not cancel this order.");
          }
        }}
      />
    </div>
  );
}
