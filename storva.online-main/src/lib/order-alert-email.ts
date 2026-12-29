import { escapeHtml, formatMoney, type ShippingAddress } from "./order-rules";

export type AlertOrder = {
  id: string; order_number: number | string | null; created_at: string; total: number | string;
  customer_name: string; customer_phone: string | null; customer_email: string | null;
  shipping_address: unknown; notes: string | null; payment_method?: string | null; payment_status?: string | null;
};
export type AlertItem = { title: string; quantity: number; unit_price: number | string; line_total: number | string };

export function paymentLabel(method: string | null | undefined, status?: string | null) {
  const m = (method ?? "cod").toLowerCase();
  const name = m === "cod" ? "Cash on delivery" : m === "upi" ? "UPI" : m === "card" ? "Card" : m === "online" ? "Online payment" : m.replace(/_/g, " ");
  return status === "paid" ? `${name} (paid)` : status === "refunded" ? `${name} (refunded)` : status === "failed" ? `${name} (failed)` : name;
}

export function formatAddress(raw: unknown) {
  const a = (raw ?? {}) as ShippingAddress;
  return [a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(", ");
}

/** Builds the merchant's new-order email. Pure function: no network, no database. */
export function buildOrderAlertEmail(order: AlertOrder, items: AlertItem[], store: string, link: string | null) {
  const address = formatAddress(order.shipping_address) || "Not provided";
  const pay = paymentLabel(order.payment_method, order.payment_status);
  const phone = order.customer_phone || "Not provided";
  const subject = `New order #${order.order_number} — ${formatMoney(order.total)} from ${order.customer_name.replace(/[\r\n]+/g, " ").slice(0, 80)}`;
  const text = [
    `New order #${order.order_number} on ${store}`,
    "",
    "Items:",
    ...items.map(i => `  ${i.quantity} × ${i.title} — ${formatMoney(i.line_total)}`),
    "",
    `Total: ${formatMoney(order.total)}`,
    `Payment: ${pay}`,
    "",
    `Customer: ${order.customer_name}`,
    `Phone: ${phone}`,
    order.customer_email ? `Email: ${order.customer_email}` : "",
    `Deliver to: ${address}`,
    order.notes ? `Notes: ${order.notes}` : "",
    link ? `\nView this order in STORVA: ${link}` : "",
  ].filter(l => l !== "").join("\n");
  const e = escapeHtml;
  const html = `<div style="font-family:Arial,sans-serif;color:#1f2a24;max-width:560px">
<h2 style="margin:0 0 4px">New order #${e(String(order.order_number))}</h2>
<p style="margin:0 0 16px;color:#5b6b62">${e(store)} · ${e(new Date(order.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</p>
<table style="width:100%;border-collapse:collapse">${items.map(i => `<tr><td style="padding:6px 0;border-bottom:1px solid #e3e8e5">${i.quantity} × ${e(i.title)}</td><td style="padding:6px 0;border-bottom:1px solid #e3e8e5;text-align:right">${e(formatMoney(i.line_total))}</td></tr>`).join("")}
<tr><td style="padding:8px 0;font-weight:bold">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold">${e(formatMoney(order.total))}</td></tr></table>
<p style="margin:8px 0 16px"><b>Payment:</b> ${e(pay)}</p>
<p style="margin:16px 0 4px"><b>${e(order.customer_name)}</b><br>${e(phone)}${order.customer_email ? `<br>${e(order.customer_email)}` : ""}</p>
<p style="margin:0 0 16px"><b>Deliver to:</b> ${e(address)}</p>
${order.notes ? `<p style="margin:0 0 16px"><b>Notes:</b> ${e(order.notes)}</p>` : ""}
${link ? `<p><a href="${e(link)}" style="background:#1d6b52;color:#ffffff;padding:10px 16px;border-radius:6px;text-decoration:none">View order #${e(String(order.order_number))} in STORVA</a></p>` : ""}
</div>`;
  return { subject, text, html };
}
