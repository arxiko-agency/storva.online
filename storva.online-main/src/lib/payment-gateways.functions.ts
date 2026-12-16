import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import {
  UPI_VPA_RE,
  bankTransferAccountSchema,
  isValidSafeQrUrl,
  maskBankAccountX,
} from "./bank-account-rules";
import { dbSetupHint, parseSchemaError } from "./order-rules";
import {
  PAYMENT_METHOD_CATALOG,
  PAYMENT_PROVIDERS,
  PAYMENT_PROVIDER_MAP,
  type GatewayMode,
  type MerchantProviderStatusView,
  type PaymentMethodId,
  type PaymentProviderId,
} from "./payment-providers";

const providerSchema = z.enum(PAYMENT_PROVIDERS);
const modeSchema = z.enum(["test", "live"]);

function isMissingProvidersTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const parsed = parseSchemaError(err);
  return (
    parsed.code === "42P01" ||
    parsed.code === "PGRST205" ||
    /merchant_payment_providers|schema cache|does not exist/i.test(err.message ?? "")
  );
}

async function adminDb() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

const BYOG_PROVIDERS = new Set(["razorpay", "cashfree", "phonepe"]);

/** Keeps `public.payment_gateways` in sync alongside `merchant_payment_providers` (non-blocking if SQL not yet applied). */
async function syncByogGatewayRow(
  db: Awaited<ReturnType<typeof adminDb>>,
  params: {
    storeId: string;
    provider: PaymentProviderId;
    mode?: GatewayMode;
    creds?: Record<string, string>;
    enabledMethods?: string[];
    testStatus?: "untested" | "passed" | "failed";
    lastTestedAt?: string | null;
    lastTestMessage?: string;
    isActive?: boolean;
    disconnect?: boolean;
  },
) {
  if (!BYOG_PROVIDERS.has(params.provider)) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyDb = db as any;
    if (params.disconnect) {
      await anyDb
        .from("payment_gateways")
        .delete()
        .eq("store_id", params.storeId)
        .eq("provider", params.provider);
      return;
    }
    const { encryptSecret } = await import("../../supabase/functions/_shared/crypto.ts");
    const keyId =
      params.provider === "razorpay"
        ? (params.creds?.["keyId"] ?? "").trim()
        : (params.creds?.["clientId"] ?? "").trim();
    const rawSecret =
      params.provider === "razorpay"
        ? (params.creds?.["keySecret"] ?? "").trim()
        : (params.creds?.["clientSecret"] ?? "").trim();
    const rawWebhookSecret =
      params.provider === "razorpay" ? (params.creds?.["webhookSecret"] ?? "").trim() : "";

    const patch: Record<string, unknown> = {
      store_id: params.storeId,
      provider: params.provider,
    };
    if (params.mode) patch["mode"] = params.mode;
    if (params.creds) {
      patch["key_id"] = keyId;
      patch["encrypted_secret"] = rawSecret ? await encryptSecret(rawSecret) : "";
      patch["encrypted_webhook_secret"] = rawWebhookSecret ? await encryptSecret(rawWebhookSecret) : "";
    }
    if (params.enabledMethods) patch["enabled_methods"] = params.enabledMethods;
    if (params.testStatus) patch["test_status"] = params.testStatus;
    if (params.lastTestedAt !== undefined) patch["last_tested_at"] = params.lastTestedAt;
    if (params.lastTestMessage !== undefined) patch["last_test_message"] = params.lastTestMessage;
    if (params.isActive !== undefined) patch["is_active"] = params.isActive;

    await anyDb.from("payment_gateways").upsert(patch, { onConflict: "store_id,provider" });
  } catch {
    /* Table may not exist prior to running 0033 / apply-missing.sql; never fail existing saves */
  }
}

const VALID_METHOD_IDS = new Set<string>(PAYMENT_METHOD_CATALOG.map((m) => m.id));

function normalizeEnabledMethods(
  provider: PaymentProviderId,
  raw: unknown,
): PaymentMethodId[] {
  const allowed = new Set<PaymentMethodId>(PAYMENT_PROVIDER_MAP[provider].supportedMethods);
  if (!Array.isArray(raw)) return [...PAYMENT_PROVIDER_MAP[provider].defaultMethods];
  const filtered = raw.filter(
    (x): x is PaymentMethodId =>
      typeof x === "string" && VALID_METHOD_IDS.has(x) && allowed.has(x as PaymentMethodId),
  );
  return filtered.length ? filtered : [...PAYMENT_PROVIDER_MAP[provider].defaultMethods];
}

function emptyProviderView(provider: PaymentProviderId): MerchantProviderStatusView {
  return {
    provider,
    mode: "test",
    connected: false,
    isEnabled: false,
    testStatus: "untested",
    lastTestedAt: null,
    lastTestMessage: "",
    enabledMethods: [...PAYMENT_PROVIDER_MAP[provider].defaultMethods],
    credentialsHint: {},
  };
}

export type MerchantBankTransferAccountView = {
  id: string;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  maskedAccountNumber: string;
  last4: string;
  ifscCode: string;
  accountType: "savings" | "current";
  branch: string;
  upiId: string;
  instructions: string;
  isDefault: boolean;
  updatedAt: string | null;
};

export type PaymentSettingsPageData = {
  migrationMissing: boolean;
  optionsMigrationMissing: boolean;
  schemaErrorDetail: string | null;
  storeSlug: string | null;
  providers: Record<PaymentProviderId, MerchantProviderStatusView>;
  directUpi: {
    enabled: boolean;
    upiId: string;
    payeeName: string;
    note: string;
  };
  manualCod: {
    enabled: boolean;
    codFee: number;
    codMinOrder: number | null;
    codMaxOrder: number | null;
    codPincodes: string[];
  };
  bankTransfer: {
    enabled: boolean;
    instructions: string;
    accounts: MerchantBankTransferAccountView[];
  };
  customMethod: {
    enabled: boolean;
    name: string;
    instructions: string;
    qrUrl: string;
  };
  paymentOptions: {
    captureMethod: "automatic" | "manual";
    currency: "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "AUD" | "CAD";
    timeoutMinutes: number;
    refundPolicy: string;
  };
};

export const getPaymentSettingsPageData = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }): Promise<PaymentSettingsPageData> => {
    const db = await adminDb();
    const { readMerchantUpiConfig } = await import("./upi.server");
    const [profileRes, commerceRes, upiConfig, providersRes, payoutBanksRes, legacyBankRes, optionsAuditRes] = await Promise.all([
      db.from("profiles").select("store_slug").eq("id", context.userId).maybeSingle(),
      db.from("store_commerce_settings").select("*").eq("owner_id", context.userId).maybeSingle(),
      readMerchantUpiConfig(context.userId).catch(() => null),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (db as any)
        .from("merchant_payment_providers")
        .select(
          "provider, mode, credentials_hint, enabled_methods, test_status, last_tested_at, last_test_message, is_enabled",
        )
        .eq("owner_id", context.userId),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (db as any)
        .from("merchant_payout_bank_accounts")
        .select(
          "id, account_holder_name, bank_name, account_number, account_number_last4, ifsc_code, account_type, branch, upi_id, instructions, is_default, updated_at",
        )
        .eq("owner_id", context.userId)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: true }),
      db
        .from("merchant_bank_accounts")
        .select(
          "owner_id, account_holder_name, bank_name, account_number, account_number_last4, ifsc_code, upi_id, updated_at",
        )
        .eq("owner_id", context.userId)
        .maybeSingle(),
      db
        .from("audit_log")
        .select("details")
        .eq("owner_id", context.userId)
        .eq("entity", "store_payment_options")
        .eq("action", "payment_options.config")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
        .then((r) => r, () => ({ data: null, error: null })),
    ]);

    const providersParsed = providersRes.error ? parseSchemaError(providersRes.error) : null;
    if (providersRes.error) {
      console.error("[payment-settings] providers fetch error:", providersRes.error);
    }
    const commerceParsed = commerceRes.error ? parseSchemaError(commerceRes.error) : null;
    if (commerceRes.error) {
      console.error("[payment-settings] store_commerce_settings fetch error:", commerceRes.error);
    }

    const migrationMissing = isMissingProvidersTable(providersRes.error);
    const providers = Object.fromEntries(
      PAYMENT_PROVIDERS.map((id) => [id, emptyProviderView(id)]),
    ) as Record<PaymentProviderId, MerchantProviderStatusView>;

    if (!providersRes.error && Array.isArray(providersRes.data)) {
      for (const row of providersRes.data as Record<string, unknown>[]) {
        const id = row["provider"] as PaymentProviderId;
        if (!PAYMENT_PROVIDER_MAP[id]) continue;
        const hints =
          row["credentials_hint"] &&
          typeof row["credentials_hint"] === "object" &&
          !Array.isArray(row["credentials_hint"])
            ? (row["credentials_hint"] as Record<string, string | boolean>)
            : {};
        providers[id] = {
          provider: id,
          mode: (row["mode"] === "live" ? "live" : "test") as GatewayMode,
          connected: Object.keys(hints).length > 0,
          isEnabled: Boolean(row["is_enabled"]),
          testStatus: (["passed", "failed", "untested"].includes(String(row["test_status"]))
            ? String(row["test_status"])
            : "untested") as MerchantProviderStatusView["testStatus"],
          lastTestedAt:
            typeof row["last_tested_at"] === "string" ? row["last_tested_at"] : null,
          lastTestMessage:
            typeof row["last_test_message"] === "string" ? row["last_test_message"] : "",
          enabledMethods: normalizeEnabledMethods(id, row["enabled_methods"]),
          credentialsHint: hints,
        };
      }
    }

    const c = (commerceRes.data ?? null) as Record<string, unknown> | null;
    const payoutBanksParsed = payoutBanksRes.error ? parseSchemaError(payoutBanksRes.error) : null;
    if (payoutBanksRes.error) {
      console.error("[payment-settings] merchant_payout_bank_accounts fetch error:", payoutBanksRes.error);
    }

    const bankAccounts: MerchantBankTransferAccountView[] = [];
    if (!payoutBanksRes.error && Array.isArray(payoutBanksRes.data)) {
      for (const r of payoutBanksRes.data as Array<Record<string, unknown>>) {
        const rawAcc = typeof r["account_number"] === "string" ? r["account_number"] : "";
        const last4 = typeof r["account_number_last4"] === "string" ? r["account_number_last4"] : rawAcc.slice(-4);
        bankAccounts.push({
          id: String(r["id"] ?? ""),
          accountHolderName: String(r["account_holder_name"] ?? ""),
          bankName: String(r["bank_name"] ?? ""),
          accountNumber: rawAcc,
          maskedAccountNumber: maskBankAccountX(rawAcc || last4),
          last4,
          ifscCode: String(r["ifsc_code"] ?? ""),
          accountType: r["account_type"] === "current" ? "current" : "savings",
          branch: String(r["branch"] ?? ""),
          upiId: typeof r["upi_id"] === "string" ? r["upi_id"] : "",
          instructions: String(r["instructions"] ?? ""),
          isDefault: Boolean(r["is_default"]),
          updatedAt: typeof r["updated_at"] === "string" ? r["updated_at"] : null,
        });
      }
    } else if (payoutBanksRes.error && legacyBankRes.data) {
      const b = legacyBankRes.data;
      const rawAcc = b.account_number || "";
      const last4 = b.account_number_last4 || rawAcc.slice(-4);
      if (rawAcc || b.ifsc_code) {
        bankAccounts.push({
          id: "legacy",
          accountHolderName: b.account_holder_name || "",
          bankName: b.bank_name || "",
          accountNumber: rawAcc,
          maskedAccountNumber: maskBankAccountX(rawAcc || last4),
          last4,
          ifscCode: b.ifsc_code || "",
          accountType: "savings",
          branch: "",
          upiId: b.upi_id || "",
          instructions: typeof c?.["bank_transfer_instructions"] === "string" ? c["bank_transfer_instructions"] : "",
          isDefault: true,
          updatedAt: b.updated_at || null,
        });
      }
    }

    const optionsMigrationMissing = Boolean(
      commerceParsed?.isSchemaError ||
        payoutBanksParsed?.isSchemaError ||
        (c !== null && !("payment_capture_method" in c) && !("cod_pincodes" in c)),
    );
    const schemaErrorDetail =
      providersParsed?.userMessage ||
      commerceParsed?.userMessage ||
      payoutBanksParsed?.userMessage ||
      (providersRes.error ? dbSetupHint(providersRes.error, "Unable to read payment providers.") : null) ||
      (commerceRes.error ? dbSetupHint(commerceRes.error, "Unable to read store payment settings.") : null) ||
      (payoutBanksRes.error ? dbSetupHint(payoutBanksRes.error, "Unable to read structured bank accounts.") : null) ||
      null;
    const pincodesRaw = c?.["cod_pincodes"];
    const codPincodes = Array.isArray(pincodesRaw)
      ? pincodesRaw.map((x) => String(x).trim()).filter(Boolean)
      : [];

    return {
      migrationMissing,
      optionsMigrationMissing,
      schemaErrorDetail,
      storeSlug: profileRes.data?.store_slug ?? null,
      providers,
      directUpi: {
        enabled: c?.["online_upi_enabled"] !== false,
        upiId: upiConfig?.upiId ?? "",
        payeeName: upiConfig?.payeeName ?? "",
        note: upiConfig?.note ?? "",
      },
      manualCod: {
        enabled: c?.["cod_enabled"] !== false,
        codFee:
          c?.["cod_fee"] !== null && c?.["cod_fee"] !== undefined ? Number(c["cod_fee"]) : 0,
        codMinOrder:
          c?.["cod_min_order"] !== null && c?.["cod_min_order"] !== undefined
            ? Number(c["cod_min_order"])
            : null,
        codMaxOrder:
          c?.["cod_max_order"] !== null && c?.["cod_max_order"] !== undefined
            ? Number(c["cod_max_order"])
            : null,
        codPincodes,
      },
      bankTransfer: {
        enabled: Boolean(c?.["bank_transfer_enabled"]),
        instructions:
          typeof c?.["bank_transfer_instructions"] === "string"
            ? c["bank_transfer_instructions"]
            : "",
        accounts: bankAccounts,
      },
      customMethod: {
        enabled: Boolean(c?.["custom_method_enabled"]),
        name: typeof c?.["custom_method_name"] === "string" ? c["custom_method_name"] : "",
        instructions:
          typeof c?.["custom_method_instructions"] === "string"
            ? c["custom_method_instructions"]
            : "",
        qrUrl:
          typeof c?.["custom_method_qr_url"] === "string"
            ? c["custom_method_qr_url"]
            : "",
      },
      paymentOptions: (() => {
        const auditDetails = (optionsAuditRes?.data?.details && typeof optionsAuditRes.data.details === "object"
          ? optionsAuditRes.data.details
          : {}) as Record<string, unknown>;
        const rawCapture = c?.["payment_capture_method"] ?? auditDetails["captureMethod"];
        const rawCurrency = String(c?.["payment_currency"] ?? auditDetails["currency"] ?? "INR");
        const rawTimeout = c?.["payment_timeout_minutes"] ?? auditDetails["timeoutMinutes"];
        const rawPolicy = c?.["refund_policy"] ?? auditDetails["refundPolicy"];
        return {
          captureMethod: rawCapture === "manual" ? "manual" : "automatic",
          currency: (["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"].includes(rawCurrency)
            ? rawCurrency
            : "INR") as PaymentSettingsPageData["paymentOptions"]["currency"],
          timeoutMinutes:
            typeof rawTimeout === "number" ? rawTimeout : Number(rawTimeout ?? 30) || 30,
          refundPolicy: typeof rawPolicy === "string" ? rawPolicy : "",
        };
      })(),
    };
  });

const saveCredentialsInput = z.object({
  provider: providerSchema,
  mode: modeSchema,
  credentials: z.record(z.string(), z.string().max(500)).default({}),
  reauthToken: z.string().optional(),
});

async function mergeWithExistingCredentials(
  userId: string,
  provider: PaymentProviderId,
  incoming: Record<string, string>,
) {
  const db = await adminDb();
  const { decryptGatewayCredentials } = await import("./payment-gateways.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existing, error } = await (db as any)
    .from("merchant_payment_providers")
    .select("mode, credentials_encrypted, enabled_methods, test_status, is_enabled")
    .eq("owner_id", userId)
    .eq("provider", provider)
    .maybeSingle();

  if (error && isMissingProvidersTable(error)) {
    throw new Error(
      "Payment provider setup requires database migration 0028. Run drizzle/migrations/0028_merchant_payment_providers.sql in Supabase SQL Editor first.",
    );
  }
  if (error) {
    throw new Error("Could not read saved provider settings.");
  }

  const prevCreds = existing?.credentials_encrypted
    ? await decryptGatewayCredentials(String(existing.credentials_encrypted))
    : {};
  const merged: Record<string, string> = { ...prevCreds };
  const allowedKeys = new Set(PAYMENT_PROVIDER_MAP[provider].fields.map((f) => f.key));
  for (const [key, value] of Object.entries(incoming)) {
    if (!allowedKeys.has(key)) continue;
    const trimmed = value.trim();
    if (trimmed) {
      merged[key] = trimmed;
    } else if (!PAYMENT_PROVIDER_MAP[provider].fields.find((f) => f.key === key)?.secret) {
      // Allow clearing non-secret optional fields cleanly
      if (PAYMENT_PROVIDER_MAP[provider].fields.find((f) => f.key === key)?.optional) {
        delete merged[key];
      }
    }
  }
  return { existing, merged };
}

export const savePaymentProviderConfig = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => saveCredentialsInput.parse(input))
  .handler(async ({ context, data }) => {
    const { assertReauthOrThrow, sendSecurityChangeEmail } = await import("./reauth.server");
    await assertReauthOrThrow(
      context.userId,
      data.reauthToken,
      `saving ${PAYMENT_PROVIDER_MAP[data.provider].name} credentials`,
    );
    const db = await adminDb();
    const { buildCredentialsHint, encryptGatewayCredentials } = await import(
      "./payment-gateways.server"
    );
    const { existing, merged } = await mergeWithExistingCredentials(
      context.userId,
      data.provider,
      data.credentials,
    );

    const encrypted = await encryptGatewayCredentials(merged);
    const hints = buildCredentialsHint(data.provider, merged);
    const enabledMethods = normalizeEnabledMethods(data.provider, existing?.enabled_methods);

    // Changing credentials or mode requires re-testing before enabling.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (db as any).from("merchant_payment_providers").upsert(
      {
        owner_id: context.userId,
        provider: data.provider,
        mode: data.mode,
        credentials_encrypted: encrypted,
        credentials_hint: hints,
        enabled_methods: enabledMethods,
        test_status: "untested",
        last_test_message: "Credentials saved. Run Test connection before enabling.",
        is_enabled: false,
      },
      { onConflict: "owner_id,provider" },
    );

    if (error) {
      throw new Error(dbSetupHint(error, "Could not save payment provider credentials."));
    }

    await syncByogGatewayRow(db, {
      storeId: context.userId,
      provider: data.provider,
      mode: data.mode,
      creds: merged,
      enabledMethods,
      testStatus: "untested",
      lastTestMessage: "Credentials saved. Run Test connection before enabling.",
      isActive: false,
    });

    await sendSecurityChangeEmail({
      ownerId: context.userId,
      changeSummary: `${PAYMENT_PROVIDER_MAP[data.provider].name} API credentials (${data.mode} mode) updated`,
      link: "/payments",
    });

    return { ok: true, credentialsHint: hints };
  });

export const testPaymentProviderConnection = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => saveCredentialsInput.parse(input))
  .handler(async ({ context, data }) => {
    const db = await adminDb();
    const {
      buildCredentialsHint,
      encryptGatewayCredentials,
      verifyProviderConnection,
    } = await import("./payment-gateways.server");
    const { existing, merged } = await mergeWithExistingCredentials(
      context.userId,
      data.provider,
      data.credentials,
    );

    const hasIncomingCredChanges = Object.values(data.credentials).some(
      (v) => typeof v === "string" && v.trim() !== "",
    );
    const modeChanged = Boolean(existing && existing.mode !== data.mode);
    const creatingNew = !existing;
    if (hasIncomingCredChanges || modeChanged || creatingNew) {
      const { assertReauthOrThrow } = await import("./reauth.server");
      await assertReauthOrThrow(
        context.userId,
        data.reauthToken,
        `updating ${PAYMENT_PROVIDER_MAP[data.provider].name} credentials`,
      );
    }

    const result = await verifyProviderConnection(data.provider, data.mode, merged);
    const encrypted = await encryptGatewayCredentials(merged);
    const hints = buildCredentialsHint(data.provider, merged);
    const enabledMethods = normalizeEnabledMethods(data.provider, existing?.enabled_methods);
    const nextEnabled = result.ok ? Boolean(existing?.is_enabled) : false;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (db as any).from("merchant_payment_providers").upsert(
      {
        owner_id: context.userId,
        provider: data.provider,
        mode: data.mode,
        credentials_encrypted: encrypted,
        credentials_hint: hints,
        enabled_methods: enabledMethods,
        test_status: result.ok ? "passed" : "failed",
        last_tested_at: new Date().toISOString(),
        last_test_message: result.message,
        is_enabled: nextEnabled,
      },
      { onConflict: "owner_id,provider" },
    );

    if (error) {
      throw new Error(dbSetupHint(error, "Connection check ran, but could not save test result."));
    }

    await syncByogGatewayRow(db, {
      storeId: context.userId,
      provider: data.provider,
      mode: data.mode,
      creds: merged,
      enabledMethods,
      testStatus: result.ok ? "passed" : "failed",
      lastTestedAt: new Date().toISOString(),
      lastTestMessage: result.message,
      isActive: nextEnabled,
    });

    if (hasIncomingCredChanges || modeChanged || creatingNew) {
      const { sendSecurityChangeEmail } = await import("./reauth.server");
      await sendSecurityChangeEmail({
        ownerId: context.userId,
        changeSummary: `${PAYMENT_PROVIDER_MAP[data.provider].name} API credentials (${data.mode} mode) updated and tested`,
        link: "/payments",
      });
    }

    return {
      ok: result.ok,
      message: result.message,
      testStatus: result.ok ? ("passed" as const) : ("failed" as const),
      credentialsHint: hints,
    };
  });

export const togglePaymentProviderEnabled = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z.object({ provider: providerSchema, enabled: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const db = await adminDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: row, error: fetchErr } = await (db as any)
      .from("merchant_payment_providers")
      .select("provider, test_status, is_enabled")
      .eq("owner_id", context.userId)
      .eq("provider", data.provider)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(dbSetupHint(fetchErr, "Could not verify provider configuration."));
    }
    if (!row) {
      throw new Error("Save and test this provider's credentials before enabling it.");
    }
    if (data.enabled && row.test_status !== "passed") {
      throw new Error("Run Test connection and pass before enabling this payment gateway.");
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: updErr } = await (db as any)
      .from("merchant_payment_providers")
      .update({ is_enabled: data.enabled })
      .eq("owner_id", context.userId)
      .eq("provider", data.provider);
    if (updErr) throw new Error(dbSetupHint(updErr, "Could not update provider status."));

    await syncByogGatewayRow(db, {
      storeId: context.userId,
      provider: data.provider,
      isActive: data.enabled,
    });

    if (data.provider === "paypal") {
      const { error: syncErr } = await db
        .from("store_commerce_settings")
        .upsert(
          {
            owner_id: context.userId,
            paypal_enabled: data.enabled,
            international_payments_enabled: data.enabled,
          },
          { onConflict: "owner_id" },
        );
      if (syncErr) throw new Error(dbSetupHint(syncErr, "Could not sync PayPal toggle to store settings."));
    }

    return { ok: true, enabled: data.enabled };
  });

export const updateProviderMethods = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        provider: providerSchema,
        methods: z.array(z.string()).max(20),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const db = await adminDb();
    const cleaned = normalizeEnabledMethods(data.provider, data.methods);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (db as any)
      .from("merchant_payment_providers")
      .update({ enabled_methods: cleaned })
      .eq("owner_id", context.userId)
      .eq("provider", data.provider);
    if (error) throw new Error(dbSetupHint(error, "Could not update enabled payment methods."));
    await syncByogGatewayRow(db, {
      storeId: context.userId,
      provider: data.provider,
      enabledMethods: cleaned,
    });
    return { ok: true, enabledMethods: cleaned };
  });

export const disconnectPaymentProvider = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z.object({ provider: providerSchema, reauthToken: z.string().optional() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { assertReauthOrThrow, sendSecurityChangeEmail } = await import("./reauth.server");
    await assertReauthOrThrow(
      context.userId,
      data.reauthToken,
      `disconnecting ${PAYMENT_PROVIDER_MAP[data.provider].name}`,
    );
    const db = await adminDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (db as any)
      .from("merchant_payment_providers")
      .delete()
      .eq("owner_id", context.userId)
      .eq("provider", data.provider);
    if (error && !isMissingProvidersTable(error)) {
      throw new Error(dbSetupHint(error, "Could not disconnect this provider."));
    }
    await syncByogGatewayRow(db, {
      storeId: context.userId,
      provider: data.provider,
      disconnect: true,
    });
    if (data.provider === "paypal") {
      const { error: paypalErr } = await db
        .from("store_commerce_settings")
        .update({ paypal_enabled: false, international_payments_enabled: false })
        .eq("owner_id", context.userId);
      if (paypalErr) console.error("[payment-settings] paypal disable sync error:", paypalErr);
    }
    await sendSecurityChangeEmail({
      ownerId: context.userId,
      changeSummary: `${PAYMENT_PROVIDER_MAP[data.provider].name} gateway disconnected`,
      link: "/payments",
    });
    return { ok: true };
  });

const directAndManualSchema = z.object({
  onlineUpiEnabled: z.boolean(),
  merchantUpiId: z
    .string()
    .trim()
    .max(100)
    .refine((v) => v === "" || UPI_VPA_RE.test(v), "Enter a valid UPI ID (e.g. store@okaxis)."),
  merchantUpiName: z.string().trim().max(100).default(""),
  merchantUpiNote: z.string().trim().max(240).default(""),
  codEnabled: z.boolean(),
  codFee: z.number().min(0).max(5000),
  codMinOrder: z.number().min(0).max(10_000_000).nullable().default(null),
  codMaxOrder: z.number().min(0).max(10_000_000).nullable(),
  codPincodes: z
    .array(z.string().trim().regex(/^[1-9]\d{5}$/, "Enter valid 6-digit PIN codes."))
    .max(500)
    .default([]),
  bankTransferEnabled: z.boolean().default(false),
  bankTransferInstructions: z.string().trim().max(1000).default(""),
  customMethodEnabled: z.boolean().default(false),
  customMethodName: z.string().trim().max(80).default(""),
  customMethodInstructions: z.string().trim().max(1000).default(""),
  customMethodQrUrl: z
    .string()
    .trim()
    .max(350_000)
    .refine((v) => isValidSafeQrUrl(v), "Upload a PNG/JPG/WebP QR image (max 350KB) or valid https:// image URL.")
    .default(""),
  reauthToken: z.string().optional(),
});

const directUpiInputSchema = z.object({
  onlineUpiEnabled: z.boolean().default(true),
  merchantUpiId: z
    .string()
    .trim()
    .max(100)
    .refine((v) => v === "" || UPI_VPA_RE.test(v), "Enter a valid UPI ID (e.g. store@okaxis)."),
  merchantUpiName: z.string().trim().max(100).default(""),
  merchantUpiNote: z.string().trim().max(240).default(""),
  reauthToken: z.string().optional(),
});

export const saveDirectUpiSettings = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => directUpiInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const db = await adminDb();
    const { readMerchantUpiConfig, writeMerchantUpiConfig } = await import("./upi.server");
    const prevUpi = await readMerchantUpiConfig(context.userId).catch(() => null);
    const nextUpi = data.merchantUpiId.trim().toLowerCase();
    const prevUpiClean = (prevUpi?.upiId ?? "").trim().toLowerCase();
    const upiChanged = nextUpi !== prevUpiClean;

    if (upiChanged) {
      const { assertReauthOrThrow } = await import("./reauth.server");
      await assertReauthOrThrow(
        context.userId,
        data.reauthToken,
        "updating your Direct UPI ID",
      );
    }

    // Persist Direct UPI configuration immediately (audit_log + store_commerce_settings + merchant_bank_accounts sync)
    await writeMerchantUpiConfig(context.userId, {
      upiId: nextUpi,
      payeeName: data.merchantUpiName,
      note: data.merchantUpiNote,
    });

    // Save online_upi_enabled cleanly on store_commerce_settings; degrade gracefully if PGRST204/42703 column is not applied yet
    let schemaWarning: string | null = null;
    const { error: toggleErr } = await db
      .from("store_commerce_settings")
      .upsert(
        {
          owner_id: context.userId,
          online_upi_enabled: data.onlineUpiEnabled,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "owner_id" },
      );

    if (toggleErr) {
      const parsed = parseSchemaError(toggleErr);
      if (
        parsed.code === "42703" ||
        parsed.code === "PGRST204" ||
        /online_upi_enabled|schema cache/i.test(toggleErr.message ?? "")
      ) {
        schemaWarning =
          parsed.userMessage ||
          'Missing database column "store_commerce_settings.online_upi_enabled". Direct UPI details were saved; run database/apply-missing.sql in Supabase SQL Editor.';
      } else {
        throw new Error(dbSetupHint(toggleErr, "Could not update Direct UPI status."));
      }
    }

    if (upiChanged) {
      const { sendSecurityChangeEmail } = await import("./reauth.server");
      await sendSecurityChangeEmail({
        ownerId: context.userId,
        changeSummary: nextUpi ? `Direct UPI ID updated (${nextUpi})` : "Direct UPI ID cleared",
        link: "/payments",
      });
    }

    return {
      ok: true,
      schemaWarning,
      directUpi: {
        enabled: data.onlineUpiEnabled,
        upiId: nextUpi,
        payeeName: data.merchantUpiName.trim(),
        note: data.merchantUpiNote.trim(),
      },
    };
  });

export const saveDirectAndManualSettings = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => directAndManualSchema.parse(input))
  .handler(async ({ context, data }) => {
    const db = await adminDb();
    const { readMerchantUpiConfig, writeMerchantUpiConfig } = await import("./upi.server");
    const prevUpi = await readMerchantUpiConfig(context.userId).catch(() => null);
    const upiChanged =
      data.merchantUpiId.trim().toLowerCase() !== (prevUpi?.upiId ?? "").trim().toLowerCase();

    if (upiChanged) {
      const { assertReauthOrThrow } = await import("./reauth.server");
      await assertReauthOrThrow(
        context.userId,
        data.reauthToken,
        "updating your Direct UPI ID",
      );
    }

    const fullPayload = {
      owner_id: context.userId,
      online_upi_enabled: data.onlineUpiEnabled,
      cod_enabled: data.codEnabled,
      cod_fee: data.codFee,
      cod_min_order: data.codMinOrder,
      cod_max_order: data.codMaxOrder,
      cod_pincodes: [...new Set(data.codPincodes)],
      bank_transfer_enabled: data.bankTransferEnabled,
      bank_transfer_instructions: data.bankTransferInstructions,
      custom_method_enabled: data.customMethodEnabled,
      custom_method_name: data.customMethodName,
      custom_method_instructions: data.customMethodInstructions,
      custom_method_qr_url: data.customMethodQrUrl,
      updated_at: new Date().toISOString(),
    };

    const { error } = await db
      .from("store_commerce_settings")
      .upsert(fullPayload as never, { onConflict: "owner_id" });
    if (error) {
      const parsedFull = parseSchemaError(error);
      if (
        parsedFull.code === "42703" ||
        parsedFull.code === "PGRST204" ||
        /column .* does not exist|schema cache/i.test(error.message ?? "")
      ) {
        if (/custom_method_qr_url/i.test(error.message ?? "")) {
          const { custom_method_qr_url: _omit, ...withoutQr } = fullPayload;
          const { error: retryErr } = await db
            .from("store_commerce_settings")
            .upsert(withoutQr as never, { onConflict: "owner_id" });
          if (!retryErr) {
            await writeMerchantUpiConfig(context.userId, {
              upiId: data.merchantUpiId,
              payeeName: data.merchantUpiName,
              note: data.merchantUpiNote,
            });
            if (data.customMethodQrUrl) {
              throw new Error(
                `${parsedFull.userMessage} (Other manual settings saved; apply database/apply-missing.sql for Custom QR support.)`,
              );
            }
            return { ok: true };
          }
        }
        const coreBase = {
          owner_id: context.userId,
          cod_enabled: data.codEnabled,
          cod_fee: data.codFee,
          cod_max_order: data.codMaxOrder,
          updated_at: new Date().toISOString(),
        };
        const withOnlineUpi = /online_upi_enabled/i.test(error.message ?? "")
          ? coreBase
          : { ...coreBase, online_upi_enabled: data.onlineUpiEnabled };
        const { error: coreErr } = await db
          .from("store_commerce_settings")
          .upsert(withOnlineUpi as never, { onConflict: "owner_id" });
        await writeMerchantUpiConfig(context.userId, {
          upiId: data.merchantUpiId,
          payeeName: data.merchantUpiName,
          note: data.merchantUpiNote,
        });
        if (coreErr) {
          throw new Error(dbSetupHint(coreErr, "Could not save Cash on Delivery rules (Direct UPI details saved)."));
        }
        return {
          ok: true,
          schemaWarning: `${parsedFull.userMessage || dbSetupHint(error, "Missing database column.")} (Direct UPI & basic COD were saved; run database/apply-missing.sql for full options.)`,
        };
      }
      throw new Error(dbSetupHint(error, "Could not save Manual Payment Method rules."));
    }

    await writeMerchantUpiConfig(context.userId, {
      upiId: data.merchantUpiId,
      payeeName: data.merchantUpiName,
      note: data.merchantUpiNote,
    });

    if (upiChanged) {
      const { sendSecurityChangeEmail } = await import("./reauth.server");
      await sendSecurityChangeEmail({
        ownerId: context.userId,
        changeSummary: "Direct UPI ID updated",
        link: "/payments",
      });
    }

    return { ok: true, schemaWarning: null as string | null };
  });

export const saveBankTransferAccount = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    bankTransferAccountSchema.extend({ reauthToken: z.string().optional() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { assertReauthOrThrow, sendSecurityChangeEmail } = await import("./reauth.server");
    await assertReauthOrThrow(
      context.userId,
      data.reauthToken,
      data.id ? "updating your bank transfer account" : "adding a bank transfer account",
    );
    const db = await adminDb();
    let resolvedAccountNumber = data.accountNumber;
    if (!resolvedAccountNumber && data.id) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: existing, error: lookupErr } = await (db as any)
        .from("merchant_payout_bank_accounts")
        .select("account_number")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .maybeSingle();
      if (lookupErr) {
        throw new Error(dbSetupHint(lookupErr, "Could not verify existing bank account."));
      }
      if (!existing?.account_number) {
        throw new Error("Enter the 9–18 digit bank account number.");
      }
      resolvedAccountNumber = String(existing.account_number);
    }

    const last4 = resolvedAccountNumber.slice(-4);

    // Check existing count so the first account automatically becomes default.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingRows, error: listErr } = await (db as any)
      .from("merchant_payout_bank_accounts")
      .select("id, is_default")
      .eq("owner_id", context.userId);
    if (listErr) {
      throw new Error(dbSetupHint(listErr, "Could not save bank transfer account."));
    }

    const shouldBeDefault =
      Boolean(data.isDefault) || !Array.isArray(existingRows) || existingRows.length === 0;

    if (shouldBeDefault) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db as any)
        .from("merchant_payout_bank_accounts")
        .update({ is_default: false })
        .eq("owner_id", context.userId);
    }

    const payload = {
      owner_id: context.userId,
      account_holder_name: data.accountHolderName,
      bank_name: data.bankName,
      account_number: resolvedAccountNumber,
      account_number_last4: last4,
      ifsc_code: data.ifscCode,
      account_type: data.accountType,
      branch: data.branch,
      upi_id: data.upiId || null,
      instructions: data.instructions,
      is_default: shouldBeDefault,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: updErr } = await (db as any)
        .from("merchant_payout_bank_accounts")
        .update(payload)
        .eq("id", data.id)
        .eq("owner_id", context.userId);
      if (updErr) throw new Error(dbSetupHint(updErr, "Could not update bank account."));
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: insErr } = await (db as any)
        .from("merchant_payout_bank_accounts")
        .insert(payload);
      if (insErr) throw new Error(dbSetupHint(insErr, "Could not save bank account."));
    }

    if (shouldBeDefault) {
      await db.from("merchant_bank_accounts").upsert(
        {
          owner_id: context.userId,
          account_holder_name: data.accountHolderName,
          account_number: resolvedAccountNumber,
          account_number_last4: last4,
          ifsc_code: data.ifscCode,
          bank_name: data.bankName,
          upi_id: data.upiId || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "owner_id" },
      );
    }

    await sendSecurityChangeEmail({
      ownerId: context.userId,
      changeSummary: `Bank transfer account ending in ${last4} (${data.bankName}) ${data.id ? "updated" : "added"}`,
      link: "/payments",
    });

    return { ok: true };
  });

export const setDefaultBankTransferAccount = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z.object({ accountId: z.string().uuid(), reauthToken: z.string().optional() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { assertReauthOrThrow } = await import("./reauth.server");
    await assertReauthOrThrow(
      context.userId,
      data.reauthToken,
      "changing your default bank transfer account",
    );
    const db = await adminDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: target, error: fetchErr } = await (db as any)
      .from("merchant_payout_bank_accounts")
      .select("id, account_holder_name, bank_name, account_number, account_number_last4, ifsc_code, upi_id")
      .eq("id", data.accountId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (fetchErr) throw new Error(dbSetupHint(fetchErr, "Could not locate bank account."));
    if (!target) throw new Error("Bank account not found.");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db as any)
      .from("merchant_payout_bank_accounts")
      .update({ is_default: false })
      .eq("owner_id", context.userId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: setErr } = await (db as any)
      .from("merchant_payout_bank_accounts")
      .update({ is_default: true, updated_at: new Date().toISOString() })
      .eq("id", data.accountId)
      .eq("owner_id", context.userId);
    if (setErr) throw new Error(dbSetupHint(setErr, "Could not set default bank account."));

    await db.from("merchant_bank_accounts").upsert(
      {
        owner_id: context.userId,
        account_holder_name: String(target.account_holder_name ?? ""),
        account_number: String(target.account_number ?? ""),
        account_number_last4: String(target.account_number_last4 ?? ""),
        ifsc_code: String(target.ifsc_code ?? ""),
        bank_name: String(target.bank_name ?? ""),
        upi_id: target.upi_id || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner_id" },
    );

    return { ok: true };
  });

export const deleteBankTransferAccount = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z.object({ accountId: z.string().uuid(), reauthToken: z.string().optional() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { assertReauthOrThrow, sendSecurityChangeEmail } = await import("./reauth.server");
    await assertReauthOrThrow(
      context.userId,
      data.reauthToken,
      "deleting a bank transfer account",
    );
    const db = await adminDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: deleted, error: delErr } = await (db as any)
      .from("merchant_payout_bank_accounts")
      .delete()
      .eq("id", data.accountId)
      .eq("owner_id", context.userId)
      .select("id, is_default, account_number_last4")
      .maybeSingle();
    if (delErr) throw new Error(dbSetupHint(delErr, "Could not delete bank account."));

    if (deleted?.is_default) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: fallback } = await (db as any)
        .from("merchant_payout_bank_accounts")
        .select("id, account_holder_name, bank_name, account_number, account_number_last4, ifsc_code, upi_id")
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (fallback?.id) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (db as any)
          .from("merchant_payout_bank_accounts")
          .update({ is_default: true })
          .eq("id", fallback.id)
          .eq("owner_id", context.userId);
      }
    }

    await sendSecurityChangeEmail({
      ownerId: context.userId,
      changeSummary: `Bank transfer account ending in ${deleted?.account_number_last4 ?? "****"} removed`,
      link: "/payments",
    });

    return { ok: true };
  });

const paymentOptionsSchema = z.object({
  captureMethod: z.enum(["automatic", "manual"]).default("automatic"),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"]).default("INR"),
  timeoutMinutes: z.number().int().min(5).max(1440).default(30),
  refundPolicy: z.string().trim().max(1500).default(""),
});

export const savePaymentOptions = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => paymentOptionsSchema.parse(input))
  .handler(async ({ context, data }) => {
    const db = await adminDb();
    const { error } = await db.from("store_commerce_settings").upsert(
      {
        owner_id: context.userId,
        payment_capture_method: data.captureMethod,
        payment_currency: data.currency,
        payment_timeout_minutes: data.timeoutMinutes,
        refund_policy: data.refundPolicy,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "owner_id" },
    );
    if (error) {
      const parsed = parseSchemaError(error);
      if (
        parsed.code === "42703" ||
        parsed.code === "PGRST204" ||
        /column .* does not exist|schema cache/i.test(error.message ?? "")
      ) {
        const { error: auditErr } = await db.from("audit_log").insert({
          owner_id: context.userId,
          entity: "store_payment_options",
          entity_id: context.userId,
          action: "payment_options.config",
          actor: context.userId,
          details: {
            captureMethod: data.captureMethod,
            currency: data.currency,
            timeoutMinutes: data.timeoutMinutes,
            refundPolicy: data.refundPolicy,
          },
        });
        if (!auditErr) {
          return {
            ok: true,
            schemaWarning: `${parsed.userMessage || dbSetupHint(error, "Missing database column.")} (Payment options saved via audit store; apply database/apply-missing.sql to migrate columns.)`,
          };
        }
      }
      throw new Error(dbSetupHint(error, "Could not save payment options."));
    }
    return { ok: true, schemaWarning: null as string | null };
  });

export type PaymentLogItem = {
  id: string;
  orderId: string | null;
  provider: string;
  eventType: string;
  status: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  gatewayRefundId: string | null;
  amount: number | null;
  currency: string | null;
  message: string;
  createdAt: string;
};

export const getMerchantPaymentLogs = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }): Promise<PaymentLogItem[]> => {
    const db = await adminDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (db as any)
      .from("payment_logs")
      .select(
        "id, order_id, provider, event_type, status, gateway_order_id, gateway_payment_id, gateway_refund_id, amount, currency, message, created_at",
      )
      .eq("owner_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      console.error("[payment-logs] fetch error:", error);
      return [];
    }
    if (!Array.isArray(data)) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      id: String(r["id"] ?? ""),
      orderId: typeof r["order_id"] === "string" ? r["order_id"] : null,
      provider: String(r["provider"] ?? "system"),
      eventType: String(r["event_type"] ?? ""),
      status: String(r["status"] ?? "info"),
      gatewayOrderId: typeof r["gateway_order_id"] === "string" ? r["gateway_order_id"] : null,
      gatewayPaymentId:
        typeof r["gateway_payment_id"] === "string" ? r["gateway_payment_id"] : null,
      gatewayRefundId:
        typeof r["gateway_refund_id"] === "string" ? r["gateway_refund_id"] : null,
      amount: r["amount"] === null || r["amount"] === undefined ? null : Number(r["amount"]),
      currency: typeof r["currency"] === "string" ? r["currency"] : null,
      message: String(r["message"] ?? ""),
      createdAt: String(r["created_at"] ?? ""),
    }));
  });

export const reconcileMerchantPaymentsNow = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const db = await adminDb();
    const { reconcileSingleOrderWithProvider } = await import("./payment-reconcile.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let res = await (db as any)
      .from("orders")
      .select(
        "id, owner_id, order_number, total, status, payment_method, payment_status, payment_provider, payment_currency, razorpay_order_id, razorpay_payment_id, created_at",
      )
      .eq("owner_id", context.userId)
      .in("payment_method", ["upi", "international", "paypal"])
      .in("payment_status", ["pending", "paid"])
      .not("razorpay_order_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(25);
    if (res.error && /payment_provider|payment_currency/i.test(String(res.error.message ?? ""))) {
      res = await db
        .from("orders")
        .select(
          "id, owner_id, order_number, total, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id, created_at",
        )
        .eq("owner_id", context.userId)
        .in("payment_method", ["upi", "international", "paypal"])
        .in("payment_status", ["pending", "paid"])
        .not("razorpay_order_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(25);
    }
    let checked = 0;
    let updated = 0;
    for (const o of (res.data ?? []) as Array<Parameters<typeof reconcileSingleOrderWithProvider>[0]>) {
      checked++;
      const out = await reconcileSingleOrderWithProvider(o).catch(() => ({ changed: false }));
      if (out.changed) updated++;
    }
    return { checked, updated };
  });
