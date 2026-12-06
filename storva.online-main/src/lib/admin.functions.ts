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

export const getAdminDashboardOverview = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();

    const [
      { data: profiles },
      usersRes,
      { data: subs },
      { data: plans },
      { data: orders },
      { data: customers },
      { data: products },
      { data: aiReqs },
      { data: suspensionLogs },
      creditConfig,
    ] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any)
        .from("profiles")
        .select("id, store_name, store_slug, category, phone, city, state, onboarding_completed, created_at")
        .order("created_at", { ascending: false })
        .limit(300) as Promise<{ data: Array<{ id: string; store_name: string | null; store_slug: string | null; category: string | null; phone: string | null; city: string | null; state: string | null; onboarding_completed: boolean | null; created_at: string }> | null }>,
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
        .select("id, owner_id, order_number, customer_name, customer_email, total, status, payment_method, payment_status, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("customers")
        .select("id, owner_id, name, email, phone, order_count, total_spent, last_order_at, created_at")
        .order("last_order_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("products")
        .select("id, owner_id")
        .limit(5000),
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
    ]);

    const authUserMap = new Map<string, { email: string; phone: string; lastSignInAt: string | null }>();
    for (const u of usersRes?.data?.users ?? []) {
      authUserMap.set(u.id, {
        email: u.email ?? "",
        phone: u.phone ?? "",
        lastSignInAt: u.last_sign_in_at ?? null,
      });
    }

    const subMap = new Map<string, { planId: string; status: string; periodEnd: string | null }>();
    for (const s of subs ?? []) {
      subMap.set(s.owner_id, {
        planId: s.plan_id,
        status: s.status,
        periodEnd: s.current_period_end ?? s.trial_ends_at ?? null,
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
      const amt = o.status !== "cancelled" ? Number(o.total) : 0;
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
      const cr = typeof out?.["credits_used"] === "number" ? out["credits_used"] : getAiCreditCost(r.kind, creditConfig);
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

    const storeRows = (profiles ?? []).map((p) => {
      const auth = authUserMap.get(p.id);
      const sub = subMap.get(p.id);
      const susp = suspensionMap.get(p.id);
      const ordStats = orderStatsByOwner.get(p.id) ?? { count: 0, revenue: 0 };
      const aiStats = aiByOwner.get(p.id) ?? { requests: 0, credits: 0 };
      return {
        ownerId: p.id,
        storeName: p.store_name || "Untitled Store",
        storeSlug: p.store_slug || "",
        category: p.category || "Uncategorized",
        ownerEmail: auth?.email || "",
        ownerPhone: auth?.phone || p.phone || "",
        city: [p.city, p.state].filter(Boolean).join(", "),
        onboardingCompleted: Boolean(p.onboarding_completed),
        planId: sub?.planId ?? "free",
        subscriptionStatus: sub?.status ?? "free",
        periodEnd: sub?.periodEnd ?? null,
        productCount: prodCountByOwner.get(p.id) ?? 0,
        orderCount: ordStats.count,
        revenue: Math.round(ordStats.revenue),
        aiRequests: aiStats.requests,
        aiCredits: aiStats.credits,
        isSuspended: susp?.suspended ?? false,
        suspensionReason: susp?.reason ?? "",
        createdAt: p.created_at,
      };
    });

    const storeNameByOwner = new Map(storeRows.map((s) => [s.ownerId, s.storeName]));

    return {
      metrics: {
        totalStores: storeRows.length,
        onboardedStores: storeRows.filter((s) => s.onboardingCompleted).length,
        suspendedStores: storeRows.filter((s) => s.isSuspended).length,
        activePaidSubscriptions: storeRows.filter((s) => s.planId !== "free" && (s.subscriptionStatus === "active" || s.subscriptionStatus === "trialing")).length,
        totalCustomers: (customers ?? []).length,
        totalOrders: (orders ?? []).length,
        platformRevenue: Math.round(platformRevenue),
        aiRequestsThisMonth,
        aiCreditsUsedThisMonth,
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
    };
  });

export const adminToggleStoreStatus = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    ownerId: z.string().uuid(),
    suspend: z.boolean(),
    reason: z.string().trim().max(300).optional().default(""),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reason = data.reason.trim() || (data.suspend ? "Suspended by platform administrator." : "Reactivated by platform administrator.");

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

export const adminUpdatePlan = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.enum(["free", "starter", "growth", "pro", "enterprise"]),
    name: z.string().trim().min(1).max(60),
    priceMonthlyInr: z.number().min(0).max(500000),
    priceYearlyInr: z.number().min(0).max(5000000),
    productLimit: z.number().int().min(1).max(1000000).nullable(),
    orderLimit: z.number().int().min(1).max(10000000).nullable(),
    storageMb: z.number().int().min(10).max(1000000),
    aiLimit: z.number().int().min(-1).max(100000),
    features: z.array(z.string().trim().min(1).max(40)).max(20),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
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
    return z.object({
      growthMonthlyCredits: z.number().int().min(10).max(100000),
      costs: z.object(
        Object.fromEntries(
          (Object.keys(DEFAULT_AI_CREDIT_COSTS) as AiCreditKind[]).map((k) => [k, costField]),
        ) as Record<AiCreditKind, typeof costField>,
      ),
    }).parse(input);
  })
  .handler(async ({ context, data }) => {
    await assertPlatformAdmin(context.userId, (context.claims ?? {}) as Record<string, unknown>);
    const updated = await writeAiCreditConfig(context.userId, data as AiCreditConfig);
    return { ok: true, config: updated };
  });
