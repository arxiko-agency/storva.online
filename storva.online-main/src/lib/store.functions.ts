import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { canCustomerCancelOrder, checkoutSchema, dbSetupHint, friendlyDbError, normalizePhone, productSchema, resolveTrackingStage, storeSettingsSchema, type TrackingStage } from "./order-rules";
import { parseTheme, themeImagePaths, type Theme } from "./theme-rules";
import { encodeProductMeta, parseProductMeta } from "./product-form-rules";
import type { CommerceSettings } from "./pricing-rules";
import type { Database, Json } from "@/integrations/supabase/types";

export type StorefrontProduct = { id: string; title: string; description: string; price: number; compare_at_price: number | null; category: string | null; image_path: string | null; gst_rate: number | null; available: number; variants?: string[] };
export type OnlinePaymentMethod = "upi" | "international" | "paypal";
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
  gatewayConfigured: boolean;
  upiConfigured: boolean;
  internationalConfigured: boolean;
  paypalConfigured: boolean;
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

/** Public: a store's name, published design, verified business contact, delivery rules and catalog for its shop page. */
export const getStorefront = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().trim().toLowerCase().max(40) }).parse(input))
  .handler(async ({ data }) => {
    const { publicDb } = await import("./public-db.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: store, error }, { data: profileRow }, { data: ownerIdRow }] = await Promise.all([
      publicDb().rpc("storefront", { _slug: data.slug }),
      supabaseAdmin
        .from("profiles")
        .select("calling_code, phone, street_address, city, state, pin_code")
        .eq("store_slug", data.slug)
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("store_slug", data.slug)
        .maybeSingle(),
    ]);
    if (error) throw new Error("This store is unavailable right now.");
    if (!store) return null;
    if (ownerIdRow?.id) {
      const { isStoreSuspended } = await import("./entitlements.server");
      if ((await isStoreSuspended(ownerIdRow.id)).suspended) return null;
    }
    const raw = store as { store_name: string; slug: string; theme: unknown; commerce: StorefrontCommerce; products: (Omit<StorefrontProduct, "price" | "compare_at_price" | "gst_rate"> & { price: number | string; compare_at_price: number | string | null; gst_rate: number | string | null })[] };
    const theme = parseTheme(raw.theme);
    let variantsByProductId = new Map<string, string[]>();
    if (ownerIdRow?.id && raw.products.length > 0) {
      const { data: metaRows } = await supabaseAdmin
        .from("products")
        .select("id, seo_keywords")
        .eq("owner_id", ownerIdRow.id)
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
    const commerce = raw.commerce ?? {};
    const sellerContact = formatSellerContact((profileRow as Record<string, unknown> | null) ?? null, theme);
    const directUpi = ownerIdRow?.id && commerce.online_upi_enabled !== false
      ? await readMerchantUpiConfig(ownerIdRow.id).catch(() => null)
      : null;
    const gatewayConfigured = Boolean(razorpayKeys());
    const upiConfigured = commerce.online_upi_enabled !== false && (gatewayConfigured || Boolean(directUpi?.upiId));
    // Keep unsupported international card / PayPal flags disabled until genuine integrations are verified.
    const internationalConfigured = false;
    const paypalConfigured = false;
    const images = await signImages([...themeImagePaths(theme), ...products.map(p => p.image_path)]);
    return { store_name: raw.store_name, slug: raw.slug, theme, commerce, sellerContact, directUpi, gatewayConfigured, upiConfigured, internationalConfigured, paypalConfigured, products, images } satisfies Storefront;
  });

export type PlaceOrderResult =
  | { orderId: string; orderNumber: number; total: number; paymentMethod: "cod"; paymentStatus: "pending" }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: "upi"; paymentStatus: "pending"; directUpi: { upiId: string; payeeName: string; note: string; upiReference: string } }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "paid"; alreadyPaid: true }
  | { orderId: string; orderNumber: number; total: number; paymentMethod: OnlinePaymentMethod; paymentStatus: "pending"; razorpayOrderId: string; razorpayKeyId: string; amountPaise: number };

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

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: storeOwner } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .maybeSingle();

    const { razorpayKeys, createRazorpayOrder } = await import("./razorpay.server");
    const { readMerchantUpiConfig } = await import("./upi.server");
    const directUpi = data.paymentMethod === "upi" && storeOwner?.id
      ? await readMerchantUpiConfig(storeOwner.id).catch(() => null)
      : null;
    const isOnline = data.paymentMethod !== "cod";
    const keys = isOnline ? razorpayKeys() : null;
    const useDirectUpi = data.paymentMethod === "upi" && Boolean(directUpi?.upiId) && (data.upiMode === "direct" || !keys);

    if (isOnline && !keys && !useDirectUpi) {
      throw new Error("Online, International, and PayPal payments are not configured for this store right now. Please choose Cash on Delivery.");
    }

    // Authoritative backend order-limit verification before placing a new order (prevents bypassing plan caps).
    if (storeOwner?.id) {
      const { isStoreSuspended } = await import("./entitlements.server");
      if ((await isStoreSuspended(storeOwner.id)).suspended) {
        throw new Error("This store is temporarily paused by STORVA administration.");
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

    const { data: result, error } = await supabaseAdmin.rpc("place_order", {
      _slug: data.slug,
      _checkout_key: data.checkoutKey,
      _customer: data.customer,
      _items: data.items.map(i => ({ product_id: i.productId, quantity: i.quantity })),
      _notes: data.notes,
      _payment_method: data.paymentMethod,
    });
    if (error) throw new Error(friendlyDbError(error.message));
    const order = result as { order_id: string; order_number: number; total: number; payment_method: "cod" | OnlinePaymentMethod; payment_status: string; razorpay_order_id?: string | null; duplicate: boolean };
    const total = Number(order.total);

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
      return { orderId: order.order_id, orderNumber: order.order_number, total, paymentMethod: "cod", paymentStatus: "pending" };
    }

    if (order.payment_status === "paid") {
      return { orderId: order.order_id, orderNumber: order.order_number, total, paymentMethod: order.payment_method, paymentStatus: "paid", alreadyPaid: true };
    }

    if (useDirectUpi && directUpi) {
      const cleanRef = data.upiReference?.trim() ?? "";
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
            body: `${data.customer.name} placed ₹${total.toLocaleString("en-IN")} via Direct UPI (${directUpi.upiId})${cleanRef ? ` · UTR: ${cleanRef}` : ""}. Check your bank account before dispatch; a UTR is not proof of payment.`,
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
        directUpi: {
          upiId: directUpi.upiId,
          payeeName: directUpi.payeeName,
          note: directUpi.note,
          upiReference: cleanRef,
        },
      };
    }

    const amountPaise = Math.round(total * 100);
    if (amountPaise <= 0) {
      await supabaseAdmin.rpc("mark_order_payment_failed", { _order_id: order.order_id, _reason: "Zero-amount online orders are not supported." });
      throw new Error("Order amount must be greater than zero for online payment.");
    }

    let razorpayOrderId = order.razorpay_order_id ?? null;
    if (!razorpayOrderId) {
      try {
        const rzOrder = await createRazorpayOrder({
          amountPaise,
          receipt: `ord_${order.order_number}_${order.order_id.slice(0, 8)}`,
          notes: {
            storva_order_id: order.order_id,
            order_number: String(order.order_number),
            slug: data.slug,
            payment_method: order.payment_method,
          },
        });
        razorpayOrderId = rzOrder.id;
        await supabaseAdmin.rpc("attach_razorpay_order", { _order_id: order.order_id, _razorpay_order_id: razorpayOrderId });
      } catch (err) {
        await supabaseAdmin.rpc("mark_order_payment_failed", {
          _order_id: order.order_id,
          _reason: err instanceof Error ? err.message : "Could not initialize online payment.",
        });
        throw new Error("Could not start online payment. Please try again.");
      }
    }

    return {
      orderId: order.order_id,
      orderNumber: order.order_number,
      total,
      paymentMethod: order.payment_method,
      paymentStatus: "pending",
      razorpayOrderId,
      razorpayKeyId: keys!.keyId,
      amountPaise,
    };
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

    const { razorpayKeys, verifyRazorpayOrderSignature, fetchRazorpayPayment, captureRazorpayPayment } = await import("./razorpay.server");
    const keys = razorpayKeys();
    if (!keys) throw new Error("Online payments are not configured.");

    const sigOk = await verifyRazorpayOrderSignature(data.razorpayOrderId, data.razorpayPaymentId, data.razorpaySignature, keys.keySecret);
    if (!sigOk) throw new Error("Payment verification failed (invalid signature).");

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
    const onlineMethod = order.payment_method as OnlinePaymentMethod;
    if (order.payment_status === "paid" && order.razorpay_payment_id === data.razorpayPaymentId) {
      return { orderId: order.id, orderNumber: order.order_number ?? 0, total: Number(order.total), paymentMethod: onlineMethod, paymentStatus: "paid" as const, razorpayPaymentId: data.razorpayPaymentId };
    }

    let payment = await fetchRazorpayPayment(data.razorpayPaymentId);
    if (payment.order_id !== data.razorpayOrderId) {
      throw new Error("Payment does not belong to this order.");
    }
    const expectedPaise = Math.round(Number(order.total) * 100);
    if (payment.currency !== "INR" || payment.amount !== expectedPaise) {
      throw new Error("Payment amount mismatch.");
    }
    if (payment.status === "authorized") {
      payment = await captureRazorpayPayment(payment.id, expectedPaise);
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
      throw new Error("Your payment is still pending confirmation. Do not pay again; check back shortly.");
    }

    const { data: marked, error: markErr } = await supabaseAdmin.rpc("mark_order_payment_paid", {
      _order_id: order.id,
      _razorpay_payment_id: payment.id,
      _razorpay_order_id: data.razorpayOrderId,
    });
    if (markErr) throw new Error("Could not record payment confirmation.");
    const res = marked as { already_paid: boolean; needs_refund: boolean };

    if (res.needs_refund) {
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
      const { clientInfo } = await import("./request.server");
      const who = await clientInfo();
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
    };
  });

/** Public: records a failed/abandoned UPI attempt after checking Razorpay so captured payments are never falsely failed. */
export const failStorefrontPayment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    orderId: z.string().uuid(),
    razorpayOrderId: z.string().min(1).max(120),
    razorpayPaymentId: z.string().max(120).optional(),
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
      .select("id, order_number, total, payment_method, payment_status, razorpay_order_id")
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
      if (razorpayKeys()) {
        const payments = await fetchRazorpayOrderPayments(data.razorpayOrderId);
        const captured = payments.find(p => p.status === "captured");
        if (captured) {
          await supabaseAdmin.rpc("mark_order_payment_paid", {
            _order_id: order.id,
            _razorpay_payment_id: captured.id,
            _razorpay_order_id: data.razorpayOrderId,
          });
          return { status: "captured" as const, orderNumber: order.order_number ?? 0, total: Number(order.total) };
        }
      }
    } catch { /* fall through to mark failed when gateway check is inconclusive on explicit failure */ }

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
  source: z.string().trim().max(60).regex(/^[\w.\-]*$/).default("direct"),
  path: z.string().max(200).regex(/^\/[\w\-./]*$/).default("/"),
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
    const [{ data, error }, themeRes] = await Promise.all([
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

    if (!data) {
      // Auto-heal accounts whose profile row was not seeded yet (e.g., fresh signup before onboarding).
      return {
        store_name: "My Store",
        store_slug: null as string | null,
        order_alerts: true,
        alertEmail: email,
        gmailConfigured: gmailConfigured(),
        logoPath,
        logoUrl,
      };
    }
    return { ...data, alertEmail: email, gmailConfigured: gmailConfigured(), logoPath, logoUrl };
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
    const validSlug = isValidStoreSlug(data.storeSlug);
    if (!validSlug.ok) throw new Error(validSlug.reason);
    const { error } = await context.supabase
      .from("profiles")
      .update({ store_name: data.storeName, store_slug: data.storeSlug, order_alerts: data.orderAlerts })
      .eq("id", context.userId);
    if (error) throw new Error(error.code === "23505" ? "That store link is already taken. Try another." : dbSetupHint(error, "Could not save your store settings."));
    return { ok: true };
  });

export const listProducts = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("products")
      .select("id, title, description, price, compare_at_price, stock, category, hsn_code, gst_rate, image_path, image_size, seo_title, seo_description, seo_keywords, updated_at")
      .eq("owner_id", context.userId)
      .order("title")
      .limit(1000);
    if (error) throw new Error(dbSetupHint(error, "Could not load your products."));
    const { signImages } = await import("./images.server");
    const images = await signImages(data.map(p => p.image_path), 60 * 60);
    return data.map(p => {
      const meta = parseProductMeta(p.seo_keywords);
      return {
        ...p,
        price: Number(p.price),
        compare_at_price: p.compare_at_price === null ? null : Number(p.compare_at_price),
        gst_rate: p.gst_rate === null ? null : Number(p.gst_rate),
        image_url: p.image_path ? images[p.image_path] ?? null : null,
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
    const row: { title: string; description: string; price: number; stock: number; category: string | null; compare_at_price: number | null; hsn_code: string | null; gst_rate: number | null; seo_keywords: string | null; image_path?: string | null; image_size?: number } = {
      title: data.title, description: data.description, price: data.price, stock: data.stock, category: data.category || null,
      compare_at_price: data.compareAtPrice, hsn_code: data.hsnCode || null, gst_rate: data.gstRate,
      seo_keywords: seoKeywords,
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
        ? context.supabase.from("products").select("id, image_size").eq("id", data.id).eq("owner_id", context.userId).maybeSingle()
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

    if (row.image_size !== undefined && row.image_size > 0 && planRow) {
      const currentStorageBytes = Number(usageRow?.storage_bytes ?? 0);
      const prevBytes = Number(existingProduct.data?.image_size ?? 0);
      const projectedBytes = Math.max(0, currentStorageBytes - prevBytes) + row.image_size;
      const limitBytes = planRow.storage_mb * 1024 * 1024;
      if (projectedBytes > limitBytes) {
        throw new Error(`Your ${planRow.name} plan includes ${planRow.storage_mb} MB of media storage. Upgrade your plan for more space.`);
      }
    }

    const result = data.id
      ? await context.supabase.from("products").update(row).eq("id", data.id).eq("owner_id", context.userId).select("id").single()
      : await context.supabase.from("products").insert({ ...row, owner_id: context.userId }).select("id").single();
    if (result.error) throw new Error(friendlyDbError(result.error.message));
    return result.data;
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

    const { data: rows, error } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, payment_method, payment_status, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, shipping_address, order_items(title, quantity, line_total)")
      .eq("owner_id", storeOwner.id)
      .or(filters.join(","))
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw new Error("Could not load your orders.");
    const orderIds = (rows ?? []).map((r) => r.id);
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

/** Public rate-limited customer order lookup by Order #/ID + matching customer phone or email for this store only. */
export const lookupStorefrontOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().toLowerCase().max(40),
    orderRef: z.string().trim().min(1, "Enter your Order # or Order ID.").max(64),
    contact: z.string().trim().min(4, "Enter the mobile number or email used at checkout.").max(254),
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

    const rawRef = data.orderRef.trim().replace(/^#/, "");
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawRef);
    const numRef = /^\d{1,12}$/.test(rawRef) ? Number(rawRef) : null;
    if (!isUuid && numRef === null) {
      throw new Error("Enter a valid Order number (e.g. 1001) or full Order ID.");
    }

    let query = supabaseAdmin
      .from("orders")
      .select("id, order_number, status, payment_method, payment_status, customer_email, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, shipping_address, order_items(title, quantity, line_total)")
      .eq("owner_id", storeOwner.id);
    query = isUuid ? query.eq("id", rawRef) : query.eq("order_number", numRef!);

    const { data: rows, error } = await query.limit(1);
    if (error) throw new Error("Could not look up that order right now.");
    const r = rows?.[0];
    if (!r) throw new Error("No order found matching that Order # / ID at this store.");

    const cleanEmail = data.contact.trim().toLowerCase();
    const normContactPhone = normalizePhone(data.contact);
    const emailMatches = Boolean(r.customer_email && cleanEmail.includes("@") && r.customer_email.trim().toLowerCase() === cleanEmail);
    const phoneMatches = Boolean(
      normContactPhone.length >= 8 &&
      r.customer_phone &&
      normalizePhone(r.customer_phone) === normContactPhone,
    );
    if (!emailMatches && !phoneMatches) {
      throw new Error("Phone number or email does not match this order.");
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
    const { data: rows } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, payment_method, payment_status, customer_phone, total, created_at, confirmed_at, shipped_at, delivered_at, cancelled_at, courier, tracking_number, tracking_url, shipping_address, order_items(title, quantity, line_total)")
      .eq("owner_id", storeOwner.id)
      .in("id", data.refs.map((x) => x.orderId))
      .order("created_at", { ascending: false });

    const matched = (rows ?? []).filter((r) => {
      const want = phoneByOrderId.get(r.id) ?? "";
      return Boolean(want && r.customer_phone && normalizePhone(r.customer_phone) === want);
    });
    if (matched.length === 0) return [];

    const { data: events } = await supabaseAdmin
      .from("audit_log")
      .select("entity_id, action, details, created_at")
      .eq("owner_id", storeOwner.id)
      .eq("entity", "orders")
      .in("entity_id", matched.map((r) => r.id))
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

    if (order.payment_method !== "cod" && order.payment_status === "paid" && order.razorpay_payment_id?.startsWith("pay_")) {
      const remaining = Math.round((Number(order.total) - Number(order.refunded_amount ?? 0)) * 100) / 100;
      if (remaining > 0) {
        const { razorpayKeys, createRazorpayRefund } = await import("./razorpay.server");
        if (razorpayKeys()) {
          try {
            const refund = await createRazorpayRefund({
              paymentId: order.razorpay_payment_id,
              amountPaise: Math.round(remaining * 100),
              notes: { order_id: order.id, reason: reasonText },
            });
            await supabaseAdmin.rpc("record_order_refund", {
              _order_id: order.id,
              _amount: remaining,
              _status: refund.status === "processed" ? "processed" : "pending",
              _razorpay_refund_id: refund.id,
              _razorpay_payment_id: order.razorpay_payment_id,
              _reason: reasonText,
              _idempotency_key: `cust_cancel_${order.id}`,
              _source: "auto",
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
