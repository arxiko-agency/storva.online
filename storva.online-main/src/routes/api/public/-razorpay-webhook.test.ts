// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hmacSha256Hex } from "@/lib/razorpay.server";

const inserted: unknown[] = [];
const rpcCalls: { fn: string; args: unknown }[] = [];
let mockOrderRow: Record<string, unknown> | null = null;

vi.mock("@/integrations/supabase/client.server", () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    delete: () => chain,
    maybeSingle: async () => ({ data: mockOrderRow, error: null }),
    update: () => chain,
    upsert: async () => ({}),
  };
  return {
    supabaseAdmin: {
      from: (t: string) => ({
        ...chain,
        insert: async (row: unknown) => {
          inserted.push({ t, row });
          return { error: inserted.length > 1 ? { code: "23505" } : null };
        },
      }),
      rpc: async (fn: string, args: unknown) => {
        rpcCalls.push({ fn, args });
        return { data: { already_paid: false, needs_refund: false }, error: null };
      },
    },
  };
});

async function post(body: string, signature?: string, eventId = "evt_1") {
  const { Route } = await import("./razorpay-webhook");
  const handler = (Route.options.server as { handlers: { POST: (c: { request: Request }) => Promise<Response> } }).handlers.POST;
  return handler({ request: new Request("http://x/api/public/razorpay-webhook", { method: "POST", body, headers: signature ? { "x-razorpay-signature": signature, "x-razorpay-event-id": eventId } : {} }) });
}

describe("Razorpay webhook verification (Module 8 + Storefront UPI)", () => {
  beforeEach(() => { inserted.length = 0; rpcCalls.length = 0; mockOrderRow = null; process.env["RAZORPAY_WEBHOOK_SECRET"] = "test_secret"; });
  afterEach(() => { delete process.env["RAZORPAY_WEBHOOK_SECRET"]; });
  it("refuses events when no webhook secret is configured", async () => { delete process.env["RAZORPAY_WEBHOOK_SECRET"]; expect((await post("{}", "x")).status).toBe(503); });
  it("rejects a missing or wrong signature before touching the database", async () => {
    expect((await post('{"event":"subscription.charged"}')).status).toBe(401);
    expect((await post('{"event":"subscription.charged"}', "deadbeef")).status).toBe(401);
    expect(inserted).toHaveLength(0);
  });
  it("accepts a correctly signed event and ignores a replay of the same event", async () => {
    const body = JSON.stringify({ event: "subscription.authenticated", payload: {} });
    const sig = await hmacSha256Hex("test_secret", body);
    expect((await post(body, sig)).status).toBe(200);
    const replay = await post(body, sig);
    expect(await replay.text()).toBe("duplicate");
  });
  it("marks a matching storefront UPI order paid on payment.captured", async () => {
    mockOrderRow = { id: "ord-1", owner_id: "own-1", order_number: 1005, total: 1230, payment_method: "upi", payment_status: "pending", status: "pending" };
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_123", order_id: "order_rz_1", amount: 123000, currency: "INR", status: "captured" } } } });
    const sig = await hmacSha256Hex("test_secret", body);
    const res = await post(body, sig, "evt_cap_1");
    expect(res.status).toBe(200);
    expect(rpcCalls.some(c => c.fn === "mark_order_payment_paid")).toBe(true);
  });
  it("records a gateway refund on refund.processed", async () => {
    mockOrderRow = { id: "ord-1" };
    const body = JSON.stringify({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_123", amount: 50000, status: "processed" } } } });
    const sig = await hmacSha256Hex("test_secret", body);
    const res = await post(body, sig, "evt_ref_1");
    expect(res.status).toBe(200);
    expect(rpcCalls.some(c => c.fn === "record_order_refund")).toBe(true);
  });
  it("marks matching UPI order failed on payment.failed", async () => {
    mockOrderRow = { id: "ord-2", payment_method: "upi", payment_status: "pending" };
    const body = JSON.stringify({ event: "payment.failed", payload: { payment: { entity: { id: "pay_fail_1", order_id: "order_rz_2", amount: 50000, currency: "INR", status: "failed", error_description: "UPI PIN failed" } } } });
    const sig = await hmacSha256Hex("test_secret", body);
    const res = await post(body, sig, "evt_fail_1");
    expect(res.status).toBe(200);
    expect(rpcCalls.some(c => c.fn === "mark_order_payment_failed")).toBe(true);
  });
});
