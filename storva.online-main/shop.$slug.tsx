import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Loader2, CheckCircle2, Store, Trash2, Smartphone, Banknote, ShieldCheck, Globe2, Wallet, User, MapPin, Pencil, Phone, MessageCircle, Mail, Copy, QrCode, ExternalLink, Package } from "lucide-react";
import { toast } from "sonner";
import { storefrontHost } from "@/lib/domain-rules";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { buildUpiPaymentUri } from "@/lib/bank-account-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { StorefrontView, type SFProduct } from "@/components/storefront-view";
import { buildWhatsappSellerHref } from "@/components/customer-order-tracking";
import {
  StorefrontCustomerPortal,
  type CustomerUserSummary,
  type GuestOrderSnapshot,
} from "@/components/storefront-customer-portal";
import { failStorefrontPayment, getStorefront, placeOrder, trackStoreEvent, verifyStorefrontPayment, type StorefrontProduct } from "@/lib/store.functions";
import { checkoutSchema, formatMoney, formatPaymentMethod, formatPaymentStatus, type PaymentMethod } from "@/lib/order-rules";
import { INDIAN_STATES, quoteOrder } from "@/lib/pricing-rules";
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";

const storeQuery = (slug: string) => queryOptions({ queryKey: ["storefront", slug.toLowerCase()], queryFn: () => getStorefront({ data: { slug } }) });

export const Route = createFileRoute("/shop/$slug")({
  validateSearch: (search: Record<string, unknown>) => {
    const r = z.object({
      page: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
      preview: z.union([z.literal("1"), z.literal("true"), z.boolean()]).optional(),
    }).safeParse(search);
    return r.success ? r.data : {};
  },
  loader: ({ context, params }) => context.queryClient.ensureQueryData(storeQuery(params.slug)),
  head: ({ loaderData, match }) => {
    const name = loaderData?.store_name ?? "Store";
    const shopPage = match.search.page ? loaderData?.theme.pages.find(p => p.slug === match.search.page) : undefined;
    const title = shopPage ? `${shopPage.title} · ${name} | STORVA` : `${name} | STORVA`;
    const about = loaderData?.theme.footer.about;
    const description = shopPage ? (shopPage.body.replace(/\s+/g, " ").trim().slice(0, 160) || title) : loaderData ? (about || `Order from ${name}. Cash on delivery & UPI across India.`).slice(0, 160) : "This shop could not be found.";
    return { meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }], links: loaderData ? [{ rel: "canonical", href: `https://${storefrontHost(match.params.slug.toLowerCase())}/shop/${match.params.slug.toLowerCase()}${shopPage ? `?page=${shopPage.slug}` : ""}` }] : [] };
  },
  component: Shop,
});

type Cart = Record<string, number>;
const emptyForm = {
  name: "",
  phone: "",
  email: "",
  houseNo: "",
  street: "",
  area: "",
  city: "",
  state: "",
  pincode: "",
  landmark: "",
  notes: "",
};

type SavedAddress = {
  id: string;
  label: string;
  name: string;
  phone: string;
  email: string;
  houseNo: string;
  street: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  landmark: string;
  notes: string;
};

type PlacedOrder = {
  orderId: string;
  orderNumber: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: "pending" | "paid";
  paymentId?: string;
  directUpi?: { upiId: string; payeeName: string; upiReference: string };
  items: { title: string; quantity: number; price: number }[];
  delivery: {
    name: string;
    phone: string;
    line1: string;
    line2: string;
    city: string;
    state: string;
    pincode: string;
  };
};

/** Where the visitor came from: utm_source, else the referring site, else "direct". */
function trafficSource() {
  try {
    const utm = new URLSearchParams(window.location.search).get("utm_source");
    if (utm) return utm.toLowerCase().replace(/[^\w.-]/g, "").slice(0, 60) || "direct";
    if (document.referrer) { const host = new URL(document.referrer).hostname.replace(/^www\./, ""); if (host && host !== window.location.hostname) return host.slice(0, 60); }
  } catch { /* ignore */ }
  return "direct";
}

function Shop() {
  const { slug } = Route.useParams();
  const { page, preview } = Route.useSearch();
  const [isEmbeddedOrDashboardPreview] = useState(() => {
    if (typeof window === "undefined") return false;
    if (window.self !== window.top) return true;
    return /\/(dashboard|design|orders|settings|analytics|products)(\/|$|\?)/.test(document.referrer || "");
  });
  const isOwnerPreview = preview === "1" || preview === "true" || preview === true || isEmbeddedOrDashboardPreview;
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: store } = useSuspenseQuery(storeQuery(slug));
  const submit = useServerFn(placeOrder);
  const verifyPayment = useServerFn(verifyStorefrontPayment);
  const failPayment = useServerFn(failStorefrontPayment);
  const track = useServerFn(trackStoreEvent);
  const client = useQueryClient();
  const cartKey = `storva-cart-${slug.toLowerCase()}`;
  const guestOrdersKey = `storva-guest-orders-${slug.toLowerCase()}`;

  const [cart, setCart] = useState<Cart>({});
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const [step, setStep] = useState<"cart" | "details">("cart");
  const [form, setForm] = useState(emptyForm);
  const [customer, setCustomer] = useState<CustomerUserSummary | null>(null);
  const [guestOrders, setGuestOrders] = useState<GuestOrderSnapshot[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [saveAddressChecked, setSaveAddressChecked] = useState(true);
  const [addressLabel, setAddressLabel] = useState("Home");

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => (
    store?.upiConfigured ? "upi" : store?.internationalConfigured ? "international" : store?.paypalConfigured ? "paypal" : "cod"
  ));
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [upiReference, setUpiReference] = useState("");
  const [upiQrDataUrl, setUpiQrDataUrl] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const source = useRef("direct");

  const addressesKey = `storva-addresses-${slug.toLowerCase()}-${customer?.id ?? "guest"}`;

  const send = (event: "view" | "product_view" | "add_to_cart" | "checkout_start", extra: { path?: string; productId?: string } = {}) => {
    if (isOwnerPreview) return;
    void supabase.auth.getSession().then(({ data }) => {
      const accessToken = data.session?.access_token;
      track({ data: { slug, event, source: source.current, isOwnerPreview, ...(accessToken ? { accessToken } : {}), ...extra } }).catch(() => {});
    }).catch(() => {
      track({ data: { slug, event, source: source.current, isOwnerPreview, ...extra } }).catch(() => {});
    });
  };
  useEffect(() => {
    source.current = trafficSource();
    if (store && !isOwnerPreview) send("view");
  }, [slug, isOwnerPreview]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem(cartKey) ?? "{}"); if (saved && typeof saved === "object") setCart(saved as Cart); } catch { /* ignore corrupt cart */ } setLoaded(true); }, [cartKey]);
  useEffect(() => { if (loaded) localStorage.setItem(cartKey, JSON.stringify(cart)); }, [cart, cartKey, loaded]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(guestOrdersKey) ?? "[]");
      if (Array.isArray(saved)) setGuestOrders(saved as GuestOrderSnapshot[]);
    } catch { /* ignore */ }
  }, [guestOrdersKey]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(addressesKey) ?? "[]");
      if (Array.isArray(saved)) setSavedAddresses(saved as SavedAddress[]);
    } catch {
      setSavedAddresses([]);
    }
  }, [addressesKey]);

  useEffect(() => {
    let active = true;
    const applyUser = (u: { id: string; email?: string; phone?: string; user_metadata?: Record<string, unknown> } | null) => {
      if (!active) return;
      if (!u) {
        setCustomer(null);
        return;
      }
      const metaName = typeof u.user_metadata?.["full_name"] === "string" ? u.user_metadata["full_name"] : "";
      const summary: CustomerUserSummary = {
        id: u.id,
        email: u.email ?? "",
        phone: u.phone ?? "",
        fullName: metaName,
      };
      setCustomer(summary);
      setForm((prev) => ({
        ...prev,
        name: prev.name || summary.fullName,
        email: prev.email || summary.email,
        phone: prev.phone || summary.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").slice(-10),
      }));
      const metaAddresses = u.user_metadata?.["storva_addresses"];
      if (Array.isArray(metaAddresses) && metaAddresses.length > 0) {
        setSavedAddresses(metaAddresses as SavedAddress[]);
      }
    };

    void supabase.auth.getUser().then(({ data }) => applyUser(data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  function persistAddresses(next: SavedAddress[]) {
    setSavedAddresses(next);
    try {
      localStorage.setItem(addressesKey, JSON.stringify(next));
    } catch { /* ignore */ }
    if (customer) {
      void supabase.auth.updateUser({ data: { storva_addresses: next } }).catch(() => {});
    }
  }

  function saveCurrentAddress(entry?: typeof form) {
    const src = entry ?? form;
    if (!src.name.trim() || !src.phone.trim() || !src.houseNo.trim() || !src.street.trim() || !src.area.trim() || !src.city.trim() || !src.state || !src.pincode.trim()) {
      return;
    }
    const id = editingAddressId ?? crypto.randomUUID();
    const record: SavedAddress = {
      id,
      label: addressLabel.trim() || "Home",
      name: src.name.trim(),
      phone: src.phone.trim(),
      email: src.email.trim(),
      houseNo: src.houseNo.trim(),
      street: src.street.trim(),
      area: src.area.trim(),
      city: src.city.trim(),
      state: src.state,
      pincode: src.pincode.trim(),
      landmark: src.landmark.trim(),
      notes: src.notes.trim(),
    };
    const exists = savedAddresses.some((a) => a.id === id);
    const next = exists
      ? savedAddresses.map((a) => (a.id === id ? record : a))
      : [record, ...savedAddresses.slice(0, 4)];
    persistAddresses(next);
    setEditingAddressId(null);
  }

  function applySavedAddress(addr: SavedAddress, asEdit = false) {
    setForm({
      name: addr.name,
      phone: addr.phone,
      email: addr.email,
      houseNo: addr.houseNo,
      street: addr.street,
      area: addr.area,
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      landmark: addr.landmark,
      notes: addr.notes,
    });
    setAddressLabel(addr.label);
    setEditingAddressId(asEdit ? addr.id : null);
    setProblem("");
  }

  function recordGuestOrder(snapshot: GuestOrderSnapshot) {
    const next = [snapshot, ...guestOrders.filter((o) => o.orderId !== snapshot.orderId)].slice(0, 20);
    setGuestOrders(next);
    try {
      localStorage.setItem(guestOrdersKey, JSON.stringify(next));
    } catch { /* ignore */ }
  }

  const products = store?.products ?? [];
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const lines = Object.entries(cart).map(([id, qty]) => ({ product: byId.get(id), qty })).filter((l): l is { product: NonNullable<typeof l.product>; qty: number } => !!l.product && l.qty > 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const upiAllowed = !!store?.upiConfigured && store.commerce.online_upi_enabled !== false;
  const intlAllowed = !!store?.internationalConfigured && store.commerce.international_payments_enabled === true;
  const paypalAllowed = !!store?.paypalConfigured && store.commerce.paypal_enabled === true;
  const activeMethod: PaymentMethod = (
    (paymentMethod === "upi" && upiAllowed) ? "upi" :
    (paymentMethod === "international" && intlAllowed) ? "international" :
    (paymentMethod === "paypal" && paypalAllowed) ? "paypal" :
    (paymentMethod === "cod") ? "cod" :
    upiAllowed ? "upi" : intlAllowed ? "international" : paypalAllowed ? "paypal" : "cod"
  );
  const quote = useMemo(() => quoteOrder(lines.map(l => ({ price: l.product.price, quantity: Math.min(l.qty, l.product.available), gstRate: l.product.gst_rate })), store?.commerce ?? {}, form.state, { paymentMethod: activeMethod }), [lines, store?.commerce, form.state, activeMethod]);
  const directUpiInfo = store?.directUpi ?? null;
  const useDirectUpi = activeMethod === "upi" && Boolean(directUpiInfo?.upiId) && !store?.gatewayConfigured;
  const directUpiUri = useMemo(() => {
    if (!directUpiInfo?.upiId) return "";
    return buildUpiPaymentUri({
      upiId: directUpiInfo.upiId,
      payeeName: directUpiInfo.payeeName || store?.store_name || "Store",
      amountInr: quote.total,
      note: `Order at ${store?.store_name ?? "Store"}`,
    });
  }, [directUpiInfo, quote.total, store?.store_name]);

  useEffect(() => {
    if (!useDirectUpi || !directUpiUri || quote.total <= 0) {
      setUpiQrDataUrl("");
      return;
    }
    let active = true;
    void QRCode.toDataURL(directUpiUri, { width: 192, margin: 1 })
      .then((url) => { if (active) setUpiQrDataUrl(url); })
      .catch(() => { if (active) setUpiQrDataUrl(""); });
    return () => { active = false; };
  }, [useDirectUpi, directUpiUri, quote.total]);

  function setQty(p: SFProduct, qty: number) {
    const next = Math.max(0, Math.min(qty, p.available));
    if (qty > p.available) toast.error(`Only ${p.available} available.`);
    if (next > (cart[p.id] ?? 0)) send("add_to_cart", { path: `/p/${p.id}`, productId: p.id });
    setCart(c => { const n = { ...c }; if (next) n[p.id] = next; else delete n[p.id]; return n; });
    setCheckoutKey(null);
  }
  function handleBuyNow(p: SFProduct, variant?: string) {
    if (p.available <= 0) { toast.error("This product is currently out of stock."); return; }
    if (variant) {
      setSelectedVariants(prev => ({ ...prev, [p.id]: variant }));
    }
    const existingQty = cart[p.id] ?? 0;
    if (existingQty <= 0) {
      setCart(c => ({ ...c, [p.id]: 1 }));
      send("add_to_cart", { path: `/p/${p.id}`, productId: p.id });
    }
    setProblem("");
    setCheckoutKey(null);
    setStep("details");
    setOpen(true);
    send("checkout_start", { path: "/checkout" });
  }
  function selectPaymentMethod(next: PaymentMethod) {
    setPaymentMethod(next);
    setCheckoutKey(null);
    setProblem("");
  }

  async function checkout(e: React.FormEvent) {
    e.preventDefault(); setProblem("");
    if (form.houseNo.trim().length < 1) { setProblem("Enter your house or building number."); return; }
    if (form.street.trim().length < 2) { setProblem("Enter your street name."); return; }
    if (form.area.trim().length < 2) { setProblem("Enter your area or locality."); return; }

    const composedLine1 = [form.houseNo.trim(), form.street.trim(), form.area.trim()].filter(Boolean).join(", ");
    const composedLine2 = form.landmark.trim();

    const key = checkoutKey ?? crypto.randomUUID();
    setCheckoutKey(key);
    const variantNotes = lines
      .map((l) => {
        const chosen = selectedVariants[l.product.id] ?? l.product.variants?.[0];
        return chosen ? `${l.product.title} (${chosen})` : "";
      })
      .filter(Boolean);
    const mergedNotes = [
      form.notes.trim(),
      variantNotes.length > 0 ? `Variants: ${variantNotes.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500);

    const parsed = checkoutSchema.safeParse({
      slug,
      checkoutKey: key,
      customer: {
        name: form.name,
        phone: form.phone,
        email: form.email,
        line1: composedLine1,
        line2: composedLine2,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
      },
      notes: mergedNotes,
      paymentMethod: activeMethod,
      items: lines.map(l => ({ productId: l.product.id, quantity: l.qty })),
    });
    if (!parsed.success) { setProblem(parsed.error.issues[0]?.message ?? "Check the delivery form."); return; }
    if (!quote.deliverable) { setProblem(`Sorry, this shop does not deliver to ${form.state} yet.`); return; }
    if (activeMethod === "cod" && !quote.codAvailable) { setProblem("Cash on delivery is not available for this order. Choose an online payment option instead."); return; }
    if (activeMethod === "upi" && !upiAllowed) { setProblem("Online UPI payment is currently unavailable."); return; }
    if (activeMethod === "international" && !intlAllowed) { setProblem("International card payments are not enabled for this store."); return; }
    if (activeMethod === "paypal" && !paypalAllowed) { setProblem("PayPal checkout is not enabled for this store."); return; }

    if (saveAddressChecked) {
      saveCurrentAddress(form);
    }

    const orderItemsSnapshot = lines.map(l => ({ title: l.product.title, quantity: l.qty, price: l.product.price }));
    const deliverySnapshot = {
      name: parsed.data.customer.name,
      phone: parsed.data.customer.phone,
      line1: parsed.data.customer.line1,
      line2: parsed.data.customer.line2 ?? "",
      city: parsed.data.customer.city,
      state: parsed.data.customer.state,
      pincode: parsed.data.customer.pincode,
    };
    setBusy(true);
    try {
      const result = await submit({
        data: {
          ...parsed.data,
          source: source.current,
          ...(useDirectUpi ? { upiMode: "direct" as const, upiReference: upiReference.trim() } : {}),
        },
      });
      if ("directUpi" in result) {
        const confirmed: PlacedOrder = {
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          total: result.total,
          paymentMethod: "upi",
          paymentStatus: "pending",
          directUpi: {
            upiId: result.directUpi.upiId,
            payeeName: result.directUpi.payeeName,
            upiReference: result.directUpi.upiReference,
          },
          items: orderItemsSnapshot,
          delivery: deliverySnapshot,
        };
        setPlaced(confirmed);
        recordGuestOrder({
          orderId: confirmed.orderId,
          orderNumber: confirmed.orderNumber,
          total: confirmed.total,
          paymentMethod: confirmed.paymentMethod,
          paymentStatus: confirmed.paymentStatus,
          createdAt: new Date().toISOString(),
          items: orderItemsSnapshot,
          delivery: deliverySnapshot,
        });
        setCart({}); setForm(emptyForm); setUpiReference(""); setCheckoutKey(null); setStep("cart"); setOpen(false);
        client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
        toast.success(`Order #${result.orderNumber} placed! The seller will verify your UPI payment shortly.`);
        setBusy(false);
        return;
      }
      if (result.paymentMethod === "cod" || "alreadyPaid" in result) {
        const confirmed: PlacedOrder = {
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          total: result.total,
          paymentMethod: result.paymentMethod,
          paymentStatus: result.paymentStatus,
          items: orderItemsSnapshot,
          delivery: deliverySnapshot,
        };
        setPlaced(confirmed);
        recordGuestOrder({
          orderId: confirmed.orderId,
          orderNumber: confirmed.orderNumber,
          total: confirmed.total,
          paymentMethod: confirmed.paymentMethod,
          paymentStatus: confirmed.paymentStatus,
          createdAt: new Date().toISOString(),
          items: orderItemsSnapshot,
          delivery: deliverySnapshot,
        });
        setCart({}); setForm(emptyForm); setCheckoutKey(null); setStep("cart"); setOpen(false);
        client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
        setBusy(false);
        return;
      }

      const Rz = await loadRazorpayCheckout();
      const checkoutDisplay = result.paymentMethod === "international"
        ? {
            blocks: { intl: { name: "International Cards & Global Payments", instruments: [{ method: "card" }] } },
            sequence: ["block.intl"],
            preferences: { show_default_blocks: true },
          }
        : result.paymentMethod === "paypal"
        ? {
            blocks: { paypal: { name: "Pay with PayPal", instruments: [{ method: "wallet", wallets: ["paypal"] }] } },
            sequence: ["block.paypal"],
            preferences: { show_default_blocks: false },
          }
        : {
            blocks: { upi: { name: "Pay via UPI (Google Pay, PhonePe, Paytm & UPI Apps)", instruments: [{ method: "upi" }] } },
            sequence: ["block.upi"],
            preferences: { show_default_blocks: false },
          };
      const methodTitle = formatPaymentMethod(result.paymentMethod);
      let settled = false;
      const instance = new Rz({
        key: result.razorpayKeyId,
        amount: result.amountPaise,
        currency: "INR",
        name: store?.store_name ?? "Online Store",
        description: `Order #${result.orderNumber} · ${methodTitle}`,
        order_id: result.razorpayOrderId,
        prefill: {
          name: parsed.data.customer.name,
          contact: `+91${parsed.data.customer.phone}`,
          ...(parsed.data.customer.email ? { email: parsed.data.customer.email } : {}),
        },
        config: {
          display: checkoutDisplay,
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
                source: source.current,
              },
            });
            const confirmed: PlacedOrder = {
              orderId: result.orderId,
              orderNumber: verified.orderNumber,
              total: verified.total,
              paymentMethod: verified.paymentMethod,
              paymentStatus: "paid",
              items: orderItemsSnapshot,
              delivery: deliverySnapshot,
              ...(verified.razorpayPaymentId ? { paymentId: verified.razorpayPaymentId } : {}),
            };
            setPlaced(confirmed);
            recordGuestOrder({
              orderId: confirmed.orderId,
              orderNumber: confirmed.orderNumber,
              total: confirmed.total,
              paymentMethod: confirmed.paymentMethod,
              paymentStatus: confirmed.paymentStatus,
              createdAt: new Date().toISOString(),
              items: orderItemsSnapshot,
              delivery: deliverySnapshot,
            });
            setCart({}); setForm(emptyForm); setCheckoutKey(null); setStep("cart"); setOpen(false);
            client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
            toast.success(`${formatPaymentMethod(verified.paymentMethod)} payment verified and order confirmed.`);
          } catch (err) {
            setProblem(err instanceof Error ? err.message : "Payment verification failed. Contact the store if amount was debited.");
            setCheckoutKey(null);
            client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            if (settled) return;
            try {
              const res = await failPayment({ data: { orderId: result.orderId, razorpayOrderId: result.razorpayOrderId, reason: `${methodTitle} checkout closed before completion.` } });
              if (res.status === "captured" || res.status === "already_paid") {
                const confirmed: PlacedOrder = {
                  orderId: result.orderId,
                  orderNumber: res.orderNumber,
                  total: res.total,
                  paymentMethod: result.paymentMethod,
                  paymentStatus: "paid",
                  items: orderItemsSnapshot,
                  delivery: deliverySnapshot,
                };
                setPlaced(confirmed);
                recordGuestOrder({
                  orderId: confirmed.orderId,
                  orderNumber: confirmed.orderNumber,
                  total: confirmed.total,
                  paymentMethod: confirmed.paymentMethod,
                  paymentStatus: confirmed.paymentStatus,
                  createdAt: new Date().toISOString(),
                  items: orderItemsSnapshot,
                  delivery: deliverySnapshot,
                });
                setCart({}); setForm(emptyForm); setStep("cart"); setOpen(false);
              } else {
                setProblem(`${methodTitle} payment was cancelled. No payment was captured — you can retry or choose another payment method.`);
                setCheckoutKey(null);
              }
            } catch {
              setProblem(`${methodTitle} payment was not completed. Please try again.`);
              setCheckoutKey(null);
            } finally {
              client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
              setBusy(false);
            }
          },
        },
      });
      instance.on("payment.failed", async (resp) => {
        if (settled) return;
        settled = true;
        const msg = resp.error?.description ?? `${methodTitle} payment failed. Please try again.`;
        try {
          await failPayment({ data: { orderId: result.orderId, razorpayOrderId: result.razorpayOrderId, reason: msg } });
        } catch { /* ignore */ }
        setProblem(msg);
        setCheckoutKey(null);
        client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
        setBusy(false);
      });
      instance.open();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not place your order. Please try again.");
      client.invalidateQueries({ queryKey: ["storefront", slug.toLowerCase()] });
      setBusy(false);
    }
  }

  if (!store) return <main className="mx-auto max-w-md px-6 py-24 text-center"><Store className="mx-auto size-10 text-muted-foreground" /><h1 className="mt-4 font-display text-2xl font-semibold">Shop not found</h1><p className="mt-2 text-muted-foreground">Check the link you were given.</p></main>;

  const field = (key: keyof typeof emptyForm, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <Input value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} />
    </label>
  );
  const c = store.commerce;
  const row = (label: string, value: string, strong = false) => <p className={`flex justify-between ${strong ? "border-t border-border pt-2 font-semibold" : "text-sm"}`}><span>{label}</span><span>{value}</span></p>;
  const summary = <div className="grid gap-1.5">
    {row("Items", formatMoney(quote.goods))}
    {c.gst_enabled && quote.tax > 0 && row(c.prices_include_gst === false ? "GST" : "Includes GST", formatMoney(quote.tax))}
    {row("Delivery", quote.shipping > 0 ? formatMoney(quote.shipping) : "Free")}
    {activeMethod === "cod" && quote.codFee > 0 && row("Cash on delivery fee", formatMoney(quote.codFee))}
    {row(`Total · ${formatPaymentMethod(activeMethod)}`, formatMoney(quote.total), true)}
    {c.free_shipping_above && quote.shipping > 0 && <p className="text-xs text-muted-foreground">Free delivery on orders above {formatMoney(Number(c.free_shipping_above))}.</p>}
  </div>;

  const trackOrderAction = (
    <Link
      to="/shop/$slug/orders"
      params={{ slug }}
      className="inline-flex h-10 items-center gap-1.5 rounded-sf border border-sf-border bg-sf-bg/80 px-3 text-xs font-medium text-sf-text transition hover:border-sf-primary hover:text-sf-primary sm:text-sm"
    >
      <Package className="size-4" />
      <span className="hidden sm:inline">Track Order</span>
    </Link>
  );

  const accountAction = (
    <button
      type="button"
      onClick={() => setPortalOpen(true)}
      className="inline-flex h-10 items-center gap-1.5 rounded-sf border border-sf-border bg-sf-bg/80 px-3 text-xs font-medium text-sf-text transition hover:border-sf-primary hover:text-sf-primary sm:text-sm"
    >
      <User className="size-4" />
      <span className="hidden sm:inline">{customer ? "My Orders" : "Account / Orders"}</span>
    </button>
  );

  return <>
    <StorefrontView
      storeName={store.store_name}
      theme={store.theme}
      products={products}
      images={store.images}
      mode="live"
      cart={cart}
      cartCount={count}
      cartTotal={quote.total}
      trackOrderAction={trackOrderAction}
      accountAction={accountAction}
      onOpenCart={() => { setStep("cart"); setOpen(true); }}
      onSetQty={setQty}
      onBuyNow={handleBuyNow}
      selectedVariants={selectedVariants}
      onSelectVariant={(productId, variant) => setSelectedVariants(prev => ({ ...prev, [productId]: variant }))}
      onProductView={p => send("product_view", { path: `/p/${p.id}`, productId: p.id })}
      page={page ?? null}
      onPage={next => { void navigate({ search: next ? { page: next } : {} }); }}
      afterSections={
        <section aria-label="Contact seller" className="mx-auto max-w-6xl px-5 pb-12">
          <div className="rounded-sf border border-sf-border bg-sf-surface p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sf-primary">Contact seller</p>
                <h2 className="sf-heading text-xl font-bold text-sf-text">Need help with products or your order?</h2>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-sf-muted">
                  {store.sellerContact.phoneDisplay && <span>Phone: <strong className="text-sf-text">{store.sellerContact.phoneDisplay}</strong></span>}
                  {store.sellerContact.email && <span>Email: <a href={`mailto:${store.sellerContact.email}`} className="underline-offset-4 hover:underline text-sf-text">{store.sellerContact.email}</a></span>}
                  {store.sellerContact.address && <span>Address: {store.sellerContact.address}</span>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {store.sellerContact.phoneE164 && (
                  <a
                    href={`tel:${store.sellerContact.phoneE164}`}
                    className="inline-flex h-10 items-center gap-2 rounded-sf border border-sf-border bg-sf-bg px-4 text-sm font-semibold text-sf-text transition hover:border-sf-primary hover:text-sf-primary"
                  >
                    <Phone className="size-4" />
                    Call seller
                  </a>
                )}
                {store.sellerContact.whatsappDigits && (
                  <a
                    href={buildWhatsappSellerHref(store.sellerContact.whatsappDigits, store.store_name)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center gap-2 rounded-sf bg-[#163832] px-4 text-sm font-semibold text-white transition hover:bg-[#0B2B26]"
                  >
                    <MessageCircle className="size-4" />
                    WhatsApp seller
                  </a>
                )}
                {!store.sellerContact.phoneE164 && store.sellerContact.email && (
                  <a
                    href={`mailto:${store.sellerContact.email}`}
                    className="inline-flex h-10 items-center gap-2 rounded-sf border border-sf-border bg-sf-bg px-4 text-sm font-semibold text-sf-text transition hover:border-sf-primary"
                  >
                    <Mail className="size-4" />
                    Email seller
                  </a>
                )}
                <Link
                  to="/shop/$slug/orders"
                  params={{ slug }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-sf border border-sf-border px-4 text-sm font-semibold text-sf-primary transition hover:bg-sf-bg"
                >
                  Track my orders
                </Link>
              </div>
            </div>
          </div>
        </section>
      }
      notice={placed && <section role="status" className="mb-2 rounded-sf border border-sf-primary bg-sf-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-sf-text">
              <CheckCircle2 className="text-sf-primary" />
              Order #{placed.orderNumber} placed
              <span className="rounded-full border border-sf-primary/30 bg-sf-primary/10 px-2.5 py-0.5 text-xs font-semibold text-sf-primary">
                {placed.paymentStatus === "paid" ? "Confirmed · Processing" : "Processing"}
              </span>
            </p>
            <p className="mt-0.5 font-mono text-xs text-sf-muted">Order ID: {placed.orderId}</p>
            <p className="mt-1 text-sm text-sf-muted">
              {placed.paymentMethod !== "cod"
                ? placed.directUpi
                  ? `Order received! Your UPI payment to ${placed.directUpi.upiId}${placed.directUpi.upiReference ? ` (UTR: ${placed.directUpi.upiReference})` : ""} is awaiting seller confirmation.`
                  : `Thank you! Your ${formatPaymentMethod(placed.paymentMethod)} payment has been verified.`
                : `${store.store_name} has received your order and will collect payment on delivery.`}
            </p>
          </div>
          <span className="rounded-full border border-sf-border bg-sf-bg px-3 py-1 text-xs font-semibold text-sf-primary">
            {formatPaymentMethod(placed.paymentMethod)} · {formatPaymentStatus(placed.paymentMethod, placed.paymentStatus)}
          </span>
        </div>

        <div className="mt-4 grid gap-4 border-t border-sf-border pt-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-sf-muted">Items ordered</p>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {placed.items.map((item, idx) => (
                <li key={idx} className="flex justify-between gap-2">
                  <span className="truncate">{item.title} × {item.quantity}</span>
                  <span className="font-medium">{formatMoney(item.price * item.quantity)}</span>
                </li>
              ))}
              <li className="mt-1 flex justify-between border-t border-sf-border pt-1.5 font-semibold">
                <span>Order total</span>
                <span>{formatMoney(placed.total)}</span>
              </li>
            </ul>
          </div>

          <div className="text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-sf-muted">Delivery details</p>
            <p className="mt-2 font-medium">{placed.delivery.name} · {placed.delivery.phone}</p>
            <p className="text-sf-muted">
              {placed.delivery.line1}
              {placed.delivery.line2 ? `, Landmark: ${placed.delivery.line2}` : ""}
            </p>
            <p className="text-sf-muted">
              {placed.delivery.city}, {placed.delivery.state} - {placed.delivery.pincode}
            </p>
            {placed.paymentId && (
              <p className="mt-2 font-mono text-xs text-sf-muted">Payment ID: {placed.paymentId}</p>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="inline-flex items-center rounded-sf border border-sf-border px-4 py-2 text-sm font-medium text-sf-primary transition-colors hover:bg-sf-bg" onClick={() => setPlaced(null)}>
            Continue shopping
          </button>
          <Link
            to="/shop/$slug/orders"
            params={{ slug }}
            search={{ order: String(placed.orderNumber), phone: placed.delivery.phone }}
            className="inline-flex items-center rounded-sf bg-sf-primary px-4 py-2 text-sm font-medium text-sf-on-primary transition-opacity hover:opacity-90"
          >
            Track Order Status
          </Link>
        </div>
      </section>}
    />

    <StorefrontCustomerPortal
      slug={slug}
      storeName={store.store_name}
      sellerContact={store.sellerContact}
      open={portalOpen}
      onOpenChange={setPortalOpen}
      customer={customer}
      guestOrders={guestOrders}
      onContinueGuest={() => {
        if (count > 0) {
          setStep("details");
          setOpen(true);
        }
      }}
      onAuthChange={setCustomer}
    />

    <Sheet open={open} onOpenChange={o => !busy && setOpen(o)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader><SheetTitle className="font-display text-2xl">{step === "cart" ? "Your cart" : "Checkout & delivery address"}</SheetTitle><SheetDescription>{step === "cart" ? `${count} item${count === 1 ? "" : "s"}` : "Enter full delivery details or choose a saved address."}</SheetDescription></SheetHeader>
        {step === "cart" ? <div className="px-4">
          {!lines.length ? <p className="mt-8 text-center text-muted-foreground">Your cart is empty.</p> : <ul className="mt-4 divide-y divide-border">{lines.map(({ product: p, qty }) => <li key={p.id} className="flex items-center gap-3 py-3">
              {p.image_path && store.images[p.image_path] && <img src={store.images[p.image_path]} alt="" loading="lazy" decoding="async" className="size-12 rounded object-cover" />}
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{p.title}</p><p className="text-xs text-muted-foreground">{formatMoney(p.price)} each</p></div>
              <div className="flex items-center gap-1"><Button size="icon" variant="ghost" aria-label={`Remove one ${p.title}`} onClick={() => setQty(p, qty - 1)}><Minus /></Button><span className="w-5 text-center">{qty}</span><Button size="icon" variant="ghost" aria-label={`Add one ${p.title}`} disabled={qty >= p.available} onClick={() => setQty(p, qty + 1)}><Plus /></Button></div>
              <Button size="icon" variant="ghost" aria-label={`Remove ${p.title}`} onClick={() => setQty(p, 0)}><Trash2 /></Button>
            </li>)}</ul>}
          {lines.length > 0 && <><div className="mt-4 border-t border-border pt-4">{summary}</div><p className="mt-2 text-xs text-muted-foreground">Delivery charges and payment options are confirmed at checkout.</p><Button className="mt-4 h-11 w-full" onClick={() => { setProblem(""); setStep("details"); send("checkout_start", { path: "/checkout" }); }}>Checkout</Button></>}
        </div> : <form onSubmit={checkout} className="grid gap-3.5 px-4 pb-6" noValidate>
          {!customer ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-xs">
              <span>Checkout as guest — or sign in to save addresses &amp; track orders.</span>
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPortalOpen(true)}>
                Sign in / Google / OTP
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs">
              <span>Ordering as <strong>{customer.fullName || customer.email || customer.phone}</strong></span>
              <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setPortalOpen(true)}>
                My orders
              </button>
            </div>
          )}

          {savedAddresses.length > 0 && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold">
                <MapPin className="size-3.5 text-primary" />
                Saved delivery addresses
              </p>
              <div className="grid gap-2">
                {savedAddresses.map((addr) => (
                  <div key={addr.id} className="flex items-start justify-between gap-2 rounded-lg border border-border bg-background p-2.5 text-xs">
                    <button type="button" onClick={() => applySavedAddress(addr, false)} className="min-w-0 flex-1 text-left">
                      <p className="font-semibold text-foreground">{addr.label} · {addr.name}</p>
                      <p className="truncate text-muted-foreground">{addr.houseNo}, {addr.street}, {addr.area}, {addr.city} - {addr.pincode}</p>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={`Edit ${addr.label} address`} onClick={() => applySavedAddress(addr, true)}>
                        <Pencil className="size-3" />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" className="size-7 text-destructive" aria-label={`Delete ${addr.label} address`} onClick={() => persistAddresses(savedAddresses.filter((a) => a.id !== addr.id))}>
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field("name", "Full name *", { autoComplete: "name", required: true, placeholder: "e.g. Priya Sharma", maxLength: 100 })}
            {field("phone", "Mobile number *", { autoComplete: "tel", inputMode: "tel", required: true, placeholder: "9876543210", maxLength: 16 })}
          </div>
          {field("email", "Gmail / Email address (optional)", { type: "email", autoComplete: "email", placeholder: "you@gmail.com", maxLength: 254 })}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field("houseNo", "House / building number *", { required: true, placeholder: "Flat 4B / Plot 12", maxLength: 60 })}
            {field("street", "Street name *", { autoComplete: "street-address", required: true, placeholder: "MG Road / 2nd Cross", maxLength: 100 })}
          </div>
          {field("area", "Area / locality *", { required: true, placeholder: "Indiranagar / Near Town Hall", maxLength: 100 })}
          {field("landmark", "Landmark (optional)", { autoComplete: "address-line2", placeholder: "Opposite City Park", maxLength: 120 })}

          <div className="grid grid-cols-2 gap-3">
            {field("city", "City *", { autoComplete: "address-level2", required: true, maxLength: 80 })}
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">State *</span>
              <select required autoComplete="address-level1" value={form.state} onChange={e => setForm({ ...form, state: e.target.value })} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                <option value="">Choose…</option>
                {INDIAN_STATES.map(s => <option key={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {field("pincode", "PIN code *", { autoComplete: "postal-code", inputMode: "numeric", required: true, placeholder: "560001", maxLength: 6 })}
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Address label</span>
              <Input value={addressLabel} onChange={e => setAddressLabel(e.target.value)} placeholder="Home / Work" maxLength={24} />
            </label>
          </div>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Delivery instructions (optional)</span>
            <Textarea rows={2} maxLength={500} placeholder="Ring bell once / Leave at security gate" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
          </label>

          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={saveAddressChecked} onChange={e => setSaveAddressChecked(e.target.checked)} className="size-4 accent-primary" />
            <span>{editingAddressId ? "Update saved address with these details" : "Save this delivery address for future orders"}</span>
          </label>

          <fieldset className="grid gap-2 border-t border-border pt-3">
            <legend className="text-sm font-semibold">Payment method</legend>
            <label className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm transition-colors ${activeMethod === "upi" ? "border-primary bg-primary/5" : "border-border"} ${!upiAllowed ? "cursor-not-allowed opacity-55" : ""}`}>
              <input type="radio" name="paymentMethod" value="upi" className="mt-1" checked={activeMethod === "upi"} disabled={!upiAllowed || busy} onChange={() => selectPaymentMethod("upi")} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-medium"><Smartphone className="size-4 text-primary" />Domestic Online – UPI</p>
                <p className="text-xs text-muted-foreground">
                  {upiAllowed
                    ? useDirectUpi && directUpiInfo
                      ? `Scan QR or pay ${directUpiInfo.upiId} via Google Pay, PhonePe, or Paytm.`
                      : "Google Pay, PhonePe, Paytm & any supported UPI app. Instant verification."
                    : "Online UPI payment is not available right now."}
                </p>
              </div>
            </label>
            {useDirectUpi && directUpiInfo && (
              <div className="grid gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 font-semibold text-foreground">
                      <QrCode className="size-4 text-primary" />
                      Pay {formatMoney(quote.total)} to {directUpiInfo.payeeName}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {directUpiInfo.note || "Scan the QR code or tap Open UPI App, then enter your UTR/transaction ID below."}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col items-center gap-3 sm:flex-row">
                  {upiQrDataUrl && (
                    <img src={upiQrDataUrl} alt="Store UPI payment QR code" className="size-36 shrink-0 rounded-xl border border-border bg-white p-1.5 shadow-xs" />
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2">
                      <span className="truncate font-mono font-semibold text-foreground">{directUpiInfo.upiId}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(directUpiInfo.upiId);
                          setCopiedUpi(true);
                          window.setTimeout(() => setCopiedUpi(false), 1800);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                      >
                        <Copy className="size-3" /> {copiedUpi ? "Copied" : "Copy ID"}
                      </button>
                    </div>
                    {directUpiUri && (
                      <a
                        href={directUpiUri}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        <ExternalLink className="size-3.5" /> Open UPI App (GPay / PhonePe / Paytm)
                      </a>
                    )}
                    <label className="grid gap-1 text-xs">
                      <span className="font-medium text-foreground">UPI Transaction / UTR ID (optional)</span>
                      <Input
                        value={upiReference}
                        onChange={(e) => setUpiReference(e.target.value)}
                        placeholder="e.g. 429188301924"
                        maxLength={60}
                        className="h-8 bg-background font-mono text-xs"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}
            {c.international_payments_enabled && (
              <label className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm transition-colors ${activeMethod === "international" ? "border-primary bg-primary/5" : "border-border"} ${!intlAllowed ? "cursor-not-allowed opacity-55" : ""}`}>
                <input type="radio" name="paymentMethod" value="international" className="mt-1" checked={activeMethod === "international"} disabled={!intlAllowed || busy} onChange={() => selectPaymentMethod("international")} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium"><Globe2 className="size-4 text-primary" />International Cards / Global Payment</p>
                  <p className="text-xs text-muted-foreground">
                    {intlAllowed
                      ? `Overseas Visa/Mastercard/Amex via Razorpay (billed in INR · ${c.international_currency ?? "USD"} supported via card FX).`
                      : "International payments require payment gateway configuration on the server."}
                  </p>
                </div>
              </label>
            )}
            {c.paypal_enabled && (
              <label className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm transition-colors ${activeMethod === "paypal" ? "border-primary bg-primary/5" : "border-border"} ${!paypalAllowed ? "cursor-not-allowed opacity-55" : ""}`}>
                <input type="radio" name="paymentMethod" value="paypal" className="mt-1" checked={activeMethod === "paypal"} disabled={!paypalAllowed || busy} onChange={() => selectPaymentMethod("paypal")} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium"><Wallet className="size-4 text-primary" />PayPal (Overseas Customers)</p>
                  <p className="text-xs text-muted-foreground">
                    {paypalAllowed
                      ? "Pay securely with PayPal for overseas purchases via Razorpay Checkout."
                      : "PayPal checkout is currently unavailable."}
                  </p>
                </div>
              </label>
            )}
            <label className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm transition-colors ${activeMethod === "cod" ? "border-primary bg-primary/5" : "border-border"} ${!quote.codAvailable ? "cursor-not-allowed opacity-55" : ""}`}>
              <input type="radio" name="paymentMethod" value="cod" className="mt-1" checked={activeMethod === "cod"} disabled={!quote.codAvailable || busy} onChange={() => selectPaymentMethod("cod")} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-medium"><Banknote className="size-4 text-primary" />Cash on Delivery (India Domestic){quote.codFee > 0 ? ` (+${formatMoney(quote.codFee)})` : ""}</p>
                <p className="text-xs text-muted-foreground">{quote.codAvailable ? "Pay in cash when your order arrives." : "Unavailable for this delivery state or order amount."}</p>
              </div>
            </label>
          </fieldset>

          <div className="border-t border-border pt-3">{summary}</div>
          {form.state && !quote.deliverable && <p role="alert" className="text-sm text-destructive">This shop does not deliver to {form.state} yet.</p>}
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <Button type="submit" className="h-11" disabled={busy || !lines.length}>
            {busy ? <Loader2 className="animate-spin" /> : activeMethod !== "cod" ? <ShieldCheck /> : null}
            {activeMethod === "upi"
              ? `Pay ${formatMoney(quote.total)} with UPI`
              : activeMethod === "international"
              ? `Pay ${formatMoney(quote.total)} (International)`
              : activeMethod === "paypal"
              ? `Pay ${formatMoney(quote.total)} with PayPal`
              : "Place COD order"}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep("cart")}>Back to cart</Button>
        </form>}
      </SheetContent>
    </Sheet>

    {count > 0 && !open && (
      <div className="fixed inset-x-3 bottom-3 z-30 sm:hidden">
        <button
          type="button"
          onClick={() => { setStep("cart"); setOpen(true); }}
          className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg"
          style={{ backgroundColor: store.theme.colors.primary || "#0f3d2e" }}
        >
          <span>{count} item{count === 1 ? "" : "s"} in cart · {formatMoney(quote.total)}</span>
          <span className="underline underline-offset-4">Checkout →</span>
        </button>
      </div>
    )}
  </>;
}
