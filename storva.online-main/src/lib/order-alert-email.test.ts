import { describe, expect, it } from "vitest";
import { buildOrderAlertEmail, paymentLabel } from "./order-alert-email";

const order = { id: "11111111-1111-1111-1111-111111111111", order_number: 1042, created_at: "2026-11-28T08:00:00Z", total: 1498, customer_name: "Asha", customer_phone: "+919876543210", customer_email: null, shipping_address: { line1: "12 MG Road", city: "Kochi", state: "Kerala", pincode: "682001" }, notes: null, payment_method: "cod", payment_status: "pending" };
const items = [{ title: "Linen shirt", quantity: 2, unit_price: 749, line_total: 1498 }];

describe("new order alert email", () => {
  it("contains every field the merchant needs", () => {
    const { subject, text, html } = buildOrderAlertEmail(order, items, "Asha Store", "https://app.example/orders?order=abc");
    expect(subject).toContain("#1042");
    for (const part of ["1042", "Asha", "+919876543210", "Linen shirt", "2 ×", "1,498", "Cash on delivery", "12 MG Road, Kochi, Kerala, 682001", "https://app.example/orders?order=abc"]) {
      expect(text).toContain(part);
      expect(html).toContain(part);
    }
  });
  it("escapes customer-supplied text in HTML and keeps the subject on one line", () => {
    const { html, subject } = buildOrderAlertEmail({ ...order, customer_name: "A<script>\nB" }, items, "S", null);
    expect(html).not.toContain("<script>");
    expect(subject).not.toMatch(/[\r\n]/);
  });
  it("labels payment methods", () => {
    expect(paymentLabel("cod")).toBe("Cash on delivery");
    expect(paymentLabel("upi", "paid")).toBe("UPI (paid)");
  });
});
