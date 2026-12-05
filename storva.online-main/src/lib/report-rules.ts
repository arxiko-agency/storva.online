import { toCsv } from "./order-rules";
import type { AnalyticsReport, GstReport } from "./analytics.functions";

const toNum = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const asRows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : []);
const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * Turns the database's analytics JSON into the exact shape the screens use. Numbers that came back null or as text become real numbers
 * (0 when nothing was recorded), days become plain YYYY-MM-DD (the database may send a full timestamp), and missing lists become empty lists.
 * It never invents records: a reply that is not an object at all is an error, not a report of zeros.
 */
export function normalizeAnalytics(raw: unknown): AnalyticsReport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Analytics came back in an unexpected format.");
  const r = raw as Record<string, unknown>;
  const t = asObj(r["totals"]), f = asObj(r["funnel"]);
  const net = toNum(t["net_collected_revenue"] ?? t["revenue"]);
  return {
    daily: asRows(r["daily"]).map(d => ({ day: String(d["day"] ?? "").slice(0, 10), visitors: toNum(d["visitors"]), orders: toNum(d["orders"]), revenue: toNum(d["revenue"]), order_value: toNum(d["order_value"] ?? d["revenue"]) })),
    totals: {
      visitors: toNum(t["visitors"]),
      orders: toNum(t["orders"]),
      cancelled: toNum(t["cancelled"]),
      failed_count: toNum(t["failed_count"]),
      pending_count: toNum(t["pending_count"]),
      cod_pending_count: toNum(t["cod_pending_count"]),
      total_order_value: toNum(t["total_order_value"] ?? t["revenue"]),
      collected_revenue: toNum(t["collected_revenue"] ?? net),
      pending_payments: toNum(t["pending_payments"]),
      cod_pending_collections: toNum(t["cod_pending_collections"]),
      upi_pending_payments: toNum(t["upi_pending_payments"]),
      failed_payments: toNum(t["failed_payments"]),
      cancelled_orders_value: toNum(t["cancelled_orders_value"]),
      refunded_amount: toNum(t["refunded_amount"]),
      net_collected_revenue: net,
      revenue: net,
      tax: toNum(t["tax"]),
      shipping: toNum(t["shipping"]),
      delivered_revenue: toNum(t["delivered_revenue"]),
      customers: toNum(t["customers"]),
      repeat_customers: toNum(t["repeat_customers"]),
    },
    funnel: { view: toNum(f["view"]), add_to_cart: toNum(f["add_to_cart"]), checkout_start: toNum(f["checkout_start"]), order: toNum(f["order"]) },
    sources: asRows(r["sources"]).map(x => ({ source: String(x["source"] ?? "direct"), visitors: toNum(x["visitors"]) })),
    status: Object.fromEntries(Object.entries(asObj(r["status"])).map(([k, v]) => [k, toNum(v)])),
    top_products: asRows(r["top_products"]).map(x => ({ title: String(x["title"] ?? ""), units: toNum(x["units"]), revenue: toNum(x["revenue"]) })),
  };
}

export type RevenueOrderRow = {
  id?: string;
  status: string;
  payment_method: string;
  payment_status: string;
  total: number | string;
  refunded_amount?: number | string | null;
};

/** Pure revenue separator mirroring public.analytics_report rules in the database. */
export function summarizeOrdersRevenue(rows: RevenueOrderRow[]) {
  const seen = new Set<string>();
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  let totalOrderValue = 0;
  let collectedRevenue = 0;
  let pendingPayments = 0;
  let codPendingCollections = 0;
  let failedPayments = 0;
  let cancelledOrdersValue = 0;
  let refundedAmount = 0;
  for (const row of rows) {
    if (row.id) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
    }
    const total = Math.max(0, Number(row.total) || 0);
    const effRefunded = Math.min(total, Math.max(Number(row.refunded_amount ?? 0) || 0, row.payment_status === "refunded" ? total : 0));
    if (row.status !== "cancelled" && row.payment_status !== "failed") totalOrderValue += total;
    if (row.payment_status === "paid" || row.payment_status === "refunded") collectedRevenue += total;
    if (row.payment_status === "pending" && row.status !== "cancelled") {
      pendingPayments += total;
      if (row.payment_method === "cod") codPendingCollections += total;
    }
    if (row.payment_status === "failed") failedPayments += total;
    if (row.status === "cancelled" && row.payment_status !== "failed") cancelledOrdersValue += total;
    refundedAmount += effRefunded;
  }
  return {
    totalOrderValue: r2(totalOrderValue),
    collectedRevenue: r2(collectedRevenue),
    pendingPayments: r2(pendingPayments),
    codPendingCollections: r2(codPendingCollections),
    failedPayments: r2(failedPayments),
    cancelledOrdersValue: r2(cancelledOrdersValue),
    refundedAmount: r2(refundedAmount),
    netCollectedRevenue: r2(Math.max(0, collectedRevenue - refundedAmount)),
  };
}

/** Percentage (one decimal) of b relative to a; 0 when a is 0. */
export function pct(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

/** Last N days ending today in India time, as YYYY-MM-DD strings. */
export function lastDays(n: number, now = new Date()) {
  const ist = (d: Date) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  return { from: ist(new Date(now.getTime() - (n - 1) * 86400000)), to: ist(now) };
}
/** The N days just before lastDays(n), in India time: the comparison period for "vs previous period". */
export function previousDays(n: number, now = new Date()) {
  return lastDays(n, new Date(now.getTime() - n * 86400000));
}

/** Same rules the database enforces (analytics_report): two real dates, start <= end, at most one year. Null when fine. */
export function validateRange(from: string, to: string): string | null {
  const real = (s: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const t = Date.parse(`${s}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
  };
  if (!real(from) || !real(to)) return "Pick a start and end date.";
  if (to < from) return "The start date must be before the end date.";
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 > 366) return "A report can cover at most one year.";
  return null;
}

type SalesRow = { order_number: number | null; created_at: string; status: string; customer_name: string; customer_phone: string | null; shipping_address: unknown; subtotal: number | string; shipping_fee: number | string; cod_fee: number | string; tax_total: number | string; cgst: number | string; sgst: number | string; igst: number | string; total: number | string; payment_method?: string; payment_status: string; refunded_amount?: number | string | null; invoice_number: string | null; source: string };
const n2 = (v: number | string) => Number(v).toFixed(2);
const istDate = (s: string) => new Date(s).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export function salesCsv(rows: SalesRow[]) {
  return toCsv([
    ["Order", "Date", "Status", "Customer", "Phone", "State", "PIN", "Items (incl. GST)", "Delivery", "COD fee", "GST", "CGST", "SGST", "IGST", "Total", "Method", "Payment", "Refunded", "Invoice", "Source"],
    ...rows.map(r => { const a = (r.shipping_address ?? {}) as { state?: string; pincode?: string }; return [r.order_number, istDate(r.created_at), r.status, r.customer_name, r.customer_phone, a.state, a.pincode, n2(r.subtotal), n2(r.shipping_fee), n2(r.cod_fee), n2(r.tax_total), n2(r.cgst), n2(r.sgst), n2(r.igst), n2(r.total), r.payment_method ?? "cod", r.payment_status, n2(r.refunded_amount ?? 0), r.invoice_number, r.source]; }),
  ]);
}

/** Invoice register for GST filing (B2C). Cancelled invoices are listed with zero values so numbering has no gaps. */
export function gstInvoicesCsv(report: GstReport) {
  return toCsv([
    ["Invoice number", "Invoice date", "Order", "Customer", "Place of supply", "Taxable value", "CGST", "SGST", "IGST", "Delivery", "COD fee", "Invoice total", "Status"],
    ...report.invoices.map(i => { const c = i.status === "cancelled"; return [i.invoice_number, istDate(i.invoiced_at), i.order_number, i.customer, i.place_of_supply, c ? "0.00" : n2(i.taxable), c ? "0.00" : n2(i.cgst), c ? "0.00" : n2(i.sgst), c ? "0.00" : n2(i.igst), c ? "0.00" : n2(i.shipping), c ? "0.00" : n2(i.cod_fee), c ? "0.00" : n2(i.total), c ? "Cancelled" : "Issued"]; }),
  ]);
}

export function hsnCsv(report: GstReport) {
  return toCsv([["HSN", "GST rate %", "Quantity", "Taxable value", "Tax"], ...report.hsn.map(h => [h.hsn, h.rate, h.quantity, n2(h.taxable), n2(h.tax)])]);
}

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
