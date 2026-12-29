import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { dbSetupHint, friendlyDbError } from "@/lib/order-rules";
import { getMerchantEntitlements, readAiCreditConfig, writeAiCreditConfig } from "@/lib/entitlements.server";
import { displayPlanName, isUpgrade, type BillingInterval, type PlanId } from "@/lib/plan-rules";
import {
  computeCouponDiscountPaise,
  evaluateCouponEligibility,
  formatCouponOffer,
  normalizeCouponCode,
  type CouponDiscountType,
} from "@/lib/coupon-rules";

const planInput = z.object({
  planId: z.enum(["starter", "growth", "pro", "enterprise"]),
  interval: z.enum(["monthly", "yearly"]),
});

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/** Ensures a Razorpay plan exists for (plan, interval) and returns its id. */
async function ensureRazorpayPlan(planId: string, interval: BillingInterval) {
  const { rz } = await import("@/lib/razorpay.server");
  const db = await admin();
  const { data: plan, error } = await db.from("plans").select("*").eq("id", planId).single();
  if (error || !plan) throw new Error("Unknown plan");
  const col = interval === "monthly" ? "razorpay_plan_monthly" : "razorpay_plan_yearly";
  if (plan[col]) return { plan, rzPlanId: plan[col] as string };
  const created = await rz<{ id: string }>("/plans", {
    method: "POST",
    body: {
      period: interval,
      interval: 1,
      item: { name: `${plan.name} (${interval})`, amount: interval === "monthly" ? plan.price_monthly : plan.price_yearly, currency: "INR" },
      notes: { app_plan: planId, interval },
    },
  });
  await db.from("plans").update(interval === "monthly" ? { razorpay_plan_monthly: created.id } : { razorpay_plan_yearly: created.id }).eq("id", planId);
  return { plan, rzPlanId: created.id };
}

export const getBillingOverview = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [
      { data: sub, error: subErr },
      { data: plans, error: plansErr },
      { data: usageRaw, error: usageErr },
      { data: invoices, error: invoicesErr },
      entitlements,
    ] = await Promise.all([
      supabase.from("subscriptions").select("*").eq("owner_id", userId).maybeSingle(),
      supabase.from("plans").select("id,name,price_monthly,price_yearly,product_limit,order_limit,storage_mb,ai_limit,trial_days,features,sort").order("sort"),
      supabase.rpc("my_usage"),
      supabase.from("invoices").select("*").eq("owner_id", userId).order("created_at", { ascending: false }).limit(50),
      getMerchantEntitlements(userId, (context.claims as Record<string, unknown>)["email"] as string | undefined),
    ]);

    if (plansErr) throw new Error(dbSetupHint(plansErr, "Could not load subscription plans."));
    if (subErr) throw new Error(dbSetupHint(subErr, "Could not load your subscription status."));
    if (invoicesErr) throw new Error(dbSetupHint(invoicesErr, "Could not load billing history."));

    const parsedUsage = (Array.isArray(usageRaw) ? usageRaw[0] : usageRaw) as {
      products?: number;
      orders_month?: number;
      storage_bytes?: number;
      ai_month?: number;
      plan_id?: string;
    } | null;

    let usage: { products: number; orders_month: number; storage_bytes: number; ai_month: number; plan_id: string };
    if (!usageErr && parsedUsage && typeof parsedUsage.plan_id === "string") {
      usage = {
        products: Number(parsedUsage.products ?? 0),
        orders_month: Number(parsedUsage.orders_month ?? 0),
        storage_bytes: Number(parsedUsage.storage_bytes ?? 0),
        ai_month: Number(parsedUsage.ai_month ?? 0),
        plan_id: parsedUsage.plan_id,
      };
    } else {
      // Defensive fallback from real merchant rows if my_usage RPC fails or returns empty.
      const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
      const [{ data: prodRows }, { count: ordCnt }, { count: aiCnt }] = await Promise.all([
        supabase.from("products").select("image_size").eq("owner_id", userId).limit(1000),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("owner_id", userId).gte("created_at", monthStart),
        supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("owner_id", userId).eq("status", "success").gte("created_at", monthStart),
      ]);
      const storageBytes = (prodRows ?? []).reduce((acc, r) => acc + (Number(r.image_size) || 0), 0);
      usage = {
        products: (prodRows ?? []).length,
        orders_month: ordCnt ?? 0,
        storage_bytes: storageBytes,
        ai_month: entitlements.aiCreditsUsed,
        plan_id: entitlements.planId,
      };
    }
    usage.plan_id = entitlements.planId;
    usage.ai_month = entitlements.aiCreditsUsed;

    if (sub) {
      const expiryIso = sub.current_period_end ?? sub.trial_ends_at ?? null;
      const expiryMs = expiryIso ? new Date(expiryIso).getTime() : null;
      const daysLeft = expiryMs ? Math.ceil((expiryMs - Date.now()) / (24 * 60 * 60 * 1000)) : null;
      const isPastDueOrExpired = sub.status === "past_due" || sub.status === "expired" || sub.status === "halted";
      const isExpiringSoon = (sub.status === "trialing" || sub.status === "active") && daysLeft !== null && daysLeft <= 5 && daysLeft >= 0;
      if (isPastDueOrExpired || isExpiringSoon) {
        const { notifyOwnerEvent } = await import("./notifications.server");
        const title = isPastDueOrExpired
          ? `Subscription payment ${sub.status.replace("_", " ")}`
          : `Plan renews/expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`;
        const body = isPastDueOrExpired
          ? `Your ${entitlements.planName} subscription requires attention (${sub.status}). Update billing to avoid losing plan benefits.`
          : `Your ${entitlements.planName} period ends on ${new Date(expiryIso!).toLocaleDateString("en-IN")}. Review your subscription in Billing.`;
        await notifyOwnerEvent({
          ownerId: userId,
          kind: "subscription_expiry",
          title,
          body,
          link: "/billing",
          sendEmail: true,
          dedupeKey: `sub_exp:${sub.status}:${new Date().toISOString().slice(0, 7)}`,
        });
      }
    }

    const normalizedPlans = (plans ?? []).map((p) => {
      const dbFeatures = Array.isArray(p.features)
        ? (p.features as unknown[]).filter((f): f is string => typeof f === "string")
        : [];
      if (p.id === "free") {
        return {
          ...p,
          name: p.name || "Free",
          price_monthly: p.price_monthly ?? 0,
          price_yearly: p.price_yearly ?? 0,
          ai_limit: p.ai_limit ?? 0,
          features: dbFeatures,
        };
      }
      if (p.id === "growth" || p.id === "starter") {
        return {
          ...p,
          name: displayPlanName(p.id, p.name),
          price_monthly: p.price_monthly && p.price_monthly !== 49900 ? p.price_monthly : 24900,
          price_yearly: p.price_yearly && p.price_yearly !== 499000 ? p.price_yearly : 249000,
          product_limit: p.product_limit ?? 100,
          order_limit: p.order_limit ?? 500,
          storage_mb: p.storage_mb ?? 1024,
          ai_limit: p.ai_limit > 0 ? p.ai_limit : entitlements.creditConfig.growthMonthlyCredits,
          features: dbFeatures.length > 0 ? dbFeatures : ["basic_ai", "image_ai", "marketing_ai"],
        };
      }
      if (p.id === "pro") {
        return {
          ...p,
          name: "Premium",
          price_monthly: p.price_monthly && p.price_monthly !== 149900 ? p.price_monthly : 89900,
          price_yearly: p.price_yearly && p.price_yearly !== 1499000 ? p.price_yearly : 899000,
          product_limit: p.product_limit ?? 1000,
          order_limit: p.order_limit ?? 5000,
          storage_mb: p.storage_mb ?? 10240,
          ai_limit: p.ai_limit === 0 ? -1 : p.ai_limit,
          features: dbFeatures.length > 0 ? dbFeatures : ["basic_ai", "image_ai", "marketing_ai", "recommendations"],
        };
      }
      return {
        ...p,
        name: displayPlanName(p.id, p.name),
        ai_limit: p.ai_limit ?? -1,
        features: dbFeatures.length > 0 ? dbFeatures : ["basic_ai", "image_ai", "marketing_ai", "recommendations"],
      };
    });

    const { razorpayKeys } = await import("@/lib/razorpay.server");
    const keys = razorpayKeys();
    const hasKeyId = Boolean(process.env["RAZORPAY_KEY_ID"]?.trim());
    const hasKeySecret = Boolean(process.env["RAZORPAY_KEY_SECRET"]?.trim());
    const hasWebhookSecret = Boolean(process.env["RAZORPAY_WEBHOOK_SECRET"]?.trim());

    return {
      subscription: sub,
      plans: normalizedPlans,
      usage,
      entitlements,
      invoices: invoices ?? [],
      paymentsConfigured: !!keys,
      keyId: keys?.keyId ?? null,
      razorpayStatus: {
        hasKeyId,
        hasKeySecret,
        hasWebhookSecret,
        checkoutConfigured: Boolean(keys),
        webhookConfigured: hasWebhookSecret,
        ready: Boolean(keys && hasWebhookSecret),
      },
    };
  });

export const startTrial = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((d: unknown) => z.object({ planId: z.enum(["starter", "growth", "pro", "enterprise"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ends, error } = await context.supabase.rpc("begin_plan_trial", { _plan: data.planId });
    if (error) throw new Error(error.message);
    return { trialEndsAt: ends };
  });

export const createCheckout = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((d: unknown) => planInput.parse(d))
  .handler(async ({ data, context }) => {
    const { rz, razorpayKeys } = await import("@/lib/razorpay.server");
    const keys = razorpayKeys();
    if (!keys) throw new Error("Payments are not set up yet. Add your Razorpay keys to enable checkout.");
    const db = await admin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("owner_id", context.userId).single();
    if (sub?.razorpay_subscription_id && ["active", "past_due"].includes(sub.status)) {
      throw new Error("You already have an active subscription. Use Change plan instead.");
    }
    const { rzPlanId } = await ensureRazorpayPlan(data.planId, data.interval);
    const trialEnd = sub?.status === "trialing" && sub.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : 0;
    const created = await rz<{ id: string; short_url: string }>("/subscriptions", {
      method: "POST",
      body: {
        plan_id: rzPlanId,
        total_count: data.interval === "monthly" ? 120 : 10,
        customer_notify: 1,
        ...(trialEnd > Date.now() + 60000 ? { start_at: Math.floor(trialEnd / 1000) } : {}),
        notes: { owner_id: context.userId, app_plan: data.planId, interval: data.interval },
      },
    });
    await db.from("subscriptions").update({
      razorpay_subscription_id: created.id,
      razorpay_short_url: created.short_url,
      pending_plan_id: data.planId,
      pending_interval: data.interval,
      updated_at: new Date().toISOString(),
    }).eq("owner_id", context.userId);
    return { subscriptionId: created.id, keyId: keys.keyId };
  });

export const verifyCheckout = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((d: unknown) =>
    z.object({ paymentId: z.string().min(1).max(100), subscriptionId: z.string().min(1).max(100), signature: z.string().min(1).max(200) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { rz, razorpayKeys, hmacSha256Hex, timingSafeEqualStr, unixToIso } = await import("@/lib/razorpay.server");
    const keys = razorpayKeys();
    if (!keys) throw new Error("Payments are not set up.");
    const expected = await hmacSha256Hex(keys.keySecret, `${data.paymentId}|${data.subscriptionId}`);
    if (!timingSafeEqualStr(expected, data.signature)) throw new Error("Payment verification failed.");
    const db = await admin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("owner_id", context.userId).single();
    if (!sub || sub.razorpay_subscription_id !== data.subscriptionId) throw new Error("Subscription mismatch.");
    const remote = await rz<any>(`/subscriptions/${data.subscriptionId}`);
    const planId = remote.notes?.app_plan ?? sub.pending_plan_id ?? sub.plan_id;
    const interval = (remote.notes?.interval ?? sub.pending_interval ?? sub.billing_interval ?? "monthly") as BillingInterval;
    const remoteCurrentEnd = unixToIso(remote.current_end);
    const futureTrialEnd =
      sub.status === "trialing" && sub.trial_ends_at && Date.parse(sub.trial_ends_at) > Date.now() + 60_000
        ? sub.trial_ends_at
        : null;
    const paidByCheckout = Boolean(data.paymentId) || Number(remote.paid_count ?? 0) > 0 || remote.status === "active";
    const inTrial = !paidByCheckout && !remoteCurrentEnd && remote.status !== "active" && Boolean(futureTrialEnd);
    const fallbackPeriodEnd = new Date(
      Date.now() + (interval === "yearly" ? 365 : 30) * 86400_000,
    ).toISOString();

    await db.from("subscriptions").update({
      plan_id: planId,
      billing_interval: interval,
      status: inTrial ? "trialing" : "active",
      current_period_start: unixToIso(remote.current_start) ?? new Date().toISOString(),
      current_period_end: remoteCurrentEnd ?? (inTrial ? futureTrialEnd : fallbackPeriodEnd),
      pending_plan_id: null,
      pending_interval: null,
      cancel_at_period_end: false,
      last_payment_error: null,
      updated_at: new Date().toISOString(),
    }).eq("owner_id", context.userId);
    return { ok: true };
  });

export const changePlan = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((d: unknown) => planInput.parse(d))
  .handler(async ({ data, context }) => {
    const { rz } = await import("@/lib/razorpay.server");
    const db = await admin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("owner_id", context.userId).single();
    if (!sub?.razorpay_subscription_id || !["active", "past_due"].includes(sub.status)) {
      throw new Error("No active paid subscription to change.");
    }
    const { data: plans } = await db.from("plans").select("*").in("id", [sub.plan_id, data.planId]);
    const from = plans?.find((p) => p.id === sub.plan_id);
    const to = plans?.find((p) => p.id === data.planId);
    if (!from || !to) throw new Error("Unknown plan");
    const upgrade = isUpgrade(from, sub.billing_interval as BillingInterval, to, data.interval);
    const { rzPlanId } = await ensureRazorpayPlan(data.planId, data.interval);
    await rz(`/subscriptions/${sub.razorpay_subscription_id}`, {
      method: "PATCH",
      body: { plan_id: rzPlanId, schedule_change_at: upgrade ? "now" : "cycle_end", customer_notify: 1 },
    });
    await db.from("subscriptions").update(
      upgrade
        ? { plan_id: data.planId, billing_interval: data.interval, pending_plan_id: null, pending_interval: null, updated_at: new Date().toISOString() }
        : { pending_plan_id: data.planId, pending_interval: data.interval, updated_at: new Date().toISOString() },
    ).eq("owner_id", context.userId);
    return { applied: upgrade ? "now" : "renewal" };
  });

export const cancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const db = await admin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("owner_id", context.userId).single();
    if (!sub) throw new Error("Subscription not found");
    if (sub.razorpay_subscription_id && ["active", "past_due", "trialing"].includes(sub.status)) {
      const { rz } = await import("@/lib/razorpay.server");
      await rz(`/subscriptions/${sub.razorpay_subscription_id}/cancel`, { method: "POST", body: { cancel_at_cycle_end: sub.status === "active" ? 1 : 0 } });
      await db.from("subscriptions").update({
        cancel_at_period_end: true,
        ...(sub.status === "active" ? {} : { status: "expired" }),
        updated_at: new Date().toISOString(),
      }).eq("owner_id", context.userId);
    } else if (sub.status === "trialing") {
      await db.from("subscriptions").update({ status: "expired", updated_at: new Date().toISOString() }).eq("owner_id", context.userId);
    } else {
      throw new Error("Nothing to cancel.");
    }
    return { ok: true };
  });

export const getAiCreditConfig = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async () => {
    return readAiCreditConfig();
  });

export const saveAiCreditConfig = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z.object({
      growthMonthlyCredits: z.number().int().min(10).max(100000),
      costs: z.record(z.string(), z.number().int().min(1).max(50)),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const email = (context.claims as Record<string, unknown>)["email"] as string | undefined;
    const { isAdminEmail } = await import("@/lib/entitlements.server");
    if (!isAdminEmail(email)) {
      throw new Error("Admin privileges are required to modify AI credit configuration.");
    }
    return writeAiCreditConfig(context.userId, data);
  });

const couponPreviewInput = z.object({
  code: z.string().trim().min(2, "Enter a coupon code.").max(40),
  planId: z.enum(["starter", "growth", "pro", "enterprise"]).optional(),
  interval: z.enum(["monthly", "yearly"]).optional(),
});

export const validateSubscriptionCoupon = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => couponPreviewInput.parse(input))
  .handler(async ({ data }) => {
    const code = normalizeCouponCode(data.code);
    if (!code) throw new Error("Enter a valid coupon code.");

    const db = await admin();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: coupon, error: couponErr } = await (db as any)
      .from("subscription_coupons")
      .select("id, code, discount_type, discount_value, plan_id, billing_interval, duration_days, is_single_use, max_uses, used_count, is_active, expires_at")
      .ilike("code", code)
      .maybeSingle();

    if (couponErr) {
      throw new Error("Coupon verification is unavailable until database migration 0022 is applied.");
    }
    if (!coupon) {
      throw new Error("Invalid coupon code. Check the spelling and try again.");
    }

    const targetPlanId = (coupon.plan_id as PlanId | null) ?? data.planId ?? "growth";
    const targetInterval = (coupon.billing_interval as BillingInterval | null) ?? data.interval ?? "monthly";

    const { data: plan, error: planErr } = await db
      .from("plans")
      .select("id, name, price_monthly, price_yearly")
      .eq("id", targetPlanId)
      .maybeSingle();

    if (planErr || !plan) {
      throw new Error("Selected plan could not be loaded.");
    }

    const eligibility = evaluateCouponEligibility(
      {
        isActive: Boolean(coupon.is_active),
        expiresAt: coupon.expires_at ?? null,
        usedCount: Number(coupon.used_count ?? 0),
        maxUses: Number(coupon.max_uses ?? 1),
        isSingleUse: Boolean(coupon.is_single_use),
        planId: coupon.plan_id ?? null,
        billingInterval: coupon.billing_interval ?? null,
      },
      targetPlanId,
      targetInterval,
    );

    if (!eligibility.ok) {
      throw new Error(eligibility.reason);
    }

    const originalAmountPaise = targetInterval === "yearly" ? plan.price_yearly : plan.price_monthly;
    const discountType = String(coupon.discount_type) as CouponDiscountType;
    const discountValue = Number(coupon.discount_value ?? 0);
    const durationDays = Number(coupon.duration_days ?? 30);

    const calc = computeCouponDiscountPaise({
      originalAmountPaise,
      discountType,
      discountValue,
    });

    return {
      valid: true as const,
      code: String(coupon.code),
      discountType,
      discountValue,
      durationDays,
      planId: (coupon.plan_id as string | null) ?? targetPlanId,
      billingInterval: (coupon.billing_interval as BillingInterval | null) ?? targetInterval,
      offerLabel: formatCouponOffer({ discountType, discountValue, durationDays }),
      ...calc,
    };
  });

export const redeemSubscriptionCoupon = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => couponPreviewInput.parse(input))
  .handler(async ({ context, data }) => {
    const code = normalizeCouponCode(data.code);
    if (!code) throw new Error("Enter a valid coupon code.");

    const db = await admin();
    let targetPlanId: PlanId | undefined = data.planId;
    let targetInterval = data.interval;
    if (!targetPlanId || !targetInterval) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: couponMeta } = await (db as any)
        .from("subscription_coupons")
        .select("plan_id, billing_interval")
        .ilike("code", code)
        .maybeSingle();
      if (!targetPlanId) targetPlanId = (couponMeta?.plan_id as PlanId | null) ?? "growth";
      if (!targetInterval) targetInterval = (couponMeta?.billing_interval as BillingInterval | null) ?? "monthly";
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: result, error } = await (db as any).rpc("redeem_subscription_coupon", {
      _code: code,
      _owner_id: context.userId,
      _plan_id: targetPlanId,
      _interval: targetInterval,
    });

    if (error) {
      throw new Error(friendlyDbError(error.message));
    }

    const payload = (result ?? {}) as {
      redemption_id: string;
      coupon_id: string;
      code: string;
      plan_id: string;
      interval: BillingInterval;
      original_amount_paise: number;
      discount_amount_paise: number;
      final_amount_paise: number;
      activated_immediately: boolean;
      period_end: string | null;
    };

    if (payload.activated_immediately) {
      const { notifyOwnerEvent } = await import("./notifications.server");
      await notifyOwnerEvent({
        ownerId: context.userId,
        kind: "payment_update",
        title: `Plan activated via coupon ${payload.code}`,
        body: `Your ${displayPlanName(payload.plan_id)} plan is now active until ${payload.period_end ? new Date(payload.period_end).toLocaleDateString("en-IN") : "your renewal date"}.`,
        link: "/billing",
        sendEmail: true,
        dedupeKey: `coupon:${payload.redemption_id}`,
      });
    }

    return payload;
  });
