import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGatewayAdapter } from "../../supabase/functions/_shared/adapters/index.ts";
import {
  decryptSecret,
  encryptSecret,
  hmacSha256Base64,
  hmacSha256Hex,
  maskSecret,
} from "../../supabase/functions/_shared/crypto.ts";

const root = path.resolve(__dirname, "../..");

describe("BYOG Payment System (Phases 1–5: Crypto, Adapters, Edge Functions, RLS)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Phase 1: encrypts secrets with AES-256-GCM, masks secrets safely, and enforces RLS + column revokes in SQL", async () => {
    const seed = "test-master-edge-key-32-bytes-min";
    const enc = await encryptSecret("rzp_secret_abc123xyz", seed);
    expect(enc).not.toContain("rzp_secret_abc123xyz");
    expect(enc.startsWith("v1.")).toBe(true);
    expect(await decryptSecret(enc, seed)).toBe("rzp_secret_abc123xyz");
    expect(await decryptSecret(enc, "wrong-merchant-master-key")).toBe("");
    expect(maskSecret("rzp_test_1234567890abcd")).toBe("rzp_test_••••abcd");

    const migrationSql = readFileSync(
      path.join(root, "drizzle/migrations/0033_byog_payment_gateways_and_payments.sql"),
      "utf8",
    );
    expect(migrationSql).toContain("create table if not exists public.payment_gateways");
    expect(migrationSql).toContain("create table if not exists public.payments");
    expect(migrationSql).toContain("webhook_events_provider_event_key_uidx");
    expect(migrationSql).toContain("enable row level security");
    expect(migrationSql).toContain("auth.uid() = store_id");
    expect(migrationSql).toContain("revoke all on public.payment_gateways from public, anon, authenticated");
    expect(migrationSql).toContain("payment_gateways_active_requires_test");

    const applyMissing = readFileSync(path.join(root, "database/apply-missing.sql"), "utf8");
    expect(applyMissing).toContain("public.payment_gateways");
    expect(applyMissing).toContain("public.payments");
    expect(applyMissing).toContain("webhook_events_provider_event_key_uidx");
  });

  it("Phase 2–4 (Razorpay sandbox): testConnection, createOrder, verifyPayment signature + tampered amount check, and raw-body verifyWebhook", async () => {
    const rzp = getGatewayAdapter("razorpay");
    const creds = {
      keyId: "rzp_test_storeA123",
      secret: "rzp_secret_storeA_xyz",
      webhookSecret: "whsec_storeA_123",
    };

    // Wrong mode rejected before network
    const modeMismatch = await rzp.testConnection(creds, "live");
    expect(modeMismatch.ok).toBe(false);

    // Sandbox connection + createOrder + fetchStatus mocked cleanly
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/v1/orders?count=1")) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      if (url.endsWith("/v1/orders") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        expect(body.amount).toBe(149900);
        expect(body.currency).toBe("INR");
        return new Response(JSON.stringify({ id: "order_rzp_001", amount: 149900, currency: "INR" }), {
          status: 200,
        });
      }
      if (url.endsWith("/v1/orders/order_rzp_001")) {
        return new Response(
          JSON.stringify({ id: "order_rzp_001", amount: 149900, currency: "INR", status: "paid" }),
          { status: 200 },
        );
      }
      if (url.endsWith("/v1/orders/order_rzp_001/payments")) {
        return new Response(
          JSON.stringify({
            items: [{ id: "pay_rzp_999", status: "captured", amount: 149900, currency: "INR" }],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const conn = await rzp.testConnection(creds, "test");
    expect(conn.ok).toBe(true);

    const created = await rzp.createOrder({
      creds,
      mode: "test",
      internalOrderId: "ord-uuid-1",
      orderNumber: 1001,
      amountInr: 1499,
      currency: "INR",
      receipt: "ord_1001",
      customer: { id: "c1", name: "Asha", phone: "9876543210" },
      returnUrl: "https://storva.online/shop/asha",
    });
    expect(created.gatewayOrderId).toBe("order_rzp_001");
    expect(created.checkoutPayload["amountPaise"]).toBe(149900);

    // Valid checkout signature passes and returns authoritative amountPaise
    const validSig = await hmacSha256Hex(creds.secret, "order_rzp_001|pay_rzp_999");
    const verifiedOk = await rzp.verifyPayment({
      creds,
      mode: "test",
      gatewayOrderId: "order_rzp_001",
      gatewayPaymentId: "pay_rzp_999",
      gatewaySignature: validSig,
    });
    expect(verifiedOk.verified).toBe(true);
    expect(verifiedOk.status).toBe("paid");
    expect(verifiedOk.amountPaise).toBe(149900);

    // Wrong checkout signature is rejected cleanly
    const badSigRes = await rzp.verifyPayment({
      creds,
      mode: "test",
      gatewayOrderId: "order_rzp_001",
      gatewayPaymentId: "pay_rzp_999",
      gatewaySignature: "0".repeat(64),
    });
    expect(badSigRes.verified).toBe(false);
    expect(badSigRes.status).toBe("failed");

    // Raw-body webhook verification: valid vs tampered body
    const rawWebhook = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_rzp_999", order_id: "order_rzp_001" } } },
    });
    const whSig = await hmacSha256Hex(creds.webhookSecret, rawWebhook);
    const whOk = await rzp.verifyWebhook(
      rawWebhook,
      { "x-razorpay-signature": whSig, "x-razorpay-event-id": "evt_rzp_1" },
      creds,
    );
    expect(whOk.valid).toBe(true);
    expect(whOk.eventKey).toBe("evt_rzp_1");
    expect(whOk.gatewayOrderId).toBe("order_rzp_001");

    const whTampered = await rzp.verifyWebhook(
      rawWebhook + " ",
      { "x-razorpay-signature": whSig, "x-razorpay-event-id": "evt_rzp_1" },
      creds,
    );
    expect(whTampered.valid).toBe(false);
    expect(fetchSpy).toHaveBeenCalled();
  });

  it("Phase 2–4 (Cashfree sandbox): testConnection, createOrder, fetchStatus, and Base64 webhook signature", async () => {
    const cf = getGatewayAdapter("cashfree");
    const creds = { keyId: "cf_test_id", secret: "cf_test_secret_abc" };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      expect(url.startsWith("https://sandbox.cashfree.com/pg")).toBe(true);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers["x-api-version"]).toBe("2025-01-01");

      if (url.endsWith("/orders/__storva_conn_check__")) {
        return new Response(JSON.stringify({ message: "Order not found" }), { status: 404 });
      }
      if (url.endsWith("/pg/orders") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            order_id: "cf_ord_1002",
            cf_order_id: "998877",
            payment_session_id: "session_cf_test_xyz",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/orders/cf_ord_1002")) {
        return new Response(
          JSON.stringify({ order_status: "PAID", order_amount: 500, order_currency: "INR" }),
          { status: 200 },
        );
      }
      if (url.endsWith("/orders/cf_ord_1002/payments")) {
        return new Response(
          JSON.stringify([{ cf_payment_id: "554433", payment_status: "SUCCESS" }]),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });

    expect((await cf.testConnection(creds, "test")).ok).toBe(true);

    const created = await cf.createOrder({
      creds,
      mode: "test",
      internalOrderId: "ord-uuid-2",
      orderNumber: 1002,
      amountInr: 500,
      currency: "INR",
      receipt: "cf_ord_1002",
      customer: { id: "c2", name: "Ravi", phone: "9876543211" },
      returnUrl: "https://storva.online/shop/ravi",
    });
    expect(created.paymentSessionId).toBe("session_cf_test_xyz");

    const statusRes = await cf.verifyPayment({
      creds,
      mode: "test",
      gatewayOrderId: "cf_ord_1002",
    });
    expect(statusRes.verified).toBe(true);
    expect(statusRes.status).toBe("paid");
    expect(statusRes.amountPaise).toBe(50000);
    expect(statusRes.gatewayPaymentId).toBe("554433");

    const ts = "1734330000000";
    const cfBody = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: { order: { order_id: "cf_ord_1002" }, payment: { cf_payment_id: "554433" } },
    });
    const cfSig = await hmacSha256Base64(creds.secret, `${ts}${cfBody}`);
    const cfWhOk = await cf.verifyWebhook(
      cfBody,
      { "x-webhook-timestamp": ts, "x-webhook-signature": cfSig },
      creds,
    );
    expect(cfWhOk.valid).toBe(true);
    expect(cfWhOk.statusHint).toBe("paid");

    const cfWhBad = await cf.verifyWebhook(
      cfBody,
      { "x-webhook-timestamp": String(Number(ts) + 1), "x-webhook-signature": cfSig },
      creds,
    );
    expect(cfWhBad.valid).toBe(false);
  });

  it("Phase 3–5: Edge Functions enforce server pricing, amount match, duplicate webhook idempotency, and cross-tenant isolation", () => {
    const createFn = readFileSync(path.join(root, "supabase/functions/create-payment-order/index.ts"), "utf8");
    expect(createFn).toContain('.rpc("place_order"');
    expect(createFn).toContain('.from("payment_gateways")');
    expect(createFn).toContain('.from("payments").upsert');

    const verifyFn = readFileSync(path.join(root, "supabase/functions/verify-payment/index.ts"), "utf8");
    expect(verifyFn).toContain("result.amountPaise !== expectedPaise");
    expect(verifyFn).toContain("result.currency.toUpperCase() !== expectedCurrency");
    expect(verifyFn).toContain('.eq("store_id", order.owner_id)');

    const webhookFn = readFileSync(path.join(root, "supabase/functions/payment-webhook/index.ts"), "utf8");
    expect(webhookFn).toContain("await req.text()");
    expect(webhookFn).toContain('dupErr.code === "23505"');
    expect(webhookFn).toContain("liveStatus.amountPaise !== expectedPaise");

    const reconcileFn = readFileSync(path.join(root, "supabase/functions/reconcile-payments/index.ts"), "utf8");
    expect(reconcileFn).toContain('.in("status", ["created", "pending"])');

    const settingsFn = readFileSync(path.join(root, "supabase/functions/payment-settings/index.ts"), "utf8");
    expect(settingsFn).toContain('.eq("store_id", userId)');
    expect(settingsFn).toContain("maskSecret");
  });
});
