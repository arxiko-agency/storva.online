import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getInvoice } from "@/lib/commerce.functions";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { numberToIndianWords } from "@/lib/invoice-utils";

const invoiceOptions = (orderId: string) =>
  queryOptions({
    queryKey: ["invoice", orderId],
    queryFn: () => getInvoice({ data: { orderId } }),
    retry: false,
  });

export const Route = createFileRoute("/invoice/$orderId")({
  head: () => pageHead("GST Invoice", "Printable tax invoice for your STORVA order."),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(invoiceOptions(params.orderId)),
  errorComponent: ({ error }) => (
    <main className="mx-auto max-w-2xl px-6 py-16 text-center">
      <h1 className="text-xl font-semibold">Invoice unavailable</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error instanceof Error ? error.message : "We couldn't load this invoice."}
      </p>
      <Button asChild variant="outline" className="mt-6">
        <Link to="/orders">Back to orders</Link>
      </Button>
    </main>
  ),
  component: InvoicePage,
});

const num = (v: unknown) => Number(v ?? 0);

function InvoicePage() {
  const { orderId } = Route.useParams();
  const { data } = useSuspenseQuery(invoiceOptions(orderId));
  const { order, seller, storeName } = data;
  const billOfSupply = !order.gst_applied;
  const addr = (order.shipping_address && typeof order.shipping_address === "object"
    ? order.shipping_address
    : {}) as Record<string, string | undefined>;
  const isCancelled = order.status === "cancelled";
  const items = (order.order_items ?? []) as {
    title: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    hsn_code: string | null;
    gst_rate: number | null;
    taxable_value: number | null;
    tax_amount: number | null;
  }[];
  const shippingFee = num(order.shipping_fee);
  const codFee = num(order.cod_fee);
  const total = num(order.total);
  const taxable = items.reduce((sum, i) => sum + num(i.taxable_value ?? i.line_total), 0);
  const methodLabel = ({ cod: "Cash on Delivery", upi: "UPI", international: "International card", paypal: "PayPal" } as Record<string, string>)[order.payment_method] ?? order.payment_method;
  const date = new Date(order.invoiced_at ?? order.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const orderNo = order.order_number != null ? `#${order.order_number}` : order.id.slice(0, 8);

  return (
    <div className="min-h-screen bg-background px-4 py-8 text-foreground print:bg-white print:p-0">
      <div className="mx-auto mb-6 flex max-w-3xl flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="outline" size="sm">
          <Link to="/orders">
            <ArrowLeft className="size-4" /> Back to orders
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => window.print()}
            className="bg-forest text-primary-foreground"
          >
            <Printer className="size-4" /> Print invoice
          </Button>
        </div>
      </div>

      <article className="relative mx-auto max-w-3xl rounded-xl border bg-surface p-8 shadow-xs print:border-0 print:shadow-none">
        {isCancelled ? (
          <div className="mb-4 inline-flex rounded-md border-2 border-danger px-3 py-1 text-xs font-bold uppercase tracking-widest text-danger">
            CANCELLED
          </div>
        ) : null}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-forest">
              {billOfSupply ? "Bill of Supply" : "Tax Invoice"}
            </p>
            <h1 className="mt-1 text-2xl font-semibold">{seller?.legal_name || storeName}</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {seller?.business_address ?? ""}
            </p>
            {!billOfSupply ? (
              <p className="mt-1 font-mono text-xs">GSTIN: {seller?.gstin ?? "—"}</p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Composition / Non-GST supply</p>
            )}
          </div>
          <div className="text-right text-xs">
            <p className="text-sm font-semibold">Invoice {order.invoice_number}</p>
            <p className="mt-1 text-muted-foreground">Order {orderNo}</p>
            <p className="text-muted-foreground">Date: {date}</p>
            <p className="text-muted-foreground">Payment: {methodLabel}</p>
          </div>
        </header>

        <section className="grid gap-4 border-b py-5 text-xs sm:grid-cols-2">
          <div>
            <p className="font-medium uppercase tracking-wider text-muted-foreground">Billed to</p>
            <p className="mt-1.5 text-sm font-medium">{order.customer_name}</p>
            <p className="text-muted-foreground">{order.customer_phone ?? ""}</p>
          </div>
          <div>
            <p className="font-medium uppercase tracking-wider text-muted-foreground">
              Place of supply
            </p>
            <p className="mt-1.5 text-sm">{[addr.line1, addr.line2].filter(Boolean).join(", ")}</p>
            <p className="text-muted-foreground">{[addr.city, addr.state, addr.pincode].filter(Boolean).join(", ")}</p>
          </div>
        </section>

        <table className="mt-6 w-full text-xs">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 font-medium">HSN</th>
              <th className="py-2 font-medium">Qty</th>
              <th className="py-2 font-medium">Rate</th>
              <th className="py-2 font-medium">Taxable</th>
              <th className="py-2 font-medium">GST</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((item, idx) => {
              const lineTax = num(item.tax_amount);
              return (
                <tr key={`${item.title}-${idx}`}>
                  <td className="py-3 font-medium">{item.title}</td>
                  <td className="py-3 font-mono text-muted-foreground">{item.hsn_code ?? "—"}</td>
                  <td className="py-3">{item.quantity}</td>
                  <td className="py-3">{inr(num(item.unit_price))}</td>
                  <td className="py-3">{inr(num(item.taxable_value ?? item.line_total))}</td>
                  <td className="py-3 text-muted-foreground">
                    {billOfSupply ? "0%" : `${num(item.gst_rate)}% · ${inr(lineTax)}`}
                  </td>
                  <td className="py-3 text-right font-medium">{inr(num(item.line_total))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <section className="mt-6 flex flex-col items-end border-t pt-4 text-xs">
          <div className="w-full max-w-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Taxable value</span>
              <span>{inr(taxable)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Delivery</span>
              <span>{shippingFee > 0 ? inr(shippingFee) : "Free"}</span>
            </div>
            {codFee > 0 ? (
              <div className="flex justify-between">
                <span className="text-muted-foreground">COD fee</span>
                <span>{inr(codFee)}</span>
              </div>
            ) : null}
            {!billOfSupply && num(order.igst) > 0 ? (
              <div className="flex justify-between">
                <span className="text-muted-foreground">IGST</span>
                <span>{inr(num(order.igst))}</span>
              </div>
            ) : !billOfSupply ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">CGST</span>
                  <span>{inr(num(order.cgst))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">SGST</span>
                  <span>{inr(num(order.sgst))}</span>
                </div>
              </>
            ) : null}
            {isCancelled ? (
              <div className="flex justify-between text-danger">
                <span>Refunded</span>
                <span>-{inr(num(order.refunded_amount) || total)}</span>
              </div>
            ) : null}
            <div className="flex justify-between border-t pt-2 text-sm font-semibold">
              <span>Invoice total</span>
              <span>{inr(total)}</span>
            </div>
          </div>
        </section>

        <footer className="mt-6 border-t pt-4 text-xs">
          <p className="text-muted-foreground">Amount in words</p>
          <p className="mt-0.5 font-medium">{numberToIndianWords(total)}</p>
        </footer>
      </article>
    </div>
  );
}
