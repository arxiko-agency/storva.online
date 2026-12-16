/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { issueAdminPinToken } from "@/lib/admin-pin.server";
import { createReauthToken } from "@/lib/reauth.server";
import { buildUpiDeepLinks } from "@/lib/bank-account-rules";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MERCHANT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRODUCT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CHECKOUT_KEY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const callerState = {
  userId: ADMIN_ID,
  claims: { email: "admin@storva.online", app_metadata: { role: "admin" } } as Record<string, unknown>,
};

type Row = Record<string, unknown>;

const fakeDb = {
  profiles: [] as Row[],
  plans: [] as Row[],
  subscriptions: [] as Row[],
  subscription_coupons: [] as Row[],
  subscription_coupon_redemptions: [] as Row[],
  invoices: [] as Row[],
  products: [] as Row[],
  customers: [] as Row[],
  orders: [] as Row[],
  order_items: [] as Row[],
  order_refunds: [] as Row[],
  store_commerce_settings: [] as Row[],
  merchant_payment_providers: [] as Row[],
  merchant_bank_accounts: [] as Row[],
  merchant_payout_bank_accounts: [] as Row[],
  audit_log: [] as Row[],
  notifications: [] as Row[],
  notification_outbox: [] as Row[],
  notification_preferences: [] as Row[],
  store_events: [] as Row[],
  ai_requests: [] as Row[],
};

function resetDb() {
  fakeDb.profiles = [
    { id: ADMIN_ID, role: "admin", store_name: "Admin HQ", store_slug: "admin-hq", onboarding_completed: true, created_at: "2026-01-01T00:00:00Z" },
    { id: MERCHANT_ID, role: "merchant", store_name: "Malabar Roasters", store_slug: "malabar-roasters", onboarding_completed: true, created_at: "2026-01-02T00:00:00Z" },
  ];
  fakeDb.plans = [
    { id: "free", name: "Free", price_monthly: 0, price_yearly: 0, product_limit: 25, order_limit: 50, storage_mb: 100, ai_limit: 20 },
    { id: "growth", name: "Growth", price_monthly: 24900, price_yearly: 298800, product_limit: 100, order_limit: 500, storage_mb: 1024, ai_limit: 200 },
    { id: "pro", name: "Pro", price_monthly: 89900, price_yearly: 1078800, product_limit: 1000, order_limit: 5000, storage_mb: 10240, ai_limit: 1000 },
  ];
  fakeDb.subscriptions = [
    { owner_id: MERCHANT_ID, plan_id: "free", billing_interval: "monthly", status: "free", current_period_start: null, current_period_end: null },
  ];
  fakeDb.subscription_coupons = [];
  fakeDb.subscription_coupon_redemptions = [];
  fakeDb.invoices = [];
  fakeDb.products = [
    {
      id: PRODUCT_ID,
      owner_id: MERCHANT_ID,
      title: "Arabica Roast 250g",
      price: 399,
      stock: 10,
      gst_rate: 5,
      hsn_code: "0901",
      is_active: true,
    },
  ];
  fakeDb.customers = [];
  fakeDb.orders = [];
  fakeDb.order_items = [];
  fakeDb.order_refunds = [];
  fakeDb.store_commerce_settings = [
    {
      owner_id: MERCHANT_ID,
      gst_enabled: false,
      prices_include_gst: true,
      default_gst_rate: 18,
      shipping_flat_rate: 50,
      free_shipping_above: 1000,
      cod_enabled: true,
      cod_fee: 40,
      cod_min_order: null,
      cod_max_order: null,
      cod_pincodes: [],
      online_upi_enabled: true,
      merchant_upi_id: "",
      merchant_upi_name: "",
      merchant_upi_note: "",
      bank_transfer_enabled: false,
      bank_transfer_instructions: "",
      custom_method_enabled: false,
      custom_method_name: "",
      custom_method_instructions: "",
      custom_method_qr_url: "",
      payment_capture_method: "automatic",
      payment_currency: "INR",
      payment_timeout_minutes: 30,
      refund_policy: "",
      regions: [],
    },
  ];
  fakeDb.merchant_payment_providers = [];
  fakeDb.merchant_bank_accounts = [];
  fakeDb.merchant_payout_bank_accounts = [];
  fakeDb.audit_log = [];
  fakeDb.notifications = [];
  fakeDb.notification_outbox = [];
  fakeDb.notification_preferences = [];
  fakeDb.store_events = [];
  fakeDb.ai_requests = [];
}

function getTable(name: string): Row[] {
  return (fakeDb as unknown as Record<string, Row[]>)[name] ?? [];
}

function makeBuilder(table: string) {
  let mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let payload: unknown = null;
  let onConflictCol: string | null = null;
  let isHead = false;
  let selectCols = "*";
  const eqs: Array<[string, unknown]> = [];
  const neqs: Array<[string, unknown]> = [];
  const ilikes: Array<[string, string]> = [];
  const ins: Array<[string, unknown[]]> = [];
  const gtes: Array<[string, number]> = [];
  let sortCol: string | null = null;
  let sortAsc = true;
  let rowLimit: number | null = null;

  const matchRow = (r: Row) => {
    for (const [k, v] of eqs) if (r[k] !== v) return false;
    for (const [k, v] of neqs) if (r[k] === v) return false;
    for (const [k, v] of ilikes) {
      if (String(r[k] ?? "").toLowerCase() !== v.toLowerCase()) return false;
    }
    for (const [k, vals] of ins) if (!vals.includes(r[k])) return false;
    for (const [k, minVal] of gtes) {
      const val = r[k];
      if (typeof val === "number" && val < minVal) return false;
    }
    return true;
  };

  const execute = (singleMode: "many" | "maybe" | "single"): { data: unknown; error: null | { code?: string; message: string }; count?: number } => {
    const arr = getTable(table);
    if (mode === "select") {
      let out = arr.filter(matchRow);
      if (sortCol) {
        out = [...out].sort((a, b) => {
          const av = a[sortCol!];
          const bv = b[sortCol!];
          const cmp = String(av ?? "").localeCompare(String(bv ?? ""), undefined, { numeric: true });
          return sortAsc ? cmp : -cmp;
        });
      }
      if (rowLimit !== null) out = out.slice(0, rowLimit);
      // Hydrate order_items & order_refunds for orders selects
      if (table === "orders" && selectCols.includes("order_items(")) {
        out = out.map((o) => ({
          ...o,
          order_items: fakeDb.order_items.filter((i) => i["order_id"] === o["id"]),
          order_refunds: fakeDb.order_refunds.filter((rf) => rf["order_id"] === o["id"]),
        }));
      }
      if (isHead) return { data: null, error: null, count: out.length };
      if (singleMode === "maybe") return { data: out[0] ?? null, error: null };
      if (singleMode === "single") {
        if (!out[0]) return { data: null, error: { code: "PGRST116", message: "Row not found" } };
        return { data: out[0], error: null };
      }
      return { data: out, error: null };
    }

    if (mode === "insert") {
      const items = (Array.isArray(payload) ? payload : [payload]) as Row[];
      const inserted: Row[] = items.map((item) => {
        const rec: Row = {
          id: (item["id"] as string) || crypto.randomUUID(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...(table === "subscription_coupons" ? { is_active: true, used_count: 0 } : {}),
          ...item,
        };
        if (table === "subscription_coupons") {
          const exists = arr.some(
            (x) => String(x["code"]).trim().toUpperCase() === String(rec["code"]).trim().toUpperCase(),
          );
          if (exists) throw { code: "23505", message: "duplicate key value violates unique constraint" };
        }
        arr.push(rec);
        return rec;
      });
      if (singleMode === "single") return { data: inserted[0] ?? null, error: null };
      if (singleMode === "maybe") return { data: inserted[0] ?? null, error: null };
      return { data: inserted, error: null };
    }

    if (mode === "upsert") {
      const rec: Row = { ...(payload as Row), updated_at: new Date().toISOString() };
      const key = onConflictCol || "id";
      const idx = arr.findIndex((r) => r[key] === rec[key]);
      if (idx >= 0) {
        arr[idx] = { ...arr[idx], ...rec };
        return { data: singleMode === "many" ? [arr[idx]] : arr[idx], error: null };
      }
      const created = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...rec };
      arr.push(created);
      return { data: singleMode === "many" ? [created] : created, error: null };
    }

    if (mode === "update") {
      const patch = { ...(payload as Row) };
      const matched: Row[] = [];
      for (let i = 0; i < arr.length; i++) {
        if (matchRow(arr[i]!)) {
          arr[i] = { ...arr[i]!, ...patch };
          matched.push(arr[i]!);
        }
      }
      if (singleMode === "maybe") return { data: matched[0] ?? null, error: null };
      if (singleMode === "single") {
        return matched[0] ? { data: matched[0], error: null } : { data: null, error: { code: "PGRST116", message: "Not found" } };
      }
      return { data: matched, error: null };
    }

    if (mode === "delete") {
      const kept = arr.filter((r) => !matchRow(r));
      (fakeDb as unknown as Record<string, Row[]>)[table] = kept;
      return { data: [], error: null };
    }

    return { data: null, error: null };
  };

  const b: any = {
    select: (cols = "*", opts?: { count?: string; head?: boolean }) => {
      if (mode === "select") mode = "select";
      selectCols = cols;
      if (opts?.head) isHead = true;
      return b;
    },
    insert: (p: unknown) => {
      mode = "insert";
      payload = p;
      return b;
    },
    upsert: (p: unknown, opts?: { onConflict?: string }) => {
      mode = "upsert";
      payload = p;
      onConflictCol = opts?.onConflict ?? null;
      return b;
    },
    update: (p: unknown) => {
      mode = "update";
      payload = p;
      return b;
    },
    delete: () => {
      mode = "delete";
      return b;
    },
    eq: (c: string, v: unknown) => {
      eqs.push([c, v]);
      return b;
    },
    neq: (c: string, v: unknown) => {
      neqs.push([c, v]);
      return b;
    },
    ilike: (c: string, v: string) => {
      ilikes.push([c, v]);
      return b;
    },
    in: (c: string, v: unknown[]) => {
      ins.push([c, v]);
      return b;
    },
    gte: (c: string, v: number) => {
      gtes.push([c, v]);
      return b;
    },
    not: () => b,
    order: (c: string, opts?: { ascending?: boolean }) => {
      sortCol = c;
      sortAsc = opts?.ascending ?? true;
      return b;
    },
    limit: (n: number) => {
      rowLimit = n;
      return b;
    },
    maybeSingle: async () => {
      try {
        return execute("maybe");
      } catch (e: any) {
        return { data: null, error: e };
      }
    },
    single: async () => {
      try {
        return execute("single");
      } catch (e: any) {
        return { data: null, error: e };
      }
    },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
      try {
        return Promise.resolve(execute("many")).then(res, rej);
      } catch (e) {
        return Promise.resolve({ data: null, error: e }).then(res, rej);
      }
    },
  };
  return b;
}

const mockClient = {
  from: (table: string) => makeBuilder(table),
  rpc: async (fn: string, args: Record<string, unknown>) => {
    if (fn === "hit_rate_limit") return { data: true, error: null };
    if (fn === "effective_plan_id") {
      const sub = fakeDb.subscriptions.find((s) => s["owner_id"] === args["_uid"]);
      return { data: (sub?.["plan_id"] as string) ?? "free", error: null };
    }
    if (fn === "track_store_event") return { data: null, error: null };
    if (fn === "place_order") {
      // Simulate schema-cache miss so the server fallback runs and saves the real order
      return {
        data: null,
        error: {
          code: "PGRST202",
          message:
            "Could not find the function public.place_order(_checkout_key, _customer, _items, _notes, _payment_method, _slug) in the schema cache.",
        },
      };
    }
    if (fn === "redeem_subscription_coupon") {
      const code = String(args["_code"] ?? "").trim().toUpperCase();
      const ownerId = String(args["_owner_id"] ?? "");
      const c = fakeDb.subscription_coupons.find((r) => String(r["code"]).toUpperCase() === code);
      if (!c) return { data: null, error: { message: "COUPON_NOT_FOUND: This coupon code does not exist." } };
      if (!c["is_active"]) return { data: null, error: { message: "COUPON_INACTIVE: This coupon has been deactivated." } };
      if (c["expires_at"] && Date.parse(String(c["expires_at"])) <= Date.now()) {
        return { data: null, error: { message: "COUPON_EXPIRED: This coupon has expired." } };
      }
      if (Number(c["used_count"]) >= Number(c["max_uses"]) || (c["is_single_use"] && Number(c["used_count"]) >= 1)) {
        return { data: null, error: { message: "COUPON_USED: This coupon has reached its maximum redemption limit." } };
      }
      if (fakeDb.subscription_coupon_redemptions.some((r) => r["coupon_id"] === c["id"] && r["owner_id"] === ownerId)) {
        return { data: null, error: { message: "COUPON_ALREADY_REDEEMED: You have already redeemed this coupon on your store." } };
      }
      const targetPlan = String(c["plan_id"] ?? args["_plan_id"] ?? "growth");
      const targetInterval = String(c["billing_interval"] ?? args["_interval"] ?? "monthly");
      const plan = fakeDb.plans.find((p) => p["id"] === targetPlan)!;
      const orig = Number(targetInterval === "yearly" ? plan["price_yearly"] : plan["price_monthly"]);
      const disc = c["discount_type"] === "free_plan" ? orig : c["discount_type"] === "percent" ? Math.round((orig * Number(c["discount_value"])) / 100) : Math.min(orig, Number(c["discount_value"]) * 100);
      const finalPaise = Math.max(0, orig - disc);

      c["used_count"] = Number(c["used_count"]) + 1;
      if (c["is_single_use"] || Number(c["used_count"]) >= Number(c["max_uses"])) {
        c["is_active"] = false;
      }
      const redemptionId = crypto.randomUUID();
      fakeDb.subscription_coupon_redemptions.push({
        id: redemptionId,
        coupon_id: c["id"],
        owner_id: ownerId,
        plan_id: targetPlan,
        billing_interval: targetInterval,
        original_amount_paise: orig,
        discount_amount_paise: disc,
        final_amount_paise: finalPaise,
        redeemed_at: new Date().toISOString(),
      });
      const periodEnd = finalPaise === 0 ? new Date(Date.now() + Number(c["duration_days"] ?? 30) * 86400_000).toISOString() : null;
      if (finalPaise === 0) {
        const subIdx = fakeDb.subscriptions.findIndex((s) => s["owner_id"] === ownerId);
        const nextSub = {
          owner_id: ownerId,
          plan_id: targetPlan,
          billing_interval: targetInterval,
          status: "active",
          current_period_start: new Date().toISOString(),
          current_period_end: periodEnd,
        };
        if (subIdx >= 0) fakeDb.subscriptions[subIdx] = nextSub;
        else fakeDb.subscriptions.push(nextSub);
        fakeDb.invoices.push({
          id: crypto.randomUUID(),
          owner_id: ownerId,
          plan_id: targetPlan,
          amount: 0,
          currency: "INR",
          status: "paid",
          paid_at: new Date().toISOString(),
        });
      }
      return {
        data: {
          redemption_id: redemptionId,
          coupon_id: c["id"],
          code: String(c["code"]),
          plan_id: targetPlan,
          interval: targetInterval,
          duration_days: Number(c["duration_days"] ?? 30),
          original_amount_paise: orig,
          discount_amount_paise: disc,
          final_amount_paise: finalPaise,
          activated_immediately: finalPaise === 0,
          period_end: periodEnd,
        },
        error: null,
      };
    }
    return { data: null, error: null };
  },
};

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator: ((input: unknown) => unknown) | undefined;
    const api = {
      middleware: () => api,
      inputValidator: (fn: (input: unknown) => unknown) => {
        validator = fn;
        return api;
      },
      handler: (fn: (opts: { data: any; context: any }) => Promise<any>) => {
        return async (arg?: { data?: unknown }) => {
          const data = validator ? validator(arg?.data) : arg?.data;
          return fn({
            data,
            context: {
              userId: callerState.userId,
              claims: callerState.claims,
              supabase: mockClient,
            },
          });
        };
      },
    };
    return api;
  },
}));

vi.mock("@/integrations/supabase/verified-user-middleware", () => ({
  requireVerifiedUser: {},
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: mockClient,
}));

vi.mock("@/lib/notifications.server", () => ({
  notifyOwnerEvent: async () => undefined,
  processOutbox: async () => undefined,
  checkAndNotifyLowStock: async () => undefined,
}));

vi.mock("@/lib/order-alert.server", () => ({
  requestOrigin: async () => "https://storva.online",
}));

import {
  adminCreateCoupon,
  adminUpdateCoupon,
  getIsPlatformAdmin,
} from "@/lib/admin.functions";
import {
  redeemSubscriptionCoupon,
  validateSubscriptionCoupon,
} from "@/lib/billing.functions";
import { listOrders } from "@/lib/orders.functions";
import {
  getPaymentSettingsPageData,
  saveDirectUpiSettings,
} from "@/lib/payment-gateways.functions";
import { placeOrder } from "@/lib/store.functions";

describe("Stateful end-to-end backend handler verification", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-secret-for-tokens");
    vi.stubEnv("PAYMENT_CREDENTIALS_SECRET", "test-reauth-secret-key-0123456789");
    vi.stubEnv("ADMIN_EMAILS", "admin@storva.online");
    resetDb();
    callerState.userId = ADMIN_ID;
    callerState.claims = { email: "admin@storva.online", app_metadata: { role: "admin" } };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("1–5: enforces Admin access vs Store Owner isolation, creates/edits coupons, validates/redeems valid coupons, and rejects invalid/expired/used coupons", async () => {
    // 4. Admin panel access check
    const adminCheck = await getIsPlatformAdmin();
    expect(adminCheck.isAdmin).toBe(true);

    // 5. Store-owner isolation: merchant is NOT platform admin
    callerState.userId = MERCHANT_ID;
    callerState.claims = { email: "merchant@example.com", app_metadata: { role: "merchant" } };
    const merchantCheck = await getIsPlatformAdmin();
    expect(merchantCheck.isAdmin).toBe(false);

    // Switch back to Admin to create & edit coupons
    callerState.userId = ADMIN_ID;
    callerState.claims = { email: "admin@storva.online", app_metadata: { role: "admin" } };
    const { token: pinToken } = await issueAdminPinToken(ADMIN_ID);

    // 1. Admin creates a valid free Pro coupon
    const created = await adminCreateCoupon({
      data: {
        pinToken,
        code: "LAUNCHPRO",
        discountType: "free_plan",
        discountValue: 100,
        planId: "pro",
        billingInterval: "monthly",
        durationDays: 60,
        isSingleUse: true,
        maxUses: 1,
      },
    });
    expect(created.code).toBe("LAUNCHPRO");

    // Admin updates coupon cleanly
    const updated = await adminUpdateCoupon({
      data: {
        pinToken,
        couponId: created.id,
        code: "LAUNCHPRO",
        discountType: "free_plan",
        discountValue: 100,
        planId: "pro",
        billingInterval: "monthly",
        durationDays: 90,
        isSingleUse: true,
        maxUses: 1,
        isActive: true,
        expiresAt: null,
        note: "Updated VIP promo",
      },
    });
    expect(updated.ok).toBe(true);

    // Create an expired coupon for negative testing
    await adminCreateCoupon({
      data: {
        pinToken,
        code: "EXPIRED90",
        discountType: "free_plan",
        discountValue: 100,
        planId: "growth",
        durationDays: 30,
        isSingleUse: true,
        maxUses: 1,
        expiresAt: "2020-01-01T00:00:00.000Z",
      },
    });

    // Switch to Store Owner to redeem
    callerState.userId = MERCHANT_ID;
    callerState.claims = { email: "merchant@example.com" };

    // 2. Verify valid coupon benefits & redeem cleanly
    const verified = await validateSubscriptionCoupon({ data: { code: "launchpro" } });
    expect(verified.valid).toBe(true);
    expect(verified.planName).toBe("Premium");
    expect(verified.durationDays).toBe(90);
    expect(verified.finalAmountPaise).toBe(0);
    expect(verified.benefits.length).toBeGreaterThan(2);

    const redeemed = await redeemSubscriptionCoupon({ data: { code: "LAUNCHPRO" } });
    expect(redeemed.activated_immediately).toBe(true);
    expect(redeemed.plan_id).toBe("pro");
    expect(fakeDb.subscriptions[0]?.["plan_id"]).toBe("pro");
    expect(fakeDb.subscriptions[0]?.["status"]).toBe("active");
    expect(fakeDb.invoices.length).toBe(1);

    // 3. Invalid, expired, and already-used coupon errors
    await expect(validateSubscriptionCoupon({ data: { code: "NONEXISTENT" } })).rejects.toThrow(
      /Invalid coupon code/i,
    );
    await expect(validateSubscriptionCoupon({ data: { code: "EXPIRED90" } })).rejects.toThrow(
      /expired/i,
    );
    await expect(validateSubscriptionCoupon({ data: { code: "LAUNCHPRO" } })).rejects.toThrow(
      /already redeemed/i,
    );

    // Also verify another store owner gets accurate "already been redeemed" error on a used single-use coupon
    callerState.userId = ADMIN_ID;
    await expect(validateSubscriptionCoupon({ data: { code: "LAUNCHPRO" } })).rejects.toThrow(
      /already been redeemed/i,
    );
  });

  it("6, 7, 12: saves Direct UPI settings cleanly, persists across reloads with zero false warning banner, and builds Google Pay links", async () => {
    callerState.userId = MERCHANT_ID;
    callerState.claims = { email: "merchant@example.com" };

    const { token: reauthToken } = await createReauthToken(MERCHANT_ID);
    const saved = await saveDirectUpiSettings({
      data: {
        onlineUpiEnabled: true,
        merchantUpiId: "MalabarCafe@okaxis",
        merchantUpiName: "Malabar Roasters",
        merchantUpiNote: "Pay via Google Pay / UPI & enter UTR",
        reauthToken,
      },
    });
    expect(saved.ok).toBe(true);
    expect(saved.directUpi.upiId).toBe("malabarcafe@okaxis");

    // Simulate full page reload fetching payment settings from Postgres
    const reloaded = await getPaymentSettingsPageData();
    expect(reloaded.migrationMissing).toBe(false);
    expect(reloaded.optionsMigrationMissing).toBe(false);
    expect(reloaded.schemaErrorDetail).toBeNull();
    expect(reloaded.directUpi).toEqual({
      enabled: true,
      upiId: "malabarcafe@okaxis",
      payeeName: "Malabar Roasters",
      note: "Pay via Google Pay / UPI & enter UTR",
    });

    const deepLinks = buildUpiDeepLinks({
      upiId: reloaded.directUpi.upiId,
      payeeName: reloaded.directUpi.payeeName,
      amount: 838,
      note: reloaded.directUpi.note,
    });
    expect(deepLinks.upiUri).toContain("pa=malabarcafe%40okaxis");
    expect(deepLinks.googlePayUri).toContain("tez://upi/pay?");
    expect(deepLinks.googlePayUri).toContain("am=838.00");
  });

  it("8–11: places COD checkout order via PGRST202 fallback, saves customer/address/items, prevents double-click duplicates, and displays in store Orders dashboard", async () => {
    const orderResult = await placeOrder({
      data: {
        slug: "malabar-roasters",
        checkoutKey: CHECKOUT_KEY,
        customer: {
          name: "Asha Menon",
          phone: "9876543210",
          email: "asha@example.com",
          line1: "42 MG Road",
          line2: "Near Metro",
          city: "Kochi",
          state: "Kerala",
          pincode: "682016",
        },
        items: [{ productId: PRODUCT_ID, quantity: 2 }],
        notes: "Ring doorbell twice",
        paymentMethod: "cod",
        source: "storefront",
      },
    });

    expect(orderResult.paymentMethod).toBe("cod");
    expect(orderResult.orderNumber).toBe(1001);
    expect(orderResult.total).toBe(2 * 399 + 50 + 40); // goods 798 + shipping 50 + codFee 40
    expect(fakeDb.products[0]?.["stock"]).toBe(8);
    expect(fakeDb.customers.length).toBe(1);
    expect(fakeDb.orders.length).toBe(1);
    expect(fakeDb.order_items.length).toBe(1);

    // Repeated button tap with the same checkoutKey returns existing order without duplicating stock deduction
    const dupResult = await placeOrder({
      data: {
        slug: "malabar-roasters",
        checkoutKey: CHECKOUT_KEY,
        customer: {
          name: "Asha Menon",
          phone: "9876543210",
          email: "asha@example.com",
          line1: "42 MG Road",
          line2: "Near Metro",
          city: "Kochi",
          state: "Kerala",
          pincode: "682016",
        },
        items: [{ productId: PRODUCT_ID, quantity: 2 }],
        notes: "Ring doorbell twice",
        paymentMethod: "cod",
        source: "storefront",
      },
    });
    expect(dupResult.orderId).toBe(orderResult.orderId);
    expect(fakeDb.orders.length).toBe(1);
    expect(fakeDb.products[0]?.["stock"]).toBe(8);

    // Merchant Orders Dashboard fetches & displays the newly placed order
    callerState.userId = MERCHANT_ID;
    callerState.claims = { email: "merchant@example.com" };
    const ordersDashboard = (await listOrders()) as Array<{
      customer_name: string;
      notes: string | null;
      payment_method: string;
      order_items?: Array<{ title: string; quantity: number }>;
    }>;
    expect(ordersDashboard.length).toBe(1);
    expect(ordersDashboard[0]?.customer_name).toBe("Asha Menon");
    expect(ordersDashboard[0]?.notes).toBe("Ring doorbell twice");
    expect(ordersDashboard[0]?.payment_method).toBe("cod");
    expect(ordersDashboard[0]?.order_items?.[0]?.title).toBe("Arabica Roast 250g");
    expect(ordersDashboard[0]?.order_items?.[0]?.quantity).toBe(2);
  });

  it("12: Direct UPI checkout is disabled and rejected server-side", async () => {
    callerState.userId = MERCHANT_ID;
    callerState.claims = { email: "merchant@example.com" };
    const { token: reauthToken } = await createReauthToken(MERCHANT_ID);
    await saveDirectUpiSettings({
      data: {
        onlineUpiEnabled: true,
        merchantUpiId: "arxiko@okicici",
        merchantUpiName: "ARXIKO Business",
        merchantUpiNote: "Order at ARXIKO",
        reauthToken,
      },
    });

    const upiCustomer = {
      name: "Ravi Kumar",
      phone: "9876543211",
      email: "",
      line1: "12B",
      line2: "",
      city: "Kochi",
      state: "Kerala",
      pincode: "682016",
    };

    // Direct UPI (QR / Google Pay deep link + manual UTR) is disabled platform-wide.
    await expect(
      placeOrder({
        data: {
          slug: "malabar-roasters",
          checkoutKey: "44444444-4444-4444-8444-444444444444",
          customer: upiCustomer,
          items: [{ productId: PRODUCT_ID, quantity: 1 }],
          notes: "",
          paymentMethod: "upi",
          upiMode: "direct",
          upiReference: "412345678901",
          source: "storefront",
        },
      }),
    ).rejects.toThrow(/Direct UPI is no longer available/i);
  });
});
