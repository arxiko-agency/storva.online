import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canDispatch, isGatewayPaymentId } from "../lib/order-rules";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("payment safety", () => {
  it("never dispatches an unpaid online order", () => {
    for (const method of ["upi", "international", "paypal"]) {
      for (const status of ["pending", "failed", "refunded"]) expect(canDispatch(method, status)).toBe(false);
      expect(canDispatch(method, "paid")).toBe(true);
    }
    expect(canDispatch("cod", "pending")).toBe(true);
  });

  it("does not treat a UTR as a gateway payment", () => {
    expect(isGatewayPaymentId("412345678901")).toBe(false);
    expect(isGatewayPaymentId(null)).toBe(false);
    expect(isGatewayPaymentId("pay_Abc123")).toBe(true);
  });

  // Source checks: these show the guard is present, not that it ran against a database.
  it("requires bank confirmation and never stores the UTR as a payment id", () => {
    const src = read("lib/orders.functions.ts");
    expect(src).toContain("bankConfirmed: z.literal(true)");
    expect(src).not.toContain("razorpay_payment_id: cleanUtr");
  });

  it("guards status changes and courier booking on the server", () => {
    expect(read("lib/orders.functions.ts")).toContain("throw new Error(UNPAID_DISPATCH_MESSAGE)");
    expect(read("lib/commerce.functions.ts")).toContain("throw new Error(UNPAID_DISPATCH_MESSAGE)");
  });
});
