import { getGatewayAdapter, type GatewayMode } from "../_shared/adapters/index.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { decryptSecret, encryptSecret, maskSecret } from "../_shared/crypto.ts";
import { getServiceSupabase, requireAuthenticatedStoreId } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const { userId } = await requireAuthenticatedStoreId(req);
    const db = getServiceSupabase();

    if (req.method === "GET") {
      const { data: rows, error } = await db
        .from("payment_gateways")
        .select("id, store_id, provider, mode, key_id, encrypted_secret, encrypted_webhook_secret, enabled_methods, test_status, last_tested_at, last_test_message, is_active, updated_at")
        .eq("store_id", userId);
      if (error) return jsonResponse({ error: error.message }, 500);

      const safeRows = (rows ?? []).map((r) => ({
        id: r.id,
        storeId: r.store_id,
        provider: r.provider,
        mode: r.mode,
        keyIdMasked: maskSecret(String(r.key_id ?? "")),
        hasSecret: Boolean(r.encrypted_secret),
        hasWebhookSecret: Boolean(r.encrypted_webhook_secret),
        enabledMethods: r.enabled_methods ?? [],
        testStatus: r.test_status,
        lastTestedAt: r.last_tested_at,
        lastTestMessage: r.last_test_message,
        isActive: Boolean(r.is_active),
        updatedAt: r.updated_at,
      }));
      return jsonResponse({ gateways: safeRows });
    }

    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const body = (await req.json()) as {
      action: "save" | "test" | "toggle" | "disconnect";
      provider: "razorpay" | "cashfree";
      mode?: GatewayMode;
      keyId?: string;
      secret?: string;
      webhookSecret?: string;
      enabledMethods?: string[];
      isActive?: boolean;
    };

    const provider = body.provider;
    if (provider !== "razorpay" && provider !== "cashfree") {
      return jsonResponse({ error: "Unsupported payment gateway provider." }, 400);
    }

    if (body.action === "disconnect") {
      const { error } = await db
        .from("payment_gateways")
        .delete()
        .eq("store_id", userId)
        .eq("provider", provider);
      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ ok: true });
    }

    const { data: existing } = await db
      .from("payment_gateways")
      .select("*")
      .eq("store_id", userId)
      .eq("provider", provider)
      .maybeSingle();

    if (body.action === "toggle") {
      if (!existing) {
        return jsonResponse({ error: "Save and test credentials before activating." }, 400);
      }
      if (body.isActive && existing.test_status !== "passed") {
        return jsonResponse({ error: "Run Test connection and pass before activating this gateway." }, 400);
      }
      const { error } = await db
        .from("payment_gateways")
        .update({ is_active: Boolean(body.isActive) })
        .eq("store_id", userId)
        .eq("provider", provider);
      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ ok: true, isActive: Boolean(body.isActive) });
    }

    const mode: GatewayMode = body.mode === "live" ? "live" : "test";
    const existingSecret = existing?.encrypted_secret
      ? await decryptSecret(String(existing.encrypted_secret))
      : "";
    const existingWebhook = existing?.encrypted_webhook_secret
      ? await decryptSecret(String(existing.encrypted_webhook_secret))
      : "";

    const keyId = (body.keyId ?? "").trim() || String(existing?.key_id ?? "").trim();
    const secret = (body.secret ?? "").trim() || existingSecret;
    const webhookSecret = (body.webhookSecret ?? "").trim() || existingWebhook;
    const enabledMethods = Array.isArray(body.enabledMethods)
      ? body.enabledMethods
      : (existing?.enabled_methods ?? ["upi", "visa", "mastercard", "rupay", "netbanking", "wallets", "paylater"]);

    if (body.action === "save") {
      const encSecret = secret ? await encryptSecret(secret) : "";
      const encWebhook = webhookSecret ? await encryptSecret(webhookSecret) : "";
      const { error } = await db.from("payment_gateways").upsert(
        {
          store_id: userId,
          provider,
          mode,
          key_id: keyId,
          encrypted_secret: encSecret,
          encrypted_webhook_secret: encWebhook,
          enabled_methods: enabledMethods,
          test_status: "untested",
          last_test_message: "Credentials saved. Run Test connection before activating.",
          is_active: false,
        },
        { onConflict: "store_id,provider" },
      );
      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({
        ok: true,
        keyIdMasked: maskSecret(keyId),
        hasSecret: Boolean(secret),
        hasWebhookSecret: Boolean(webhookSecret),
      });
    }

    if (body.action === "test") {
      const adapter = getGatewayAdapter(provider);
      const testRes = await adapter.testConnection({ keyId, secret, webhookSecret }, mode);
      const encSecret = secret ? await encryptSecret(secret) : "";
      const encWebhook = webhookSecret ? await encryptSecret(webhookSecret) : "";
      const nextActive = testRes.ok ? Boolean(existing?.is_active) : false;

      const { error } = await db.from("payment_gateways").upsert(
        {
          store_id: userId,
          provider,
          mode,
          key_id: keyId,
          encrypted_secret: encSecret,
          encrypted_webhook_secret: encWebhook,
          enabled_methods: enabledMethods,
          test_status: testRes.ok ? "passed" : "failed",
          last_tested_at: new Date().toISOString(),
          last_test_message: testRes.message,
          is_active: nextActive,
        },
        { onConflict: "store_id,provider" },
      );
      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({
        ok: testRes.ok,
        message: testRes.message,
        testStatus: testRes.ok ? "passed" : "failed",
        keyIdMasked: maskSecret(keyId),
        hasSecret: Boolean(secret),
        hasWebhookSecret: Boolean(webhookSecret),
      });
    }

    return jsonResponse({ error: "Unknown action" }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Payment settings error";
    const status = msg.startsWith("UNAUTHORIZED:") ? 401 : 400;
    return jsonResponse({ error: msg }, status);
  }
});
