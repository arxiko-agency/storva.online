import { buildOrderAlertEmail, type AlertItem } from "./order-alert-email";

type AlertResult = { sent: true } | { sent: false; reason: string };

/** Public address of the app. APP_URL wins (needed behind a proxy such as Render); otherwise the request's own origin. */
export function resolveOrigin(fallback: string | null) {
  const configured = process.env["APP_URL"]?.trim().replace(/\/+$/, "");
  return configured || fallback;
}

/**
 * Emails the store owner (their verified sign-in address) about a new order, then records the outcome on the order.
 * Called only from the outbox worker (processOutbox), which claims each queued row exactly once, so one order produces one email.
 * A second call for an order that was already emailed does nothing.
 */
export async function sendOrderAlert(orderId: string, appOrigin: string | null): Promise<AlertResult> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: order, error } = await db.from("orders").select("*, order_items(title, quantity, unit_price, line_total)").eq("id", orderId).single();
  if (error || !order) throw new Error("Order not found.");
  if (order.alert_sent_at) return { sent: false, reason: "already_sent" };

  const record = async (patch: { alert_sent_at?: string; alert_error: string | null }) => {
    const { error: e } = await db.from("orders").update(patch).eq("id", orderId);
    if (e) console.error("Could not record order alert outcome", e.message);
  };

  const { data: profile } = await db.from("profiles").select("store_name, order_alerts").eq("id", order.owner_id).single();
  if (profile && !profile.order_alerts) return { sent: false, reason: "disabled" };

  const { data: owner, error: userError } = await db.auth.admin.getUserById(order.owner_id);
  const to = owner?.user?.email;
  if (userError || !to || !owner?.user?.email_confirmed_at) {
    await record({ alert_error: "Your account email is not verified, so no alert could be sent." });
    return { sent: false, reason: "unverified_owner" };
  }

  const { gmailConfigured, sendGmail } = await import("./gmail.server");
  if (!gmailConfigured()) {
    await record({ alert_error: "Email sending is not set up on this server (add BREVO_API_KEY or RESEND_API_KEY and MAIL_FROM). The order is safe in your dashboard." });
    return { sent: false, reason: "not_configured" };
  }

  const origin = resolveOrigin(appOrigin);
  // Direct link: opens the Orders page with this order's details panel already open (sign-in required).
  const link = origin ? `${origin}/orders?order=${order.id}` : null;
  const items = (order.order_items ?? []) as AlertItem[];
  const { subject, text, html } = buildOrderAlertEmail(order, items, profile?.store_name ?? "your store", link);

  try {
    await sendGmail({ to, subject, html, text });
    await record({ alert_sent_at: new Date().toISOString(), alert_error: null });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Email could not be sent.";
    await record({ alert_error: message.slice(0, 500) });
    return { sent: false, reason: "send_failed" };
  }
}

export async function requestOrigin() {
  try {
    const { getRequestUrl } = await import("@tanstack/react-start/server");
    return resolveOrigin(getRequestUrl().origin);
  } catch {
    return resolveOrigin(null);
  }
}

/**
 * Puts a failed or not-sent delivery back in the queue (same row, so it can never create a second email) and processes it.
 * Only the owner's own rows, and only rows that are failed/skipped. Already-sent rows are left alone.
 */
export async function requeueDelivery(ownerId: string, match: { id?: string; dedupeKey?: string }) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  let q = db.from("notification_outbox").update({ status: "queued", attempts: 0, next_attempt_at: new Date().toISOString() }).eq("owner_id", ownerId).in("status", ["failed", "skipped"]);
  q = match.id ? q.eq("id", match.id) : q.eq("dedupe_key", match.dedupeKey ?? "");
  const { data, error } = await q.select("id");
  if (error) throw new Error("Could not retry this delivery.");
  return data?.length ?? 0;
}
