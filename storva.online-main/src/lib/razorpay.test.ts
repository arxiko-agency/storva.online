import { describe, expect, it } from "vitest";
import { hmacSha256Hex, timingSafeEqualStr, verifyRazorpayOrderSignature } from "./razorpay.server";

describe("razorpay signature", () => {
  it("computes HMAC-SHA256 hex (RFC 4231 case 2)", async () => {
    expect(await hmacSha256Hex("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });
  it("rejects a mismatched signature", () => expect(timingSafeEqualStr("abc", "abd")).toBe(false));
  it("verifies Razorpay order_id|payment_id signatures and rejects tampered inputs", async () => {
    const secret = "rzp_test_secret";
    const orderId = "order_123";
    const paymentId = "pay_456";
    const sig = await hmacSha256Hex(secret, `${orderId}|${paymentId}`);
    expect(await verifyRazorpayOrderSignature(orderId, paymentId, sig, secret)).toBe(true);
    expect(await verifyRazorpayOrderSignature("order_other", paymentId, sig, secret)).toBe(false);
    expect(await verifyRazorpayOrderSignature(orderId, "pay_other", sig, secret)).toBe(false);
    expect(await verifyRazorpayOrderSignature(orderId, paymentId, "deadbeef", secret)).toBe(false);
  });
});
