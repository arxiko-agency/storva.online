import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatPaymentMethod, formatPaymentStatus, friendlyDbError } from "@/lib/order-rules";
import { quoteOrder } from "@/lib/pricing-rules";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

describe("Phase 2B/2C & Phase 3: Manual methods, payment options & checkout safety", () => {
  it("enforces COD min/max order totals and serviceable pincodes", () => {
    const baseSettings = {
      cod_enabled: true,
      cod_fee: 40,
      cod_min_order: 299,
      cod_max_order: 2000,
      cod_pincodes: ["560001", "560002"],
      bank_transfer_enabled: true,
      custom_method_enabled: true,
      custom_method_name: "GPay Business",
    };

    const allowed = quoteOrder([{ price: 500, quantity: 1, gstRate: 0 }], baseSettings, "Karnataka", {
      paymentMethod: "cod",
      pincode: "560001",
    });
    expect(allowed.codAvailable).toBe(true);
    expect(allowed.codFee).toBe(40);
    expect(allowed.total).toBe(540);
    expect(allowed.bankTransferAvailable).toBe(true);
    expect(allowed.customMethodAvailable).toBe(true);

    const wrongPincode = quoteOrder([{ price: 500, quantity: 1, gstRate: 0 }], baseSettings, "Karnataka", {
      paymentMethod: "cod",
      pincode: "110001",
    });
    expect(wrongPincode.codAvailable).toBe(false);

    const belowMin = quoteOrder([{ price: 200, quantity: 1, gstRate: 0 }], baseSettings, "Karnataka", {
      paymentMethod: "cod",
      pincode: "560001",
    });
    expect(belowMin.codAvailable).toBe(false);

    const aboveMax = quoteOrder([{ price: 2500, quantity: 1, gstRate: 0 }], baseSettings, "Karnataka", {
      paymentMethod: "cod",
      pincode: "560001",
    });
    expect(aboveMax.codAvailable).toBe(false);

    const bankQuote = quoteOrder([{ price: 500, quantity: 1, gstRate: 0 }], baseSettings, "Karnataka", {
      paymentMethod: "bank_transfer",
      pincode: "560001",
    });
    expect(bankQuote.codFee).toBe(0);
    expect(bankQuote.total).toBe(500);
  });

  it("formats manual verification statuses and blocks duplicate UTR references clearly", () => {
    expect(formatPaymentMethod("bank_transfer")).toBe("Bank transfer");
    expect(formatPaymentMethod("custom", "Cashfree Link")).toBe("Cashfree Link");

    expect(formatPaymentStatus("upi", "pending")).toBe("Payment pending verification");
    expect(formatPaymentStatus("bank_transfer", "pending")).toBe("Payment pending verification");
    expect(formatPaymentStatus("custom", "pending")).toBe("Payment pending verification");
    expect(formatPaymentStatus("cod", "pending")).toBe("Pending collection");
    expect(formatPaymentStatus("upi", "paid")).toBe("Paid");
    expect(formatPaymentStatus("upi", "failed")).toBe("Failed");
    expect(formatPaymentStatus("upi", "refunded")).toBe("Refunded");

    expect(friendlyDbError("UTR_DUPLICATE: This UTR has already been used")).toMatch(
      /already been used/i,
    );
    expect(
      friendlyDbError('duplicate key value violates unique constraint "orders_owner_utr_unique"'),
    ).toMatch(/already been used/i);
  });

  it("defines unique UTR index, unguessable tracking_token, and manual options in migration 0029", () => {
    const sql = fs.readFileSync(
      path.join(REPO_ROOT, "drizzle/migrations/0029_manual_methods_options_and_checkout_safety.sql"),
      "utf8",
    );
    expect(sql).toContain("orders_owner_utr_unique");
    expect(sql).toContain("tracking_token");
    expect(sql).toContain("cod_pincodes");
    expect(sql).toContain("cod_min_order");
    expect(sql).toContain("payment_timeout_minutes");
    expect(sql).toContain("payment_capture_method");
    expect(sql).toContain("refund_policy");
    expect(sql).toContain("UTR_DUPLICATE");
  });

  it("protects storefront checkout against double-orders and never collects sensitive card/PIN fields", () => {
    const storefrontTsx = fs.readFileSync(
      path.join(REPO_ROOT, "src/routes/shop.$slug.tsx"),
      "utf8",
    );
    expect(storefrontTsx).toContain("storva_ck_");
    expect(storefrontTsx).toContain("submittingRef");
    expect(storefrontTsx).toContain("Confirming your payment, do not pay again");
    expect(storefrontTsx).not.toMatch(/<(?:input|Input)[^>]*(?:cvv|cc-number|cardNumber|upiPin|upi_pin)/i);
  });
});
