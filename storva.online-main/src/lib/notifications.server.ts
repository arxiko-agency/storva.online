import { escapeHtml } from "./order-rules";

type OutboxRow = { id: string; owner_id: string; channel: string; kind: string; recipient: string | null; subject: string; body: string; payload: unknown };
type Outcome = { outcome: "sent" | "skipped" | "retry"; error?: string };

async function deliver(row: OutboxRow, origin: string | null): Promise<Outcome> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const payload = (row.payload ?? {}) as { order_id?: string; order_number?: string | number; store?: string; status?: string };
  if (row.channel === "email") {
    if (row.kind === "new_order") {
      const { sendOrderAlert } = await import("./order-alert.server");
      if (!payload.order_id) return { outcome: "skipped", error: "Order missing." };
      const r = await sendOrderAlert(payload.order_id, origin);
      if (r.sent || r.reason === "already_sent") return { outcome: "sent" };
      if (r.reason === "send_failed") return { outcome: "retry", error: "The email provider could not send the alert." };
      return { outcome: "skipped", error: r.reason === "disabled" ? "Order alerts are switched off." : r.reason === "not_configured" ? "Email sending is not set up." : "Your account email is not verified." };
    }
    const { gmailConfigured, sendGmail } = await import("./gmail.server");
    if (!gmailConfigured()) return { outcome: "skipped", error: "Email sending is not set up." };
    let to = row.recipient;
    if (!to) {
      const { data } = await db.auth.admin.getUserById(row.owner_id);
      if (!data?.user?.email || !data.user.email_confirmed_at) return { outcome: "skipped", error: "Your account email is not verified." };
      to = data.user.email;
    }
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px"><h2>${escapeHtml(row.subject)}</h2><p style="white-space:pre-line">${escapeHtml(row.body)}</p>${origin && !row.recipient ? `<p><a href="${escapeHtml(origin)}/notifications">Open STORVA</a></p>` : ""}</div>`;
    try { await sendGmail({ to, subject: row.subject, html, text: row.body }); return { outcome: "sent" }; }
    catch (e) { return { outcome: "retry", error: e instanceof Error ? e.message : "Email failed." }; }
  }
  if (row.channel === "whatsapp") {
    const { whatsappConfigured, whatsappRequest } = await import("./whatsapp.server");
    if (!whatsappConfigured()) return { outcome: "skipped", error: "WhatsApp is not connected." };
    const { data: conn } = await db.from("whatsapp_connections").select("state").eq("owner_id", row.owner_id).maybeSingle();
    if (!conn || conn.state !== "active") return { outcome: "skipped", error: "Your WhatsApp number is not connected to this store." };
    // Business-initiated messages need an approved template named "order_update" with 3 body variables: order number, store, status.
    const { data: tpl } = await db.from("whatsapp_templates").select("name, language").eq("owner_id", row.owner_id).eq("name", "order_update").eq("state", "approved").maybeSingle();
    if (!tpl) return { outcome: "skipped", error: "Approve a WhatsApp template named order_update to send order updates." };
    try {
      const params = [String(payload.order_number ?? ""), String(payload.store ?? ""), String(payload.status ?? "")].map(text => ({ type: "text", text }));
      const res = await whatsappRequest<{ messages?: { id: string }[] }>("/messages", { messaging_product: "whatsapp", to: row.recipient, type: "template", template: { name: tpl.name, language: { code: tpl.language }, components: [{ type: "body", parameters: params }] } });
      const providerId = res.messages?.[0]?.id ?? null;
      await db.from("whatsapp_messages").insert({ owner_id: row.owner_id, recipient: row.recipient!, body: row.body, purpose: "order_status", order_id: payload.order_id ?? null, direction: "outbound", state: providerId ? "accepted" : "unresolved", provider_id: providerId, template_name: tpl.name, language: tpl.language });
      return { outcome: "sent" };
    } catch (e) { return { outcome: "retry", error: e instanceof Error ? e.message : "WhatsApp failed." }; }
  }
  return { outcome: "skipped", error: "Unknown channel." };
}

export type OwnerNotificationKind =
  | "new_order"
  | "low_stock"
  | "order_cancelled"
  | "payment_update"
  | "subscription_expiry"
  | "store_activity"
  | "daily_summary";

/** Creates an in-app owner notification and optionally queues + delivers an email to the verified merchant address. */
export async function notifyOwnerEvent(params: {
  ownerId: string;
  kind: OwnerNotificationKind;
  title: string;
  body: string;
  link?: string | null;
  sendEmail?: boolean;
  emailSubject?: string;
  dedupeKey?: string;
}) {
  try {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (params.dedupeKey) {
      const { data: existing } = await db
        .from("notifications")
        .select("id")
        .eq("owner_id", params.ownerId)
        .eq("kind", params.kind)
        .ilike("title", `%${params.title.slice(0, 60)}%`)
        .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
        .limit(1);
      if (existing && existing.length > 0) return;
    }

    await db.from("notifications").insert({
      owner_id: params.ownerId,
      kind: params.kind,
      title: params.title.slice(0, 140),
      body: params.body.slice(0, 1000),
      link: params.link ?? "/notifications",
    });

    if (params.sendEmail) {
      const { gmailConfigured } = await import("./gmail.server");
      if (gmailConfigured()) {
        const subject = params.emailSubject ?? params.title;
        await db.from("notification_outbox").insert({
          owner_id: params.ownerId,
          channel: "email",
          kind: params.kind,
          recipient: null,
          subject: subject.slice(0, 200),
          body: params.body.slice(0, 2000),
          payload: {},
          ...(params.dedupeKey ? { dedupe_key: params.dedupeKey } : {}),
        });
        const { requestOrigin } = await import("./order-alert.server");
        await processOutbox(5, await requestOrigin());
      }
    }
  } catch (err) {
    console.error("notifyOwnerEvent error:", err instanceof Error ? err.message : err);
  }
}

export type CustomerStageKey =
  | "confirmed"
  | "processing"
  | "packed"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

/**
 * Records an in-app notification for the storefront customer and dispatches an order status
 * email via notification_outbox when customer email updates are enabled and customerEmail exists.
 */
export async function notifyCustomerOrderStatus(params: {
  ownerId: string;
  orderId: string;
  orderNumber: number | string;
  stageKey: CustomerStageKey;
  stageLabel: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  storeName?: string | null;
  courier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  reason?: string | null;
}) {
  try {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const store = params.storeName?.trim() || "STORVA Store";
    const orderNum = String(params.orderNumber ?? "");
    const title = `Order #${orderNum} — ${params.stageLabel}`;
    const trackingLine = params.courier || params.trackingNumber
      ? `\nCourier: ${params.courier ?? "Assigned"}${params.trackingNumber ? ` · AWB: ${params.trackingNumber}` : ""}`
      : "";
    const reasonLine = params.stageKey === "cancelled" && params.reason ? `\nReason: ${params.reason}` : "";
    const body = `Hi ${params.customerName?.trim() || "Customer"}, your order #${orderNum} with ${store} is now ${params.stageLabel}.${trackingLine}${reasonLine}`;

    await db.from("audit_log").insert({
      owner_id: params.ownerId,
      entity: "customer_notifications",
      entity_id: params.orderId,
      action: `customer.${params.stageKey}`,
      details: {
        stage: params.stageKey,
        label: params.stageLabel,
        title,
        body,
        orderNumber: orderNum,
        customerEmail: params.customerEmail?.trim().toLowerCase() ?? null,
        customerPhone: params.customerPhone?.trim() ?? null,
        trackingUrl: params.trackingUrl ?? null,
        createdAt: new Date().toISOString(),
      },
    });

    const email = params.customerEmail?.trim().toLowerCase() ?? "";
    if (email) {
      const { data: prefs } = await db
        .from("notification_preferences")
        .select("customer_email_updates")
        .eq("owner_id", params.ownerId)
        .maybeSingle();
      const shouldEmail = prefs?.customer_email_updates !== false;
      if (shouldEmail) {
        const { gmailConfigured } = await import("./gmail.server");
        if (gmailConfigured()) {
          await db.from("notification_outbox").insert({
            owner_id: params.ownerId,
            channel: "email",
            kind: "order_status",
            recipient: email,
            subject: `${title} (${store})`.slice(0, 200),
            body: `${body}${params.trackingUrl ? `\nTrack package: ${params.trackingUrl}` : ""}`,
            payload: {
              order_id: params.orderId,
              order_number: orderNum,
              store,
              status: params.stageLabel,
            },
          });
          const { requestOrigin } = await import("./order-alert.server");
          await processOutbox(5, await requestOrigin());
        }
      }
    }
  } catch (err) {
    console.error("notifyCustomerOrderStatus error:", err instanceof Error ? err.message : err);
  }
}

/** Checks stock for ordered/updated products and notifies the store owner when stock reaches or falls below threshold. */
export async function checkAndNotifyLowStock(ownerId: string, productIds: string[]) {
  if (productIds.length === 0) return;
  try {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [{ data: prefs }, { data: prods }] = await Promise.all([
      db.from("notification_preferences")
        .select("low_stock_in_app, low_stock_email, low_stock_threshold")
        .eq("owner_id", ownerId)
        .maybeSingle(),
      db.from("products")
        .select("id, title, stock")
        .eq("owner_id", ownerId)
        .in("id", productIds),
    ]);
    if (prefs && prefs.low_stock_in_app === false && !prefs.low_stock_email) return;
    const threshold = prefs?.low_stock_threshold ?? 5;
    for (const prod of prods ?? []) {
      if (prod.stock <= threshold) {
        await notifyOwnerEvent({
          ownerId,
          kind: "low_stock",
          title: prod.stock <= 0 ? `Out of stock: ${prod.title}` : `Low stock (${prod.stock} left): ${prod.title}`,
          body: `${prod.title} currently has ${prod.stock} unit${prod.stock === 1 ? "" : "s"} remaining (threshold: ${threshold}). Restock soon to avoid missed orders.`,
          link: "/products",
          sendEmail: Boolean(prefs?.low_stock_email),
          dedupeKey: `low_stock:${prod.id}:${prod.stock <= 0 ? "0" : "low"}:${new Date().toISOString().slice(0, 10)}`,
        });
      }
    }
  } catch (err) {
    console.error("checkAndNotifyLowStock error:", err instanceof Error ? err.message : err);
  }
}

/** Sends due notifications. Failures are retried with growing delays (up to 5 attempts). */
export async function processOutbox(limit = 20, origin: string | null = null) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: rows, error } = await db.rpc("claim_outbox", { _limit: limit });
  if (error) throw new Error(`Could not read the notification queue: ${error.message}`);
  const result = { sent: 0, skipped: 0, retry: 0 };
  for (const row of (Array.isArray(rows) ? rows : []) as OutboxRow[]) {
    let r: Outcome;
    try { r = await deliver(row, origin); } catch (e) { r = { outcome: "retry", error: e instanceof Error ? e.message : "Delivery failed." }; }
    await db.rpc("finish_outbox", { _id: row.id, _outcome: r.outcome === "retry" ? "failed" : r.outcome, ...(r.error ? { _error: r.error } : {}) });
    result[r.outcome]++;
  }
  return result;
}
