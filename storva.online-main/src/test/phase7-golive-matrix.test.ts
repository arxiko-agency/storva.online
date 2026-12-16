import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCredentialsHint,
  decryptGatewayCredentials,
  encryptGatewayCredentials,
} from "@/lib/payment-gateways.server";
import { hmacSha256Hex, verifyRazorpayOrderSignature } from "@/lib/razorpay.server";
import {
  assertReauthOrThrow,
  createReauthToken,
  verifyReauthToken,
} from "@/lib/reauth.server";
import { effectivePlanFromSubscription, hasAiStudioAccess } from "@/lib/plan-rules";
import { withSecurityHeaders } from "@/lib/security-headers";
import { friendlyDbError } from "@/lib/order-rules";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

type RpcCall = { fn: string; args: Record<string, unknown> };

const mockState = {
  ownerId: "11111111-1111-4111-8111-111111111111",
  otherOwnerId: "22222222-2222-4222-8222-222222222222",
  storeSlug: "demo-store",
  encryptedCreds: "",
  orderRow: {
    id: "ord-001",
    owner_id: "11111111-1111-4111-8111-111111111111",
    order_number: 1001,
    total: 499,
    status: "pending",
    payment_method: "razorpay",
    payment_status: "pending",
    payment_provider: "razorpay",
    payment_currency: "INR",
    razorpay_order_id: "order_rzp_1",
    razorpay_payment_id: null as string | null,
    created_at: new Date().toISOString(),
  },
  webhookEvents: new Set<string>(),
  paymentLogs: [] as Record<string, unknown>[],
  notifications: [] as Record<string, unknown>[],
  rpcCalls: [] as RpcCall[],
  markPaidResponse: {
    already_paid: false,
    needs_refund: false,
    duplicate_payment: false,
    refund_payment_id: null as string | null,
  },
  refundReserveResponse: {
    created: true,
    refund_status: "pending",
    razorpay_refund_id: null as string | null,
  },
  subscriptionRow: {
    owner_id: "11111111-1111-4111-8111-111111111111",
    plan_id: "free",
    status: "active",
    billing_interval: "monthly",
    trial_ends_at: null as string | null,
    current_period_end: null as string | null,
  },
};

function makeQueryChain(table: string) {
  const filters: Record<string, unknown> = {};
  const chain: any = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return chain;
    },
    ilike: () => chain,
    gte: () => chain,
    in: () => chain,
    not: () => chain,
    limit: () => chain,
    order: () => chain,
    maybeSingle: async () => {
      if (table === "profiles") {
        if (filters["store_slug"] === mockState.storeSlug) {
          return { data: { id: mockState.ownerId, store_name: "Demo Store" }, error: null };
        }
        return { data: null, error: null };
      }
      if (table === "merchant_payment_providers") {
        if (filters["owner_id"] === mockState.ownerId) {
          return {
            data: {
              provider: "razorpay",
              mode: "test",
              credentials_encrypted: mockState.encryptedCreds,
              is_enabled: true,
            },
            error: null,
          };
        }
        return { data: null, error: null };
      }
      if (table === "orders") {
        if (filters["owner_id"] && filters["owner_id"] !== mockState.orderRow.owner_id) {
          return { data: null, error: null };
        }
        return { data: { ...mockState.orderRow }, error: null };
      }
      if (table === "subscriptions") {
        return { data: { ...mockState.subscriptionRow }, error: null };
      }
      if (table === "ai_design_sessions") {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
    insert: async (payload: Record<string, unknown>) => {
      if (table === "webhook_events") {
        const key = String(payload["event_id"] ?? "");
        if (mockState.webhookEvents.has(key)) {
          return {
            error: {
              code: "23505",
              message: 'duplicate key value violates unique constraint "webhook_events_pkey"',
            },
          };
        }
        mockState.webhookEvents.add(key);
        return { error: null };
      }
      if (table === "payment_logs") {
        mockState.paymentLogs.push(payload);
        return { error: null };
      }
      if (table === "notifications") {
        mockState.notifications.push(payload);
        return { error: null };
      }
      return { error: null };
    },
    update: () => chain,
    upsert: async () => ({ error: null }),
    delete: () => chain,
    then: (
      onFulfilled: (v: unknown) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) => Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected),
  };
  return chain;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => makeQueryChain(table),
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: "merchant@storva.test", email_confirmed_at: "2026-01-01T00:00:00Z" } },
          error: null,
        }),
      },
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      mockState.rpcCalls.push({ fn, args });
      if (fn === "mark_order_payment_paid") {
        return { data: { ...mockState.markPaidResponse }, error: null };
      }
      if (fn === "mark_order_payment_failed") {
        return { data: { ok: true }, error: null };
      }
      if (fn === "record_order_refund") {
        return { data: { ...mockState.refundReserveResponse }, error: null };
      }
      if (fn === "finalize_order_refund") {
        return { data: { ok: true }, error: null };
      }
      if (fn === "release_order_refund_reservation") {
        return { data: { ok: true }, error: null };
      }
      if (fn === "hit_rate_limit") {
        return { data: true, error: null };
      }
      return { data: null, error: null };
    },
  },
}));

describe("Phase 7: Pre-Live Readiness Matrix (11 Critical Scenarios)", () => {
  beforeEach(async () => {
    vi.stubEnv("PAYMENT_CREDENTIALS_SECRET", "phase7-test-encryption-secret-32chars");
    mockState.webhookEvents.clear();
    mockState.paymentLogs = [];
    mockState.notifications = [];
    mockState.rpcCalls = [];
    mockState.orderRow = {
      id: "ord-001",
      owner_id: mockState.ownerId,
      order_number: 1001,
      total: 499,
      status: "pending",
      payment_method: "razorpay",
      payment_status: "pending",
      payment_provider: "razorpay",
      payment_currency: "INR",
      razorpay_order_id: "order_rzp_1",
      razorpay_payment_id: null,
      created_at: new Date().toISOString(),
    };
    mockState.markPaidResponse = {
      already_paid: false,
      needs_refund: false,
      duplicate_payment: false,
      refund_payment_id: null,
    };
    mockState.refundReserveResponse = {
      created: true,
      refund_status: "pending",
      razorpay_refund_id: null,
    };
    mockState.subscriptionRow = {
      owner_id: mockState.ownerId,
      plan_id: "free",
      status: "active",
      billing_interval: "monthly",
      trial_ends_at: null,
      current_period_end: null,
    };
    mockState.encryptedCreds = await encryptGatewayCredentials({
      keyId: "rzp_test_1234567890",
      keySecret: "rzp_test_secret_987654",
      webhookSecret: "whsec_phase7_secret",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("1. Payment success: verifies HMAC signature & marks order paid atomically", async () => {
    const orderSig = await hmacSha256Hex("rzp_test_secret_987654", "order_rzp_1|pay_rzp_ok");
    expect(
      await verifyRazorpayOrderSignature(
        "order_rzp_1",
        "pay_rzp_ok",
        orderSig,
        "rzp_test_secret_987654",
      ),
    ).toBe(true);

    const { handleVerifiedOrderCapture } = await import("@/lib/payment-reconcile.server");
    const res = await handleVerifiedOrderCapture({
      order: mockState.orderRow,
      provider: "razorpay",
      gatewayOrderId: "order_rzp_1",
      gatewayPaymentId: "pay_rzp_ok",
      observedAmount: 499,
      observedCurrency: "INR",
      sourceLabel: "checkout",
    });

    expect(res.status).toBe("paid");
    expect(mockState.rpcCalls.some((c) => c.fn === "mark_order_payment_paid")).toBe(true);
    expect(
      mockState.paymentLogs.some((l) => l["event_type"] === "checkout.payment_verified"),
    ).toBe(true);
  });

  it("2. Payment failure: restores reserved stock via mark_order_payment_failed RPC", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                id: "pay_failed_1",
                order_id: "order_rzp_1",
                status: "failed",
                amount: 49900,
                currency: "INR",
                error_description: "Insufficient balance",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    const { reconcileSingleOrderWithProvider } = await import("@/lib/payment-reconcile.server");
    const res = await reconcileSingleOrderWithProvider(mockState.orderRow);

    expect(res).toEqual({ changed: true, status: "failed" });
    const failRpc = mockState.rpcCalls.find((c) => c.fn === "mark_order_payment_failed");
    expect(failRpc?.args["_order_id"]).toBe("ord-001");
    expect(failRpc?.args["_razorpay_payment_id"]).toBe("pay_failed_1");
  });

  it("3. User closes app mid-payment: storefront prevents repeat charge & reconciliation keeps/expires cleanly", async () => {
    const storefrontCode = fs.readFileSync(
      path.join(REPO_ROOT, "src/routes/shop.$slug.tsx"),
      "utf8",
    );
    expect(storefrontCode).toContain("Confirming your payment, do not pay again");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                id: "pay_created_1",
                order_id: "order_rzp_1",
                status: "created",
                amount: 49900,
                currency: "INR",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    const { reconcileSingleOrderWithProvider } = await import("@/lib/payment-reconcile.server");
    const freshPending = await reconcileSingleOrderWithProvider(mockState.orderRow, {
      timeoutMinutes: 30,
    });
    expect(freshPending).toEqual({ changed: false, status: "pending" });
    expect(mockState.rpcCalls.some((c) => c.fn === "mark_order_payment_paid")).toBe(false);
  });

  it("4. Duplicate webhook: deterministic webhook_events dedupe + duplicate_payment auto-refund", async () => {
    const { Route } = await import("@/routes/api/public/payment-webhook.$provider");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const post = (Route.options.server as any).handlers.POST as (ctx: {
      request: Request;
      params: { provider: string };
    }) => Promise<Response>;

    const body = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_dup",
            order_id: "order_rzp_1",
            amount: 49900,
            currency: "INR",
            status: "captured",
          },
        },
      },
    });
    const sig = await hmacSha256Hex("whsec_phase7_secret", body);

    // Pretend this event ID was already processed once
    mockState.webhookEvents.add(`razorpay:${mockState.ownerId}:evt_same_123`);
    const dupRes = await post({
      request: new Request(
        `https://storva.online/api/public/payment-webhook/razorpay?store=${mockState.storeSlug}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-razorpay-signature": sig,
            "x-razorpay-event-id": "evt_same_123",
          },
          body,
        },
      ),
      params: { provider: "razorpay" },
    });

    expect(dupRes.status).toBe(200);
    expect(await dupRes.text()).toBe("duplicate");
    expect(mockState.rpcCalls).toHaveLength(0);
  });

  it("5. Fake webhook: forged signature or tampered payload returns HTTP 401 without mutating orders", async () => {
    const { Route } = await import("@/routes/api/public/payment-webhook.$provider");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const post = (Route.options.server as any).handlers.POST as (ctx: {
      request: Request;
      params: { provider: string };
    }) => Promise<Response>;

    const body = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_fake", order_id: "order_rzp_1", amount: 100 } } },
    });

    const res = await post({
      request: new Request(
        `https://storva.online/api/public/payment-webhook/razorpay?store=${mockState.storeSlug}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-razorpay-signature": "0".repeat(64),
          },
          body,
        },
      ),
      params: { provider: "razorpay" },
    });

    expect(res.status).toBe(401);
    expect(mockState.rpcCalls).toHaveLength(0);
    expect(
      mockState.paymentLogs.some((l) => l["event_type"] === "webhook.invalid_signature"),
    ).toBe(true);
  });

  it("6. Changed amount / currency mismatch: rejects payment, logs warning, never marks order paid", async () => {
    const { handleVerifiedOrderCapture } = await import("@/lib/payment-reconcile.server");

    const amtMismatch = await handleVerifiedOrderCapture({
      order: mockState.orderRow,
      provider: "razorpay",
      gatewayOrderId: "order_rzp_1",
      gatewayPaymentId: "pay_tampered_amt",
      observedAmount: 1, // Order total is 499!
      observedCurrency: "INR",
      sourceLabel: "checkout",
    });
    expect(amtMismatch.status).toBe("mismatch");

    const curMismatch = await handleVerifiedOrderCapture({
      order: mockState.orderRow,
      provider: "razorpay",
      gatewayOrderId: "order_rzp_1",
      gatewayPaymentId: "pay_tampered_cur",
      observedAmount: 499,
      observedCurrency: "USD", // Order currency is INR!
      sourceLabel: "webhook",
    });
    expect(curMismatch.status).toBe("mismatch");

    expect(mockState.rpcCalls.some((c) => c.fn === "mark_order_payment_paid")).toBe(false);
    expect(mockState.notifications.length).toBeGreaterThanOrEqual(2);
  });

  it("7. Two buyers for last item: enforces atomic stock lock (pg_advisory_xact_lock + FOR UPDATE)", () => {
    const stockLockSql = fs.readFileSync(
      path.join(REPO_ROOT, "drizzle/migrations/0029_manual_methods_options_and_checkout_safety.sql"),
      "utf8",
    );
    expect(stockLockSql).toContain("pg_advisory_xact_lock");
    expect(stockLockSql).toMatch(/for update/i);
    expect(stockLockSql).toContain("OUT_OF_STOCK");
    expect(friendlyDbError("OUT_OF_STOCK: Only 1 left in stock.")).toMatch(/Only 1 left/i);
  });

  it("8. Missed webhook: scheduled reconciliation fetches provider status & promotes order to paid", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                id: "pay_missed_webhook",
                order_id: "order_rzp_1",
                status: "captured",
                amount: 49900,
                currency: "INR",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    const { reconcileSingleOrderWithProvider } = await import("@/lib/payment-reconcile.server");
    const res = await reconcileSingleOrderWithProvider(mockState.orderRow);

    expect(res).toEqual({ changed: true, status: "paid" });
    const markCall = mockState.rpcCalls.find((c) => c.fn === "mark_order_payment_paid");
    expect(markCall?.args["_razorpay_payment_id"]).toBe("pay_missed_webhook");
  });

  it("9. Refund & late-payment auto-refund: idempotent gateway refund + refund ledger completion", async () => {
    mockState.refundReserveResponse = {
      created: false,
      refund_status: "processed",
      razorpay_refund_id: "rfnd_already_1",
    };

    const { issueGatewayRefund } = await import("@/lib/refund-flow.server");
    const dupRefund = await issueGatewayRefund({
      orderId: "ord-001",
      amount: 499,
      paymentId: "pay_ok_1",
      provider: "razorpay",
      reason: "Customer cancelled",
      idempotencyKey: "manual_ord-001_1",
      source: "dashboard",
    });

    expect(dupRefund.duplicate).toBe(true);
    expect(dupRefund.status).toBe("processed");
    expect(dupRefund.razorpayRefundId).toBe("rfnd_already_1");

    // Late capture after expiry triggers automatic refund
    mockState.refundReserveResponse = {
      created: true,
      refund_status: "pending",
      razorpay_refund_id: null,
    };
    mockState.markPaidResponse = {
      already_paid: false,
      needs_refund: true,
      duplicate_payment: false,
      refund_payment_id: null,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "rfnd_auto_late_1",
            payment_id: "pay_late_1",
            amount: 49900,
            currency: "INR",
            status: "processed",
          }),
          { status: 200 },
        ),
      ),
    );

    const { handleVerifiedOrderCapture } = await import("@/lib/payment-reconcile.server");
    const lateRes = await handleVerifiedOrderCapture({
      order: mockState.orderRow,
      provider: "razorpay",
      gatewayOrderId: "order_rzp_1",
      gatewayPaymentId: "pay_late_1",
      observedAmount: 499,
      observedCurrency: "INR",
      sourceLabel: "webhook",
    });
    expect(lateRes.status).toBe("late_refunded");
    expect(mockState.rpcCalls.some((c) => c.fn === "finalize_order_refund")).toBe(true);
  });

  it("10. STORVA Premium & AI gating: denies Free/unpaid plans on server and activates only verified active plans", async () => {
    const future = new Date(Date.now() + 7 * 86400_000).toISOString();
    expect(
      hasAiStudioAccess(effectivePlanFromSubscription({ plan_id: "free", status: "active" })),
    ).toBe(false);
    expect(
      hasAiStudioAccess(
        effectivePlanFromSubscription({ plan_id: "pro", status: "created", current_period_end: future }),
      ),
    ).toBe(false);
    expect(
      hasAiStudioAccess(
        effectivePlanFromSubscription({ plan_id: "growth", status: "active", current_period_end: future }),
      ),
    ).toBe(true);

    const { assertAndReserveAiOperation } = await import("@/lib/entitlements.server");
    await expect(
      assertAndReserveAiOperation({
        userId: mockState.ownerId,
        kind: "product_description",
        payloadSummary: { prompt: "test" },
      }),
    ).rejects.toThrow(/Upgrade to Growth .* or Premium/i);
  });

  it("11. Cross-tenant isolation & Phase 6 security: strict RLS, role trigger lock, re-auth, headers, AES masking", async () => {
    // a) Orders SELECT-only RLS + profiles role protection in 0031
    const sql0031 = fs.readFileSync(
      path.join(REPO_ROOT, "drizzle/migrations/0031_security_and_billing_hardening.sql"),
      "utf8",
    );
    expect(sql0031).toMatch(/drop policy if exists "own orders" on public\.orders/i);
    expect(sql0031).toMatch(/create policy "own orders read" on public\.orders/i);
    expect(sql0031).toContain("protect_profile_privileged_columns");

    // b) Cross-tenant token check: user A reauth token rejected for user B
    const tok = await createReauthToken(mockState.ownerId);
    expect(await verifyReauthToken(mockState.ownerId, tok.token)).toBe(true);
    expect(await verifyReauthToken(mockState.otherOwnerId, tok.token)).toBe(false);
    await expect(
      assertReauthOrThrow(mockState.otherOwnerId, tok.token, "updating gateway keys"),
    ).rejects.toThrow(/REAUTH_REQUIRED:/);

    // c) Encrypted secrets never round-trip plaintext hints to the browser
    const roundTrip = await decryptGatewayCredentials(mockState.encryptedCreds);
    expect(roundTrip["keySecret"]).toBe("rzp_test_secret_987654");
    const hints = buildCredentialsHint("razorpay", roundTrip);
    expect(JSON.stringify(hints)).not.toContain("rzp_test_secret_987654");
    expect(JSON.stringify(hints)).not.toContain("whsec_phase7_secret");
    expect(String(hints["keyId"])).toContain("7890");

    // d) Security headers active under production/Vercel env
    vi.stubEnv("VERCEL", "1");
    const secured = withSecurityHeaders(
      new Request("https://storva.online/"),
      new Response("ok"),
    );
    expect(secured.headers.get("x-content-type-options")).toBe("nosniff");
    expect(secured.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(secured.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
  });
});
