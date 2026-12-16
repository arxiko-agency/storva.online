import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getProviderWebhookUrl,
  PAYMENT_METHOD_CATALOG,
  PAYMENT_PROVIDER_LIST,
  PAYMENT_PROVIDER_MAP,
} from "@/lib/payment-providers";
import {
  buildCredentialsHint,
  decryptGatewayCredentials,
  encryptGatewayCredentials,
  generatePaytmChecksum,
  hmacSha256Base64,
  sha256Hex,
  verifyCashfreeWebhookSignature,
  verifyPaytmChecksum,
  verifyPhonePeWebhookAuth,
  verifyProviderConnection,
  verifyRazorpayWebhook,
} from "@/lib/payment-gateways.server";
import { hmacSha256Hex } from "@/lib/razorpay.server";

describe("Payment provider catalog and official metadata", () => {
  it("lists all 5 required providers with clean brand names and exact official credential keys", () => {
    expect(PAYMENT_PROVIDER_LIST.map((p) => p.id)).toEqual([
      "razorpay",
      "cashfree",
      "phonepe",
      "paytm",
      "paypal",
    ]);

    expect(PAYMENT_PROVIDER_MAP.razorpay.badge).toBe("Recommended for India");
    expect(PAYMENT_PROVIDER_MAP.razorpay.fields.map((f) => f.key)).toEqual([
      "keyId",
      "keySecret",
      "webhookSecret",
    ]);
    expect(PAYMENT_PROVIDER_MAP.cashfree.fields.map((f) => f.key)).toEqual([
      "clientId",
      "clientSecret",
    ]);
    expect(PAYMENT_PROVIDER_MAP.phonepe.fields.map((f) => f.key)).toEqual([
      "clientId",
      "clientSecret",
      "clientVersion",
      "webhookUsername",
      "webhookPassword",
    ]);
    expect(PAYMENT_PROVIDER_MAP.paytm.fields.map((f) => f.key)).toEqual([
      "mid",
      "merchantKey",
      "website",
    ]);
    expect(PAYMENT_PROVIDER_MAP.paypal.fields.map((f) => f.key)).toEqual([
      "clientId",
      "clientSecret",
      "webhookId",
    ]);

    for (const p of PAYMENT_PROVIDER_LIST) {
      expect(p.name).not.toMatch(/1Razorpay|Onsite/i);
    }
  });

  it("includes only supported working payment methods and valid webhook URLs", () => {
    const ids = PAYMENT_METHOD_CATALOG.map((m) => m.id);
    expect(ids).toContain("upi");
    expect(ids).toContain("visa");
    expect(ids).toContain("mastercard");
    expect(ids).toContain("rupay");
    expect(ids).toContain("paytm_wallet");
    expect(ids).toContain("paypal");
    expect(ids).not.toContain("grabpay");
    expect(ids).not.toContain("shopeepay");

    expect(getProviderWebhookUrl("https://storva.online/", "razorpay", "craft-shop")).toBe(
      "https://storva.online/api/public/payment-webhook/razorpay?store=craft-shop",
    );
  });
});

describe("Gateway credential encryption, masking, and webhook signatures", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("encrypts and decrypts credentials and masks secret values from hints", async () => {
    const raw = {
      keyId: "rzp_test_1234567890abcd",
      keySecret: "super_secret_value_xyz",
      webhookSecret: "whsec_abcdef12345",
    };
    const encrypted = await encryptGatewayCredentials(raw);
    expect(encrypted).not.toContain("super_secret_value_xyz");
    const decrypted = await decryptGatewayCredentials(encrypted);
    expect(decrypted).toEqual(raw);

    const hint = buildCredentialsHint("razorpay", raw);
    expect(hint["keyId"]).toBe("rzp_test_••••abcd");
    expect(hint["hasKeySecret"]).toBe(true);
    expect(hint["hasWebhookSecret"]).toBe(true);
    expect(JSON.stringify(hint)).not.toContain("super_secret_value_xyz");
  });

  it("verifies Razorpay, Cashfree, PhonePe v2, and Paytm official signatures", async () => {
    const rawBody = '{"event":"payment.captured"}';
    const rzSig = await hmacSha256Hex("whsec_test", rawBody);
    expect(
      await verifyRazorpayWebhook({ signature: rzSig, rawBody, webhookSecret: "whsec_test" }),
    ).toBe(true);
    expect(
      await verifyRazorpayWebhook({ signature: "bad", rawBody, webhookSecret: "whsec_test" }),
    ).toBe(false);

    const ts = "1700000000";
    const cfSig = await hmacSha256Base64("cf_secret_123", `${ts}${rawBody}`);
    expect(
      await verifyCashfreeWebhookSignature({
        timestamp: ts,
        signature: cfSig,
        rawBody,
        clientSecret: "cf_secret_123",
      }),
    ).toBe(true);

    const ppHash = await sha256Hex("merchant_user:merchant_pass");
    expect(
      await verifyPhonePeWebhookAuth({
        authorizationHeader: ppHash,
        username: "merchant_user",
        password: "merchant_pass",
      }),
    ).toBe(true);

    const paytmBody = JSON.stringify({ mid: "TESTMID123", orderId: "ORD1" });
    const checksum = await generatePaytmChecksum(paytmBody, "1234567890123456");
    expect(await verifyPaytmChecksum(paytmBody, "1234567890123456", checksum)).toBe(true);
    expect(await verifyPaytmChecksum(paytmBody, "wrong_key_123456", checksum)).toBe(false);
  });

  it("validates official connection endpoints and mode checks for all 5 providers", async () => {
    const modeMismatch = await verifyProviderConnection("razorpay", "test", {
      keyId: "rzp_live_123456",
      keySecret: "sec",
    });
    expect(modeMismatch.ok).toBe(false);
    expect(modeMismatch.message).toMatch(/live mode/i);

    const badPaytmLen = await verifyProviderConnection("paytm", "test", {
      mid: "MID123",
      merchantKey: "shortkey",
    });
    expect(badPaytmLen.ok).toBe(false);
    expect(badPaytmLen.message).toMatch(/16 or 32/);

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // 1. Razorpay 200
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    const rzOk = await verifyProviderConnection("razorpay", "test", {
      keyId: "rzp_test_123456",
      keySecret: "rz_secret",
    });
    expect(rzOk.ok).toBe(true);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe("https://api.razorpay.com/v1/orders?count=1");

    // 2. Cashfree 404 (valid keys, order not found) vs 401 (bad keys)
    fetchSpy.mockResolvedValueOnce(new Response("{}", { status: 404 }));
    const cfOk = await verifyProviderConnection("cashfree", "test", {
      clientId: "cf_id",
      clientSecret: "cf_secret",
    });
    expect(cfOk.ok).toBe(true);
    expect(fetchSpy.mock.calls[1]?.[0]).toBe(
      "https://sandbox.cashfree.com/pg/orders/__storva_conn_check__",
    );

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "authentication Failed" }), { status: 401 }),
    );
    const cfFail = await verifyProviderConnection("cashfree", "live", {
      clientId: "cf_id",
      clientSecret: "bad_secret",
    });
    expect(cfFail.ok).toBe(false);

    // 3. PhonePe v2 OAuth token
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: "tok_abc", token_type: "O-Bearer" }), {
        status: 200,
      }),
    );
    const ppOk = await verifyProviderConnection("phonepe", "test", {
      clientId: "pp_id",
      clientSecret: "pp_secret",
      clientVersion: "1",
    });
    expect(ppOk.ok).toBe(true);
    expect(fetchSpy.mock.calls[3]?.[0]).toBe(
      "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token",
    );

    // 4. Paytm v3 order status
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ body: { resultInfo: { resultCode: "334", resultMsg: "Invalid Order ID" } } }),
        { status: 200 },
      ),
    );
    const ptOk = await verifyProviderConnection("paytm", "test", {
      mid: "TESTMID",
      merchantKey: "1234567890123456",
    });
    expect(ptOk.ok).toBe(true);
    expect(fetchSpy.mock.calls[4]?.[0]).toBe(
      "https://securestage.paytmpayments.com/v3/order/status",
    );

    // 5. PayPal OAuth2 token
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: "pp_rest_tok" }), { status: 200 }),
    );
    const paypalOk = await verifyProviderConnection("paypal", "live", {
      clientId: "paypal_id",
      clientSecret: "paypal_sec",
    });
    expect(paypalOk.ok).toBe(true);
    expect(fetchSpy.mock.calls[5]?.[0]).toBe("https://api-m.paypal.com/v1/oauth2/token");
  });

  it("enforces connection test pass requirement at PostgreSQL migration level", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "drizzle/migrations/0028_merchant_payment_providers.sql"),
      "utf8",
    );
    expect(sql).toMatch(/check\s*\(\s*not\s+is_enabled\s+or\s+test_status\s*=\s*'passed'\s*\)/i);
  });
});
