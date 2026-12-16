import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { canCustomerCancelOrder, checkoutSchema, dbSetupHint, friendlyDbError, normalizePhone, parseSchemaError, productSchema, resolveTrackingStage, storeSettingsSchema, type TrackingStage } from "./order-rules";
import { parseTheme, themeImagePaths, type Theme } from "./theme-rules";
import { encodeProductMeta, parseProductMeta } from "./product-form-rules";
import { quoteOrder, type CommerceSettings } from "./pricing-rules";
import { isValidSafeQrUrl, validateUpiUtr } from "./bank-account-rules";
import type { PaymentProviderId } from "./payment-providers";
import type { Database, Json } from "@/integrations/supabase/types";

export type StorefrontProduct = { id: string; title: string; description: string; price: number; compare_at_price: number | null; category: string | null; image_path: string | null; gst_rate: number | null; available: number; variants?: string[] };
export type OnlinePaymentMethod = "upi" | "international" | "paypal";
export type ManualVerificationMethod = "bank_transfer" | "custom";
export type BankTransferCheckoutAccount = {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  accountType: "savings" | "current";
  branch: string;
  upiId: string;
  instructions: string;
};
export type SellerContactInfo = {
  phoneDisplay: string;
  phoneE164: string;
  whatsappDigits: string;
  email: string;
  address: string;
};
export type Storefront = {
  store_name: string;
  slug: string;
  theme: Theme;
  commerce: StorefrontCommerce;
  sellerContact: SellerContactInfo;
  directUpi: { upiId: string; payeeName: string; note: string } | null;
  bankTransferAccount: BankTransferCheckoutAccount | null;
  customMethodQrUrl: string;
  activeGateways: PaymentProviderId[];
  gatewayConfigured: boolean;
  upiConfigured: boolean;
  bankTransferConfigured: boolean;
  customMethodConfigured: boolean;
  internationalConfigured: boolean;
  paypalConfigured: boolean;
  refundPolicy: string;
  paymentCurrency: string;
  captureMethod: "automatic" | "manual";
  products: StorefrontProduct[];
  images: Record<string, string>;
};
export type StorefrontCommerce = Omit<CommerceSettings, "regions"> & { regions?: { state: string; rate: number | null; cod: boolean; deliver: boolean }[] };

function formatSellerContact(profileRow: Record<string, unknown> | null, theme: Theme): SellerContactInfo {
  const callingCode = typeof profileRow?.["calling_code"] === "string" && profileRow["calling_code"].trim()
    ? profileRow["calling_code"].trim()
    : "+91";
  const rawProfilePhone = typeof profileRow?.["phone"] === "string" ? profileRow["phone"].replace(/\D/g, "") : "";
  const footerPhoneRaw = theme.footer.phone?.trim() ?? "";
  const footerWhatsappRaw = theme.footer.socials.whatsapp?.replace(/\D/g, "") ?? "";

  let phoneE164 = "";
  let phoneDisplay = "";
  if (rawProfilePhone) {
    const dial = callingCode.replace(/\D/g, "") || "91";
    phoneE164 = rawProfilePhone.startsWith(dial) && rawProfilePhone.length > 10 ? `+${rawProfilePhone}` : `+${dial}${rawProfilePhone}`;
    phoneDisplay = `${callingCode} ${rawProfilePhone}`;
  } else if (footerPhoneRaw) {
    const digits = footerPhoneRaw.replace(/\D/g, "");
    if (digits.length >= 8) {
      phoneE164 = footerPhoneRaw.trim().startsWith("+") ? `+${digits}` : digits.length === 10 ? `+91${digits}` : `+${digits}`;
    }
    phoneDisplay = footerPhoneRaw;
  }

  const whatsappDigits = footerWhatsappRaw || phoneE164.replace(/\D/g, "");
  const addrParts = [
    typeof profileRow?.["street_address"] === "string" ? profileRow["street_address"].trim() : "",
    typeof profileRow?.["city"] === "string" ? profileRow["city"].trim() : "",
    typeof profileRow?.["state"] === "string" ? profileRow["state"].trim() : "",
    typeof profileRow?.["pin_code"] === "string" ? profileRow["pin_code"].trim() : "",
  ].filter(Boolean);
  const address = addrParts.length > 0 ? addrParts.join(", ") : theme.footer.address?.trim() ?? "";

  return {
    phoneDisplay,
    phoneE164,
    whatsappDigits,
    email: theme.footer.email?.trim() ?? "",
    address,
  };
}

async function loadStorefrontAdminFallback(slug: string, ownerId: string, storeName: string, storeSlug: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: themeRow }, { data: commerceRow }, prodRes] = await Promise.all([
    supabaseAdmin.from("store_themes").select("published").eq("owner_id", ownerId).maybeSingle(),
    supabaseAdmin.from("store_commerce_settings").select("*").eq("owner_id", ownerId).maybeSingle(),
    supabaseAdmin
      .from("products")
      .select("id, title, description, price, compare_at_price, category, image_path, gst_rate, stock, is_active")
      .eq("owner_id", ownerId)
      .order("title")
      .limit(1000),
  ]);

  let productRows: Array<Record<string, unknown>> = (prodRes.data ?? []) as Array<Record<string, unknown>>;
  if (prodRes.error) {
    const legacyProds = await supabaseAdmin
      .from("products")
      .select("id, title, description, price, category, image_path, stock")
      .eq("owner_id", ownerId)
      .order("title")
      .limit(1000);
    productRows = (legacyProds.data ?? []) as Array<Record<string, unknown>>;
  }

  return {
    store_name: storeName || "My Store",
    slug: storeSlug || slug,
    theme: themeRow?.published ?? null,
    commerce: (commerceRow ?? {}) as StorefrontCommerce,
    products: productRows
      .filter((p) => p["is_active"] !== false)
      .map((p) => ({
        id: String(p["id"]),
        title: String(p["title"] ?? ""),
        description: String(p["description"] ?? ""),
        price: Number(p["price"] ?? 0),
        compare_at_price: p["compare_at_price"] == null ? null : Number(p["compare_at_price"]),
        category: typeof p["category"] === "string" ? p["category"] : null,
        image_path: typeof p["image_path"] === "string" ? p["image_path"] : null,
        gst_rate: p["gst_rate"] == null ? null : Number(p["gst_rate"]),
        available: Math.min(Math.max(Number(p["stock"] ?? 0), 0), 99),
      })),
  };
}

/** Public: a store's name, published design, verified business contact, delivery rules and catalog for its shop page. */
export const getStorefront = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().trim().toLowerCase().max(40) }).parse(input))
  .handler(async ({ data }) => {
    const slug = data.slug.trim().toLowerCase();
    if (!slug) return null;
    const { publicDb } = await import("./public-db.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const rpcPromise = (async () => {
      try {
        return await publicDb().rpc("storefront", { _slug: slug });
      } catch (err) {
        return { data: null, error: err as { message?: string } };
      }
    })();

    const profilePromise = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const full = await (supabaseAdmin as any)
        .from("profiles")
        .select("id, store_name, store_slug, calling_code, phone, street_address, city, state, pin_code")
        .ilike("store_slug", slug)
        .maybeSingle();
      if (!full.error) return full.data as Record<string, unknown> | null;
      const core = await supabaseAdmin
        .from("profiles")
        .select("id, store_name, store_slug")
        .ilike("store_slug", slug)
        .maybeSingle();
      return (core.data as Record<string, unknown> | null) ?? null;
    })();

    const [{ data: store, error }, profileRow] = await Promise.all([rpcPromise, profilePromise]);
    const ownerId = typeof profileRow?.["id"] === "string" ? profileRow["id"] : null;

    if (ownerId) {
      const { isStoreSuspended } = await import("./entitlements.server");
      if ((await isStoreSuspended(ownerId)).suspended) return null;
    }

    let resolvedStore = store as {
      store_name: string;
      slug: string;
      theme: unknown;
      commerce: StorefrontCommerce;
      products: (Omit<StorefrontProduct, "price" | "compare_at_price" | "gst_rate"> & { price: number | string; compare_at_price: number | string | null; gst_rate: number | string | null })[];
    } | null;

    if ((error || !resolvedStore) && ownerId) {
      if (error) console.error("public.storefront RPC fallback triggered:", error.message ?? error);
      resolvedStore = await loadStorefrontAdminFallback(
        slug,
        ownerId,
        typeof profileRow?.["store_name"] === "string" ? profileRow["store_name"] : "My Store",
        typeof profileRow?.["store_slug"] === "string" ? profileRow["store_slug"].trim().toLowerCase() : slug,
      );
    } else if (error) {
      throw new Error("This store is unavailable right now.");
    }

    if (!resolvedStore) return null;
    const raw = resolvedStore;
    const theme = parseTheme(raw.theme);
    let variantsByProductId = new Map<string, string[]>();
    if (ownerId && raw.products.length > 0) {
      const { data: metaRows } = await supabaseAdmin
        .from("products")
        .select("id, seo_keywords")
        .eq("owner_id", ownerId)
        .limit(1000);
      if (Array.isArray(metaRows)) {
        variantsByProductId = new Map(
          metaRows.map((m) => [m.id, parseProductMeta(m.seo_keywords).variants]),
        );
      }
    }
    const products = raw.products.map(p => ({
      ...p,
      price: Number(p.price),
      compare_at_price: p.compare_at_price === null ? null : Number(p.compare_at_price),
      gst_rate: p.gst_rate === null ? null : Number(p.gst_rate),
      variants: variantsByProductId.get(p.id) ?? [],
    }));
    const { signImages } = await import("./images.server");
    const { razorpayKeys } = await import("./razorpay.server");
    const { readMerchantUpiConfig } = await import("./upi.server");
    const { getMerchantActiveGateways } = await import("./payment-gateways.server");

    let commerce: StorefrontCommerce = raw.commerce ?? {};
    if (ownerId && typeof commerce.payment_currency !== "string") {
      // Enrich 0029 fields if storefront() RPC predates 0029
      const { data: extraCommerce } = await supabaseAdmin
        .from("store_commerce_settings")
        .select("*")
        .eq("owner_id", ownerId)
        .maybeSingle();
      if (extraCommerce) {
        commerce = { ...commerce, ...(extraCommerce as unknown as StorefrontCommerce) };
      }
    }

    const sellerContact = formatSellerContact(profileRow, theme);
    const [directUpi, merchantGateways] = await Promise.all([
      // Direct UPI (QR / Google Pay deep link + manual UTR) is disabled platform-wide.
      Promise.resolve(null as Awaited<ReturnType<typeof readMerchantUpiConfig>> | null),
      ownerId
        ? getMerchantActiveGateways(ownerId).catch(() => [])
        : Promise.resolve([]),
    ]);

    const activeGateways = merchantGateways.map((g) => g.provider);
    const hasPlatformRazorpay = Boolean(razorpayKeys());
    const hasIndiaGateway =
      hasPlatformRazorpay ||
      activeGateways.some((g) => g === "razorpay" || g === "cashfree" || g === "phonepe" || g === "paytm");
    const hasIntlGateway =
      hasPlatformRazorpay ||
      activeGateways.some((g) => g === "razorpay" || g === "cashfree");
    const hasPayPalGateway =
      hasPlatformRazorpay || activeGateways.includes("paypal");

    const gatewayConfigured = hasIndiaGateway;
    const upiConfigured =
      commerce.online_upi_enabled !== false && hasIndiaGateway;
    const bankTransferConfigured = commerce.bank_transfer_enabled === true;
    let bankTransferAccount: BankTransferCheckoutAccount | null = null;
    if (ownerId && bankTransferConfigured) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: payoutAcc, error: payoutErr } = await (supabaseAdmin as any)
          .from("merchant_payout_bank_accounts")
          .select("account_holder_name, bank_name, account_number, ifsc_code, account_type, branch, upi_id, instructions")
          .eq("owner_id", ownerId)
          .order("is_default", { ascending: false })
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (!payoutErr && payoutAcc) {
          bankTransferAccount = {
            accountHolderName: String(payoutAcc.account_holder_name ?? ""),
            bankName: String(payoutAcc.bank_name ?? ""),
            accountNumber: String(payoutAcc.account_number ?? ""),
            ifscCode: String(payoutAcc.ifsc_code ?? ""),
            accountType: payoutAcc.account_type === "current" ? "current" : "savings",
            branch: String(payoutAcc.branch ?? ""),
            upiId: typeof payoutAcc.upi_id === "string" ? payoutAcc.upi_id : "",
            instructions: String(payoutAcc.instructions ?? ""),
          };
        } else {
          const { data: legacyAcc } = await supabaseAdmin
            .from("merchant_bank_accounts")
            .select("account_holder_name, bank_name, account_number, ifsc_code, upi_id")
            .eq("owner_id", ownerId)
            .maybeSingle();
          if (legacyAcc && (legacyAcc.account_number || legacyAcc.ifsc_code)) {
            bankTransferAccount = {
              accountHolderName: legacyAcc.account_holder_name || "",
              bankName: legacyAcc.bank_name || "",
              accountNumber: legacyAcc.account_number || "",
              ifscCode: legacyAcc.ifsc_code || "",
              accountType: "savings",
              branch: "",
              upiId: legacyAcc.upi_id || "",
              instructions:
                typeof (commerce as Record<string, unknown>)["bank_transfer_instructions"] === "string"
                  ? String((commerce as Record<string, unknown>)["bank_transfer_instructions"])
                  : "",
            };
          }
        }
      } catch (err) {
        console.error("[storefront] bankTransferAccount fetch error:", err);
      }
    }

    const rawCustomQr =
      typeof (commerce as Record<string, unknown>)["custom_method_qr_url"] === "string"
        ? String((commerce as Record<string, unknown>)["custom_method_qr_url"]).trim()
        : "";
    const customMethodQrUrl = rawCustomQr && isValidSafeQrUrl(rawCustomQr) ? rawCustomQr : "";

    const customMethodConfigured =
      commerce.custom_method_enabled === true &&
      Boolean((commerce.custom_method_name ?? "").trim());
    const internationalConfigured =
      hasIntlGateway && commerce.international_payments_enabled === true;
    const paypalConfigured =
      hasPayPalGateway && commerce.paypal_enabled === true;
    const refundPolicy = typeof commerce.refund_policy === "string" ? commerce.refund_policy.trim() : "";
    const paymentCurrency = typeof commerce.payment_currency === "string" && commerce.payment_currency.trim()
      ? commerce.payment_currency.trim().toUpperCase()
      : "INR";
    const captureMethod = commerce.payment_capture_method === "manual" ? "manual" : "automatic";

    const images = await signImages([...themeImagePaths(theme), ...products.map(p => p.image_path)]);
    return {
      store_name: raw.store_name,
      slug: raw.slug,
      theme,
      commerce,
      sellerContact,
      directUpi,
      bankTransferAccount,
      customMethodQrUrl,
      activeGateways,
      gatewayConfigured,
      upiConfigured,
      bankTransferConfigured,
      customMethodConfigured,
      internationalConfigured,
      paypalConfigured,
      refundPolicy,
      paymentCurrency,
      captureMethod,
      products,
      images,
    } satisfies Storefront;
  });

export type PlaceOrderResult =
  | { orderId: string; orderNumber: number; total: number; paymentMethod: "cod"; paymentStatus: "pending"; trackingToken: string }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: "upi"; paymentStatus: "pending"; trackingToken: string; directUpi: { upiId: string; payeeName: string; note: string; upiReference: string } }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: ManualVerificationMethod; paymentStatus: "pending"; trackingToken: string; instructions: string; reference: string }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "paid"; trackingToken: string; alreadyPaid: true }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "pending"; trackingToken: string; provider: "razorpay"; razorpayOrderId: string; razorpayKeyId: string; amountPaise: number }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "pending"; trackingToken: string; provider: "phonepe" | "paypal"; gatewayOrderId: string; hostedCheckoutUrl: string }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "pending"; trackingToken: string; provider: "cashfree"; gatewayOrderId: string; cashfreeSessionId: string; cashfreeMode: "test" | "live" }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "pending"; trackingToken: string; provider: "paytm"; gatewayOrderId: string; paytmTxnToken: string; paytmHost: string; paytmMid: string; amount: string };

async function attachGatewayOrderSession(opts: {
  orderId: string;
  gatewayOrderId: string;
  provider: PaymentProviderId;
  currency: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await (supabaseAdmin as any).rpc("attach_razorpay_order", {
    _order_id: opts.orderId,
    _razorpay_order_id: opts.gatewayOrderId,
    _provider: opts.provider,
    _currency: opts.currency,
  });
  if (
    res.error &&
    /could not find the function|pgrst202|_provider/i.test(String(res.error.message ?? ""))
  ) {
    await supabaseAdmin.rpc("attach_razorpay_order", {
      _order_id: opts.orderId,
      _razorpay_order_id: opts.gatewayOrderId,
    });
  }
}

async function notifyOrderPlaced(slug: string, fingerprint: string, source: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.rpc("track_store_event", { _slug: slug, _fingerprint: fingerprint, _event: "order", _source: source, _path: "/checkout" });
  try {
    const { processOutbox } = await import("./notifications.server");
    const { requestOrigin } = await import("./order-alert.server");
    const delivery = processOutbox(5, await requestOrigin()).catch(e => console.error("Notification delivery failed; it will be retried", e));
    await Promise.race([delivery, new Promise(resolve => setTimeout(resolve, 6000))]);
  } catch (e) { console.error("Notification delivery failed; it will be retried", e); }
}

async function executePlaceOrderServerFallback(input: {
  slug: string;
  checkoutKey: string;
  customer: {
    name: string;
    phone: string;
    email?: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  items: { productId: string; quantity: number }[];
  notes: string;
  paymentMethod: "cod" | ManualVerificationMethod | OnlinePaymentMethod;
  utrReference: string;
  commerceRow: Record<string, unknown>;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: ownerProfile } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .ilike("store_slug", input.slug.trim().toLowerCase())
    .maybeSingle();
  if (!ownerProfile?.id) {
    throw new Error("Unknown store.");
  }
  const ownerId = ownerProfile.id;

  const { data: existingOrder } = await supabaseAdmin
    .from("orders")
    .select("id, order_number, total, payment_method, payment_status, razorpay_order_id")
    .eq("owner_id", ownerId)
    .eq("checkout_key", input.checkoutKey)
    .maybeSingle();
  if (existingOrder) {
    return {
      order_id: existingOrder.id,
      order_number: existingOrder.order_number ?? 0,
      total: Number(existingOrder.total),
      payment_method: existingOrder.payment_method as "cod" | ManualVerificationMethod | OnlinePaymentMethod,
      payment_status: existingOrder.payment_status,
      razorpay_order_id: existingOrder.razorpay_order_id ?? null,
      tracking_token: "",
      duplicate: true,
    };
  }

  const productIds = [...new Set(input.items.map((i) => i.productId))];
  if (productIds.length !== input.items.length || productIds.length === 0) {
    throw new Error("Check your cart items and try again.");
  }

  const { data: prodRows, error: prodErr } = await supabaseAdmin
    .from("products")
    .select("id, title, price, stock, gst_rate, hsn_code, is_active")
    .eq("owner_id", ownerId)
    .in("id", productIds);
  if (prodErr) {
    throw new Error(dbSetupHint(prodErr, "Could not load products for checkout."));
  }

  const prodMap = new Map(
    ((prodRows ?? []) as Array<{
      id: string;
      title: string;
      price: number | string;
      stock: number;
      gst_rate: number | null;
      hsn_code: string | null;
      is_active?: boolean | null;
    }>).map((p) => [p.id, p]),
  );

  const orderedProducts: Array<{
    id: string;
    title: string;
    price: number;
    stock: number;
    gstRate: number | null;
    hsnCode: string | null;
    quantity: number;
  }> = [];

  for (const item of input.items) {
    const p = prodMap.get(item.productId);
    if (!p || p.is_active === false) {
      throw new Error("One of the items is no longer available.");
    }
    if (p.stock < item.quantity) {
      throw new Error(`Only ${p.stock} left of ${p.title}.`);
    }
    orderedProducts.push({
      id: p.id,
      title: p.title,
      price: Number(p.price),
      stock: p.stock,
      gstRate: p.gst_rate === null || p.gst_rate === undefined ? null : Number(p.gst_rate),
      hsnCode: p.hsn_code ?? null,
      quantity: item.quantity,
    });
  }

  const phone = normalizePhone(input.customer.phone);
  const { data: custExisting } = await supabaseAdmin
    .from("customers")
    .select("id, cod_blocked, erased_at, email, order_count, total_spent, first_order_at")
    .eq("owner_id", ownerId)
    .eq("phone", phone)
    .maybeSingle();

  const commerce = input.commerceRow as CommerceSettings;
  const quote = quoteOrder(
    orderedProducts.map((p) => ({ price: p.price, quantity: p.quantity, gstRate: p.gstRate })),
    commerce,
    input.customer.state,
    {
      codBlocked: Boolean(custExisting?.cod_blocked),
      pincode: input.customer.pincode,
      paymentMethod: input.paymentMethod,
    },
  );

  if (!quote.deliverable) {
    throw new Error("This store does not deliver to your area yet.");
  }
  if (input.paymentMethod === "cod" && !quote.codAvailable) {
    throw new Error("Cash on delivery is not available for this order or pincode.");
  }
  if (input.paymentMethod === "upi" && commerce.online_upi_enabled === false) {
    throw new Error("Online UPI payments are not enabled for this store.");
  }
  if (input.paymentMethod === "bank_transfer" && !commerce.bank_transfer_enabled) {
    throw new Error("Bank transfer is not enabled for this store.");
  }
  if (
    input.paymentMethod === "custom" &&
    (!commerce.custom_method_enabled || !String(commerce.custom_method_name ?? "").trim())
  ) {
    throw new Error("This manual payment method is not enabled for this store.");
  }

  const reserved: Array<{ id: string; prevStock: number }> = [];
  const rollbackStock = async () => {
    for (const r of reserved) {
      await supabaseAdmin
        .from("products")
        .update({ stock: r.prevStock, updated_at: new Date().toISOString() })
        .eq("id", r.id)
        .eq("owner_id", ownerId);
    }
  };

  try {
    for (const item of orderedProducts) {
      const { data: updated, error: stockErr } = await supabaseAdmin
        .from("products")
        .update({ stock: item.stock - item.quantity, updated_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("owner_id", ownerId)
        .gte("stock", item.quantity)
        .select("id")
        .maybeSingle();
      if (stockErr || !updated) {
        throw new Error(`Only ${Math.max(0, item.stock)} left of ${item.title}.`);
      }
      reserved.push({ id: item.id, prevStock: item.stock });
    }

    const emailClean = (input.customer.email ?? "").trim().toLowerCase() || null;
    const addrJson = {
      line1: input.customer.line1.trim(),
      line2: (input.customer.line2 ?? "").trim(),
      city: input.customer.city.trim(),
      state: input.customer.state.trim(),
      pincode: input.customer.pincode.trim(),
    };
    const isCod = input.paymentMethod === "cod";
    const nowIso = new Date().toISOString();

    let customerId = custExisting?.id ?? null;
    if (!customerId) {
      const { data: createdCust, error: custInsErr } = await supabaseAdmin
        .from("customers")
        .insert({
          owner_id: ownerId,
          name: input.customer.name.trim(),
          phone,
          email: emailClean,
          address: addrJson,
          tags: [],
          notes: "",
          order_count: isCod ? 1 : 0,
          total_spent: isCod ? quote.total : 0,
          first_order_at: isCod ? nowIso : null,
          last_order_at: isCod ? nowIso : null,
        })
        .select("id")
        .single();
      if (custInsErr || !createdCust) {
        throw new Error(dbSetupHint(custInsErr ?? { message: "Customer save failed" }, "Could not save customer details."));
      }
      customerId = createdCust.id;
    } else if (isCod || custExisting?.erased_at) {
      await supabaseAdmin
        .from("customers")
        .update({
          ...(custExisting?.erased_at
            ? { name: input.customer.name.trim(), email: emailClean, address: addrJson }
            : {}),
          ...(isCod
            ? {
                order_count: (custExisting?.order_count ?? 0) + 1,
                total_spent: Number(custExisting?.total_spent ?? 0) + quote.total,
                first_order_at: custExisting?.first_order_at ?? nowIso,
                last_order_at: nowIso,
              }
            : {}),
          updated_at: nowIso,
        })
        .eq("id", customerId);
    }

    const { data: maxOrderRow } = await supabaseAdmin
      .from("orders")
      .select("order_number")
      .eq("owner_id", ownerId)
      .order("order_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    const orderNumber = Math.max(1000, Number(maxOrderRow?.order_number ?? 1000)) + 1;

    const rnd = crypto.getRandomValues(new Uint8Array(16));
    const trackingToken = Array.from(rnd, (b) => b.toString(16).padStart(2, "0")).join("");
    const totalUnits = orderedProducts.reduce((s, p) => s + p.quantity, 0);

    const orderPayload: Record<string, unknown> = {
      owner_id: ownerId,
      order_number: orderNumber,
      customer_id: customerId,
      customer_name: input.customer.name.trim(),
      customer_phone: phone,
      customer_email: emailClean,
      shipping_address: addrJson,
      notes: input.notes.trim(),
      subtotal: quote.goods,
      taxable_total: quote.taxable,
      tax_total: quote.tax,
      cgst: quote.cgst,
      sgst: quote.sgst,
      igst: quote.igst,
      gst_applied: Boolean(commerce.gst_enabled),
      prices_include_gst: commerce.prices_include_gst !== false,
      shipping_fee: quote.shipping,
      cod_fee: quote.codFee,
      total: quote.total,
      quantity: totalUnits,
      status: "pending",
      payment_method: input.paymentMethod,
      payment_status: "pending",
      source: "direct",
      checkout_key: input.checkoutKey,
      ...(input.utrReference ? { utr_reference: input.utrReference } : {}),
      tracking_token: trackingToken,
    };

    let insertedOrder: { id: string; order_number: number } | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: ordRow, error: ordErr } = await (supabaseAdmin as any)
        .from("orders")
        .insert(orderPayload)
        .select("id, order_number")
        .single();
      if (!ordErr && ordRow) {
        insertedOrder = ordRow;
        break;
      }
      const errMsg = String(ordErr?.message ?? "");
      if (ordErr?.code === "23505" && /utr/i.test(errMsg)) {
        throw new Error("This UTR / transaction reference has already been used for another order.");
      }
      const colMatch = /'([^']+)'\s+column/i.exec(errMsg) ?? /column\s+"([^"]+)"/i.exec(errMsg);
      if (colMatch?.[1] && colMatch[1] in orderPayload) {
        delete orderPayload[colMatch[1]];
        continue;
      }
      throw new Error(dbSetupHint(ordErr ?? { message: "Order insert failed" }, "Could not place order."));
    }
    if (!insertedOrder) {
      throw new Error("Could not place order right now.");
    }

    const itemRows = orderedProducts.map((p, idx) => {
      const qLine = quote.lines[idx] ?? {
        taxable: p.price * p.quantity,
        tax: 0,
        total: p.price * p.quantity,
        rate: 0,
      };
      return {
        order_id: insertedOrder.id,
        owner_id: ownerId,
        product_id: p.id,
        title: p.title,
        unit_price: p.price,
        quantity: p.quantity,
        line_total: qLine.total,
        hsn_code: p.hsnCode,
        gst_rate: qLine.rate,
        taxable_value: qLine.taxable,
        tax_amount: qLine.tax,
      };
    });

    const { error: itemsErr } = await supabaseAdmin.from("order_items").insert(itemRows);
    if (itemsErr) {
      await supabaseAdmin.from("orders").delete().eq("id", insertedOrder.id);
      throw new Error(dbSetupHint(itemsErr, "Could not save order items."));
    }

    return {
      order_id: insertedOrder.id,
      order_number: insertedOrder.order_number,
      total: quote.total,
      payment_method: input.paymentMethod,
      payment_status: "pending",
      razorpay_order_id: null,
      tracking_token: trackingToken,
      duplicate: false,
    };
  } catch (err) {
    await rollbackStock();
    throw err;
  }
}

/** Public: shopper checkout. Rate-limited per visitor; prices, stock, shipping, COD and GST are computed in the database. */
export const placeOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => checkoutSchema.extend({
    source: z.string().max(60).optional(),
    upiReference: z.string().trim().max(60).optional().default(""),
    upiMode: z.enum(["direct", "gateway"]).optional(),
  }).parse(input))
  .handler(async ({ data }): Promise<PlaceOrderResult> => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("checkout", `${data.slug}:${who.ip}`))) throw new Error("Too many orders from this device. Please wait a few minutes and try again.");

    let cleanRef = (data.upiReference ?? "").trim().toUpperCase();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .maybeSingle();

    const { razorpayKeys, createRazorpayOrder } = await import("./razorpay.server");
    const { readMerchantUpiConfig } = await import("./upi.server");
    const {
      getMerchantActiveGateways,
      createRazorpayOrderWithCredentials,
      createPhonePeCheckoutSession,
      createCashfreeOrderWithCredentials,
      createPayPalCheckoutOrder,
      createPaytmTxnToken,
    } = await import("./payment-gateways.server");

    const [directUpi, merchantGateways, commerceRes] = await Promise.all([
      Promise.resolve(null as Awaited<ReturnType<typeof readMerchantUpiConfig>> | null),
      storeOwner?.id
        ? getMerchantActiveGateways(storeOwner.id).catch(() => [])
        : Promise.resolve([]),
      storeOwner?.id
        ? supabaseAdmin.from("store_commerce_settings").select("*").eq("owner_id", storeOwner.id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const commerceRow = (commerceRes.data ?? {}) as Record<string, unknown>;
    const captureAutomatic = commerceRow["payment_capture_method"] !== "manual";
    const paymentCurrency = typeof commerceRow["payment_currency"] === "string" && commerceRow["payment_currency"].trim()
      ? commerceRow["payment_currency"].trim().toUpperCase()
      : "INR";

    const isCod = data.paymentMethod === "cod";
    const isManualVerification = data.paymentMethod === "bank_transfer" || data.paymentMethod === "custom";
    const keys = razorpayKeys();
    const hasMerchantIndiaGw = merchantGateways.some((g) => g.provider !== "paypal");
    const hasMerchantPayPal = merchantGateways.some((g) => g.provider === "paypal");
    if (data.paymentMethod === "upi" && data.upiMode === "direct") {
      throw new Error("Direct UPI is no longer available. Please choose another payment method.");
    }
    const useDirectUpi =
      data.paymentMethod === "upi" &&
      Boolean(directUpi?.upiId) &&
      (data.upiMode === "direct" || (data.upiMode !== "gateway" && !hasMerchantIndiaGw && !keys));

    if (useDirectUpi) {
      const utrCheck = validateUpiUtr(cleanRef);
      if (!utrCheck.ok) {
        throw new Error(utrCheck.error);
      }
      cleanRef = utrCheck.clean;
    } else if (cleanRef && cleanRef.length < 6) {
      throw new Error("Enter a valid transaction reference / UTR (at least 6 characters).");
    }

    if (!isCod && !isManualVerification && !useDirectUpi) {
      if (data.paymentMethod === "paypal" && !hasMerchantPayPal && !keys) {
        throw new Error("PayPal payments are not configured for this store right now.");
      }
      if (data.paymentMethod !== "paypal" && !hasMerchantIndiaGw && !keys) {
        throw new Error("Online payments are not configured for this store right now. Please choose another available method.");
      }
    }

    // Authoritative backend checks: suspension, order caps, and duplicate UTR check before invoking RPC.
    if (storeOwner?.id) {
      const { isStoreSuspended } = await import("./entitlements.server");
      if ((await isStoreSuspended(storeOwner.id)).suspended) {
        throw new Error("This store is temporarily paused by STORVA administration.");
      }
      if (cleanRef) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const dupRes = await (supabaseAdmin as any)
          .from("orders")
          .select("id")
          .eq("owner_id", storeOwner.id)
          .neq("status", "cancelled")
          .ilike("utr_reference", cleanRef)
          .limit(1);
        if (!dupRes.error && Array.isArray(dupRes.data) && dupRes.data.length > 0) {
          throw new Error("This UTR / transaction reference has already been used for another order.");
        }
      }
      const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
      const [{ data: effectivePlan }, { count: monthOrders }] = await Promise.all([
        supabaseAdmin.rpc("effective_plan_id", { _uid: storeOwner.id }),
        supabaseAdmin.from("orders").select("id", { count: "exact", head: true }).eq("owner_id", storeOwner.id).gte("created_at", monthStart),
      ]);
      const planId = typeof effectivePlan === "string" ? effectivePlan : "free";
      const { data: planRow } = await supabaseAdmin.from("plans").select("name, order_limit").eq("id", planId).maybeSingle();
      if (planRow && planRow.order_limit !== null && (monthOrders ?? 0) >= planRow.order_limit) {
        throw new Error(friendlyDbError(`LIMIT_ORDERS: This store has reached its ${planRow.name} monthly order limit.`));
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rpcRes = await (supabaseAdmin as any).rpc("place_order", {
      _slug: data.slug,
      _checkout_key: data.checkoutKey,
      _customer: data.customer,
      _items: data.items.map(i => ({ product_id: i.productId, quantity: i.quantity })),
      _notes: data.notes,
      _payment_method: data.paymentMethod,
      _utr_reference: cleanRef,
    });
    if (
      rpcRes.error &&
      /could not find the function|pgrst202|42883|_utr_reference/i.test(String(rpcRes.error.message ?? rpcRes.error.code ?? ""))
    ) {
      rpcRes = await supabaseAdmin.rpc("place_order", {
        _slug: data.slug,
        _checkout_key: data.checkoutKey,
        _customer: data.customer,
        _items: data.items.map(i => ({ product_id: i.productId, quantity: i.quantity })),
        _notes: data.notes,
        _payment_method: data.paymentMethod,
      });
    }
    if (
      rpcRes.error &&
      (/could not find the function|pgrst202|42883/i.test(String(rpcRes.error.message ?? rpcRes.error.code ?? "")) ||
        (/Enter your delivery address/i.test(String(rpcRes.error.message ?? "")) && data.customer.line1.trim().length >= 2))
    ) {
      console.warn("[placeOrder] public.place_order RPC unavailable in schema cache; executing authoritative server fallback.");
      const fallbackData = await executePlaceOrderServerFallback({
        slug: data.slug,
        checkoutKey: data.checkoutKey,
        customer: data.customer,
        items: data.items,
        notes: data.notes,
        paymentMethod: data.paymentMethod,
        utrReference: cleanRef,
        commerceRow,
      });
      rpcRes = { data: fallbackData, error: null };
    }
    if (rpcRes.error) {
      const schemaErr = parseSchemaError(rpcRes.error);
      if (schemaErr.isSchemaError) {
        throw new Error(schemaErr.userMessage);
      }
      throw new Error(friendlyDbError(rpcRes.error.message));
    }

    const order = rpcRes.data as {
      order_id: string;
      order_number: number;
      total: number;
      payment_method: "cod" | ManualVerificationMethod | OnlinePaymentMethod;
      payment_status: string;
      razorpay_order_id?: string | null;
      tracking_token?: string | null;
      duplicate: boolean;
    };
    const total = Number(order.total);
    let trackingToken = typeof order.tracking_token === "string" ? order.tracking_token : "";
    if (!trackingToken) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tokRes = await (supabaseAdmin as any)
        .from("orders")
        .select("tracking_token")
        .eq("id", order.order_id)
        .maybeSingle();
      if (!tokRes.error && typeof tokRes.data?.tracking_token === "string") {
        trackingToken = tokRes.data.tracking_token;
      }
    }

    if (order.payment_method === "cod") {
      if (!order.duplicate) {
        if (storeOwner?.id) {
          await supabaseAdmin.from("audit_log").insert({
            owner_id: storeOwner.id,
            action: "order.stage",
            entity: "orders",
            entity_id: order.order_id,
            details: { stage: "processing", stageLabel: "Processing" },
          }).then(() => undefined, () => undefined);
        }
        await notifyOrderPlaced(data.slug, `${who.ip}|${who.userAgent}`, data.source ?? "direct");
        if (storeOwner?.id) {
          const { checkAndNotifyLowStock } = await import("./notifications.server");
          await checkAndNotifyLowStock(storeOwner.id, data.items.map(i => i.productId));
        }
      }
      return { orderId: order.order_id, orderNumber: order.order_number, total, paymentMethod: "cod", paymentStatus: "pending", trackingToken };
    }

    if (order.payment_status === "paid") {
      return { orderId: order.order_id, orderNumber: order.order_number, total, paymentMethod: order.payment_method as OnlinePaymentMethod, paymentStatus: "paid", trackingToken, alreadyPaid: true };
    }

    if (useDirectUpi && directUpi) {
      if (!order.duplicate && storeOwner?.id) {
        await Promise.all([
          supabaseAdmin.from("audit_log").insert({
            owner_id: storeOwner.id,
            action: "order.upi_submitted",
            entity: "orders",
            entity_id: order.order_id,
            details: {
              upiId: directUpi.upiId,
              payeeName: directUpi.payeeName,
              upiReference: cleanRef,
            },
          }).then(() => undefined, () => undefined),
          supabaseAdmin.from("audit_log").insert({
            owner_id: storeOwner.id,
            action: "order.stage",
            entity: "orders",
            entity_id: order.order_id,
            details: { stage: "processing", stageLabel: "Processing" },
          }).then(() => undefined, () => undefined),
        ]);
        const { notifyOwnerEvent, checkAndNotifyLowStock } = await import("./notifications.server");
        await Promise.all([
          notifyOrderPlaced(data.slug, `${who.ip}|${who.userAgent}`, data.source ?? "direct"),
          notifyOwnerEvent({
            ownerId: storeOwner.id,
            kind: "new_order",
            title: `New UPI Order #${order.order_number}`,
            body: `${data.customer.name} placed ₹${total.toLocaleString("en-IN")} via Direct UPI (${directUpi.upiId})${cleanRef ? ` · UTR: ${cleanRef}` : ""}. Confirm bank credit in Orders.`,
            link: `/orders?order=${order.order_id}`,
            sendEmail: true,
            dedupeKey: `direct_upi:${order.order_id}`,
          }),
          checkAndNotifyLowStock(storeOwner.id, data.items.map(i => i.productId)),
        ]);
      }
      return {
        orderId: order.order_id,
        orderNumber: order.order_number,
        total,
        paymentMethod: "upi",
        paymentStatus: "pending",
        trackingToken,
        directUpi: {
          upiId: directUpi.upiId,
          payeeName: directUpi.payeeName,
          note: directUpi.note,
          upiReference: cleanRef,
        },
      };
    }

    if (order.payment_method === "bank_transfer" || order.payment_method === "custom") {
      const instructions = order.payment_method === "bank_transfer"
        ? String(commerceRow["bank_transfer_instructions"] ?? "")
        : String(commerceRow["custom_method_instructions"] ?? "");
      const methodLabel = order.payment_method === "bank_transfer"
        ? "Bank transfer"
        : String(commerceRow["custom_method_name"] ?? "Manual payment");

      if (!order.duplicate && storeOwner?.id) {
        await Promise.all([
          supabaseAdmin.from("audit_log").insert({
            owner_id: storeOwner.id,
            action: "order.manual_submitted",
            entity: "orders",
            entity_id: order.order_id,
            details: { method: order.payment_method, methodLabel, reference: cleanRef },
          }).then(() => undefined, () => undefined),
          supabaseAdmin.from("audit_log").insert({
            owner_id: storeOwner.id,
            action: "order.stage",
            entity: "orders",
            entity_id: order.order_id,
            details: { stage: "processing", stageLabel: "Processing" },
          }).then(() => undefined, () => undefined),
        ]);
        const { notifyOwnerEvent, checkAndNotifyLowStock } = await import("./notifications.server");
        await Promise.all([
          notifyOrderPlaced(data.slug, `${who.ip}|${who.userAgent}`, data.source ?? "direct"),
          notifyOwnerEvent({
            ownerId: storeOwner.id,
            kind: "new_order",
            title: `New ${methodLabel} Order #${order.order_number}`,
            body: `${data.customer.name} placed ₹${total.toLocaleString("en-IN")} via ${methodLabel}${cleanRef ? ` · Ref: ${cleanRef}` : ""}. Payment stays pending verification until you confirm receipt.`,
            link: `/orders?order=${order.order_id}`,
            sendEmail: true,
            dedupeKey: `manual:${order.order_id}`,
          }),
          checkAndNotifyLowStock(storeOwner.id, data.items.map(i => i.productId)),
        ]);
      }
      return {
        orderId: order.order_id,
        orderNumber: order.order_number,
        total,
        paymentMethod: order.payment_method,
        paymentStatus: "pending",
        trackingToken,
        instructions,
        reference: cleanRef,
      };
    }

    const amountPaise = Math.round(total * 100);
    if (amountPaise <= 0) {
      await supabaseAdmin.rpc("mark_order_payment_failed", { _order_id: order.order_id, _reason: "Zero-amount online orders are not supported." });
      throw new Error("Order amount must be greater than zero for online payment.");
    }

    const { requestOrigin } = await import("./order-alert.server");
    const origin = ((await requestOrigin()) ?? "https://storva.online").replace(/\/$/, "");
    const onlineMethod = order.payment_method as OnlinePaymentMethod;
    const receipt = `ord_${order.order_number}_${order.order_id.slice(0, 8)}`;

    const paypalGw = merchantGateways.find((g) => g.provider === "paypal");
    const razorpayGw = merchantGateways.find((g) => g.provider === "razorpay");
    const phonepeGw = merchantGateways.find((g) => g.provider === "phonepe");
    const cashfreeGw = merchantGateways.find((g) => g.provider === "cashfree");
    const paytmGw = merchantGateways.find((g) => g.provider === "paytm");

    try {
      if (onlineMethod === "paypal" && paypalGw) {
        const ppCurrency = paymentCurrency === "EUR" ? "EUR" : "USD";
        const { paypalOrderId, approveUrl } = await createPayPalCheckoutOrder({
          mode: paypalGw.mode,
          clientId: paypalGw.credentials["clientId"] ?? "",
          clientSecret: paypalGw.credentials["clientSecret"] ?? "",
          referenceId: receipt,
          amount: total,
          currency: ppCurrency,
          returnUrl: `${origin}/shop/${data.slug}?verifying=1&order_id=${order.order_id}&provider=paypal&ref=${encodeURIComponent(order.order_id)}`,
          cancelUrl: `${origin}/shop/${data.slug}?payment_cancelled=1&order_id=${order.order_id}`,
        });
        await attachGatewayOrderSession({
          orderId: order.order_id,
          gatewayOrderId: paypalOrderId,
          provider: "paypal",
          currency: ppCurrency,
        });
        return {
          orderId: order.order_id,
          orderNumber: order.order_number,
          total,
          paymentMethod: onlineMethod,
          paymentStatus: "pending",
          trackingToken,
          provider: "paypal",
          gatewayOrderId: paypalOrderId,
          hostedCheckoutUrl: approveUrl,
        };
      }

      if (onlineMethod !== "paypal" && phonepeGw && !razorpayGw) {
        const merchantOrderId = `${receipt}_${Date.now().toString(36).slice(-4)}`;
        const { redirectUrl } = await createPhonePeCheckoutSession({
          mode: phonepeGw.mode,
          clientId: phonepeGw.credentials["clientId"] ?? "",
          clientSecret: phonepeGw.credentials["clientSecret"] ?? "",
          clientVersion: phonepeGw.credentials["clientVersion"] ?? "1",
          merchantOrderId,
          amountPaise,
          redirectUrl: `${origin}/shop/${data.slug}?verifying=1&order_id=${order.order_id}&provider=phonepe&ref=${encodeURIComponent(merchantOrderId)}`,
        });
        await attachGatewayOrderSession({
          orderId: order.order_id,
          gatewayOrderId: merchantOrderId,
          provider: "phonepe",
          currency: "INR",
        });
        return {
          orderId: order.order_id,
          orderNumber: order.order_number,
          total,
          paymentMethod: onlineMethod,
          paymentStatus: "pending",
          trackingToken,
          provider: "phonepe",
          gatewayOrderId: merchantOrderId,
          hostedCheckoutUrl: redirectUrl,
        };
      }

      if (onlineMethod !== "paypal" && cashfreeGw && !razorpayGw) {
        const cfRef = `${receipt}_${Date.now().toString(36).slice(-4)}`;
        const { paymentSessionId } = await createCashfreeOrderWithCredentials({
          mode: cashfreeGw.mode,
          clientId: cashfreeGw.credentials["clientId"] ?? "",
          clientSecret: cashfreeGw.credentials["clientSecret"] ?? "",
          orderId: cfRef,
          amount: total,
          currency: paymentCurrency,
          customer: {
            id: `cust_${data.customer.phone}`,
            name: data.customer.name,
            phone: data.customer.phone,
            ...(data.customer.email ? { email: data.customer.email } : {}),
          },
          returnUrl: `${origin}/shop/${data.slug}?verifying=1&order_id=${order.order_id}&provider=cashfree&ref=${encodeURIComponent(cfRef)}`,
        });
        await attachGatewayOrderSession({
          orderId: order.order_id,
          gatewayOrderId: cfRef,
          provider: "cashfree",
          currency: paymentCurrency,
        });
        return {
          orderId: order.order_id,
          orderNumber: order.order_number,
          total,
          paymentMethod: onlineMethod,
          paymentStatus: "pending",
          trackingToken,
          provider: "cashfree",
          gatewayOrderId: cfRef,
          cashfreeSessionId: paymentSessionId,
          cashfreeMode: cashfreeGw.mode,
        };
      }

      if (onlineMethod !== "paypal" && paytmGw && !razorpayGw) {
        const paytmOrderId = `${receipt}_${Date.now().toString(36).slice(-4)}`;
        const { txnToken, host } = await createPaytmTxnToken({
          mode: paytmGw.mode,
          mid: paytmGw.credentials["mid"] ?? "",
          merchantKey: paytmGw.credentials["merchantKey"] ?? "",
          ...(paytmGw.credentials["websiteName"] ? { websiteName: paytmGw.credentials["websiteName"] } : {}),
          orderId: paytmOrderId,
          amount: total,
          currency: paymentCurrency,
          custId: `cust_${data.customer.phone}`,
          callbackUrl: `${origin}/shop/${data.slug}?verifying=1&order_id=${order.order_id}&provider=paytm&ref=${encodeURIComponent(paytmOrderId)}`,
        });
        await attachGatewayOrderSession({
          orderId: order.order_id,
          gatewayOrderId: paytmOrderId,
          provider: "paytm",
          currency: paymentCurrency,
        });
        return {
          orderId: order.order_id,
          orderNumber: order.order_number,
          total,
          paymentMethod: onlineMethod,
          paymentStatus: "pending",
          trackingToken,
          provider: "paytm",
          gatewayOrderId: paytmOrderId,
          paytmTxnToken: txnToken,
          paytmHost: host,
          paytmMid: paytmGw.credentials["mid"] ?? "",
          amount: total.toFixed(2),
        };
      }

      // Razorpay (merchant credentials first, platform env fallback)
      const merchantRzKeyId = razorpayGw?.credentials["keyId"] ?? "";
      const merchantRzSecret = razorpayGw?.credentials["keySecret"] ?? "";
      const rzCurrency = onlineMethod === "international" ? paymentCurrency : "INR";
      let razorpayOrderId = order.razorpay_order_id ?? null;
      const activeKeyId = merchantRzKeyId || keys?.keyId || "";
      if (!razorpayOrderId) {
        const rzOrder = merchantRzKeyId && merchantRzSecret
          ? await createRazorpayOrderWithCredentials({
              keyId: merchantRzKeyId,
              keySecret: merchantRzSecret,
              amountPaise,
              currency: rzCurrency,
              receipt,
              captureAutomatic,
              notes: {
                storva_order_id: order.order_id,
                order_number: String(order.order_number),
                slug: data.slug,
                payment_method: onlineMethod,
              },
            })
          : await createRazorpayOrder({
              amountPaise,
              receipt,
              notes: {
                storva_order_id: order.order_id,
                order_number: String(order.order_number),
                slug: data.slug,
                payment_method: onlineMethod,
              },
            });
        razorpayOrderId = rzOrder.id;
        await attachGatewayOrderSession({
          orderId: order.order_id,
          gatewayOrderId: razorpayOrderId,
          provider: "razorpay",
          currency: rzCurrency,
        });
      }
      return {
        orderId: order.order_id,
        orderNumber: order.order_number,
        total,
        paymentMethod: onlineMethod,
        paymentStatus: "pending",
        trackingToken,
        provider: "razorpay",
        razorpayOrderId,
        razorpayKeyId: activeKeyId,
        amountPaise,
      };
    } catch (err) {
      await supabaseAdmin.rpc("mark_order_payment_failed", {
        _order_id: order.order_id,
        _reason: err instanceof Error ? err.message : "Could not initialize online payment.",
      });
      throw new Error(err instanceof Error && err.message ? err.message : "Could not start online payment. Please try again.");
    }
  });

/** Public: verifies Razorpay signature + server payment status before marking an order paid. */
export const verifyStorefrontPayment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    orderId: z.string().uuid(),
    razorpayOrderId: z.string().min(1).max(120),
    razorpayPaymentId: z.string().min(1).max(120),
    razorpaySignature: z.string().min(1).max(256),
    source: z.string().max(60).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("checkout", `verify:${data.orderId}:${who.ip}`))) {
      throw new Error("Too many verification attempts. Wait a moment and try again.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: order, error }, { data: ownerProfile }] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("id, owner_id, order_number, total, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, status")
        .eq("id", data.orderId)
        .single(),
      supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("store_slug", data.slug)
        .maybeSingle(),
    ]);
    if (error || !order) throw new Error("Order not found.");
    if (!ownerProfile || order.owner_id !== ownerProfile.id) {
      throw new Error("Order does not belong to this store.");
    }
    if (order.payment_method === "cod" || order.razorpay_order_id !== data.razorpayOrderId) {
      throw new Error("Order payment reference mismatch.");
    }

    const { razorpayKeys, verifyRazorpayOrderSignature, fetchRazorpayPayment, captureRazorpayPayment } = await import("./razorpay.server");
    const { getMerchantActiveGateways } = await import("./payment-gateways.server");
    const merchantGateways = await getMerchantActiveGateways(ownerProfile.id).catch(() => []);
    const merchantRz = merchantGateways.find((g) => g.provider === "razorpay");
    const creds = merchantRz?.credentials["keyId"] && merchantRz?.credentials["keySecret"]
      ? { keyId: merchantRz.credentials["keyId"], keySecret: merchantRz.credentials["keySecret"] }
      : razorpayKeys();
    if (!creds) throw new Error("Online payments are not configured.");

    const sigOk = await verifyRazorpayOrderSignature(data.razorpayOrderId, data.razorpayPaymentId, data.razorpaySignature, creds.keySecret);
    if (!sigOk) throw new Error("Payment verification failed (invalid signature).");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const metaRes = await (supabaseAdmin as any)
      .from("orders")
      .select("tracking_token, payment_currency")
      .eq("id", order.id)
      .maybeSingle();
    const trackingToken = !metaRes.error && typeof metaRes.data?.tracking_token === "string" ? metaRes.data.tracking_token : "";
    const expectedCurrency = !metaRes.error && typeof metaRes.data?.payment_currency === "string" && metaRes.data.payment_currency
      ? metaRes.data.payment_currency.toUpperCase()
      : "INR";

    const onlineMethod = order.payment_method as OnlinePaymentMethod;
    if (order.payment_status === "paid" && order.razorpay_payment_id === data.razorpayPaymentId) {
      return { orderId: order.id, orderNumber: order.order_number ?? 0, total: Number(order.total), paymentMethod: onlineMethod, paymentStatus: "paid" as const, razorpayPaymentId: data.razorpayPaymentId, trackingToken };
    }

    const { alertPaymentIssue } = await import("./payment-logging.server");
    let payment = await fetchRazorpayPayment(data.razorpayPaymentId, creds);
    if (payment.order_id !== data.razorpayOrderId) {
      await alertPaymentIssue({
        ownerId: ownerProfile.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider: "razorpay",
        eventType: "payment.mismatch_order",
        title: `Payment mismatch flagged on Order #${order.order_number ?? ""}`,
        body: `Payment ${payment.id} order_id did not match order's Razorpay session ${data.razorpayOrderId}.`,
        dedupeKey: `mismatch:${order.id}:${payment.id}`,
        gatewayOrderId: data.razorpayOrderId,
        gatewayPaymentId: payment.id,
      });
      throw new Error("Payment does not belong to this order.");
    }
    const expectedPaise = Math.round(Number(order.total) * 100);
    if (payment.amount !== expectedPaise || (payment.currency && payment.currency.toUpperCase() !== expectedCurrency)) {
      await alertPaymentIssue({
        ownerId: ownerProfile.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider: "razorpay",
        eventType: "payment.mismatch_amount",
        title: `Amount/currency mismatch on Order #${order.order_number ?? ""}`,
        body: `Expected ${expectedPaise} ${expectedCurrency}, gateway reported ${payment.amount} ${payment.currency}.`,
        dedupeKey: `amt_mismatch:${order.id}:${payment.id}`,
        amount: payment.amount / 100,
        currency: payment.currency,
        gatewayOrderId: data.razorpayOrderId,
        gatewayPaymentId: payment.id,
      });
      throw new Error("Payment amount or currency mismatch.");
    }
    if (payment.status === "authorized") {
      payment = await captureRazorpayPayment(payment.id, expectedPaise, payment.currency || expectedCurrency, creds);
    }
    if (payment.status === "failed") {
      await supabaseAdmin.rpc("mark_order_payment_failed", {
        _order_id: order.id,
        _reason: payment.error_description ?? "Online payment failed.",
        _razorpay_payment_id: payment.id,
      });
      throw new Error(payment.error_description ?? "Online payment failed.");
    }
    if (payment.status !== "captured" && payment.status !== "refunded") {
      throw new Error("Confirming your payment, do not pay again. Check your order status shortly.");
    }

    const { data: marked, error: markErr } = await supabaseAdmin.rpc("mark_order_payment_paid", {
      _order_id: order.id,
      _razorpay_payment_id: payment.id,
      _razorpay_order_id: data.razorpayOrderId,
    });
    if (markErr) throw new Error("Could not record payment confirmation.");
    const res = marked as {
      already_paid: boolean;
      needs_refund: boolean;
      duplicate_payment?: boolean;
      refund_payment_id?: string | null;
    };

    if (res.duplicate_payment && res.refund_payment_id) {
      try {
        const { issueGatewayRefund } = await import("./refund-flow.server");
        await issueGatewayRefund({
          orderId: order.id,
          amount: expectedPaise / 100,
          paymentId: res.refund_payment_id,
          provider: "razorpay",
          reason: "Auto refund: duplicate payment on already paid order",
          gatewayReason: "Order was already paid",
          idempotencyKey: `dup_${res.refund_payment_id}`,
          source: "auto",
        });
      } catch (e) { console.error("Duplicate payment auto refund failed", e); }
      await alertPaymentIssue({
        ownerId: ownerProfile.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider: "razorpay",
        eventType: "payment.duplicate_refunded",
        title: `Duplicate payment refunded on Order #${order.order_number ?? ""}`,
        body: `A second Razorpay payment (${res.refund_payment_id}) arrived for an already paid order and was queued for refund.`,
        dedupeKey: `dup:${order.id}:${res.refund_payment_id}`,
        amount: expectedPaise / 100,
        currency: expectedCurrency,
        gatewayPaymentId: res.refund_payment_id,
      });
      throw new Error("This order was already paid earlier. The extra payment is being refunded automatically.");
    }

    if (res.needs_refund) {
      try {
        const { issueGatewayRefund } = await import("./refund-flow.server");
        await issueGatewayRefund({
          orderId: order.id,
          amount: expectedPaise / 100,
          paymentId: payment.id,
          provider: "razorpay",
          reason: "Auto refund: late payment on cancelled/expired order",
          gatewayReason: "Order expired before payment completed",
          idempotencyKey: `late_${payment.id}`,
          source: "auto",
        });
      } catch (e) { console.error("Auto refund failed; merchant must refund manually", e); }
      await alertPaymentIssue({
        ownerId: ownerProfile.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider: "razorpay",
        eventType: "payment.late_refunded",
        title: `Late payment auto-refunded on Order #${order.order_number ?? ""}`,
        body: `Payment ${payment.id} succeeded after Order #${order.order_number ?? ""} expired/cancelled; auto-refund initiated.`,
        dedupeKey: `late:${order.id}:${payment.id}`,
        amount: expectedPaise / 100,
        currency: expectedCurrency,
        gatewayPaymentId: payment.id,
      });
      throw new Error("This order expired or was cancelled before payment completed. A refund will be processed automatically.");
    }
    if (order.status === "pending") {
      const nowIso = new Date().toISOString();
      await Promise.all([
        supabaseAdmin
          .from("orders")
          .update({ status: "confirmed", confirmed_at: nowIso, updated_at: nowIso })
          .eq("id", order.id)
          .eq("status", "pending")
          .then(() => undefined, () => undefined),
        supabaseAdmin.from("audit_log").insert({
          owner_id: ownerProfile.id,
          action: "order.stage",
          entity: "orders",
          entity_id: order.id,
          details: { stage: "processing", stageLabel: "Confirmed · Processing" },
        }).then(() => undefined, () => undefined),
      ]);
    }
    if (!res.already_paid) {
      await notifyOrderPlaced(data.slug, `${who.ip}|${who.userAgent}`, data.source ?? "direct");
      const { notifyOwnerEvent, checkAndNotifyLowStock } = await import("./notifications.server");
      await notifyOwnerEvent({
        ownerId: ownerProfile.id,
        kind: "payment_update",
        title: `Payment received for Order #${order.order_number ?? ""}`,
        body: `₹${Number(order.total).toLocaleString("en-IN")} via ${onlineMethod.toUpperCase()} verified cleanly (Payment ID: ${payment.id}).`,
        link: `/orders?order=${order.id}`,
        sendEmail: true,
        dedupeKey: `pay:${order.id}:${payment.id}`,
      });
      const { data: items } = await supabaseAdmin.from("order_items").select("product_id").eq("order_id", order.id);
      const ids = (items ?? []).map(i => i.product_id).filter((v): v is string => typeof v === "string");
      await checkAndNotifyLowStock(ownerProfile.id, ids);
    }

    return {
      orderId: order.id,
      orderNumber: order.order_number ?? 0,
      total: Number(order.total),
      paymentMethod: onlineMethod,
      paymentStatus: "paid" as const,
      razorpayPaymentId: payment.id,
      trackingToken,
    };
  });

/** Public: server-side verification for redirect/hosted gateway checkouts (PhonePe v2, Cashfree, PayPal, Paytm). */
export const verifyHostedPaymentReturn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    orderId: z.string().uuid(),
    provider: z.enum(["phonepe", "cashfree", "paypal", "paytm"]),
    gatewayOrderId: z.string().max(160).optional().default(""),
    source: z.string().max(60).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("checkout", `hosted_verify:${data.orderId}:${who.ip}`))) {
      throw new Error("Too many verification attempts. Please wait a moment.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: order, error }, { data: ownerProfile }] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("id, owner_id, order_number, total, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, status")
        .eq("id", data.orderId)
        .single(),
      supabaseAdmin.from("profiles").select("id").eq("store_slug", data.slug).maybeSingle(),
    ]);
    if (error || !order || !ownerProfile || order.owner_id !== ownerProfile.id) {
      throw new Error("Order not found at this store.");
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tokRes = await (supabaseAdmin as any)
      .from("orders")
      .select("tracking_token, payment_currency")
      .eq("id", order.id)
      .maybeSingle();
    const trackingToken = !tokRes.error && typeof tokRes.data?.tracking_token === "string" ? tokRes.data.tracking_token : "";
    const expectedCurrency = !tokRes.error && typeof tokRes.data?.payment_currency === "string" && tokRes.data.payment_currency
      ? tokRes.data.payment_currency.toUpperCase()
      : data.provider === "paypal"
        ? "USD"
        : "INR";

    const onlineMethod = order.payment_method as OnlinePaymentMethod;
    if (order.payment_status === "paid") {
      return {
        status: "paid" as const,
        orderId: order.id,
        orderNumber: order.order_number ?? 0,
        total: Number(order.total),
        paymentMethod: onlineMethod,
        trackingToken,
        gatewayPaymentId: order.razorpay_payment_id ?? "",
      };
    }

    const expectedOrderRef = order.razorpay_order_id ?? "";
    if (!expectedOrderRef) {
      throw new Error("No payment session is attached to this order.");
    }
    if (data.gatewayOrderId && data.provider !== "paypal" && data.gatewayOrderId !== expectedOrderRef) {
      throw new Error("Order payment reference mismatch.");
    }

    const {
      getMerchantProviderConfig,
      checkPhonePeOrderStatus,
      verifyCashfreeOrderStatus,
      capturePayPalOrder,
      checkPaytmOrderStatus,
    } = await import("./payment-gateways.server");
    const gw = await getMerchantProviderConfig(ownerProfile.id, data.provider).catch(() => null);
    if (!gw) throw new Error("Payment provider configuration could not be loaded for this order.");

    const { alertPaymentIssue } = await import("./payment-logging.server");
    let outcome: "PAID" | "FAILED" | "PENDING" = "PENDING";
    let paymentRef = expectedOrderRef;

    if (data.provider === "phonepe") {
      const check = await checkPhonePeOrderStatus({
        mode: gw.mode,
        clientId: gw.credentials["clientId"] ?? "",
        clientSecret: gw.credentials["clientSecret"] ?? "",
        clientVersion: gw.credentials["clientVersion"] ?? "1",
        merchantOrderId: expectedOrderRef,
      });
      if (check.state === "COMPLETED") {
        const expectedPaise = Math.round(Number(order.total) * 100);
        if (typeof check.amountPaise === "number" && check.amountPaise !== expectedPaise) {
          await alertPaymentIssue({
            ownerId: ownerProfile.id,
            orderId: order.id,
            orderNumber: order.order_number,
            provider: "phonepe",
            eventType: "payment.mismatch_amount",
            title: `Amount mismatch on Order #${order.order_number ?? ""}`,
            body: `Expected ${expectedPaise} paise, PhonePe reported ${check.amountPaise} paise.`,
            dedupeKey: `amt_mismatch:${order.id}`,
          });
          throw new Error("Payment amount mismatch.");
        }
        outcome = "PAID";
        paymentRef = check.transactionId ?? expectedOrderRef;
      } else if (check.state === "FAILED") {
        outcome = "FAILED";
      }
    } else if (data.provider === "cashfree") {
      const check = await verifyCashfreeOrderStatus({
        mode: gw.mode,
        clientId: gw.credentials["clientId"] ?? "",
        clientSecret: gw.credentials["clientSecret"] ?? "",
        orderId: expectedOrderRef,
      });
      if (check.status === "PAID") {
        if (
          (typeof check.amount === "number" && Math.abs(check.amount - Number(order.total)) > 0.05) ||
          (check.currency && check.currency !== expectedCurrency)
        ) {
          await alertPaymentIssue({
            ownerId: ownerProfile.id,
            orderId: order.id,
            orderNumber: order.order_number,
            provider: "cashfree",
            eventType: "payment.mismatch_amount",
            title: `Amount/currency mismatch on Order #${order.order_number ?? ""}`,
            body: `Expected ${Number(order.total)} ${expectedCurrency}, Cashfree reported ${check.amount} ${check.currency}.`,
            dedupeKey: `amt_mismatch:${order.id}`,
          });
          throw new Error("Payment amount or currency mismatch.");
        }
        outcome = "PAID";
        paymentRef = check.cfPaymentId ?? expectedOrderRef;
      } else if (check.status === "FAILED") {
        outcome = "FAILED";
      }
    } else if (data.provider === "paypal") {
      const cap = await capturePayPalOrder({
        mode: gw.mode,
        clientId: gw.credentials["clientId"] ?? "",
        clientSecret: gw.credentials["clientSecret"] ?? "",
        paypalOrderId: expectedOrderRef,
      });
      if (cap.status === "COMPLETED") {
        if (
          (typeof cap.amount === "number" && Math.abs(cap.amount - Number(order.total)) > 0.05) ||
          (cap.currency && cap.currency !== expectedCurrency)
        ) {
          await alertPaymentIssue({
            ownerId: ownerProfile.id,
            orderId: order.id,
            orderNumber: order.order_number,
            provider: "paypal",
            eventType: "payment.mismatch_amount",
            title: `Amount/currency mismatch on Order #${order.order_number ?? ""}`,
            body: `Expected ${Number(order.total)} ${expectedCurrency}, PayPal reported ${cap.amount} ${cap.currency}.`,
            dedupeKey: `amt_mismatch:${order.id}`,
          });
          throw new Error("Payment amount or currency mismatch.");
        }
        outcome = "PAID";
        paymentRef = cap.captureId ?? expectedOrderRef;
      } else if (cap.status === "FAILED") {
        outcome = "FAILED";
      }
    } else if (data.provider === "paytm") {
      const check = await checkPaytmOrderStatus({
        mode: gw.mode,
        mid: gw.credentials["mid"] ?? "",
        merchantKey: gw.credentials["merchantKey"] ?? "",
        orderId: expectedOrderRef,
      });
      if (check.status === "TXN_SUCCESS") {
        if (
          (typeof check.amount === "number" && Math.abs(check.amount - Number(order.total)) > 0.05) ||
          (check.currency && check.currency !== expectedCurrency)
        ) {
          await alertPaymentIssue({
            ownerId: ownerProfile.id,
            orderId: order.id,
            orderNumber: order.order_number,
            provider: "paytm",
            eventType: "payment.mismatch_amount",
            title: `Amount/currency mismatch on Order #${order.order_number ?? ""}`,
            body: `Expected ${Number(order.total)} ${expectedCurrency}, Paytm reported ${check.amount} ${check.currency}.`,
            dedupeKey: `amt_mismatch:${order.id}`,
          });
          throw new Error("Payment amount or currency mismatch.");
        }
        outcome = "PAID";
        paymentRef = check.txnId ?? expectedOrderRef;
      } else if (check.status === "TXN_FAILURE") {
        outcome = "FAILED";
      }
    }

    if (outcome === "FAILED") {
      await supabaseAdmin.rpc("mark_order_payment_failed", {
        _order_id: order.id,
        _reason: `${data.provider} reported payment failed or cancelled.`,
      });
      return {
        status: "failed" as const,
        orderId: order.id,
        orderNumber: order.order_number ?? 0,
        total: Number(order.total),
        paymentMethod: onlineMethod,
        trackingToken,
      };
    }

    if (outcome === "PENDING") {
      return {
        status: "pending" as const,
        orderId: order.id,
        orderNumber: order.order_number ?? 0,
        total: Number(order.total),
        paymentMethod: onlineMethod,
        trackingToken,
      };
    }

    const { data: marked, error: markErr } = await supabaseAdmin.rpc("mark_order_payment_paid", {
      _order_id: order.id,
      _razorpay_payment_id: paymentRef,
      _razorpay_order_id: expectedOrderRef,
    });
    if (markErr) throw new Error("Could not record payment confirmation.");
    const res = marked as {
      already_paid: boolean;
      needs_refund: boolean;
      duplicate_payment?: boolean;
      refund_payment_id?: string | null;
    };
    if (res.duplicate_payment && res.refund_payment_id) {
      try {
        const { issueGatewayRefund } = await import("./refund-flow.server");
        await issueGatewayRefund({
          orderId: order.id,
          amount: Number(order.total),
          paymentId: res.refund_payment_id,
          provider: data.provider,
          reason: "Auto refund: duplicate payment on already paid order",
          gatewayReason: "Order already paid",
          idempotencyKey: `dup_${res.refund_payment_id}`,
          source: "auto",
        });
      } catch (e) { console.error("Duplicate payment auto refund failed", e); }
      await alertPaymentIssue({
        ownerId: ownerProfile.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider: data.provider,
        eventType: "payment.duplicate_refunded",
        title: `Duplicate payment refunded on Order #${order.order_number ?? ""}`,
        body: `A second ${data.provider.toUpperCase()} payment (${res.refund_payment_id}) arrived for an already paid order and was refunded.`,
        dedupeKey: `dup:${order.id}:${res.refund_payment_id}`,
        amount: Number(order.total),
        currency: expectedCurrency,
        gatewayPaymentId: res.refund_payment_id,
      });
      throw new Error("This order was already paid. The extra payment will be refunded automatically.");
    }
    if (res.needs_refund) {
      try {
        const { issueGatewayRefund } = await import("./refund-flow.server");
        await issueGatewayRefund({
          orderId: order.id,
          amount: Number(order.total),
          paymentId: paymentRef,
          provider: data.provider,
          reason: "Auto refund: late payment on cancelled/expired order",
          gatewayReason: "Order expired before payment completed",
          idempotencyKey: `late_${paymentRef}`,
          source: "auto",
        });
      } catch (e) { console.error("Auto refund failed; merchant must refund manually", e); }
      await alertPaymentIssue({
        ownerId: ownerProfile.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider: data.provider,
        eventType: "payment.late_refunded",
        title: `Late payment auto-refunded on Order #${order.order_number ?? ""}`,
        body: `Payment ${paymentRef} via ${data.provider.toUpperCase()} succeeded after Order #${order.order_number ?? ""} expired/cancelled; auto-refund initiated.`,
        dedupeKey: `late:${order.id}:${paymentRef}`,
        amount: Number(order.total),
        currency: expectedCurrency,
        gatewayPaymentId: paymentRef,
      });
      throw new Error("This order expired before payment completed. A refund will be processed automatically.");
    }

    if (order.status === "pending") {
      const nowIso = new Date().toISOString();
      await Promise.all([
        supabaseAdmin
          .from("orders")
          .update({ status: "confirmed", confirmed_at: nowIso, updated_at: nowIso })
          .eq("id", order.id)
          .eq("status", "pending")
          .then(() => undefined, () => undefined),
        supabaseAdmin.from("audit_log").insert({
          owner_id: ownerProfile.id,
          action: "order.stage",
          entity: "orders",
          entity_id: order.id,
          details: { stage: "processing", stageLabel: "Confirmed · Processing" },
        }).then(() => undefined, () => undefined),
      ]);
    }

    if (!res.already_paid) {
      await notifyOrderPlaced(data.slug, `${who.ip}|${who.userAgent}`, data.source ?? "direct");
      const { notifyOwnerEvent, checkAndNotifyLowStock } = await import("./notifications.server");
      await notifyOwnerEvent({
        ownerId: ownerProfile.id,
        kind: "payment_update",
        title: `Payment received for Order #${order.order_number ?? ""}`,
        body: `₹${Number(order.total).toLocaleString("en-IN")} via ${data.provider.toUpperCase()} confirmed (Ref: ${paymentRef}).`,
        link: `/orders?order=${order.id}`,
        sendEmail: true,
        dedupeKey: `pay:${order.id}:${paymentRef}`,
      });
      const { data: items } = await supabaseAdmin.from("order_items").select("product_id").eq("order_id", order.id);
      const ids = (items ?? []).map(i => i.product_id).filter((v): v is string => typeof v === "string");
      await checkAndNotifyLowStock(ownerProfile.id, ids);
    }

    return {
      status: "paid" as const,
      orderId: order.id,
      orderNumber: order.order_number ?? 0,
      total: Number(order.total),
      paymentMethod: onlineMethod,
      trackingToken,
      gatewayPaymentId: paymentRef,
    };
  });

/** Public: records a failed/abandoned online attempt after checking gateway so captured payments are never falsely failed. */
export const failStorefrontPayment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    orderId: z.string().uuid(),
    razorpayOrderId: z.string().min(1).max(160),
    razorpayPaymentId: z.string().max(160).optional(),
    reason: z.string().max(300).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("checkout", `fail:${data.orderId}:${who.ip}`))) {
      return { status: "ignored" as const };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, owner_id, order_number, total, payment_method, payment_status, razorpay_order_id")
      .eq("id", data.orderId)
      .single();
    if (!order || order.payment_method === "cod" || order.razorpay_order_id !== data.razorpayOrderId) {
      return { status: "ignored" as const };
    }
    if (order.payment_status === "paid" || order.payment_status === "refunded") {
      return { status: "already_paid" as const, orderNumber: order.order_number ?? 0, total: Number(order.total) };
    }

    try {
      const { razorpayKeys, fetchRazorpayOrderPayments } = await import("./razorpay.server");
      const { getMerchantActiveGateways } = await import("./payment-gateways.server");
      const merchantGateways = order.owner_id ? await getMerchantActiveGateways(order.owner_id).catch(() => []) : [];
      const merchantRz = merchantGateways.find((g) => g.provider === "razorpay");
      const creds = merchantRz?.credentials["keyId"] && merchantRz?.credentials["keySecret"]
        ? { keyId: merchantRz.credentials["keyId"], keySecret: merchantRz.credentials["keySecret"] }
        : razorpayKeys();
      if (creds && data.razorpayOrderId.startsWith("order_")) {
        const payments = await fetchRazorpayOrderPayments(data.razorpayOrderId, creds);
        const captured = payments.find(p => p.status === "captured");
        if (captured) {
          await supabaseAdmin.rpc("mark_order_payment_paid", {
            _order_id: order.id,
            _razorpay_payment_id: captured.id,
            _razorpay_order_id: data.razorpayOrderId,
          });
          return { status: "captured" as const, orderNumber: order.order_number ?? 0, total: Number(order.total) };
        }
        if (payments.some(p => p.status === "created" || p.status === "authorized")) return { status: "ignored" as const };
      }
    } catch {
      return { status: "ignored" as const };
    }

    await supabaseAdmin.rpc("mark_order_payment_failed", {
      _order_id: order.id,
      _reason: data.reason ?? "Payment was not completed.",
      ...(data.razorpayPaymentId ? { _razorpay_payment_id: data.razorpayPaymentId } : {}),
    });
    return { status: "failed" as const };
  });

const trackSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/),
  event: z.enum(["view", "product_view", "add_to_cart", "checkout_start"]),
  source: z.string().trim().max(60).regex(/^[\w.-]*$/).default("direct"),
  path: z.string().max(200).regex(/^\/[\w./-]*$/).default("/"),
  productId: z.string().uuid().optional(),
  isOwnerPreview: z.boolean().optional().default(false),
  accessToken: z.string().max(4096).optional(),
});

async function resolveOptionalAuthenticatedUserId(accessToken?: string): Promise<string | null> {
  try {
    let token = accessToken?.trim() ?? "";
    if (!token) {
      const { getRequest } = await import("@tanstack/react-start/server");
      const authHeader = getRequest()?.headers?.get("authorization");
      if (authHeader?.startsWith("Bearer ")) token = authHeader.slice(7).trim();
    }
    if (!token || token.split(".").length !== 3) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

/** Public, cookie-less visit tracking: the visitor id is a daily-rotating hash; no IP or cookie is stored.
 * Store owner sessions and dashboard/customizer preview sessions are excluded so owners never inflate live/total visitors.
 */
export const trackStoreEvent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => trackSchema.parse(input))
  .handler(async ({ data }) => {
    const { shouldSkipVisitorTracking } = await import("./report-rules");
    if (shouldSkipVisitorTracking({ isOwnerPreview: data.isOwnerPreview })) {
      return { ok: true, skipped: "preview" as const };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [authenticatedUserId, { data: storeOwner }] = await Promise.all([
      resolveOptionalAuthenticatedUserId(data.accessToken),
      supabaseAdmin.from("profiles").select("id").eq("store_slug", data.slug).maybeSingle(),
    ]);
    if (
      shouldSkipVisitorTracking({
        isOwnerPreview: data.isOwnerPreview,
        authenticatedUserId,
        storeOwnerId: storeOwner?.id ?? null,
      })
    ) {
      return { ok: true, skipped: "owner" as const };
    }
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("track", who.ip))) return { ok: false };
    const { error } = await supabaseAdmin.rpc("track_store_event", { _slug: data.slug, _fingerprint: `${who.ip}|${who.userAgent}`, _event: data.event, _source: data.source || "direct", _path: data.path, ...(data.productId ? { _product: data.productId } : {}) });
    return { ok: !error };
  });

export const getStoreSettings = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const [{ data, error }, themeRes, customDomainRes, domainAuditRes] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("store_name, store_slug, order_alerts")
        .eq("id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("store_themes")
        .select("draft, published")
        .eq("owner_id", context.userId)
        .maybeSingle()
        .then((r) => r, () => ({ data: null, error: null })),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (context.supabase as any)
        .from("profiles")
        .select("custom_domain")
        .eq("id", context.userId)
        .maybeSingle()
        .then(
          (r: { data?: { custom_domain?: string | null } | null; error?: unknown }) => r,
          () => ({ data: null, error: null }),
        ),
      context.supabase
        .from("audit_log")
        .select("details")
        .eq("owner_id", context.userId)
        .eq("entity", "store_custom_domain")
        .eq("action", "custom_domain.updated")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
        .then((r) => r, () => ({ data: null, error: null })),
    ]);
    if (error) throw new Error(dbSetupHint(error, "Could not load your store settings."));
    const { gmailConfigured } = await import("./gmail.server");
    const { parseTheme } = await import("./theme-rules");
    const { signImages } = await import("./images.server");
    const email = typeof context.claims.email === "string" ? context.claims.email : null;
    const theme = parseTheme(themeRes?.data?.draft ?? themeRes?.data?.published);
    const logoPath = theme.header.logoPath || "";
    const signed = logoPath ? await signImages([logoPath]).catch(() => ({} as Record<string, string>)) : {};
    const logoUrl = logoPath ? (signed[logoPath] ?? null) : null;

    const colDomain =
      !customDomainRes?.error && typeof customDomainRes?.data?.custom_domain === "string"
        ? customDomainRes.data.custom_domain.trim().toLowerCase()
        : "";
    const auditDet = (domainAuditRes?.data?.details ?? null) as Record<string, unknown> | null;
    const auditDomain =
      auditDet && typeof auditDet["customDomain"] === "string"
        ? auditDet["customDomain"].trim().toLowerCase()
        : "";
    const customDomain = colDomain || auditDomain || "";

    if (!data) {
      // Auto-heal accounts whose profile row was not seeded yet (e.g., signup before trigger was installed).
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const defaultSlug = `store-${context.userId.replace(/-/g, "").slice(0, 8)}`;
      const { data: healed } = await supabaseAdmin
        .from("profiles")
        .upsert(
          { id: context.userId, store_name: "My Store", store_slug: defaultSlug, order_alerts: true },
          { onConflict: "id" },
        )
        .select("store_name, store_slug, order_alerts")
        .maybeSingle();
      return {
        store_name: healed?.store_name ?? "My Store",
        store_slug: (healed?.store_slug ?? defaultSlug) as string | null,
        order_alerts: healed?.order_alerts ?? true,
        customDomain,
        alertEmail: email,
        gmailConfigured: gmailConfigured(),
        logoPath,
        logoUrl,
      };
    }
    return { ...data, customDomain, alertEmail: email, gmailConfigured: gmailConfigured(), logoPath, logoUrl };
  });

export const saveStoreLogo = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        logoPath: z.union([
          z.literal(""),
          z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/, "Invalid logo image path."),
        ]),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { isOwnImagePath, signImages } = await import("./images.server");
    if (data.logoPath && !isOwnImagePath(data.logoPath, context.userId)) {
      throw new Error("Logo image must belong to your own store.");
    }
    const { parseTheme } = await import("./theme-rules");
    const { data: existing } = await context.supabase
      .from("store_themes")
      .select("draft, published, published_at")
      .eq("owner_id", context.userId)
      .maybeSingle();

    const draftTheme = parseTheme(existing?.draft ?? existing?.published);
    const nextDraft = {
      ...draftTheme,
      header: {
        ...draftTheme.header,
        logoPath: data.logoPath,
        showLogo: Boolean(data.logoPath),
      },
    };

    const now = new Date().toISOString();
    const payload: Record<string, unknown> = {
      owner_id: context.userId,
      draft: nextDraft as unknown as Json,
      updated_at: now,
    };

    if (existing?.published) {
      const pubTheme = parseTheme(existing.published);
      payload["published"] = {
        ...pubTheme,
        header: {
          ...pubTheme.header,
          logoPath: data.logoPath,
          showLogo: Boolean(data.logoPath),
        },
      } as unknown as Json;
    }

    const { error } = await context.supabase
      .from("store_themes")
      .upsert(payload as never, { onConflict: "owner_id" });
    if (error) throw new Error(dbSetupHint(error, "Could not save store logo."));

    const urls = data.logoPath ? await signImages([data.logoPath]).catch(() => ({} as Record<string, string>)) : {};
    return {
      ok: true,
      logoPath: data.logoPath,
      logoUrl: data.logoPath ? (urls[data.logoPath] ?? null) : null,
    };
  });

export const updateStoreSettings = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => storeSettingsSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { isValidStoreSlug } = await import("./domain-rules");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cleanSlug = data.storeSlug.trim().toLowerCase();
    const validSlug = isValidStoreSlug(cleanSlug);
    if (!validSlug.ok) throw new Error(validSlug.reason);

    const { data: takenByOther } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", cleanSlug)
      .neq("id", context.userId)
      .maybeSingle();
    if (takenByOther?.id) {
      throw new Error("That store link is already taken by another store. Click Suggest for a free link.");
    }

    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", context.userId)
      .maybeSingle();

    const payload = {
      store_name: data.storeName.trim(),
      store_slug: cleanSlug,
      order_alerts: data.orderAlerts,
    };

    let error: { code?: string; message?: string } | null = null;
    if (existingProfile?.id) {
      ({ error } = await context.supabase
        .from("profiles")
        .update(payload)
        .eq("id", context.userId));
      if (error && error.code === "42501") {
        ({ error } = await supabaseAdmin
          .from("profiles")
          .update(payload)
          .eq("id", context.userId));
      }
    } else {
      ({ error } = await context.supabase
        .from("profiles")
        .upsert({ id: context.userId, ...payload }, { onConflict: "id" }));
      if (error && error.code === "42501") {
        ({ error } = await supabaseAdmin
          .from("profiles")
          .upsert({ id: context.userId, ...payload }, { onConflict: "id" }));
      }
    }
    if (error) {
      throw new Error(
        error.code === "23505"
          ? "That store link is already taken by another store. Click Suggest for a free link."
          : dbSetupHint(error, "Could not save your store settings."),
      );
    }
    const { ensureInitialPublishedTheme } = await import("./onboarding.functions");
    await ensureInitialPublishedTheme(context.userId).catch(() => undefined);
    return { ok: true, storeSlug: cleanSlug };
  });

export const saveCustomDomain = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        customDomain: z.string().trim().max(255),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { normalizeCustomDomain } = await import("./domain-rules");
    const { invalidateCustomDomainCache } = await import("./custom-domain.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const parsed = normalizeCustomDomain(data.customDomain);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    const cleanDomain = parsed.domain;

    if (cleanDomain) {
      // Check uniqueness on profiles.custom_domain when column exists
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dupProf = await (supabaseAdmin as any)
        .from("profiles")
        .select("id")
        .ilike("custom_domain", cleanDomain)
        .neq("id", context.userId)
        .limit(1);
      if (!dupProf.error && Array.isArray(dupProf.data) && dupProf.data.length > 0) {
        throw new Error("That custom domain is already connected to another STORVA store.");
      }

      // Check fallback audit_log records across owners
      const dupAudit = await supabaseAdmin
        .from("audit_log")
        .select("owner_id, details")
        .eq("entity", "store_custom_domain")
        .eq("action", "custom_domain.updated")
        .neq("owner_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (!dupAudit.error && Array.isArray(dupAudit.data)) {
        const seen = new Set<string>();
        for (const row of dupAudit.data) {
          if (seen.has(row.owner_id)) continue;
          seen.add(row.owner_id);
          const det = (row.details ?? {}) as Record<string, unknown>;
          const d = typeof det["customDomain"] === "string" ? det["customDomain"].trim().toLowerCase() : "";
          if (d === cleanDomain) {
            throw new Error("That custom domain is already connected to another STORVA store.");
          }
        }
      }
    }

    // Update profiles.custom_domain when column is present (ignore drift cleanly so audit_log backup persists immediately)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const upd = await (supabaseAdmin as any)
      .from("profiles")
      .update({ custom_domain: cleanDomain || null })
      .eq("id", context.userId);
    if (upd.error && !["42703", "PGRST204"].includes(String(upd.error.code ?? ""))) {
      if (upd.error.code === "23505") {
        throw new Error("That custom domain is already connected to another STORVA store.");
      }
      throw new Error(dbSetupHint(upd.error, "Could not save custom domain."));
    }

    await supabaseAdmin
      .from("audit_log")
      .insert({
        owner_id: context.userId,
        action: "custom_domain.updated",
        entity: "store_custom_domain",
        entity_id: context.userId,
        actor: context.userId,
        details: { customDomain: cleanDomain },
      })
      .then(() => undefined, () => undefined);

    invalidateCustomDomainCache();
    return { ok: true, customDomain: cleanDomain };
  });

export const listProducts = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const isColumnDrift = (err: { code?: string; message?: string } | null | undefined) =>
      Boolean(err) &&
      (["42703", "PGRST204"].includes(err?.code ?? "") ||
        /column .* does not exist|schema cache/i.test(err?.message ?? ""));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = context.supabase as any;
    let res = await db
      .from("products")
      .select(
        "id, title, description, price, compare_at_price, stock, category, hsn_code, gst_rate, image_path, image_size, is_active, is_featured, sort_order, is_sample, seo_title, seo_description, seo_keywords, created_at, updated_at",
      )
      .eq("owner_id", context.userId)
      .order("sort_order", { ascending: true })
      .order("title")
      .limit(1000);

    if (isColumnDrift(res.error)) {
      console.warn("listProducts column drift (extended columns missing):", res.error?.message);
      res = await context.supabase
        .from("products")
        .select(
          "id, title, description, price, compare_at_price, stock, category, hsn_code, gst_rate, image_path, image_size, is_active, seo_title, seo_description, seo_keywords, updated_at",
        )
        .eq("owner_id", context.userId)
        .order("title")
        .limit(1000);
    }

    if (isColumnDrift(res.error)) {
      console.warn("listProducts column drift (falling back to core legacy columns):", res.error?.message);
      res = await context.supabase
        .from("products")
        .select(
          "id, title, description, price, stock, category, image_path, image_size, seo_title, seo_description, seo_keywords, updated_at",
        )
        .eq("owner_id", context.userId)
        .order("title")
        .limit(1000);
    }

    if (res.error) {
      console.error("[listProducts] Supabase query failed:", {
        userId: context.userId,
        code: res.error.code ?? "",
        message: res.error.message ?? "",
        details: (res.error as { details?: unknown }).details ?? null,
        hint: (res.error as { hint?: unknown }).hint ?? null,
      });
      throw new Error(dbSetupHint(res.error, "Could not load your products."));
    }
    const rows = (res.data ?? []) as Array<Record<string, unknown>>;
    const { signImages } = await import("./images.server");
    const images = await signImages(
      rows.map((p) => (typeof p["image_path"] === "string" ? p["image_path"] : null)),
      60 * 60,
    );
    return rows.map((p) => {
      const seoKeywords = typeof p["seo_keywords"] === "string" ? p["seo_keywords"] : null;
      const meta = parseProductMeta(seoKeywords);
      const imagePath = typeof p["image_path"] === "string" ? p["image_path"] : null;
      return {
        id: String(p["id"]),
        title: String(p["title"] ?? ""),
        description: String(p["description"] ?? ""),
        price: Number(p["price"] ?? 0),
        compare_at_price:
          p["compare_at_price"] === null || p["compare_at_price"] === undefined
            ? null
            : Number(p["compare_at_price"]),
        stock: Number(p["stock"] ?? 0),
        category: typeof p["category"] === "string" ? p["category"] : null,
        hsn_code: typeof p["hsn_code"] === "string" ? p["hsn_code"] : null,
        gst_rate:
          p["gst_rate"] === null || p["gst_rate"] === undefined ? null : Number(p["gst_rate"]),
        image_path: imagePath,
        image_size: Number(p["image_size"] ?? 0),
        is_active: p["is_active"] === undefined ? true : Boolean(p["is_active"]),
        is_featured: Boolean(p["is_featured"]),
        sort_order: Number(p["sort_order"] ?? 0),
        is_sample: Boolean(p["is_sample"]),
        seo_title: typeof p["seo_title"] === "string" ? p["seo_title"] : null,
        seo_description: typeof p["seo_description"] === "string" ? p["seo_description"] : null,
        seo_keywords: seoKeywords,
        created_at: typeof p["created_at"] === "string" ? p["created_at"] : null,
        updated_at: String(p["updated_at"] ?? new Date().toISOString()),
        image_url: imagePath ? images[imagePath] ?? null : null,
        sku: meta.sku,
        variants: meta.variants,
      };
    });
  });

export const saveProduct = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => productSchema.parse(input))
  .handler(async ({ context, data }) => {
    const seoKeywords = encodeProductMeta({ sku: data.sku, variants: data.variants });
    const row: Record<string, unknown> & {
      image_path?: string | null;
      image_size?: number;
      is_featured?: boolean;
      sort_order?: number;
      is_sample?: boolean;
    } = {
      title: data.title,
      description: data.description,
      price: data.price,
      stock: data.stock,
      category: data.category || null,
      compare_at_price: data.compareAtPrice,
      hsn_code: data.hsnCode || null,
      gst_rate: data.gstRate,
      seo_keywords: seoKeywords,
      is_featured: Boolean(data.isFeatured),
      sort_order: Number(data.sortOrder ?? 0),
      is_sample: Boolean(data.isSample),
    };
    if (data.imagePath !== undefined) {
      if (data.imagePath === "") { row.image_path = null; row.image_size = 0; }
      else {
        const { isOwnImagePath, imageSize } = await import("./images.server");
        if (!isOwnImagePath(data.imagePath, context.userId)) throw new Error("Upload the photo again.");
        const size = await imageSize(data.imagePath);
        if (size === null) throw new Error("The photo upload didn't finish. Upload it again.");
        row.image_path = data.imagePath; row.image_size = size;
      }
    }

    // Authoritative backend subscription limit enforcement (blocks direct API/RPC bypasses).
    const [{ data: usageData }, existingProduct] = await Promise.all([
      context.supabase.rpc("my_usage"),
      data.id
        ? context.supabase.from("products").select("id, image_size, image_path").eq("id", data.id).eq("owner_id", context.userId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const usageRow = (Array.isArray(usageData) ? usageData[0] : usageData) as { products?: number; storage_bytes?: number; plan_id?: string } | null;
    const planId = typeof usageRow?.plan_id === "string" ? usageRow.plan_id : "free";
    const [{ data: planRow }, { count: exactProductCount }] = await Promise.all([
      context.supabase.from("plans").select("id, name, product_limit, storage_mb").eq("id", planId).maybeSingle(),
      context.supabase.from("products").select("id", { count: "exact", head: true }).eq("owner_id", context.userId),
    ]);
    const currentProducts = typeof exactProductCount === "number" ? exactProductCount : Number(usageRow?.products ?? 0);

    if (!data.id && planRow && planRow.product_limit !== null && currentProducts >= planRow.product_limit) {
      throw new Error(`Your ${planRow.name} plan allows up to ${planRow.product_limit.toLocaleString("en-IN")} products (${currentProducts}/${planRow.product_limit} used). Upgrade your plan in Billing to add more.`);
    }

    if (row["image_size"] !== undefined && Number(row["image_size"]) > 0 && planRow) {
      const currentStorageBytes = Number(usageRow?.storage_bytes ?? 0);
      const prevBytes = Number(existingProduct.data?.image_size ?? 0);
      const projectedBytes = Math.max(0, currentStorageBytes - prevBytes) + Number(row["image_size"]);
      const limitBytes = planRow.storage_mb * 1024 * 1024;
      if (projectedBytes > limitBytes) {
        throw new Error(`Your ${planRow.name} plan includes ${planRow.storage_mb} MB of media storage. Upgrade your plan for more space.`);
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = context.supabase as any;
    let result = data.id
      ? await db.from("products").update(row).eq("id", data.id).eq("owner_id", context.userId).select("id").single()
      : await db.from("products").insert({ ...row, owner_id: context.userId }).select("id").single();

    if (
      result.error &&
      (["42703", "PGRST204"].includes(result.error.code ?? "") ||
        /is_featured|sort_order|is_sample/i.test(result.error.message ?? ""))
    ) {
      const fallbackRow = { ...row };
      delete fallbackRow["is_featured"];
      delete fallbackRow["sort_order"];
      delete fallbackRow["is_sample"];
      result = data.id
        ? await context.supabase.from("products").update(fallbackRow as never).eq("id", data.id).eq("owner_id", context.userId).select("id").single()
        : await context.supabase.from("products").insert({ ...fallbackRow, owner_id: context.userId } as never).select("id").single();
    }

    if (result.error) throw new Error(friendlyDbError(result.error.message));
    const oldPath = existingProduct.data?.image_path;
    if (oldPath && row["image_path"] !== undefined && oldPath !== row["image_path"]) {
      await context.supabase.storage.from("product-images").remove([oldPath]);
    }
    return result.data;
  });

/** Real product count and plan limit for the signed-in merchant. */
export const getProductPlanUsage = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { data: usageData } = await context.supabase.rpc("my_usage");
    const usageRow = (Array.isArray(usageData) ? usageData[0] : usageData) as { plan_id?: string } | null;
    const planId = typeof usageRow?.plan_id === "string" ? usageRow.plan_id : "free";
    const [{ data: planRow }, { count }] = await Promise.all([
      context.supabase.from("plans").select("name, product_limit").eq("id", planId).maybeSingle(),
      context.supabase.from("products").select("id", { count: "exact", head: true }).eq("owner_id", context.userId),
    ]);
    return { used: count ?? 0, limit: planRow?.product_limit ?? null, planName: planRow?.name ?? "Free" };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase.from("products").delete().eq("id", data.id).eq("owner_id", context.userId).select("image_path").single();
    if (error) throw new Error("Could not delete this product.");
    if (row?.image_path) await context.supabase.storage.from("product-images").remove([row.image_path]);
    return { ok: true };
  });

/** Hides a product from (or shows it on) the live storefront by writing products.is_active. */
export const setProductActive = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), active: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase
      .from("products")
      .update({ is_active: data.active, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .select("id, is_active")
      .maybeSingle();
    if (error) throw new Error(dbSetupHint(error, "Could not change this product's visibility."));
    if (!row) throw new Error("Product not found.");
    return { id: row.id, active: row.is_active };
  });

export const bulkUpdateProducts = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    ids: z.array(z.string().uuid()).min(1).max(500),
    category: z.string().trim().max(80).optional(),
    stockSet: z.number().int().min(0).optional(),
    priceSet: z.number().min(0).max(10_000_000).optional(),
    gstRate: z.number().nullable().optional(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const patch: Database["public"]["Tables"]["products"]["Update"] = { updated_at: new Date().toISOString() };
    if (data.category !== undefined) patch.category = data.category || null;
    if (data.stockSet !== undefined) patch.stock = data.stockSet;
    if (data.priceSet !== undefined) patch.price = Math.round(data.priceSet * 100) / 100;
    if (data.gstRate !== undefined) patch.gst_rate = data.gstRate;

    const { error } = await context.supabase
      .from("products")
      .update(patch)
      .in("id", data.ids)
      .eq("owner_id", context.userId);
    if (error) throw new Error("Could not update selected products.");
    return { ok: true, count: data.ids.length };
  });

export const bulkDeleteProducts = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    ids: z.array(z.string().uuid()).min(1).max(500),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: rows } = await context.supabase
      .from("products")
      .select("image_path")
      .in("id", data.ids)
      .eq("owner_id", context.userId);
    const { error } = await context.supabase
      .from("products")
      .delete()
      .in("id", data.ids)
      .eq("owner_id", context.userId);
    if (error) throw new Error("Could not delete selected products.");
    const imagePaths = (rows ?? []).map(r => r.image_path).filter((p): p is string => Boolean(p));
    if (imagePaths.length > 0) {
      await context.supabase.storage.from("product-images").remove(imagePaths);
    }
    return { ok: true, count: data.ids.length };
  });

export type CustomerStoreOrder = {
  id: string;
  orderNumber: number;
  status: string;
  trackingStage: TrackingStage;
  cancelReason: string | null;
  paymentMethod: string;
  paymentStatus: string;
  total: number;
  createdAt: string;
  confirmedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  courier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  trackingToken: string | null;
  utrReference: string | null;
  canCancel: boolean;
  cancelPolicyMessage: string | null;
  items: { title: string; quantity: number; total: number }[];
  delivery: {
    name?: string;
    phone?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    pincode?: string;
  } | null;
};

/** Extracts only confirmed customer email / phone claims so unverified signups can never inspect or mutate another shopper's orders. */
function extractVerifiedCustomerIdentity(user: {
  email?: string | null | undefined;
  email_confirmed_at?: string | null | undefined;
  phone?: string | null | undefined;
  phone_confirmed_at?: string | null | undefined;
}) {
  const email = user.email_confirmed_at ? user.email?.trim().toLowerCase() ?? "" : "";
  const rawPhone = user.phone_confirmed_at ? user.phone?.replace(/\D/g, "") ?? "" : "";
  const normPhone = normalizePhone(rawPhone);
  return { email, rawPhone, normPhone };
}

function matchesVerifiedCustomer(
  id: ReturnType<typeof extractVerifiedCustomerIdentity>,
  orderEmail?: string | null,
  orderPhoneRaw?: string | null,
) {
  const emailMatches = Boolean(id.email && orderEmail && orderEmail.trim().toLowerCase() === id.email);
  const orderPhone = normalizePhone(orderPhoneRaw ?? "");
  const phoneMatches = Boolean(
    (id.normPhone && orderPhone === id.normPhone) ||
    (id.rawPhone && orderPhoneRaw && orderPhoneRaw.replace(/\D/g, "") === id.rawPhone),
  );
  return emailMatches || phoneMatches;
}

/** Storefront customer account order lookup: strictly scoped to the verified customer AND this store's owner_id. */
export const getCustomerStoreOrders = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    accessToken: z.string().min(10).max(4096),
  }).parse(input))
  .handler(async ({ data }): Promise<CustomerStoreOrder[]> => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("storefront", `cust_orders:${data.slug}:${who.ip}`))) {
      throw new Error("Too many order lookups. Please wait a moment and try again.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(data.accessToken);
    const user = userRes?.user;
    if (authErr || !user) throw new Error("Sign in to view your order history.");

    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .maybeSingle();
    if (!storeOwner) return [];

    const id = extractVerifiedCustomerIdentity(user);
    const filters: string[] = [];
    if (id.email && !id.email.includes(",")) {
      filters.push(`customer_email.eq.${id.email}`);
    }
    if (id.normPhone && /^\d{8,15}$/.test(id.normPhone)) {
      filters.push(`customer_phone.eq.${id.normPhone}`);
    }
    if (id.rawPhone && id.rawPhone !== id.normPhone && /^\d{8,15}$/.test(id.rawPhone)) {
      filters.push(`customer_phone.eq.${id.rawPhone}`);
    }
    if (filters.length === 0) return [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let custOrderRes: { data: any[] | null; error: { message?: string } | null } = await (supabaseAdmin as any)
      .from("orders")
      .select("id, order_number, status, payment_method, payment_status, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, tracking_token, utr_reference, shipping_address, order_items(title, quantity, line_total)")
      .eq("owner_id", storeOwner.id)
      .or(filters.join(","))
      .order("created_at", { ascending: false })
      .limit(30);
    if (custOrderRes.error && /tracking_token|utr_reference/i.test(String(custOrderRes.error.message ?? ""))) {
      custOrderRes = await supabaseAdmin
        .from("orders")
        .select("id, order_number, status, payment_method, payment_status, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, shipping_address, order_items(title, quantity, line_total)")
        .eq("owner_id", storeOwner.id)
        .or(filters.join(","))
        .order("created_at", { ascending: false })
        .limit(30);
    }
    const { data: rows, error } = custOrderRes;

    if (error) throw new Error("Could not load your orders.");
    const orderIds = (rows ?? []).map((r) => String(r.id));
    const stageByOrder = new Map<string, string>();
    const reasonByOrder = new Map<string, string>();
    if (orderIds.length > 0) {
      const { data: events } = await supabaseAdmin
        .from("audit_log")
        .select("entity_id, action, details, created_at")
        .eq("owner_id", storeOwner.id)
        .eq("entity", "orders")
        .in("entity_id", orderIds)
        .in("action", ["order.stage", "order.cancelled"])
        .order("created_at", { ascending: false });
      for (const ev of events ?? []) {
        const id = ev.entity_id;
        if (!id) continue;
        const details = (ev.details ?? {}) as Record<string, unknown>;
        if (ev.action === "order.stage" && !stageByOrder.has(id) && typeof details["stage"] === "string") {
          stageByOrder.set(id, details["stage"]);
        }
        if (ev.action === "order.cancelled" && !reasonByOrder.has(id) && typeof details["reason"] === "string" && details["reason"].trim()) {
          reasonByOrder.set(id, details["reason"].trim());
        }
      }
    }

    return (rows ?? []).map((r) => {
      const cancelCheck = canCustomerCancelOrder(r.status);
      return {
        id: r.id,
        orderNumber: r.order_number ?? 0,
        status: r.status,
        trackingStage: resolveTrackingStage(r.status, stageByOrder.get(r.id) ?? null),
        cancelReason: reasonByOrder.get(r.id) ?? null,
        paymentMethod: r.payment_method,
        paymentStatus: r.payment_status,
        total: Number(r.total),
        createdAt: r.created_at,
        confirmedAt: r.confirmed_at,
        shippedAt: r.shipped_at,
        deliveredAt: r.delivered_at,
        cancelledAt: r.cancelled_at,
        courier: r.courier,
        trackingNumber: r.tracking_number,
        trackingUrl: r.tracking_url,
        trackingToken: typeof r.tracking_token === "string" ? r.tracking_token : null,
        utrReference: typeof r.utr_reference === "string" ? r.utr_reference : null,
        canCancel: cancelCheck.allowed,
        cancelPolicyMessage: cancelCheck.reason ?? null,
        items: Array.isArray(r.order_items)
          ? r.order_items.map((i: { title: string; quantity: number; line_total: number }) => ({
              title: i.title,
              quantity: i.quantity,
              total: Number(i.line_total),
            }))
          : [],
        delivery: (r.shipping_address as CustomerStoreOrder["delivery"]) ?? null,
      };
    });
  });

/** Public rate-limited customer order lookup by unguessable trackingToken OR (Order #/ID + matching phone/email) for this store only. */
export const lookupStorefrontOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    trackingToken: z.string().trim().min(24).max(64).optional(),
    orderRef: z.string().trim().max(64).optional(),
    contact: z.string().trim().max(254).optional(),
  }).parse(input))
  .handler(async ({ data }): Promise<CustomerStoreOrder> => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("storefront", `lookup_order:${data.slug}:${who.ip}`))) {
      throw new Error("Too many order lookups. Please wait a moment and try again.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .maybeSingle();
    if (!storeOwner) throw new Error("Store not found.");

    const token = (data.trackingToken ?? "").trim();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rows: any[] | null = null;
    let error: { message?: string } | null = null;

    if (token) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tokQuery = await (supabaseAdmin as any)
        .from("orders")
        .select("id, order_number, status, payment_method, payment_status, customer_email, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, tracking_token, utr_reference, shipping_address, order_items(title, quantity, line_total)")
        .eq("owner_id", storeOwner.id)
        .eq("tracking_token", token)
        .limit(1);
      rows = tokQuery.data;
      error = tokQuery.error;
    } else {
      const orderRefStr = (data.orderRef ?? "").trim();
      const contactStr = (data.contact ?? "").trim();
      if (!orderRefStr) throw new Error("Enter your Order # or Order ID.");
      if (contactStr.length < 4) throw new Error("Enter the mobile number or email used at checkout.");

      const rawRef = orderRefStr.replace(/^#/, "");
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawRef);
      const numRef = /^\d{1,12}$/.test(rawRef) ? Number(rawRef) : null;
      if (!isUuid && numRef === null) {
        throw new Error("Enter a valid Order number (e.g. 1001) or full Order ID.");
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q = (supabaseAdmin as any)
        .from("orders")
        .select("id, order_number, status, payment_method, payment_status, customer_email, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, tracking_token, utr_reference, shipping_address, order_items(title, quantity, line_total)")
        .eq("owner_id", storeOwner.id);
      q = isUuid ? q.eq("id", rawRef) : q.eq("order_number", numRef!);
      let res = await q.limit(1);
      if (res.error && /tracking_token|utr_reference/i.test(String(res.error.message ?? ""))) {
        let fallbackQ = supabaseAdmin
          .from("orders")
          .select("id, order_number, status, payment_method, payment_status, customer_email, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, shipping_address, order_items(title, quantity, line_total)")
          .eq("owner_id", storeOwner.id);
        fallbackQ = isUuid ? fallbackQ.eq("id", rawRef) : fallbackQ.eq("order_number", numRef!);
        res = await fallbackQ.limit(1);
      }
      rows = res.data;
      error = res.error;
    }

    if (error) throw new Error("Could not look up that order right now.");
    const r = rows?.[0];
    if (!r) throw new Error("No order found matching that Order # / tracking link at this store.");

    if (!token) {
      const contactStr = (data.contact ?? "").trim();
      const cleanEmail = contactStr.toLowerCase();
      const normContactPhone = normalizePhone(contactStr);
      const emailMatches = Boolean(r.customer_email && cleanEmail.includes("@") && String(r.customer_email).trim().toLowerCase() === cleanEmail);
      const phoneMatches = Boolean(
        normContactPhone.length >= 8 &&
        r.customer_phone &&
        normalizePhone(String(r.customer_phone)) === normContactPhone,
      );
      if (!emailMatches && !phoneMatches) {
        throw new Error("Phone number or email does not match this order.");
      }
    }

    const stageRes = await supabaseAdmin
      .from("audit_log")
      .select("action, details, created_at")
      .eq("owner_id", storeOwner.id)
      .eq("entity", "orders")
      .eq("entity_id", r.id)
      .in("action", ["order.stage", "order.cancelled"])
      .order("created_at", { ascending: false })
      .limit(10);

    let subStage: string | null = null;
    let cancelReason: string | null = null;
    for (const ev of stageRes.data ?? []) {
      const details = (ev.details ?? {}) as Record<string, unknown>;
      if (!subStage && ev.action === "order.stage" && typeof details["stage"] === "string") {
        subStage = details["stage"];
      }
      if (!cancelReason && ev.action === "order.cancelled" && typeof details["reason"] === "string" && details["reason"].trim()) {
        cancelReason = details["reason"].trim();
      }
    }

    return {
      id: r.id,
      orderNumber: r.order_number ?? 0,
      status: r.status,
      trackingStage: resolveTrackingStage(r.status, subStage),
      cancelReason,
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status,
      total: Number(r.total),
      createdAt: r.created_at,
      confirmedAt: r.confirmed_at,
      shippedAt: r.shipped_at,
      deliveredAt: r.delivered_at,
      cancelledAt: r.cancelled_at,
      courier: r.courier,
      trackingNumber: r.tracking_number,
      trackingUrl: r.tracking_url,
      trackingToken: typeof r.tracking_token === "string" ? r.tracking_token : null,
      utrReference: typeof r.utr_reference === "string" ? r.utr_reference : null,
      canCancel: false,
      cancelPolicyMessage: null,
      items: Array.isArray(r.order_items)
        ? r.order_items.map((i: { title: string; quantity: number; line_total: number }) => ({
            title: i.title,
            quantity: i.quantity,
            total: Number(i.line_total),
          }))
        : [],
      delivery: (r.shipping_address as CustomerStoreOrder["delivery"]) ?? null,
    };
  });

/** Refreshes recent guest orders saved on the shopper's browser by checking UUID + checkout phone. */
export const refreshGuestOrders = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    refs: z.array(z.object({
      orderId: z.string().uuid(),
      phone: z.string().max(24),
    })).max(10),
  }).parse(input))
  .handler(async ({ data }): Promise<CustomerStoreOrder[]> => {
    if (data.refs.length === 0) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .maybeSingle();
    if (!storeOwner) return [];

    const phoneByOrderId = new Map(data.refs.map((x) => [x.orderId, normalizePhone(x.phone)]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let guestRes: { data: any[] | null; error: { message?: string } | null } = await (supabaseAdmin as any)
      .from("orders")
      .select("id, order_number, status, payment_method, payment_status, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, tracking_token, utr_reference, shipping_address, order_items(title, quantity, line_total)")
      .eq("owner_id", storeOwner.id)
      .in("id", data.refs.map((x) => x.orderId))
      .order("created_at", { ascending: false });
    if (guestRes.error && /tracking_token|utr_reference/i.test(String(guestRes.error.message ?? ""))) {
      guestRes = await supabaseAdmin
        .from("orders")
        .select("id, order_number, status, payment_method, payment_status, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, shipping_address, order_items(title, quantity, line_total)")
        .eq("owner_id", storeOwner.id)
        .in("id", data.refs.map((x) => x.orderId))
        .order("created_at", { ascending: false });
    }
    const rows = guestRes.data;

    const matched = (rows ?? []).filter((r) => {
      const want = phoneByOrderId.get(r.id) ?? "";
      return Boolean(want && r.customer_phone && normalizePhone(String(r.customer_phone)) === want);
    });
    if (matched.length === 0) return [];

    const { data: events } = await supabaseAdmin
      .from("audit_log")
      .select("entity_id, action, details, created_at")
      .eq("owner_id", storeOwner.id)
      .eq("entity", "orders")
      .in("entity_id", matched.map((r) => String(r.id)))
      .in("action", ["order.stage", "order.cancelled"])
      .order("created_at", { ascending: false });

    const stageByOrder = new Map<string, string>();
    const reasonByOrder = new Map<string, string>();
    for (const ev of events ?? []) {
      const id = ev.entity_id;
      if (!id) continue;
      const details = (ev.details ?? {}) as Record<string, unknown>;
      if (ev.action === "order.stage" && !stageByOrder.has(id) && typeof details["stage"] === "string") {
        stageByOrder.set(id, details["stage"]);
      }
      if (ev.action === "order.cancelled" && !reasonByOrder.has(id) && typeof details["reason"] === "string" && details["reason"].trim()) {
        reasonByOrder.set(id, details["reason"].trim());
      }
    }

    return matched.map((r) => ({
      id: r.id,
      orderNumber: r.order_number ?? 0,
      status: r.status,
      trackingStage: resolveTrackingStage(r.status, stageByOrder.get(r.id) ?? null),
      cancelReason: reasonByOrder.get(r.id) ?? null,
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status,
      total: Number(r.total),
      createdAt: r.created_at,
      confirmedAt: r.confirmed_at,
      shippedAt: r.shipped_at,
      deliveredAt: r.delivered_at,
      cancelledAt: r.cancelled_at,
      courier: r.courier,
      trackingNumber: r.tracking_number,
      trackingUrl: r.tracking_url,
      trackingToken: typeof r.tracking_token === "string" ? r.tracking_token : null,
      utrReference: typeof r.utr_reference === "string" ? r.utr_reference : null,
      canCancel: false,
      cancelPolicyMessage: null,
      items: Array.isArray(r.order_items)
        ? r.order_items.map((i: { title: string; quantity: number; line_total: number }) => ({
            title: i.title,
            quantity: i.quantity,
            total: Number(i.line_total),
          }))
        : [],
      delivery: (r.shipping_address as CustomerStoreOrder["delivery"]) ?? null,
    }));
  });

/** Allows a verified customer to cancel their own eligible order at this specific store, restoring stock safely. */
export const cancelCustomerOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    accessToken: z.string().min(10).max(4096),
    orderId: z.string().uuid(),
    reason: z.string().trim().max(200).optional().default(""),
  }).parse(input))
  .handler(async ({ data }) => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("checkout", `cust_cancel:${data.orderId}:${who.ip}`))) {
      throw new Error("Too many cancellation attempts. Please wait a moment.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(data.accessToken);
    const user = userRes?.user;
    if (authErr || !user) throw new Error("Sign in to cancel an order.");

    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id, store_name")
      .eq("store_slug", data.slug)
      .maybeSingle();
    if (!storeOwner) throw new Error("Store not found.");

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("id, owner_id, order_number, customer_name, customer_id, customer_email, customer_phone, status, total, refunded_amount, payment_method, payment_status, razorpay_payment_id, stock_restored, order_items(product_id, quantity)")
      .eq("id", data.orderId)
      .eq("owner_id", storeOwner.id)
      .single();
    if (error || !order) throw new Error("Order not found.");

    const identity = extractVerifiedCustomerIdentity(user);
    if (!matchesVerifiedCustomer(identity, order.customer_email, order.customer_phone)) {
      throw new Error("You can only cancel your own orders.");
    }

    const policy = canCustomerCancelOrder(order.status);
    if (!policy.allowed) {
      throw new Error(policy.reason ?? "This order cannot be cancelled.");
    }

    const now = new Date().toISOString();
    const { error: updErr } = await supabaseAdmin
      .from("orders")
      .update({
        status: "cancelled",
        cancelled_at: now,
        updated_at: now,
      })
      .eq("id", order.id)
      .eq("owner_id", storeOwner.id)
      .in("status", ["pending", "confirmed"]);
    if (updErr) throw new Error("Could not cancel this order.");

    if (!order.stock_restored) {
      for (const item of order.order_items ?? []) {
        if (!item.product_id || !item.quantity) continue;
        const { data: prod } = await supabaseAdmin
          .from("products")
          .select("stock")
          .eq("id", item.product_id)
          .eq("owner_id", storeOwner.id)
          .maybeSingle();
        if (prod) {
          await supabaseAdmin
            .from("products")
            .update({ stock: prod.stock + item.quantity })
            .eq("id", item.product_id)
            .eq("owner_id", storeOwner.id);
        }
      }
      await supabaseAdmin
        .from("orders")
        .update({ stock_restored: true })
        .eq("id", order.id);
    }

    const reasonText = data.reason.trim() || "Cancelled by customer";
    await supabaseAdmin.from("audit_log").insert({
      owner_id: storeOwner.id,
      action: "order.cancelled",
      entity: "orders",
      entity_id: order.id,
      actor: user.id,
      details: { reason: reasonText, by: "customer" },
    });

    if (order.payment_method !== "cod" && order.payment_status === "paid" && order.razorpay_payment_id) {
      const { data: pendingRows } = await supabaseAdmin.from("order_refunds").select("amount").eq("order_id", order.id).eq("status", "pending");
      const pendingSum = (pendingRows ?? []).reduce((acc, r) => acc + Number(r.amount), 0);
      const remaining = Math.round((Number(order.total) - Number(order.refunded_amount ?? 0) - pendingSum) * 100) / 100;
      if (remaining > 0) {
        const { razorpayKeys } = await import("./razorpay.server");
        if (razorpayKeys()) {
          try {
            const { issueGatewayRefund } = await import("./refund-flow.server");
            await issueGatewayRefund({
              orderId: order.id,
              amount: remaining,
              paymentId: order.razorpay_payment_id,
              reason: reasonText,
              idempotencyKey: `cust_cancel_${order.id}`,
              source: "auto",
            });
          } catch {
            /* Merchant can complete refund manually from Orders dashboard */
          }
        }
      }
    }

    const { notifyOwnerEvent, notifyCustomerOrderStatus } = await import("./notifications.server");
    await Promise.all([
      notifyOwnerEvent({
        ownerId: storeOwner.id,
        kind: "order_cancelled",
        title: `Customer cancelled Order #${order.order_number}`,
        body: `${order.customer_name || "Customer"} cancelled order #${order.order_number} (₹${Number(order.total).toLocaleString("en-IN")}). Reason: ${reasonText}`,
        link: `/orders?order=${order.id}`,
        sendEmail: true,
      }),
      notifyCustomerOrderStatus({
        ownerId: storeOwner.id,
        orderId: order.id,
        orderNumber: order.order_number ?? "",
        stageKey: "cancelled",
        stageLabel: "Order Cancelled",
        customerName: order.customer_name,
        customerEmail: order.customer_email,
        customerPhone: order.customer_phone,
        storeName: storeOwner.store_name ?? "STORVA Store",
        reason: reasonText,
      }),
    ]);

    return { ok: true, status: "cancelled" as const };
  });

/** Signed-in shopper's in-app notifications scoped strictly to their verified email/phone orders at this store. */
export const getCustomerNotifications = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    accessToken: z.string().min(10).max(4096),
  }).parse(input))
  .handler(async ({ data }) => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const who = await clientInfo();
    if (!(await withinRateLimit("storefront", `cust_notifs:${data.slug}:${who.ip}`))) {
      return [];
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(data.accessToken);
    const user = userRes?.user;
    if (authErr || !user) return [];

    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .maybeSingle();
    if (!storeOwner) return [];

    const identity = extractVerifiedCustomerIdentity(user);
    if (!identity.email && !identity.normPhone && !identity.rawPhone) return [];

    const { data: rows } = await supabaseAdmin
      .from("audit_log")
      .select("id, entity_id, action, details, created_at")
      .eq("owner_id", storeOwner.id)
      .eq("entity", "customer_notifications")
      .order("created_at", { ascending: false })
      .limit(100);

    return (rows ?? [])
      .filter((r) => {
        const d = (r.details ?? {}) as Record<string, unknown>;
        const cEmail = typeof d["customerEmail"] === "string" ? d["customerEmail"] : null;
        const cPhone = typeof d["customerPhone"] === "string" ? d["customerPhone"] : null;
        return matchesVerifiedCustomer(identity, cEmail, cPhone);
      })
      .slice(0, 30)
      .map((r) => {
        const d = (r.details ?? {}) as Record<string, unknown>;
        return {
          id: r.id,
          orderId: r.entity_id ?? "",
          orderNumber: typeof d["orderNumber"] === "string" ? d["orderNumber"] : "",
          stage: typeof d["stage"] === "string" ? d["stage"] : "",
          label: typeof d["label"] === "string" ? d["label"] : "",
          title: typeof d["title"] === "string" ? d["title"] : "Order update",
          body: typeof d["body"] === "string" ? d["body"] : "",
          trackingUrl: typeof d["trackingUrl"] === "string" ? d["trackingUrl"] : null,
          createdAt: typeof d["createdAt"] === "string" ? d["createdAt"] : r.created_at,
        };
      });
  });
