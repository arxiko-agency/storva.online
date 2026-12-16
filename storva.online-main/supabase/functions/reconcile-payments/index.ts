import { getGatewayAdapter, type GatewayMode } from "../_shared/adapters/index.ts";
import { jsonResponse } from "../_shared/cors.ts";
import { decryptSecret } from "../_shared/crypto.ts";
import { getServiceSupabase } from "../_shared/supabase.ts";

function isAuthorizedCron(req: Request): boolean {
  const denoEnv = (globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }).Deno?.env;
  const cronSecret = (denoEnv?.get?.("CRON_SECRET") ?? "").trim();
  const serviceKey = (denoEnv?.get?.("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  const authHeader = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const cronHeader = (req.headers.get("x-cron-secret") ?? "").trim();

  if (serviceKey && authHeader === serviceKey) return true;
  if (cronSecret && (cronHeader === cronSecret || authHeader === cronSecret)) return true;
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  if (!isAuthorizedCron(req)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const db = getServiceSupabase();
  const cutoffIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();

  const { data: stuckPayments, error } = await db
    .from("payments")
    .select("id, store_id, order_id, provider, gateway_order_id, amount, currency, status, created_at")
    .in("status", ["created", "pending"])
    .lt("created_at", cutoffIso)
    .order("created_at", { ascending: true })
    .limit(50);

  if (error) {
    return jsonResponse({ error: error.message }, 500);
  }

  let checked = 0;
  let updated = 0;

  for (const p of stuckPayments ?? []) {
    checked++;
    try {
      const [{ data: gw }, { data: ord }] = await Promise.all([
        db
          .from("payment_gateways")
          .select("mode, key_id, encrypted_secret, encrypted_webhook_secret")
          .eq("store_id", p.store_id)
          .eq("provider", p.provider)
          .maybeSingle(),
        db
          .from("orders")
          .select("id, total, payment_currency, payment_status")
          .eq("id", p.order_id)
          .maybeSingle(),
      ]);

      if (!gw?.key_id || !gw?.encrypted_secret || !ord) continue;
      if (ord.payment_status === "paid") {
        await db.from("payments").update({ status: "paid" }).eq("id", p.id);
        updated++;
        continue;
      }

      const secret = await decryptSecret(String(gw.encrypted_secret));
      const webhookSecret = await decryptSecret(String(gw.encrypted_webhook_secret ?? ""));
      const mode = (gw.mode === "live" ? "live" : "test") as GatewayMode;

      const adapter = getGatewayAdapter(String(p.provider));
      const remote = await adapter.fetchStatus(
        String(p.gateway_order_id),
        { keyId: String(gw.key_id), secret, webhookSecret },
        mode,
      );

      const expectedPaise = Math.round(Number(ord.total) * 100);
      const expectedCurrency = String(ord.payment_currency || p.currency || "INR").toUpperCase();

      if (remote.status === "paid") {
        if (typeof remote.amountPaise === "number" && remote.amountPaise !== expectedPaise) continue;
        if (remote.currency && remote.currency.toUpperCase() !== expectedCurrency) continue;

        await db.rpc("mark_order_payment_paid", {
          _order_id: ord.id,
          _razorpay_order_id: String(p.gateway_order_id),
          _razorpay_payment_id: remote.gatewayPaymentId ?? String(p.gateway_order_id),
          _amount_paise: expectedPaise,
          _currency: expectedCurrency,
        });
        await db
          .from("payments")
          .update({
            status: "paid",
            gateway_payment_id: remote.gatewayPaymentId ?? null,
          })
          .eq("id", p.id);
        updated++;
      } else if (remote.status === "failed") {
        await db.rpc("mark_order_payment_failed", {
          _order_id: ord.id,
          _razorpay_payment_id: remote.gatewayPaymentId ?? "",
          _reason: remote.failureReason ?? "Payment expired or failed (reconciled).",
        });
        await db.from("payments").update({ status: "failed" }).eq("id", p.id);
        updated++;
      }
    } catch {
      /* continue with next pending payment */
    }
  }

  return jsonResponse({ ok: true, checked, updated });
});
