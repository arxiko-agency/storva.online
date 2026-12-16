import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dbSetupHint, parseSchemaError } from "../lib/order-rules";
import { SCHEMA_CHECKS, inspectSupabaseEnv } from "../lib/schema-health.server";

describe("Part A — Structured Postgres/PostgREST error parsing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("parses 42P01 and PGRST205 missing table errors", () => {
    const pgrst = parseSchemaError({
      code: "PGRST205",
      message: "Could not find the table 'public.merchant_payment_providers' in the schema cache",
    });
    expect(pgrst.isSchemaError).toBe(true);
    expect(pgrst.code).toBe("PGRST205");
    expect(pgrst.missingObject).toBe("public.merchant_payment_providers");
    expect(pgrst.userMessage).toContain("PGRST205");
    expect(pgrst.userMessage).toContain("database/apply-missing.sql");

    const pg = parseSchemaError({
      code: "42P01",
      message: 'relation "public.merchant_bank_accounts" does not exist',
    });
    expect(pg.isSchemaError).toBe(true);
    expect(pg.code).toBe("42P01");
    expect(pg.missingObject).toBe("public.merchant_bank_accounts");
    expect(pg.userMessage).toContain("42P01");
  });

  it("parses 42703 and PGRST204 missing column errors", () => {
    const pgrst = parseSchemaError({
      code: "PGRST204",
      message: "Could not find the 'cod_pincodes' column of 'store_commerce_settings' in the schema cache",
    });
    expect(pgrst.isSchemaError).toBe(true);
    expect(pgrst.code).toBe("PGRST204");
    expect(pgrst.missingObject).toBe("store_commerce_settings.cod_pincodes");
    expect(pgrst.userMessage).toContain("PGRST204");

    const pg = parseSchemaError({
      code: "42703",
      message: 'column "payment_timeout_minutes" of relation "store_commerce_settings" does not exist',
    });
    expect(pg.isSchemaError).toBe(true);
    expect(pg.code).toBe("42703");
    expect(pg.missingObject).toBe("store_commerce_settings.payment_timeout_minutes");
    expect(pg.userMessage).toContain("42703");
  });

  it("parses 23505 unique violations (UTR and generic constraints)", () => {
    const utrDup = parseSchemaError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "orders_owner_utr_unique"',
      details: "Key (owner_id, lower(btrim(utr_reference)))=(123, utr999) already exists.",
    });
    expect(utrDup.code).toBe("23505");
    expect(utrDup.userMessage).toContain("23505");
    expect(utrDup.userMessage.toLowerCase()).toContain("utr");

    const genericDup = parseSchemaError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "merchant_payment_providers_owner_id_provider_key"',
      details: "Key (owner_id, provider)=(abc, razorpay) already exists.",
    });
    expect(genericDup.code).toBe("23505");
    expect(genericDup.userMessage).toContain("23505");
    expect(genericDup.userMessage).toContain("owner_id, provider");
  });

  it("parses 42501 RLS / insufficient privilege errors", () => {
    const rls = parseSchemaError({
      code: "42501",
      message: 'new row violates row-level security policy for table "audit_log"',
    });
    expect(rls.isSchemaError).toBe(true);
    expect(rls.code).toBe("42501");
    expect(rls.missingObject).toBe("audit_log");
    expect(rls.userMessage).toContain("42501");
    expect(rls.userMessage).toContain("audit_log");
  });

  it("logs full DB error server-side and never hides real error reason in dbSetupHint", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const msg = dbSetupHint(
      {
        code: "23514",
        message: 'new row for relation "store_commerce_settings" violates check constraint "store_commerce_settings_timeout_check"',
        details: "Failing row contains timeout = 1.",
      },
      "Could not save payment options.",
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(msg).toContain("Could not save payment options.");
    expect(msg).toContain("23514");
    expect(msg).toContain("store_commerce_settings_timeout_check");
  });
});

describe("Part A — Consolidated apply-missing.sql & schema health coverage", () => {
  const root = process.cwd();
  const applySql = readFileSync(path.join(root, "database/apply-missing.sql"), "utf8");
  const verifySql = readFileSync(path.join(root, "database/verify-schema.sql"), "utf8");

  it("contains idempotent payment tables, RLS policies, triggers, and RPCs without destructive drops", () => {
    expect(applySql).not.toMatch(/\bdrop\s+table\b/i);
    expect(applySql).not.toMatch(/\btruncate\b/i);

    for (const marker of [
      "merchant_payment_providers",
      "merchant_payment_providers_enabled_requires_test",
      "merchant_payment_providers_set_updated_at",
      "store_commerce_settings_capture_check",
      "store_commerce_settings_pay_currency_check",
      "store_commerce_settings_timeout_check",
      "merchant_bank_accounts",
      "merchant_bank_account_number_check",
      "merchant_bank_ifsc_check",
      "merchant_bank_accounts_set_updated_at",
      "own activity insert",
      "grant select, insert on public.audit_log to authenticated",
      "payment_logs_no_update",
      "payment_logs_no_delete",
      "create or replace function public.place_order",
      "insert into order_items (order_id, owner_id,",
      "create or replace function public.attach_razorpay_order",
      "create or replace function public.mark_order_payment_paid",
      "create or replace function public.mark_order_payment_failed",
      "notify pgrst, 'reload schema'",
    ]) {
      expect(applySql).toContain(marker);
    }

    for (const marker of [
      "merchant_payment_providers",
      "merchant_bank_accounts RLS & owner policy",
      "audit_log owner insert policy",
      "place_order (7-arg UTR/manual methods)",
      "attach_razorpay_order",
      "mark_order_payment_paid",
      "mark_order_payment_failed",
    ]) {
      expect(verifySql).toContain(marker);
    }
  });

  it("includes payment & bank tables in schema health and flags mismatched Vercel Supabase URLs", () => {
    const tables = SCHEMA_CHECKS.map((c) => c.table);
    expect(tables).toContain("merchant_payment_providers");
    expect(tables).toContain("store_commerce_settings");
    expect(tables).toContain("merchant_bank_accounts");
    expect(tables).toContain("payment_logs");
    expect(tables).toContain("orders");
    expect(tables).toContain("order_refunds");

    vi.stubEnv("SUPABASE_URL", "https://projone.supabase.co");
    vi.stubEnv("VITE_SUPABASE_URL", "https://projtwo.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_one");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_two");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");

    const envRes = inspectSupabaseEnv();
    expect(envRes.ok).toBe(false);
    expect(envRes.urlsMatch).toBe(false);
    expect(envRes.warnings.some((w) => w.includes("different Supabase projects"))).toBe(true);
    expect(envRes.warnings.some((w) => w.includes("do not match"))).toBe(true);
  });
});
