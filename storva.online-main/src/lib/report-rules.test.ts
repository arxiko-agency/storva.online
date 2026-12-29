import { describe, expect, it } from "vitest";
import { gstInvoicesCsv, lastDays, normalizeAnalytics, pct, summarizeOrdersRevenue } from "./report-rules";

describe("analytics & reports (Module 14)", () => {
  it("computes conversion percentages safely", () => { expect(pct(1, 8)).toBe(12.5); expect(pct(3, 0)).toBe(0); });
  it("gives the last 7 days in India time", () => expect(lastDays(7, new Date("2026-11-18T20:00:00Z"))).toEqual({ from: "2026-11-13", to: "2026-11-19" }));
  it("lists cancelled invoices with zero values so numbering has no gaps", () => {
    const csv = gstInvoicesCsv({ hsn: [], invoices: [
      { invoice_number: "INV/2026-27/00001", invoiced_at: "2026-11-18T05:00:00Z", order_number: 1, customer: "Asha", place_of_supply: "Kerala", taxable: 1000, cgst: 90, sgst: 90, igst: 0, shipping: 50, cod_fee: 20, total: 1250, status: "delivered" },
      { invoice_number: "INV/2026-27/00002", invoiced_at: "2026-11-18T06:00:00Z", order_number: 2, customer: "Ravi", place_of_supply: "Goa", taxable: 500, cgst: 0, sgst: 0, igst: 90, shipping: 0, cod_fee: 0, total: 590, status: "cancelled" },
    ] }).split("\r\n");
    expect(csv[1]).toContain("INV/2026-27/00001,2026-11-18,1,Asha,Kerala,1000.00,90.00,90.00,0.00,50.00,20.00,1250.00,Issued");
    expect(csv[2]).toContain("0.00,0.00,0.00,0.00,0.00,0.00,0.00,Cancelled");
  });
  it("guards CSV exports against spreadsheet formula injection", () => {
    const csv = gstInvoicesCsv({ hsn: [], invoices: [{ invoice_number: "X", invoiced_at: "2026-11-18T05:00:00Z", order_number: 1, customer: "=HYPERLINK(1)", place_of_supply: null, taxable: 0, cgst: 0, sgst: 0, igst: 0, shipping: 0, cod_fee: 0, total: 0, status: "delivered" }] });
    expect(csv).toContain("'=HYPERLINK(1)");
  });
  it("accurately separates collected, pending, COD pending, failed, cancelled, refunded, and net revenue", () => {
    const summary = summarizeOrdersRevenue([
      { id: "1", status: "confirmed", payment_method: "upi", payment_status: "paid", total: 1000, refunded_amount: 0 },
      { id: "1", status: "confirmed", payment_method: "upi", payment_status: "paid", total: 1000, refunded_amount: 0 }, // duplicate id ignored
      { id: "2", status: "delivered", payment_method: "cod", payment_status: "paid", total: 500, refunded_amount: 0 },
      { id: "3", status: "pending", payment_method: "cod", payment_status: "pending", total: 800, refunded_amount: 0 },
      { id: "4", status: "pending", payment_method: "upi", payment_status: "pending", total: 300, refunded_amount: 0 },
      { id: "5", status: "cancelled", payment_method: "upi", payment_status: "failed", total: 600, refunded_amount: 0 },
      { id: "6", status: "cancelled", payment_method: "cod", payment_status: "pending", total: 400, refunded_amount: 0 },
      { id: "7", status: "cancelled", payment_method: "upi", payment_status: "refunded", total: 250, refunded_amount: 250 },
      { id: "8", status: "delivered", payment_method: "upi", payment_status: "paid", total: 700, refunded_amount: 200 },
    ]);
    expect(summary).toEqual({
      totalOrderValue: 3300,       // 1000 + 500 + 800 + 300 + 700 (excludes failed #5 and cancelled #6/#7)
      collectedRevenue: 2450,      // 1000 + 500 + 250 + 700 (only paid/refunded)
      pendingPayments: 1100,       // 800 COD + 300 UPI
      codPendingCollections: 800,  // only pending active COD
      failedPayments: 600,         // #5
      cancelledOrdersValue: 650,   // #6 (400) + #7 (250)
      refundedAmount: 450,         // 250 + 200
      netCollectedRevenue: 2000,   // 2450 - 450
    });
  });
  it("normalizes separated revenue totals safely", () => {
    const r = normalizeAnalytics({
      totals: { total_order_value: "3300", collected_revenue: 2450, refunded_amount: 450, net_collected_revenue: 2000, cod_pending_collections: 800, failed_payments: 600 },
      daily: [{ day: "2026-12-04T00:00:00Z", visitors: 10, orders: 2, revenue: 1500, order_value: 2300 }],
    });
    expect(r.totals.net_collected_revenue).toBe(2000);
    expect(r.totals.cod_pending_collections).toBe(800);
    expect(r.daily[0]?.order_value).toBe(2300);
  });
  it("includes international & PayPal orders in collected or pending analytics accurately without counting COD pending as collected", () => {
    const summary = summarizeOrdersRevenue([
      { id: "a", status: "confirmed", payment_method: "international", payment_status: "paid", total: 2400, refunded_amount: 0 },
      { id: "b", status: "pending", payment_method: "paypal", payment_status: "pending", total: 1100, refunded_amount: 0 },
      { id: "c", status: "confirmed", payment_method: "cod", payment_status: "pending", total: 900, refunded_amount: 0 },
    ]);
    expect(summary).toEqual({
      totalOrderValue: 4400,
      collectedRevenue: 2400,
      pendingPayments: 2000,
      codPendingCollections: 900,
      failedPayments: 0,
      cancelledOrdersValue: 0,
      refundedAmount: 0,
      netCollectedRevenue: 2400,
    });
  });
});
