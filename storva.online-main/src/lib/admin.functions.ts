import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import {
  assertPlatformAdmin,
  checkPlatformAdmin,
  isStoreSuspended,
  readAiCreditConfig,
  writeAiCreditConfig,
} from "./entitlements.server";
import {
  DEFAULT_AI_CREDIT_COSTS,
  getAiCreditCost,
  type AiCreditConfig,
  type AiCreditKind,
} from "./plan-rules";
import {
  generateCouponCode,
  normalizeCouponCode,
  type CouponDiscountType,
} from "./coupon-rules";

const pinTokenSchema = z.string().min(10).max(500);
const sixDigitPinSchema = z.string().trim().regex(/^\d{6}$/, "Enter a valid 6-digit PIN.");

async function assertAdminAndPin(
  userId: string,
  claims: Record<string, unknown> | undefined,
  pinToken: string | undefined,
) {
  await assertPlatformAdmin(userId, (claims ?? {}) as Record<string, unknown>);
  const { verifyAdminPinToken } = await import("./admin-pin.server");
  const ok = await verifyAdminPinToken(pinToken, userId);
  if (!ok) {
    throw new Error("PIN_REQUIRED: Enter your 6-digit Super Admin PIN to unlock this workspace.");
  }
}

export const getIsPlatformAdmin = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const claims = (context.claims ?? {}) as Record<string, unknown>;
    const [isAdmin, suspended] = await Promise.all([
      checkPlatformAdmin(context.userId, claims),
      isStoreSuspended(context.userId),
    ]);
    return { isAdmin, isSuspended: suspended.suspended };
  });

/** Logs unmatched 404 navigation paths server-side cleanly (no secrets or PII). */
export const reportNotFoundRoute = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        pathname: z.string().trim().max(300),
        host: z.string().trim().max(120).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const cleanPath = data.pathname.replace(/[\r\n\t]/g, "").slice(0, 200);
    const cleanHost = data.host.replace(/[\r\n\t]/g, "").slice(0, 120);
    console.warn("[404:client]", { host: cleanHost || "unknown", path: cleanPath });
    return { logged: true };
  });

export const getAdminPinStatus = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: z.string().optional(),
      })
      .optional()
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
    const { getAdminPinState } = await import("./admin-pin.server");
    return getAdminPinState(context.userId, data?.pinToken);
  });

export const setupAdminPin = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pin: sixDigitPinSchema,
        confirmPin: sixDigitPinSchema,
      })
      .refine((v) => v.pin === v.confirmPin, {
        message: "Both 6-digit PIN entries must match.",
        path: ["confirmPin"],
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
    const { setupInitialAdminPin } = await import("./admin-pin.server");
    return setupInitialAdminPin(context.userId, data.pin);
  });

export const verifyAdminPin = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pin: sixDigitPinSchema,
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
    const { verifyAndUnlockAdminPin } = await import("./admin-pin.server");
    return verifyAndUnlockAdminPin(context.userId, data.pin);
  });

export const changeAdminPin = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        currentPin: sixDigitPinSchema,
        newPin: sixDigitPinSchema,
        confirmNewPin: sixDigitPinSchema,
      })
      .refine((v) => v.newPin === v.confirmNewPin, {
        message: "New 6-digit PIN entries must match.",
        path: ["confirmNewPin"],
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { rotateAdminPin } = await import("./admin-pin.server");
    return rotateAdminPin(context.userId, data.currentPin, data.newPin);
  });

export type AdminCouponRow = {
  id: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  planId: string | null;
  billingInterval: "monthly" | "yearly" | null;
  durationDays: number;
  isSingleUse: boolean;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  expiresAt: string | null;
  note: string;
  createdAt: string;
  redemptions: {
    id: string;
    ownerId: string;
    storeName: string;
    ownerEmail: string;
    planId: string;
    billingInterval: string;
    finalAmountPaise: number;
    redeemedAt: string;
  }[];
};

export const getAdminDashboardOverview = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();

    const [
      { data: profiles, count: profilesCount },
      usersRes,
      { data: subs },
      { data: plans },
      { data: orders, count: ordersCount },
      { data: customers, count: customersCount },
      { data: products },
      { data: aiReqs },
      { data: suspensionLogs },
      creditConfig,
      couponsRes,
      redemptionsRes,
    ] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any)
        .from("profiles")
        .select("id, store_name, store_slug, category, phone, city, state, onboarding_completed, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .limit(300) as Promise<{
        count: number | null;
        data:
          | Array<{
              id: string;
              store_name: string | null;
              store_slug: string | null;
              category: string | null;
              phone: string | null;
              city: string | null;
              state: string | null;
              onboarding_completed: boolean | null;
              created_at: string;
            }>
          | null;
      }>,
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 300 }).catch(() => ({ data: { users: [] } })),
      supabaseAdmin
        .from("subscriptions")
        .select("owner_id, plan_id, status, current_period_end, trial_ends_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(300),
      supabaseAdmin
        .from("plans")
        .select("id, name, price_monthly, price_yearly, product_limit, order_limit, storage_mb, ai_limit, trial_days, features, sort")
        .order("sort"),
      supabaseAdmin
        .from("orders")
        .select("id, owner_id, order_number, customer_name, customer_email, total, status, payment_method, payment_status, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .limit(5000),
      supabaseAdmin
        .from("customers")
        .select("id, owner_id, name, email, phone, order_count, total_spent, last_order_at, created_at", { count: "exact" })
        .order("last_order_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("products").select("id, owner_id").limit(5000),
      supabaseAdmin
        .from("ai_requests")
        .select("owner_id, kind, output, status, created_at")
        .gte("created_at", monthStart)
        .limit(1000),
      supabaseAdmin
        .from("audit_log")
        .select("owner_id, action, details, created_at")
        .eq("entity", "platform_store")
        .in("action", ["store.suspended", "store.reactivated"])
        .order("created_at", { ascending: false })
        .limit(1000),
      readAiCreditConfig(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any)
        .from("subscription_coupons")
        .select("id, code, discount_type, discount_value, plan_id, billing_interval, duration_days, is_single_use, max_uses, used_count, is_active, expires_at, note, created_at")
        .order("created_at", { ascending: false })
        .limit(200)
        .then((r: { data: unknown[] | null; error: { message?: string; code?: string } | null }) => r)
        .catch(() => ({ data: null, error: { message: "Coupons table not migrated yet" } })),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any)
        .from("subscription_coupon_redemptions")
        .select("id, coupon_id, owner_id, plan_id, billing_interval, final_amount_paise, redeemed_at")
        .order("redeemed_at", { ascending: false })
        .limit(300)
        .then((r: { data: unknown[] | null; error: { message?: string; code?: string } | null }) => r)
        .catch(() => ({ data: null, error: null })),
    ]);

    const authUserMap = new Map<string, { email: string; phone: string; lastSignInAt: string | null }>();
    for (const u of usersRes?.data?.users ?? []) {
      authUserMap.set(u.id, {
        email: u.email ?? "",
        phone: u.phone ?? "",
        lastSignInAt: u.last_sign_in_at ?? null,
      });
    }

    const subMap = new Map<string, { planId: string; status: string; periodEnd: string | null; updatedAt: string | null }>();
    for (const s of subs ?? []) {
      subMap.set(s.owner_id, {
        planId: s.plan_id,
        status: s.status,
        periodEnd: s.current_period_end ?? s.trial_ends_at ?? null,
        updatedAt: s.updated_at ?? null,
      });
    }

    const suspensionMap = new Map<string, { suspended: boolean; reason: string; updatedAt: string }>();
    for (const row of suspensionLogs ?? []) {
      if (suspensionMap.has(row.owner_id)) continue;
      const details = (row.details ?? {}) as Record<string, unknown>;
      suspensionMap.set(row.owner_id, {
        suspended: row.action === "store.suspended",
        reason: typeof details["reason"] === "string" ? details["reason"] : "",
        updatedAt: row.created_at,
      });
    }

    const prodCountByOwner = new Map<string, number>();
    for (const p of products ?? []) {
      prodCountByOwner.set(p.owner_id, (prodCountByOwner.get(p.owner_id) ?? 0) + 1);
    }

    const orderStatsByOwner = new Map<string, { count: number; revenue: number }>();
    let platformRevenue = 0;
    for (const o of orders ?? []) {
      const prev = orderStatsByOwner.get(o.owner_id) ?? { count: 0, revenue: 0 };
      const amt = o.status !== "cancelled" && o.payment_status !== "failed" ? Number(o.total) : 0;
      prev.count += 1;
      prev.revenue += amt;
      orderStatsByOwner.set(o.owner_id, prev);
      platformRevenue += amt;
    }

    const aiByOwner = new Map<string, { requests: number; credits: number }>();
    const aiToolMap = new Map<string, { kind: string; requests: number; credits: number }>();
    let aiRequestsThisMonth = 0;
    let aiCreditsUsedThisMonth = 0;
    for (const r of aiReqs ?? []) {
      if (r.status !== "success") continue;
      const out = (r.output && typeof r.output === "object" ? r.output : null) as Record<string, unknown> | null;
      const cr =
        typeof out?.["credits_used"] === "number"
          ? out["credits_used"]
          : getAiCreditCost(r.kind, creditConfig);
      aiRequestsThisMonth += 1;
      aiCreditsUsedThisMonth += cr;
      const prevO = aiByOwner.get(r.owner_id) ?? { requests: 0, credits: 0 };
      prevO.requests += 1;
      prevO.credits += cr;
      aiByOwner.set(r.owner_id, prevO);

      const prevK = aiToolMap.get(r.kind) ?? { kind: r.kind, requests: 0, credits: 0 };
      prevK.requests += 1;
      prevK.credits += cr;
      aiToolMap.set(r.kind, prevK);
    }

    const redemptionsList = (redemptionsRes?.data ?? []) as Array<{
      id: string;
      coupon_id: string;
      owner_id: string;
      plan_id: string;
      billing_interval: string;
      final_amount_paise: number;
      redeemed_at: string;
    }>;
    const couponRedeemedOwners = new Set(redemptionsList.map((r) => r.owner_id));

    const storeRows = (profiles ?? []).map((p) => {
      const auth = authUserMap.get(p.id);
      const sub = subMap.get(p.id);
      const susp = suspensionMap.get(p.id);
      const ordStats = orderStatsByOwner.get(p.id) ?? { count: 0, revenue: 0 };
      const aiStats = aiByOwner.get(p.id) ?? { requests: 0, credits: 0 };
      return {
        ownerId: p.id,
        storeName: p.store_name || "Store pending setup",
        storeSlug: p.store_slug || "",
        category: p.category || "Uncategorized",
        ownerEmail: auth?.email || "",
        ownerPhone: auth?.phone || p.phone || "",
        city: [p.city, p.state].filter(Boolean).join(", "),
        onboardingCompleted: Boolean(p.onboarding_completed),
        planId: sub?.planId ?? "free",
        subscriptionStatus: sub?.status ?? "free",
        periodEnd: sub?.periodEnd ?? null,
        couponRedeemed: couponRedeemedOwners.has(p.id),
        productCount: prodCountByOwner.get(p.id) ?? 0,
        orderCount: ordStats.count,
        revenue: Math.round(ordStats.revenue),
        aiRequests: aiStats.requests,
        aiCredits: aiStats.credits,
        isSuspended: susp?.suspended ?? false,
        suspensionReason: susp?.reason ?? "",
        lastActiveAt: auth?.lastSignInAt ?? sub?.updatedAt ?? p.created_at,
        createdAt: p.created_at,
      };
    });

    const storeNameByOwner = new Map(storeRows.map((s) => [s.ownerId, s.storeName]));

    const redemptionsByCoupon = new Map<string, AdminCouponRow["redemptions"]>();
    for (const r of redemptionsList) {
      const arr = redemptionsByCoupon.get(r.coupon_id) ?? [];
      arr.push({
        id: r.id,
        ownerId: r.owner_id,
        storeName: storeNameByOwner.get(r.owner_id) ?? "Store",
        ownerEmail: authUserMap.get(r.owner_id)?.email ?? "",
        planId: r.plan_id,
        billingInterval: r.billing_interval,
        finalAmountPaise: Number(r.final_amount_paise) || 0,
        redeemedAt: r.redeemed_at,
      });
      redemptionsByCoupon.set(r.coupon_id, arr);
    }

    const coupons: AdminCouponRow[] = ((couponsRes?.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
      id: String(c["id"]),
      code: String(c["code"]),
      discountType: String(c["discount_type"]) as CouponDiscountType,
      discountValue: Number(c["discount_value"] ?? 0),
      planId: typeof c["plan_id"] === "string" ? c["plan_id"] : null,
      billingInterval:
        c["billing_interval"] === "monthly" || c["billing_interval"] === "yearly"
          ? c["billing_interval"]
          : null,
      durationDays: Number(c["duration_days"] ?? 30),
      isSingleUse: Boolean(c["is_single_use"]),
      maxUses: Number(c["max_uses"] ?? 1),
      usedCount: Number(c["used_count"] ?? 0),
      isActive: Boolean(c["is_active"]),
      expiresAt: typeof c["expires_at"] === "string" ? c["expires_at"] : null,
      note: typeof c["note"] === "string" ? c["note"] : "",
      createdAt: String(c["created_at"] ?? ""),
      redemptions: redemptionsByCoupon.get(String(c["id"])) ?? [],
    }));

    const planPriceById = new Map<string, number>();
    for (const p of plans ?? []) {
      planPriceById.set(p.id, Math.round((p.price_monthly ?? 0) / 100));
    }
    const subscriptionRevenue = storeRows
      .filter((s) => s.planId !== "free" && s.subscriptionStatus === "active" && !couponRedeemedOwners.has(s.ownerId))
      .reduce((sum, s) => sum + (planPriceById.get(s.planId) ?? 0), 0);

    return {
      metrics: {
        totalUsers: Math.max((usersRes?.data?.users ?? []).length, profilesCount ?? storeRows.length),
        totalStores: profilesCount ?? storeRows.length,
        onboardedStores: storeRows.filter((s) => s.onboardingCompleted).length,
        suspendedStores: storeRows.filter((s) => s.isSuspended).length,
        activePaidSubscriptions: storeRows.filter(
          (s) => s.planId !== "free" && (s.subscriptionStatus === "active" || s.subscriptionStatus === "trialing"),
        ).length,
        subscriptionRevenue,
        totalCustomers: customersCount ?? (customers ?? []).length,
        totalOrders: ordersCount ?? (orders ?? []).length,
        platformRevenue: Math.round(platformRevenue),
        aiRequestsThisMonth,
        aiCreditsUsedThisMonth,
        activeCoupons: coupons.filter((c) => c.isActive && c.usedCount < c.maxUses).length,
      },
      stores: storeRows,
      plans: (plans ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        priceMonthlyInr: Math.round((p.price_monthly ?? 0) / 100),
        priceYearlyInr: Math.round((p.price_yearly ?? 0) / 100),
        productLimit: p.product_limit,
        orderLimit: p.order_limit,
        storageMb: p.storage_mb ?? 100,
        aiLimit: p.ai_limit ?? 0,
        features: Array.isArray(p.features)
          ? (p.features as unknown[]).filter((f): f is string => typeof f === "string")
          : [],
      })),
      customers: (customers ?? []).map((c) => ({
        id: c.id,
        storeName: storeNameByOwner.get(c.owner_id) ?? "Store",
        name: c.name,
        email: c.email ?? "",
        phone: c.phone ?? "",
        ordersCount: c.order_count,
        totalSpent: Number(c.total_spent ?? 0),
        lastOrderAt: c.last_order_at,
      })),
      recentOrders: (orders ?? []).slice(0, 60).map((o) => ({
        id: o.id,
        storeName: storeNameByOwner.get(o.owner_id) ?? "Store",
        orderNumber: o.order_number,
        customerName: o.customer_name,
        customerEmail: o.customer_email ?? "",
        total: Number(o.total),
        status: o.status,
        paymentMethod: o.payment_method,
        paymentStatus: o.payment_status,
        createdAt: o.created_at,
      })),
      aiBreakdown: Array.from(aiToolMap.values()).sort((a, b) => b.credits - a.credits),
      aiCreditConfig: creditConfig,
      coupons,
      couponsSchemaReady: !couponsRes?.error,
      couponsSchemaError: couponsRes?.error?.message ?? null,
    };
  });

export const adminToggleStoreStatus = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        ownerId: z.string().uuid(),
        suspend: z.boolean(),
        reason: z.string().trim().max(300).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reason =
      data.reason.trim() ||
      (data.suspend ? "Suspended by platform administrator." : "Reactivated by platform administrator.");

    const { error } = await supabaseAdmin.from("audit_log").insert({
      owner_id: data.ownerId,
      entity: "platform_store",
      entity_id: data.ownerId,
      action: data.suspend ? "store.suspended" : "store.reactivated",
      actor: context.userId,
      details: { reason },
    });
    if (error) throw new Error("Could not update store status.");

    const { notifyOwnerEvent } = await import("./notifications.server");
    await notifyOwnerEvent({
      ownerId: data.ownerId,
      kind: "store_activity",
      title: data.suspend ? "Store temporarily suspended" : "Store reactivated",
      body: data.suspend
        ? `Your store has been paused by STORVA administration. Reason: ${reason}`
        : `Your store has been reactivated by STORVA administration and is now accepting shoppers again.`,
      link: "/settings",
      sendEmail: true,
    });
    return { ok: true, isSuspended: data.suspend };
  });

export const adminSetMerchantPlan = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        ownerId: z.string().uuid(),
        planId: z.enum(["free", "starter", "growth", "pro", "enterprise"]),
        durationDays: z.number().int().min(1).max(3650).default(30),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    const periodEnd = new Date(now.getTime() + data.durationDays * 86_400_000).toISOString();
    const isFree = data.planId === "free";

    const { error } = await supabaseAdmin
      .from("subscriptions")
      .upsert(
        {
          owner_id: data.ownerId,
          plan_id: data.planId,
          status: isFree ? "free" : "active",
          current_period_start: now.toISOString(),
          current_period_end: isFree ? null : periodEnd,
          trial_ends_at: null,
          cancel_at_period_end: false,
          updated_at: now.toISOString(),
        },
        { onConflict: "owner_id" },
      );
    if (error) throw new Error(error.message || "Could not update merchant subscription.");

    const { notifyOwnerEvent } = await import("./notifications.server");
    await notifyOwnerEvent({
      ownerId: data.ownerId,
      kind: "payment_update",
      title: isFree
        ? "Store plan switched to Free"
        : `Plan activated (${data.planId.toUpperCase()})`,
      body: isFree
        ? "Your subscription tier has been updated to Free by STORVA support."
        : `STORVA support activated the ${data.planId.toUpperCase()} plan for ${data.durationDays >= 3650 ? "unlimited duration" : `${data.durationDays} days`}. Paid templates and AI tools are unlocked.`,
      link: "/billing",
      sendEmail: true,
    });
    return { ok: true, planId: data.planId, periodEnd: isFree ? null : periodEnd };
  });

export const adminUpdatePlan = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        id: z.enum(["free", "starter", "growth", "pro", "enterprise"]),
        name: z.string().trim().min(1).max(60),
        priceMonthlyInr: z.number().min(0).max(500000),
        priceYearlyInr: z.number().min(0).max(5000000),
        productLimit: z.number().int().min(1).max(1000000).nullable(),
        orderLimit: z.number().int().min(1).max(10000000).nullable(),
        storageMb: z.number().int().min(10).max(1000000),
        aiLimit: z.number().int().min(-1).max(100000),
        features: z.array(z.string().trim().min(1).max(40)).max(20),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("plans")
      .update({
        name: data.name,
        price_monthly: Math.round(data.priceMonthlyInr * 100),
        price_yearly: Math.round(data.priceYearlyInr * 100),
        product_limit: data.productLimit,
        order_limit: data.orderLimit,
        storage_mb: data.storageMb,
        ai_limit: data.aiLimit,
        features: data.features as unknown as import("@/integrations/supabase/types").Json,
      })
      .eq("id", data.id);
    if (error) throw new Error(`Could not save plan settings: ${error.message}`);

    if (data.id === "growth" && data.aiLimit > 0) {
      const current = await readAiCreditConfig();
      await writeAiCreditConfig(context.userId, {
        ...current,
        growthMonthlyCredits: Math.max(10, data.aiLimit),
      });
    }
    return { ok: true };
  });

export const adminUpdateAiCreditConfig = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => {
    const costField = z.number().int().min(1).max(50);
    return z
      .object({
        pinToken: pinTokenSchema,
        growthMonthlyCredits: z.number().int().min(10).max(100000),
        costs: z.object(
          Object.fromEntries(
            (Object.keys(DEFAULT_AI_CREDIT_COSTS) as AiCreditKind[]).map((k) => [k, costField]),
          ) as Record<AiCreditKind, typeof costField>,
        ),
      })
      .parse(input);
  })
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { pinToken: _omit, ...config } = data;
    const updated = await writeAiCreditConfig(context.userId, config as AiCreditConfig);
    return { ok: true, config: updated };
  });

export const adminCreateCoupon = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        code: z.string().trim().max(40).optional().default(""),
        discountType: z.enum(["free_plan", "percent", "fixed"]),
        discountValue: z.number().min(0).max(500000).default(100),
        planId: z.enum(["starter", "growth", "pro", "enterprise"]).nullable().default(null),
        billingInterval: z.enum(["monthly", "yearly"]).nullable().default(null),
        durationDays: z.number().int().min(1).max(3650).default(30),
        isSingleUse: z.boolean().default(true),
        maxUses: z.number().int().min(1).max(1000).default(1),
        expiresAt: z.string().nullable().default(null),
        note: z.string().trim().max(200).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = normalizeCouponCode(data.code) || generateCouponCode("STORVA");
    if (code.length < 4) {
      throw new Error("Coupon code must be at least 4 alphanumeric characters.");
    }
    if (data.discountType === "percent" && (data.discountValue <= 0 || data.discountValue > 100)) {
      throw new Error("Percentage discount must be between 1 and 100.");
    }
    if (data.discountType === "fixed" && data.discountValue <= 0) {
      throw new Error("Fixed discount amount must be greater than ₹0.");
    }

    const maxUses = data.isSingleUse ? 1 : Math.max(1, data.maxUses);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: inserted, error } = await (supabaseAdmin as any)
      .from("subscription_coupons")
      .insert({
        code,
        discount_type: data.discountType,
        discount_value: data.discountType === "free_plan" ? 100 : data.discountValue,
        plan_id: data.planId,
        billing_interval: data.billingInterval,
        duration_days: data.durationDays,
        is_single_use: data.isSingleUse,
        max_uses: maxUses,
        expires_at: data.expiresAt || null,
        note: data.note,
        created_by: context.userId,
      })
      .select("id, code")
      .single();

    if (error) {
      if (String(error.message).includes("duplicate") || String(error.code) === "23505") {
        throw new Error(`Coupon code "${code}" already exists. Choose a different code.`);
      }
      throw new Error(
        `Could not create coupon: ${error.message}. Ensure migration 0022_analytics_admin_pin_coupons.sql is applied.`,
      );
    }

    return { ok: true, id: inserted.id, code: inserted.code };
  });

export const adminUpdateCoupon = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        couponId: z.string().uuid(),
        code: z.string().trim().min(4).max(40),
        discountType: z.enum(["free_plan", "percent", "fixed"]),
        discountValue: z.number().min(0).max(500000).default(100),
        planId: z.enum(["starter", "growth", "pro", "enterprise"]).nullable().default(null),
        billingInterval: z.enum(["monthly", "yearly"]).nullable().default(null),
        durationDays: z.number().int().min(1).max(3650).default(30),
        isSingleUse: z.boolean().default(true),
        maxUses: z.number().int().min(1).max(1000).default(1),
        isActive: z.boolean().default(true),
        expiresAt: z.string().nullable().default(null),
        note: z.string().trim().max(200).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = normalizeCouponCode(data.code);
    if (code.length < 4) {
      throw new Error("Coupon code must be at least 4 alphanumeric characters.");
    }
    if (data.discountType === "percent" && (data.discountValue <= 0 || data.discountValue > 100)) {
      throw new Error("Percentage discount must be between 1 and 100.");
    }
    if (data.discountType === "fixed" && data.discountValue <= 0) {
      throw new Error("Fixed discount amount must be greater than ₹0.");
    }

    const maxUses = data.isSingleUse ? 1 : Math.max(1, data.maxUses);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any)
      .from("subscription_coupons")
      .update({
        code,
        discount_type: data.discountType,
        discount_value: data.discountType === "free_plan" ? 100 : data.discountValue,
        plan_id: data.planId,
        billing_interval: data.billingInterval,
        duration_days: data.durationDays,
        is_single_use: data.isSingleUse,
        max_uses: maxUses,
        is_active: data.isActive,
        expires_at: data.expiresAt || null,
        note: data.note,
      })
      .eq("id", data.couponId);

    if (error) {
      if (String(error.message).includes("duplicate") || String(error.code) === "23505") {
        throw new Error(`Coupon code "${code}" already exists. Choose a different code.`);
      }
      throw new Error(`Could not update coupon: ${error.message}`);
    }

    return { ok: true, id: data.couponId, code };
  });

export const adminToggleCoupon = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        couponId: z.string().uuid(),
        isActive: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any)
      .from("subscription_coupons")
      .update({ is_active: data.isActive })
      .eq("id", data.couponId);
    if (error) throw new Error(`Could not update coupon: ${error.message}`);
    return { ok: true };
  });

export const adminDeleteCoupon = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        pinToken: pinTokenSchema,
        couponId: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdminAndPin(
      context.userId,
      (context.claims ?? {}) as Record<string, unknown>,
      data.pinToken,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any)
      .from("subscription_coupons")
      .delete()
      .eq("id", data.couponId);
    if (error) throw new Error(`Could not delete coupon: ${error.message}`);
    return { ok: true };
  });
