import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { getMerchantEntitlements } from "./entitlements.server";
import { friendlyDbError } from "./order-rules";
import { normalizeAnalytics } from "./report-rules";

const range = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scope: z.enum(["overview", "advanced"]).optional(),
}).refine(r => r.from <= r.to, "The start date must be before the end date.");

export type AnalyticsReport = {
  daily: { day: string; visitors: number; orders: number; revenue: number; order_value: number }[];
  totals: {
    visitors: number;
    orders: number;
    cancelled: number;
    failed_count: number;
    pending_count: number;
    cod_pending_count: number;
    total_order_value: number;
    collected_revenue: number;
    pending_payments: number;
    cod_pending_collections: number;
    upi_pending_payments: number;
    failed_payments: number;
    cancelled_orders_value: number;
    refunded_amount: number;
    net_collected_revenue: number;
    revenue: number;
    tax: number;
    shipping: number;
    delivered_revenue: number;
    customers: number;
    repeat_customers: number;
  };
  funnel: { view: number; add_to_cart: number; checkout_start: number; order: number };
  sources: { source: string; visitors: number }[];
  status: Record<string, number>;
  top_products: { title: string; units: number; revenue: number }[];
};
export type GstReport = {
  invoices: { invoice_number: string; invoiced_at: string; order_number: number; customer: string; place_of_supply: string | null; taxable: number; cgst: number; sgst: number; igst: number; shipping: number; cod_fee: number; total: number; status: string }[];
  hsn: { hsn: string; rate: number; quantity: number; taxable: number; tax: number }[];
};

/** Says what is actually wrong when the report function is missing or duplicated in the database, instead of a vague failure. */
function reportError(error: { message: string; code?: string }) {
  console.error("analytics_report failed:", error.code ?? "", error.message);
  if (error.code === "PGRST203" || /best candidate function/i.test(error.message)) return "Analytics is installed twice in the database (an older copy conflicts). Follow the notes at the top of database/hotfix-reapply-0004-analytics.sql.";
  if (error.code === "PGRST202" || /schema cache|function public\.analytics_report/i.test(error.message)) return "Analytics is not set up in the database yet. Run database/hotfix-reapply-0004-analytics.sql in the SQL editor, then reload.";
  return friendlyDbError(error.message);
}

export const getAnalytics = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }) => {
    if (data.scope === "advanced") {
      const ent = await getMerchantEntitlements(context.userId);
      if (!ent.advancedAnalyticsAllowed) {
        throw new Error("PREMIUM_REQUIRED: Advanced analytics & conversion funnel require the Premium plan (₹899/mo).");
      }
    }
    const { data: report, error } = await context.supabase.rpc("analytics_report", { _from: data.from, _to: data.to });
    if (error) throw new Error(reportError(error));
    return normalizeAnalytics(report);
  });

export const getGstReport = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }) => {
    const ent = await getMerchantEntitlements(context.userId);
    if (!ent.advancedAnalyticsAllowed) {
      throw new Error("PREMIUM_REQUIRED: Advanced GST & HSN analytics exports require the Premium plan (₹899/mo).");
    }
    const { data: report, error } = await context.supabase.rpc("gst_report", { _from: data.from, _to: data.to });
    if (error) throw new Error(friendlyDbError(error.message));
    return report as unknown as GstReport;
  });

/** Orders (with tax breakdown) for the sales CSV export. */
export const getSalesExport = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => range.parse(input))
  .handler(async ({ context, data }) => {
    const ent = await getMerchantEntitlements(context.userId);
    if (!ent.advancedAnalyticsAllowed) {
      throw new Error("PREMIUM_REQUIRED: Advanced sales CSV exports require the Premium plan (₹899/mo).");
    }
    const from = new Date(`${data.from}T00:00:00+05:30`).toISOString();
    const to = new Date(new Date(`${data.to}T00:00:00+05:30`).getTime() + 86400000).toISOString();
    const { data: rows, error } = await context.supabase.from("orders").select("order_number, created_at, status, customer_name, customer_phone, shipping_address, subtotal, shipping_fee, cod_fee, tax_total, cgst, sgst, igst, total, payment_method, payment_status, refunded_amount, invoice_number, source").eq("owner_id", context.userId).gte("created_at", from).lt("created_at", to).order("created_at").limit(5000);
    if (error) throw new Error("Could not export orders.");
    return rows;
  });
