import { parseSchemaError } from "./order-rules";

export type SchemaCheckTarget = {
  migration: string;
  table: string;
  columns: string;
  label: string;
};

export const SCHEMA_CHECKS: SchemaCheckTarget[] = [
  {
    migration: "legacy + 0027 + 0031",
    table: "profiles",
    columns: "id,store_name,store_slug,onboarding_completed,role",
    label: "profiles (onboarding & role)",
  },
  {
    migration: "legacy",
    table: "products",
    columns: "id,owner_id,title,price,stock,image_path,seo_keywords",
    label: "products (core)",
  },
  {
    migration: "0000",
    table: "products",
    columns: "compare_at_price,hsn_code,gst_rate",
    label: "products (discount & tax columns)",
  },
  {
    migration: "0017",
    table: "products",
    columns: "category_id",
    label: "products.category_id",
  },
  {
    migration: "0023",
    table: "products",
    columns: "is_active",
    label: "products.is_active",
  },
  {
    migration: "apply-missing",
    table: "products",
    columns: "is_featured,sort_order,is_sample",
    label: "products (is_featured, sort_order, is_sample)",
  },
  {
    migration: "0017",
    table: "product_categories",
    columns: "id,owner_id,name,slug",
    label: "product_categories",
  },
  {
    migration: "0001 + apply-missing",
    table: "store_themes",
    columns: "owner_id,draft,published,title_size,text_size",
    label: "store_themes (design & text sizes)",
  },
  {
    migration: "legacy + 0013",
    table: "plans",
    columns: "id,name,product_limit,order_limit,storage_mb,ai_limit,is_public",
    label: "plans",
  },
  {
    migration: "legacy + 0031",
    table: "subscriptions",
    columns: "owner_id,plan_id,status,last_payment_id",
    label: "subscriptions",
  },
  {
    migration: "legacy + 0031",
    table: "invoices",
    columns: "id,owner_id,razorpay_payment_id,plan_id,status",
    label: "invoices",
  },
  {
    migration: "0028 + 0029 + 0030",
    table: "orders",
    columns: "id,owner_id,payment_provider,payment_currency,utr_reference,tracking_token",
    label: "orders (payment & tracking columns)",
  },
  {
    migration: "0018 + 0030",
    table: "order_refunds",
    columns: "id,order_id,provider,idempotency_key",
    label: "order_refunds",
  },
  {
    migration: "0021",
    table: "merchant_bank_accounts",
    columns: "owner_id,account_holder_name,account_number_last4,ifsc_code,upi_id",
    label: "merchant_bank_accounts",
  },
  {
    migration: "0028",
    table: "merchant_payment_providers",
    columns: "id,owner_id,provider,test_status,is_enabled",
    label: "merchant_payment_providers",
  },
  {
    migration: "0001 + 0029 + apply-missing",
    table: "store_commerce_settings",
    columns: "owner_id,online_upi_enabled,merchant_upi_id,cod_pincodes,payment_timeout_minutes",
    label: "store_commerce_settings (UPI & payment options)",
  },
  {
    migration: "0022",
    table: "subscription_coupons",
    columns: "id,code,discount_type,is_active,expires_at",
    label: "subscription_coupons",
  },
  {
    migration: "0022",
    table: "subscription_coupon_redemptions",
    columns: "id,coupon_id,owner_id",
    label: "subscription_coupon_redemptions",
  },
  {
    migration: "0024",
    table: "webhook_events",
    columns: "event_id,event",
    label: "webhook_events",
  },
  {
    migration: "0030",
    table: "payment_logs",
    columns: "id,owner_id,event_type",
    label: "payment_logs",
  },
  {
    migration: "0002",
    table: "rate_limits",
    columns: "bucket,subject,window_key,hits",
    label: "rate_limits",
  },
  {
    migration: "0019",
    table: "ai_design_sessions",
    columns: "id,owner_id",
    label: "ai_design_sessions",
  },
];

export type MissingSchemaItem = {
  migration: string;
  label: string;
  code: string;
  missingObject: string | null;
  detail: string;
};

export type SupabaseEnvCheck = {
  ok: boolean;
  serverUrlHost: string | null;
  clientUrlHost: string | null;
  projectRef: string | null;
  urlsMatch: boolean;
  anonKeyPresent: boolean;
  anonKeyProjectMatch: boolean | null;
  serviceRolePresent: boolean;
  serviceRoleProjectMatch: boolean | null;
  serviceRoleRoleValid: boolean | null;
  warnings: string[];
};

function extractSupabaseHost(rawUrl: string | undefined): { host: string | null; ref: string | null } {
  const s = rawUrl?.trim();
  if (!s) return { host: null, ref: null };
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    const match = /^([a-z0-9-]+)\.supabase\.co$/i.exec(host);
    return { host, ref: match?.[1] ?? null };
  } catch {
    return { host: null, ref: null };
  }
}

function decodeJwtClaims(token: string | undefined): { ref?: string; role?: string } | null {
  const t = token?.trim();
  if (!t || !t.startsWith("eyJ")) return null;
  const parts = t.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as Record<string, unknown>;
    return {
      ...(typeof parsed["ref"] === "string" ? { ref: parsed["ref"] } : {}),
      ...(typeof parsed["role"] === "string" ? { role: parsed["role"] } : {}),
    };
  } catch {
    return null;
  }
}

/** Validates that Supabase URLs and keys are set, valid, and point to the same project (zero secrets returned). */
export function inspectSupabaseEnv(): SupabaseEnvCheck {
  const serverUrl = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
  const clientUrl = process.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"];
  const clientAnonKey =
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    process.env["VITE_SUPABASE_ANON_KEY"];
  const serverAnonKey =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    process.env["SUPABASE_ANON_KEY"];
  const anonKey = serverAnonKey || clientAnonKey;
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

  const srv = extractSupabaseHost(serverUrl);
  const cli = extractSupabaseHost(clientUrl);
  const warnings: string[] = [];

  if (!srv.host) warnings.push("SUPABASE_URL is missing or not a valid URL.");
  if (!cli.host) warnings.push("VITE_SUPABASE_URL is missing or not a valid URL.");
  const urlsMatch = Boolean(srv.host && cli.host && srv.host === cli.host);
  if (srv.host && cli.host && !urlsMatch) {
    warnings.push(`SUPABASE_URL (${srv.host}) and VITE_SUPABASE_URL (${cli.host}) point to different Supabase projects.`);
  }
  if (serverAnonKey && clientAnonKey && serverAnonKey.trim() !== clientAnonKey.trim()) {
    warnings.push("SUPABASE_PUBLISHABLE_KEY and VITE_SUPABASE_PUBLISHABLE_KEY do not match.");
  }

  const projectRef = srv.ref ?? cli.ref;
  const anonKeyPresent = Boolean(anonKey?.trim());
  if (!anonKeyPresent) warnings.push("Missing SUPABASE_PUBLISHABLE_KEY / SUPABASE_ANON_KEY.");

  const anonClaims = decodeJwtClaims(anonKey);
  const anonKeyProjectMatch = anonClaims?.ref && projectRef ? anonClaims.ref === projectRef : null;
  if (anonKeyProjectMatch === false) {
    warnings.push(`Anon/publishable key belongs to project '${anonClaims?.ref}', expected '${projectRef}'.`);
  }
  if (anonClaims?.role && anonClaims.role !== "anon") {
    warnings.push(`Anon/publishable key has unexpected role '${anonClaims.role}' (check if service_role key was pasted publicly).`);
  }

  const serviceRolePresent = Boolean(serviceKey?.trim());
  if (!serviceRolePresent) warnings.push("Missing SUPABASE_SERVICE_ROLE_KEY.");

  const srvClaims = decodeJwtClaims(serviceKey);
  const serviceRoleProjectMatch = srvClaims?.ref && projectRef ? srvClaims.ref === projectRef : null;
  if (serviceRoleProjectMatch === false) {
    warnings.push(`SUPABASE_SERVICE_ROLE_KEY belongs to project '${srvClaims?.ref}', expected '${projectRef}'.`);
  }
  const serviceRoleRoleValid = srvClaims?.role ? srvClaims.role === "service_role" : serviceKey?.trim().startsWith("sb_secret_") ?? null;
  if (serviceRoleRoleValid === false) {
    warnings.push(`SUPABASE_SERVICE_ROLE_KEY has role '${srvClaims?.role ?? "invalid"}' instead of service_role (check if anon key was pasted into SUPABASE_SERVICE_ROLE_KEY).`);
  }

  return {
    ok: warnings.length === 0,
    serverUrlHost: srv.host,
    clientUrlHost: cli.host,
    projectRef,
    urlsMatch,
    anonKeyPresent,
    anonKeyProjectMatch,
    serviceRolePresent,
    serviceRoleProjectMatch,
    serviceRoleRoleValid,
    warnings,
  };
}

/**
 * Inspects live Supabase schema readiness using zero-row selects + read-only RPC probe.
 * Returns structured missing-migration diagnostics without leaking customer data or secrets.
 */
export async function checkDatabaseSchemaHealth(): Promise<{
  ok: boolean;
  status: "ok" | "missing_migrations" | "misconfigured";
  checkedAt: string;
  envCheck: SupabaseEnvCheck;
  totalChecks: number;
  missingCount: number;
  missing: MissingSchemaItem[];
  recommendedAction: string | null;
}> {
  const checkedAt = new Date().toISOString();
  const envCheck = inspectSupabaseEnv();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;

    const results = await Promise.all(
      SCHEMA_CHECKS.map(async (chk) => {
        const { error } = await db.from(chk.table).select(chk.columns).limit(0);
        if (!error) return null;
        const parsed = parseSchemaError(error);
        return {
          migration: chk.migration,
          label: chk.label,
          code: parsed.code || String(error.code ?? "UNKNOWN"),
          missingObject: parsed.missingObject,
          detail: parsed.isSchemaError ? parsed.userMessage : String(error.message ?? "Query failed"),
        } satisfies MissingSchemaItem;
      }),
    );

    const rpcMissing: MissingSchemaItem[] = [];

    // Read-only RPC check for public.storefront(_slug)
    const { error: storefrontRpcErr } = await db.rpc("storefront", { _slug: "__storva_health_check__" });
    if (storefrontRpcErr) {
      const code = String(storefrontRpcErr.code ?? "");
      if (["42883", "PGRST202"].includes(code) || /function .*storefront/i.test(String(storefrontRpcErr.message ?? ""))) {
        rpcMissing.push({
          migration: "0006 / 0027 / apply-missing",
          label: "function public.storefront(text)",
          code: code || "PGRST202",
          missingObject: "public.storefront",
          detail: "Missing RPC function public.storefront(_slug). Run database/apply-missing.sql in Supabase SQL Editor.",
        });
      }
    }

    // Read-only signature check for public.place_order (rejects cleanly with INVALID: Unknown store when present)
    const { error: placeOrderErr } = await db.rpc("place_order", {
      _slug: "__storva_health_check__",
      _checkout_key: "00000000-0000-0000-0000-000000000000",
      _customer: {},
      _items: [],
      _notes: "",
      _payment_method: "cod",
    });
    if (placeOrderErr) {
      const code = String(placeOrderErr.code ?? "");
      const msg = String(placeOrderErr.message ?? "");
      if (["42883", "PGRST202"].includes(code) || /could not find the function|place_order/i.test(msg)) {
        rpcMissing.push({
          migration: "0029 / apply-missing",
          label: "function public.place_order(_checkout_key, _customer, _items, _notes, _payment_method, _slug)",
          code: code || "PGRST202",
          missingObject: "public.place_order",
          detail: "Missing RPC function public.place_order(...). Run database/apply-missing.sql in Supabase SQL Editor.",
        });
      }
    }

    const missing = [...results.filter((x): x is MissingSchemaItem => x !== null), ...rpcMissing];
    return {
      ok: missing.length === 0 && envCheck.ok,
      status: !envCheck.ok ? "misconfigured" : missing.length === 0 ? "ok" : "missing_migrations",
      checkedAt,
      envCheck,
      totalChecks: SCHEMA_CHECKS.length + 2,
      missingCount: missing.length,
      missing,
      recommendedAction:
        !envCheck.ok
          ? `Fix Vercel environment variables: ${envCheck.warnings.join(" ")}`
          : missing.length === 0
            ? null
            : "Run database/apply-missing.sql in Supabase SQL Editor, then re-check /api/health/schema or database/verify-schema.sql.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? "Supabase not configured");
    console.error("[schema-health] Probe failed:", msg);
    return {
      ok: false,
      status: "misconfigured",
      checkedAt,
      envCheck,
      totalChecks: SCHEMA_CHECKS.length + 2,
      missingCount: 0,
      missing: [],
      recommendedAction: "Ensure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY), and SUPABASE_SERVICE_ROLE_KEY are configured on Vercel.",
    };
  }
}
