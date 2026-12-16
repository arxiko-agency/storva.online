import { getGatewayAdapter, type GatewayMode } from "../_shared/adapters/index.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { decryptSecret } from "../_shared/crypto.ts";
import { getServiceSupabase } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const body = (await req.json()) as {
      slug?: string;
      checkoutKey?: string;
      provider?: "razorpay" | "cashfree";
      customer?: {
        name: string;
        phone: string;
        email?: string;
        line1: string;
        line2?: string;
        city: string;
        state: string;
        pincode: string;
      };
      items?: Array<{ productId: string; quantity: number }>;
      notes?: string;
      returnUrl?: string;
    };

    const slug = (body.slug ?? "").trim().toLowerCase();
    const checkoutKey = (body.checkoutKey ?? "").trim();
    const customer = body.customer;
    const items = Array.isArray(body.items) ? body.items : [];
    if (!slug || !checkoutKey || !customer || items.length === 0) {
      return jsonResponse({ error: "Missing store, checkout key, customer, or items." }, 400);
    }

    const db = getServiceSupabase();

    // 1. Resolve store owner strictly on server
    const { data: profile, error: profErr } = await db
      .from("profiles")
      .select("id, store_name, store_slug")
      .eq("store_slug", slug)
      .maybeSingle();
    if (profErr || !profile?.id) {
      return jsonResponse({ error: "Store not found." }, 404);
    }
    const storeId = String(profile.id);

    // 2. Load merchant's active BYOG gateway credentials (never falls back to platform keys)
    let gwQuery = db
      .from("payment_gateways")
      .select("provider, mode, key_id, encrypted_secret, encrypted_webhook_secret, enabled_methods, is_active, test_status")
      .eq("store_id", storeId)
      .eq("is_active", true);
    if (body.provider) {
      gwQuery = gwQuery.eq("provider", body.provider);
    }
    const { data: gwList, error: gwErr } = await gwQuery.limit(1);
    const gw = Array.isArray(gwList) ? gwList[0] : null;
    if (gwErr || !gw || gw.test_status !== "passed") {
      return jsonResponse({ error: "Online payment gateway is not active for this store." }, 400);
    }

    const provider = String(gw.provider) as "razorpay" | "cashfree";
    const mode = (gw.mode === "live" ? "live" : "test") as GatewayMode;
    const secret = await decryptSecret(String(gw.encrypted_secret ?? ""));
    const webhookSecret = await decryptSecret(String(gw.encrypted_webhook_secret ?? ""));
    if (!gw.key_id || !secret) {
      return jsonResponse({ error: "Gateway credentials are incomplete." }, 400);
    }

    // 3. Create or deduplicate internal order atomically on Postgres (computes price strictly from DB products)
    const { data: rpcOrder, error: rpcErr } = await db.rpc("place_order", {
      _slug: slug,
      _checkout_key: checkoutKey,
      _customer: customer,
      _items: items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
      _notes: (body.notes ?? "").trim().slice(0, 500),
      _payment_method: "upi",
      _utr_reference: "",
    });
    if (rpcErr || !rpcOrder) {
      return jsonResponse({ error: rpcErr?.message ?? "Could not reserve stock and create order." }, 400);
    }

    const orderId = String(rpcOrder.order_id);
    const orderNumber = Number(rpcOrder.order_number);
    const totalInr = Number(rpcOrder.total);
    if (!Number.isFinite(totalInr) || totalInr <= 0) {
      return jsonResponse({ error: "Computed order total is invalid." }, 400);
    }

    if (rpcOrder.payment_status === "paid") {
      return jsonResponse({
        orderId,
        orderNumber,
        total: totalInr,
        alreadyPaid: true,
        trackingToken: rpcOrder.tracking_token ?? null,
      });
    }

    // Read currency configured on store_commerce_settings (default INR)
    const { data: cs } = await db
      .from("store_commerce_settings")
      .select("payment_currency")
      .eq("owner_id", storeId)
      .maybeSingle();
    const currency = typeof cs?.payment_currency === "string" && cs.payment_currency.trim()
      ? cs.payment_currency.trim().toUpperCase()
      : "INR";

    // 4. Create payment order directly on merchant's Razorpay / Cashfree account
    const adapter = getGatewayAdapter(provider);
    const reqOrigin = req.headers.get("origin") ?? "https://storva.online";
    const returnUrl =
      body.returnUrl?.trim() ||
      `${reqOrigin}/shop/${encodeURIComponent(slug)}?verifying=1&order_id=${encodeURIComponent(orderId)}&provider=${provider}`;

    const receipt = `ord_${orderNumber}_${orderId.replace(/-/g, "").slice(0, 12)}`;
    const gwOrder = await adapter.createOrder({
      creds: { keyId: String(gw.key_id), secret, webhookSecret },
      mode,
      internalOrderId: orderId,
      orderNumber,
      amountInr: totalInr,
      currency,
      receipt,
      customer: {
        id: `cust_${customer.phone.replace(/\D/g, "").slice(-10)}`,
        name: customer.name,
        phone: customer.phone.replace(/\D/g, "").slice(-10),
        ...(customer.email ? { email: customer.email } : {}),
      },
      returnUrl,
      notes: { store_id: storeId, store_slug: slug },
    });

    // 5. Persist gateway linkage cleanly on orders & payments table
    await Promise.all([
      db.from("payments").upsert(
        {
          store_id: storeId,
          order_id: orderId,
          provider,
          gateway_order_id: gwOrder.gatewayOrderId,
          amount: totalInr,
          currency,
          status: "created",
          metadata: {
            mode,
            enabled_methods: gw.enabled_methods ?? [],
            checkout_key: checkoutKey,
          },
        },
        { onConflict: "provider,gateway_order_id" },
      ),
      db
        .from("orders")
        .update({
          payment_provider: provider,
          payment_currency: currency,
          provider_order_id: gwOrder.gatewayOrderId,
          ...(provider === "razorpay" ? { razorpay_order_id: gwOrder.gatewayOrderId } : {}),
        })
        .eq("id", orderId)
        .eq("owner_id", storeId),
    ]);

    return jsonResponse({
      orderId,
      orderNumber,
      total: totalInr,
      currency,
      trackingToken: rpcOrder.tracking_token ?? null,
      enabledMethods: gw.enabled_methods ?? [],
      ...gwOrder.checkoutPayload,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not initialize payment order.";
    return jsonResponse({ error: msg }, 400);
  }
});
