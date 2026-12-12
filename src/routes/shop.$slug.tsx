import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Check,
  CheckCircle2,
  Copy,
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
import { useEffect, useState } from "react";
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
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { checkoutSchema } from "@/lib/order-rules";
import { quoteOrder, type CommerceSettings } from "@/lib/pricing-rules";
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";
import {
  failStorefrontPayment,
  getStorefront,
  placeOrder,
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

const PAY_ID = {
  "Domestic UPI": "upi",
  "International Cards": "international",
  "PayPal": "paypal",
  "Cash on Delivery": "cod",
} as const;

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

type PayMethod = "Domestic UPI" | "International Cards" | "PayPal" | "Cash on Delivery";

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
  const client = useQueryClient();
  const submit = useServerFn(placeOrder);
  const verifyPayment = useServerFn(verifyStorefrontPayment);
  const failPayment = useServerFn(failStorefrontPayment);
  const products = store.products.map((p, i) => toShopProduct(p, i, store.images));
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
  const availableMethods = (
    ["Domestic UPI", "International Cards", "PayPal", "Cash on Delivery"] as const
  ).filter((m) =>
    m === "Domestic UPI"
      ? store.upiConfigured
      : m === "International Cards"
        ? store.internationalConfigured
        : m === "PayPal"
          ? store.paypalConfigured
          : commerce.cod_enabled !== false,
  );

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<"featured" | "price_asc" | "price_desc">("featured");
  const [layout, setLayout] = useState<"grid" | "list" | "carousel">("grid");

  const [selectedVariant, setSelectedVariant] = useState<Record<string, string>>({});
  const [detailProduct, setDetailProduct] = useState<ShopProduct | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<"cart" | "details">("cart");

  const [portalOpen, setPortalOpen] = useState(false);
  const { orders, refresh: refreshOrders } = useGuestOrders(slug);
  const [busy, setBusy] = useState(false);
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [placedNotice, setPlacedNotice] = useState<StorefrontOrderRecord | null>(null);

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

  const [payMethod, setPayMethod] = useState<PayMethod>(() => availableMethods[0] ?? "Cash on Delivery");
  const [utrInput, setUtrInput] = useState("");
  const [upiQr, setUpiQr] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState("");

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
    { paymentMethod: PAY_ID[payMethod] },
  );
  const shippingFee = cart.length === 0 ? 0 : quote.shipping;
  const codFee = cart.length === 0 ? 0 : quote.codFee;
  const grandTotal = cart.length === 0 ? 0 : quote.total;

  useEffect(() => {
    if (!cartOpen || checkoutStep !== "details" || payMethod !== "Domestic UPI" || grandTotal <= 0 || !meta.upiId) {
      return;
    }
    let alive = true;
    const upiUri = `upi://pay?pa=${encodeURIComponent(meta.upiId)}&pn=${encodeURIComponent(
      store.directUpi?.payeeName ?? meta.name,
    )}&am=${grandTotal}&cu=INR`;
    import("qrcode")
      .then((m) => m.toDataURL(upiUri, { width: 320, margin: 2 }))
      .then((url) => {
        if (alive) setUpiQr(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [cartOpen, checkoutStep, payMethod, grandTotal, meta.upiId, meta.name]);

  const checkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!form.name.trim() || !form.phone.trim() || !form.house.trim() || !form.city.trim() || !form.pincode.trim()) {
      setCheckoutError("Please fill all required delivery fields (Name, Mobile, House, City, PIN).");
      return;
    }
    setCheckoutError("");
    const key = checkoutKey ?? crypto.randomUUID();
    setCheckoutKey(key);
    const variantNotes = cart.filter((i) => i.variant !== "Standard").map((i) => `${i.product.name} (${i.variant})`);
    const notes = [form.instructions.trim(), variantNotes.length ? `Variants: ${variantNotes.join(", ")}` : ""]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500);
    const line1 = [form.house, form.street, form.area].map((v) => v.trim()).filter(Boolean).join(", ");
    const method = PAY_ID[payMethod];
    const parsed = checkoutSchema.safeParse({
      slug,
      checkoutKey: key,
      customer: {
        name: form.name,
        phone: form.phone,
        email: form.email,
        line1,
        line2: form.landmark.trim(),
        city: form.city,
        state: form.state,
        pincode: form.pincode,
      },
      notes,
      paymentMethod: method,
      items: cart.map((i) => ({ productId: i.product.id, quantity: i.qty })),
    });
    if (!parsed.success) {
      setCheckoutError(parsed.error.issues[0]?.message ?? "Check the delivery form.");
      return;
    }
    if (!quote.deliverable) {
      setCheckoutError(`Sorry, this shop does not deliver to ${form.state} yet.`);
      return;
    }
    if (method === "cod" && !quote.codAvailable) {
      setCheckoutError("Cash on delivery is not available for this order. Choose an online payment option instead.");
      return;
    }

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
    const finish = (r: { orderId: string; orderNumber: number; total: number }, paid: boolean) => {
      const record: StorefrontOrderRecord = {
        id: r.orderId,
        orderNumber: `#${r.orderNumber}`,
        placedAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
        customerName: parsed.data.customer.name,
        phone: parsed.data.customer.phone,
        email: parsed.data.customer.email ?? "",
        address,
        paymentMethod: payMethod,
        paymentStatus: paid ? "Paid" : method === "cod" ? "COD" : "Pending",
        stage: "placed",
        items,
        total: r.total,
      };
      saveGuestRef(slug, { orderId: r.orderId, phone: parsed.data.customer.phone });
      setPlacedNotice(record);
      setCart([]);
      setCartOpen(false);
      setCheckoutStep("cart");
      setCheckoutKey(null);
      setUtrInput("");
      void refreshOrders();
      void client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
      toast.success(`Order ${record.orderNumber} placed!`);
    };

    setBusy(true);
    try {
      const result = await submit({
        data: {
          ...parsed.data,
          source: "storefront",
          upiReference: utrInput.trim(),
          ...(method === "upi" && store.directUpi ? { upiMode: "direct" as const } : {}),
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
        finish(result, false);
        return;
      }

      const Rz = await loadRazorpayCheckout();
      let settled = false;
      const title = payMethod;
      const instance = new Rz({
        key: result.razorpayKeyId,
        amount: result.amountPaise,
        currency: "INR",
        name: store.store_name,
        description: `Order #${result.orderNumber} · ${title}`,
        order_id: result.razorpayOrderId,
        prefill: {
          name: parsed.data.customer.name,
          contact: `+91${parsed.data.customer.phone}`,
          ...(parsed.data.customer.email ? { email: parsed.data.customer.email } : {}),
        },
        config: {
          display:
            result.paymentMethod === "international"
              ? { blocks: { intl: { name: "International Cards", instruments: [{ method: "card" }] } }, sequence: ["block.intl"], preferences: { show_default_blocks: true } }
              : result.paymentMethod === "paypal"
                ? { blocks: { paypal: { name: "Pay with PayPal", instruments: [{ method: "wallet", wallets: ["paypal"] }] } }, sequence: ["block.paypal"], preferences: { show_default_blocks: false } }
                : { blocks: { upi: { name: "Pay via UPI", instruments: [{ method: "upi" }] } }, sequence: ["block.upi"], preferences: { show_default_blocks: false } },
        },
        handler: async (resp: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          settled = true;
          try {
            const verified = await verifyPayment({
              data: {
                slug,
                orderId: result.orderId,
                razorpayOrderId: resp.razorpay_order_id || result.razorpayOrderId,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
                source: "storefront",
              },
            });
            finish({ orderId: result.orderId, orderNumber: verified.orderNumber, total: verified.total }, true);
          } catch (err) {
            setCheckoutError(err instanceof Error ? err.message : "Payment verification failed. Contact the store if the amount was debited.");
            setCheckoutKey(null);
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            if (settled) return;
            try {
              const res = await failPayment({
                data: { orderId: result.orderId, razorpayOrderId: result.razorpayOrderId, reason: `${title} checkout closed before completion.` },
              });
              if (res.status === "captured" || res.status === "already_paid") {
                finish({ orderId: result.orderId, orderNumber: res.orderNumber, total: res.total }, true);
              } else {
                setCheckoutError(`${title} payment was cancelled. No payment was captured — you can retry or choose another method.`);
                setCheckoutKey(null);
              }
            } catch {
              setCheckoutError(`${title} payment was not completed. Please try again.`);
              setCheckoutKey(null);
            } finally {
              setBusy(false);
            }
          },
        },
      });
      instance.on("payment.failed", async (resp) => {
        if (settled) return;
        settled = true;
        const msg = resp.error?.description ?? `${title} payment failed. Please try again.`;
        try {
          await failPayment({ data: { orderId: result.orderId, razorpayOrderId: result.razorpayOrderId, reason: msg } });
        } catch {
          /* ignore */
        }
        setCheckoutError(msg);
        setCheckoutKey(null);
        setBusy(false);
      });
      instance.open();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Could not place your order. Please try again.");
      void client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="bg-forest px-4 py-1.5 text-center text-xs text-primary-foreground">
        UPI &amp; Cash on Delivery available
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
        {placedNotice ? (
          <section className="space-y-4 rounded-2xl border border-forest/25 bg-forest-soft p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-5 text-forest" />
                  <h2 className="text-lg font-semibold text-forest">
                    Order {placedNotice.orderNumber} placed!
                  </h2>
                  <StatusBadge tone="good">Confirmed · Processing</StatusBadge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Order ID: {placedNotice.id} · {placedNotice.paymentMethod} ({placedNotice.paymentStatus})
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
                  <Link to="/shop/$slug/orders" params={{ slug }}>
                    Track Order Status
                  </Link>
                </Button>
              </div>
            </div>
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
              <div>
                <p className="font-medium uppercase tracking-wider text-muted-foreground">
                  Delivery details
                </p>
                <p className="mt-2 font-medium">{placedNotice.customerName}</p>
                <p className="text-muted-foreground">{placedNotice.phone}</p>
                <p className="text-muted-foreground">{placedNotice.address}</p>
              </div>
            </div>
          </section>
        ) : null}

        <section className="grid gap-6 rounded-2xl bg-forest p-6 text-primary-foreground sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="text-xs uppercase tracking-widest opacity-80">Festive Collection</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Slow goods for quiet homes.
            </h1>
            <p className="mt-3 max-w-md text-sm opacity-90">{meta.tagline}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 rounded-lg bg-surface px-4 py-2.5 text-xs font-semibold text-foreground"
              >
                <ShoppingBag className="size-4 text-forest" /> Shop collection
              </a>
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-4 py-2.5 text-xs font-medium text-white hover:bg-white/10"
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
                            setCheckoutStep("details");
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
                setCheckoutStep("details");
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
                      setCheckoutStep("details");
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
              {checkoutStep === "cart" ? `Your cart (${cartCount})` : "Delivery & payment"}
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
                className="w-full bg-forest text-primary-foreground"
                onClick={() => setCheckoutStep("details")}
              >
                Checkout
              </Button>
            </div>
          ) : (
            <form className="mt-4 space-y-5 text-xs" onSubmit={checkout}>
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
                <Field id="co-name" label="Full name *">
                  <Input
                    id="co-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </Field>
                <Field id="co-phone" label="Mobile number *">
                  <Input
                    id="co-phone"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                  />
                </Field>
                <Field id="co-email" label="Email (optional)">
                  <Input
                    id="co-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Field>
                <Field id="co-house" label="House / building no. *">
                  <Input
                    id="co-house"
                    value={form.house}
                    onChange={(e) => setForm({ ...form, house: e.target.value })}
                    required
                  />
                </Field>
                <Field id="co-street" label="Street name">
                  <Input
                    id="co-street"
                    value={form.street}
                    onChange={(e) => setForm({ ...form, street: e.target.value })}
                  />
                </Field>
                <Field id="co-area" label="Area / locality">
                  <Input
                    id="co-area"
                    value={form.area}
                    onChange={(e) => setForm({ ...form, area: e.target.value })}
                  />
                </Field>
                <Field id="co-city" label="City *">
                  <Input
                    id="co-city"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    required
                  />
                </Field>
                <Field id="co-state" label="State *">
                  <Select
                    value={form.state}
                    onValueChange={(v) => setForm({ ...form, state: v })}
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
                <Field id="co-pin" label="PIN code *">
                  <Input
                    id="co-pin"
                    value={form.pincode}
                    onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                    required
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

              <div className="space-y-2 border-t pt-3">
                <p className="font-medium">Payment method</p>
                {availableMethods.map((m) => (
                  <label
                    key={m}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-lg border p-3",
                      payMethod === m && "border-forest bg-forest-soft/50",
                    )}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <input
                        type="radio"
                        name="payMethod"
                        checked={payMethod === m}
                        onChange={() => setPayMethod(m)}
                      />
                      {m}
                    </span>
                    {m === "Cash on Delivery" ? (
                      <span className="text-muted-foreground">
                        {quote.codFee > 0 ? `+${inr(quote.codFee)} fee` : "No fee"}
                      </span>
                    ) : null}
                  </label>
                ))}

                {payMethod === "Domestic UPI" && meta.upiId ? (
                  <div className="space-y-3 rounded-xl border bg-secondary/40 p-3 text-center">
                    <p className="font-medium">
                      Scan &amp; pay {inr(grandTotal)} to {meta.upiId}
                    </p>
                    {upiQr ? (
                      <img
                        src={upiQr}
                        alt="UPI QR code"
                        className="mx-auto size-36 rounded-lg border bg-surface p-1.5"
                      />
                    ) : null}
                    <div className="flex justify-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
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
                    </div>
                    <Input
                      placeholder="Optional: Enter 12-digit UPI UTR ID"
                      value={utrInput}
                      onChange={(e) => setUtrInput(e.target.value)}
                    />
                  </div>
                ) : null}
              </div>

              {checkoutError ? (
                <p role="alert" className="text-danger">
                  {checkoutError}
                </p>
              ) : null}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCheckoutStep("cart")}
                >
                  Back to cart
                </Button>
                <Button type="submit" disabled={busy || availableMethods.length === 0} className="flex-1 bg-forest text-primary-foreground">
                  <Check className="size-3.5" />
                  {payMethod === "Cash on Delivery"
                    ? `Place COD order · ${inr(grandTotal)}`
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
        checkoutOpen={cartOpen && checkoutStep === "details"}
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
