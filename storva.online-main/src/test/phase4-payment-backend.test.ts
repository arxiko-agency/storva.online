import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sanitizePaymentMetadata } from "@/lib/payment-log-rules";
import {
  generatePaytmChecksum,
  hmacSha256Base64,
  sha256Hex,
  verifyCashfreeWebhookSignature,
  verifyPaytmChecksum,
  verifyPhonePeWebhookAuth,
  verifyRazorpayWebhook,
} from "@/lib/payment-gateways.server";
import { hmacSha256Hex } from "@/lib/razorpay.server";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

describe("Phase 4: Critical Payment Backend Hardening", () => {
  it("strips secrets, tokens, card/CVV/PIN/OTP fields from payment log metadata", () => {
    const clean = sanitizePaymentMetadata({
      orderId: "ord_123",
      provider: "razorpay",
      amount: 499,
      keySecret: "rzp_secret_123",
      clientSecret: "cf_secret",
      webhookSecret: "wh_secret",
      authorization: "Bearer secret-token",
      cvv: "123",
      cardNumber: "4111222233334444",
      upiPin: "9876",
      otp: "654321",
      nested: {
        token: "tok_abc",
        note: "legit info",
      },
    });

    expect(clean["orderId"]).toBe("ord_123");
    expect(clean["provider"]).toBe("razorpay");
    expect(clean["amount"]).toBe(499);
    expect(clean["keySecret"]).toBeUndefined();
    expect(clean["clientSecret"]).toBeUndefined();
    expect(clean["webhookSecret"]).toBeUndefined();
    expect(clean["authorization"]).toBeUndefined();
    expect(clean["cvv"]).toBeUndefined();
    expect(clean["cardNumber"]).toBeUndefined();
    expect(clean["upiPin"]).toBeUndefined();
    expect(clean["otp"]).toBeUndefined();
    expect((clean["nested"] as Record<string, unknown>)["token"]).toBeUndefined();
    expect((clean["nested"] as Record<string, unknown>)["note"]).toBe("legit info");
  });

  it("verifies raw-body webhook signatures across Razorpay, Cashfree, PhonePe, and Paytm", async () => {
    const rawBody = '{"event":"payment.captured","order_id":"ord_1","amount":500}';
    const tamperedBody = '{"event":"payment.captured","order_id":"ord_1","amount":1}';

    const rzSecret = "rz_wh_secret";
    const rzSig = await hmacSha256Hex(rzSecret, rawBody);
    expect(await verifyRazorpayWebhook({ signature: rzSig, rawBody, webhookSecret: rzSecret })).toBe(true);
    expect(await verifyRazorpayWebhook({ signature: rzSig, rawBody: tamperedBody, webhookSecret: rzSecret })).toBe(false);

    const cfSecret = "cf_secret_key";
    const cfTs = "1735000000";
    const cfSig = await hmacSha256Base64(cfSecret, `${cfTs}${rawBody}`);
    expect(
      await verifyCashfreeWebhookSignature({
        timestamp: cfTs,
        signature: cfSig,
        rawBody,
        clientSecret: cfSecret,
      }),
    ).toBe(true);
    expect(
      await verifyCashfreeWebhookSignature({
        timestamp: cfTs,
        signature: cfSig,
        rawBody: tamperedBody,
        clientSecret: cfSecret,
      }),
    ).toBe(false);

    const ppHash = await sha256Hex("merchant_user:merchant_pass");
    expect(
      await verifyPhonePeWebhookAuth({
        authorizationHeader: `SHA256 ${ppHash}`,
        username: "merchant_user",
        password: "merchant_pass",
      }),
    ).toBe(true);
    expect(
      await verifyPhonePeWebhookAuth({
        authorizationHeader: `SHA256 ${ppHash}`,
        username: "merchant_user",
        password: "wrong",
      }),
    ).toBe(false);

    const ptKey = "1234567890123456";
    const ptBody = '{"mid":"M1","orderId":"ORD1"}';
    const ptSum = await generatePaytmChecksum(ptBody, ptKey);
    expect(await verifyPaytmChecksum(ptBody, ptKey, ptSum)).toBe(true);
    expect(await verifyPaytmChecksum('{"mid":"M1","orderId":"ORD2"}', ptKey, ptSum)).toBe(false);
  });

  it("enforces append-only payment_logs, duplicate-payment flags, and multi-method attach_razorpay_order in 0030", () => {
    const sql = fs.readFileSync(
      path.join(REPO_ROOT, "drizzle/migrations/0030_payment_backend_hardening.sql"),
      "utf8",
    );
    expect(sql).toContain("prevent_payment_logs_mutation");
    expect(sql).toContain("payment_logs_no_update");
    expect(sql).toContain("payment_logs_no_delete");
    expect(sql).toContain("payment_method in ('upi', 'international', 'paypal')");
    expect(sql).toContain("paid_twice");
    expect(sql).toContain("late_after_expiry");
    expect(sql).toContain("duplicate_payment");
    expect(sql).toContain("for update");
  });

  it("includes both Vercel cron fallback and 10-minute GitHub Actions reconciliation scheduler", () => {
    const vercel = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "vercel.json"), "utf8"),
    ) as { crons?: Array<{ path?: string; schedule?: string }> };
    expect(vercel.crons?.[0]?.path).toBe("/api/public/hooks/reconcile-payments");
    expect(vercel.crons?.[0]?.schedule).toBeTruthy();

    const gh = fs.readFileSync(
      path.join(REPO_ROOT, ".github/workflows/payment-reconcile.yml"),
      "utf8",
    );
    expect(gh).toContain("/api/public/hooks/reconcile-payments");
    expect(gh).toContain("CRON_SECRET");
  });
});
