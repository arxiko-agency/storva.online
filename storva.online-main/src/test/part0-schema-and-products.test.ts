import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dbSetupHint, parseSchemaError } from "@/lib/order-rules";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

const mockHealthState = {
  failTable: "" as string,
  failColumnSnippet: "" as string,
  failError: null as { code: string; message: string } | null,
};

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: (cols: string) => ({
        limit: async () => {
          if (
            mockHealthState.failError &&
            table === mockHealthState.failTable &&
            cols.includes(mockHealthState.failColumnSnippet)
          ) {
            return { data: null, error: mockHealthState.failError };
          }
          return { data: [], error: null };
        },
      }),
    }),
    rpc: async () => ({ data: null, error: null }),
  },
}));

describe("Part 0 Items 4–6: Products RLS, Schema Error Parsing & /api/health/schema", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://storvaproject.supabase.co");
    vi.stubEnv("VITE_SUPABASE_URL", "https://storvaproject.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "sb_publishable_demo_key");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_demo_key");
    mockHealthState.failTable = "";
    mockHealthState.failColumnSnippet = "";
    mockHealthState.failError = null;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("Item 4: enforces strict owner-only RLS policies & revokes anon access on public.products", () => {
    const applySql = fs.readFileSync(path.join(REPO_ROOT, "database/apply-missing.sql"), "utf8");
    const verifySql = fs.readFileSync(path.join(REPO_ROOT, "database/verify-schema.sql"), "utf8");

    expect(applySql).toContain("revoke all on public.products from public, anon;");
    expect(applySql).toContain('create policy "own products read" on public.products');
    expect(applySql).toContain('create policy "own products create" on public.products');
    expect(applySql).toContain('create policy "own products change" on public.products');
    expect(applySql).toContain('create policy "own products remove" on public.products');
    expect(applySql).toContain("using (auth.uid() = owner_id)");
    expect(applySql).toContain("with check (auth.uid() = owner_id)");
    expect(verifySql).toContain("products RLS enabled & owner-scoped");
  });

  it("Item 5a: parses 42P01, 42703, PGRST205, PGRST204 into specific table/column diagnostics", () => {
    const e42P01 = parseSchemaError({
      code: "42P01",
      message: 'relation "public.products" does not exist',
    });
    expect(e42P01.isSchemaError).toBe(true);
    expect(e42P01.missingObject).toBe("public.products");
    expect(e42P01.userMessage).toContain("public.products");
    expect(e42P01.userMessage).toContain("42P01");

    const e42703 = parseSchemaError({
      code: "42703",
      message: 'column "is_featured" of relation "products" does not exist',
    });
    expect(e42703.isSchemaError).toBe(true);
    expect(e42703.missingObject).toBe("products.is_featured");
    expect(e42703.userMessage).toContain("products.is_featured");
    expect(e42703.userMessage).toContain("42703");

    const ePgrst205 = parseSchemaError({
      code: "PGRST205",
      message: "Could not find the table 'public.product_categories' in the schema cache",
    });
    expect(ePgrst205.missingObject).toBe("public.product_categories");
    expect(ePgrst205.userMessage).toContain("PGRST205");

    const ePgrst204 = parseSchemaError({
      code: "PGRST204",
      message: "Could not find the 'is_sample' column of 'products' in the schema cache",
    });
    expect(ePgrst204.missingObject).toBe("products.is_sample");
    expect(ePgrst204.userMessage).toContain("products.is_sample");
    expect(ePgrst204.userMessage).toContain("PGRST204");

    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const hint = dbSetupHint(
      { code: "42703", message: "column products.is_active does not exist", details: "missing col", hint: "apply SQL" },
      "Could not load your products.",
    );
    expect(hint).toContain("products.is_active");
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("Item 5b: Products page renders 'Add your first product' empty state & real refetch on Try again", () => {
    const productsTsx = fs.readFileSync(
      path.join(REPO_ROOT, "src/routes/_dashboard/products.tsx"),
      "utf8",
    );
    expect(productsTsx).toContain('title="Add your first product"');
    expect(productsTsx).toContain("qc.resetQueries");
    expect(productsTsx).toContain("qc.refetchQueries");
    expect(productsTsx).toContain("reset?.()");
    expect(productsTsx).toContain("router.invalidate()");
  });

  it("Item 6: GET /api/health/schema returns 200 when healthy and 503 listing missing columns when drifted", async () => {
    const { Route } = await import("@/routes/api/health/schema");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const getHandler = (Route.options.server as any).handlers.GET as () => Promise<Response>;

    const okRes = await getHandler();
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean; missingCount: number };
    expect(okJson.ok).toBe(true);
    expect(okJson.missingCount).toBe(0);

    mockHealthState.failTable = "products";
    mockHealthState.failColumnSnippet = "is_featured";
    mockHealthState.failError = {
      code: "PGRST204",
      message: "Could not find the 'is_featured' column of 'products' in the schema cache",
    };

    const failRes = await getHandler();
    expect(failRes.status).toBe(503);
    const failJson = (await failRes.json()) as {
      ok: boolean;
      status: string;
      missingCount: number;
      missing: { migration: string; code: string; missingObject: string | null }[];
    };
    expect(failJson.ok).toBe(false);
    expect(failJson.status).toBe("missing_migrations");
    expect(failJson.missingCount).toBe(1);
    expect(failJson.missing[0]?.missingObject).toBe("products.is_featured");
    expect(failJson.missing[0]?.code).toBe("PGRST204");

    // Verify mismatched Vercel env detection (without exposing any secret)
    const { inspectSupabaseEnv } = await import("@/lib/schema-health.server");
    vi.stubEnv("VITE_SUPABASE_URL", "https://wrongproject.supabase.co");
    const envRes = inspectSupabaseEnv();
    expect(envRes.ok).toBe(false);
    expect(envRes.urlsMatch).toBe(false);
    expect(envRes.warnings.join(" ")).toContain("point to different Supabase projects");
  });
});
