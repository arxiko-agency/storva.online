import {
  DEFAULT_AI_CREDIT_CONFIG,
  canUseAiForPlan,
  displayPlanName,
  effectivePlanFromSubscription,
  getAiCreditCost,
  hasAdvancedAnalyticsAccess,
  hasAiStudioAccess,
  hasPremiumCustomizationAccess,
  hasUnlimitedAiAccess,
  nextMonthlyResetIso,
  type AiCreditConfig,
  type AiCreditKind,
} from "./plan-rules";

export type MerchantEntitlementsSnapshot = {
  planId: string;
  planName: string;
  subscriptionStatus: string;
  isPaid: boolean;
  isTrialing: boolean;
  isPremiumTier: boolean;
  aiStudioAllowed: boolean;
  isUnlimitedAi: boolean;
  advancedAnalyticsAllowed: boolean;
  premiumCustomizationAllowed: boolean;
  aiCreditsMonthly: number | null;
  aiCreditsUsed: number;
  aiCreditsRemaining: number | null;
  aiResetAt: string;
  creditConfig: AiCreditConfig;
  canManageAiConfig: boolean;
};

function sanitizeCreditConfig(raw: unknown): AiCreditConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_AI_CREDIT_CONFIG;
  const obj = raw as Record<string, unknown>;
  const growthCredits =
    typeof obj["growthMonthlyCredits"] === "number" &&
    Number.isFinite(obj["growthMonthlyCredits"]) &&
    obj["growthMonthlyCredits"] >= 10 &&
    obj["growthMonthlyCredits"] <= 100000
      ? Math.round(obj["growthMonthlyCredits"])
      : DEFAULT_AI_CREDIT_CONFIG.growthMonthlyCredits;

  const rawCosts = (obj["costs"] && typeof obj["costs"] === "object" ? obj["costs"] : {}) as Record<string, unknown>;
  const costs = { ...DEFAULT_AI_CREDIT_CONFIG.costs };
  for (const key of Object.keys(costs) as AiCreditKind[]) {
    const val = rawCosts[key];
    if (typeof val === "number" && Number.isFinite(val) && val >= 1 && val <= 50) {
      costs[key] = Math.round(val);
    }
  }
  return { growthMonthlyCredits: growthCredits, costs };
}

export function isAdminEmail(email: string | null | undefined): boolean {
  const configured = process.env["ADMIN_EMAILS"]
    ?.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!configured || configured.length === 0) {
    // SECURITY: fail closed. Admin rights require an explicit ADMIN_EMAILS allowlist.
    return false;
  }
  return Boolean(email && configured.includes(email.trim().toLowerCase()));
}

/** Strict platform administrator verification: checks JWT role, DB profiles.role === 'admin', ADMIN_EMAILS allowlist, or earliest bootstrap owner when unconfigured. */
export async function checkPlatformAdmin(userId: string, claims?: Record<string, unknown> | null): Promise<boolean> {
  const appMeta = (claims?.["app_metadata"] && typeof claims["app_metadata"] === "object"
    ? claims["app_metadata"]
    : {}) as Record<string, unknown>;
  if (appMeta["role"] === "admin" || appMeta["is_admin"] === true) return true;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = supabaseAdmin as any;
    const { data: callerProfile } = (await adminDb
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle()) as { data: { role?: string | null } | null };
    if (callerProfile?.role === "admin") return true;

    let email = typeof claims?.["email"] === "string" ? claims["email"].trim().toLowerCase() : "";
    const configured = process.env["ADMIN_EMAILS"]
      ?.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (configured && configured.length > 0) {
      if (!email && supabaseAdmin.auth?.admin?.getUserById) {
        const userLookup = await supabaseAdmin.auth.admin.getUserById(userId).catch(() => null);
        const fetchedEmail = userLookup?.data?.user?.email;
        if (typeof fetchedEmail === "string") email = fetchedEmail.trim().toLowerCase();
      }
      if (email && configured.includes(email)) return true;
    }

    // If any explicit admin role already exists in profiles, fail closed for all others.
    const { data: explicitAdmins } = (await adminDb
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .limit(1)) as { data: Array<{ id: string }> | null };
    if (Array.isArray(explicitAdmins) && explicitAdmins.length > 0) {
      return false;
    }

    // Self-hosted single-tenant bootstrap: earliest registered profile acts as fallback admin until an explicit admin is configured.
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    return Boolean(data?.id && data.id === userId);
  } catch {
    return false;
  }
}

export async function assertPlatformAdmin(userId: string, claims?: Record<string, unknown> | null): Promise<void> {
  const ok = await checkPlatformAdmin(userId, claims);
  if (!ok) {
    throw new Error("FORBIDDEN: Authorized administrators only.");
  }
}

export async function isStoreSuspended(ownerId: string): Promise<{ suspended: boolean; reason: string }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("audit_log")
      .select("action, details")
      .eq("entity", "platform_store")
      .eq("entity_id", ownerId)
      .in("action", ["store.suspended", "store.reactivated"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.action === "store.suspended") {
      const details = (data.details ?? {}) as Record<string, unknown>;
      return {
        suspended: true,
        reason: typeof details["reason"] === "string" && details["reason"].trim()
          ? details["reason"].trim()
          : "Suspended by platform administrator.",
      };
    }
  } catch {
    /* ignore */
  }
  return { suspended: false, reason: "" };
}

export async function readAiCreditConfig(): Promise<AiCreditConfig> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("audit_log")
      .select("details")
      .eq("entity", "platform_config")
      .eq("action", "ai_credits.config")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return sanitizeCreditConfig(data?.details);
  } catch {
    return DEFAULT_AI_CREDIT_CONFIG;
  }
}

export async function writeAiCreditConfig(userId: string, config: unknown): Promise<AiCreditConfig> {
  const clean = sanitizeCreditConfig(config);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("audit_log").insert({
    owner_id: userId,
    action: "ai_credits.config",
    entity: "platform_config",
    entity_id: userId,
    actor: userId,
    details: clean as unknown as import("@/integrations/supabase/types").Json,
  });
  return clean;
}

export async function getMerchantEntitlements(
  userId: string,
  userEmail?: string | null,
): Promise<MerchantEntitlementsSnapshot> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();

  const [{ data: sub }, { data: planRows }, { data: aiRows }, creditConfig] = await Promise.all([
    supabaseAdmin.from("subscriptions").select("*").eq("owner_id", userId).maybeSingle(),
    supabaseAdmin.from("plans").select("id, name, ai_limit, features").order("sort"),
    supabaseAdmin
      .from("ai_requests")
      .select("kind, output, status")
      .eq("owner_id", userId)
      .eq("status", "success")
      .gte("created_at", monthStart)
      .limit(2000),
    readAiCreditConfig(),
  ]);

  const rawStatus = (sub?.status ?? "free").toLowerCase();
  const isTrialing = rawStatus === "trialing";
  const planId = effectivePlanFromSubscription(sub);
  // CRITICAL: Free trials must NEVER unlock Premium AI features, AI Website Designer, or Advanced Analytics.
  const activePaidPlanId = isTrialing ? "free" : planId;
  const matchedPlan = (planRows ?? []).find((p) => p.id === activePaidPlanId);
  const planName = displayPlanName(planId, (planRows ?? []).find((p) => p.id === planId)?.name);
  const rawFeatures = Array.isArray(matchedPlan?.features) ? (matchedPlan.features as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const hasExplicitUnlimitedFlag = rawFeatures.includes("unlimited_ai");
  const hasExplicitAnalyticsFlag = rawFeatures.includes("advanced_analytics");
  const hasExplicitCustomFlag = rawFeatures.includes("premium_customization");

  const isUnlimitedAi = hasUnlimitedAiAccess(activePaidPlanId) || (activePaidPlanId !== "free" && hasExplicitUnlimitedFlag);
  const aiStudioAllowed = hasAiStudioAccess(activePaidPlanId) || rawFeatures.includes("basic_ai");
  const isPremiumTier = hasUnlimitedAiAccess(activePaidPlanId);

  let aiCreditsUsed = 0;
  for (const row of aiRows ?? []) {
    const out = (row.output && typeof row.output === "object" ? row.output : null) as Record<string, unknown> | null;
    const recorded = typeof out?.["credits_used"] === "number" ? out["credits_used"] : null;
    aiCreditsUsed += recorded !== null ? recorded : getAiCreditCost(row.kind, creditConfig);
  }

  const dbAiLimit = typeof matchedPlan?.ai_limit === "number" ? matchedPlan.ai_limit : null;
  const aiCreditsMonthly = isUnlimitedAi
    ? null
    : aiStudioAllowed
      ? (dbAiLimit && dbAiLimit > 0 && activePaidPlanId === "growth" && dbAiLimit !== 200 ? dbAiLimit : creditConfig.growthMonthlyCredits)
      : 0;

  const aiCreditsRemaining = aiCreditsMonthly === null
    ? null
    : Math.max(0, aiCreditsMonthly - aiCreditsUsed);

  return {
    planId: activePaidPlanId,
    planName,
    subscriptionStatus: sub?.status ?? "free",
    isPaid: activePaidPlanId !== "free",
    isTrialing,
    isPremiumTier,
    aiStudioAllowed,
    isUnlimitedAi,
    advancedAnalyticsAllowed: hasAdvancedAnalyticsAccess(activePaidPlanId) || (activePaidPlanId !== "free" && hasExplicitAnalyticsFlag),
    premiumCustomizationAllowed: hasPremiumCustomizationAccess(activePaidPlanId) || (activePaidPlanId !== "free" && hasExplicitCustomFlag),
    aiCreditsMonthly,
    aiCreditsUsed,
    aiCreditsRemaining,
    aiResetAt: nextMonthlyResetIso(),
    creditConfig,
    canManageAiConfig: isAdminEmail(userEmail),
  };
}

export async function assertAndReserveAiOperation(input: {
  userId: string;
  kind: string;
  payloadSummary: Record<string, unknown>;
}): Promise<{
  requestId: string;
  creditCost: number;
  entitlements: MerchantEntitlementsSnapshot;
}> {
  const ent = await getMerchantEntitlements(input.userId);
  if (!ent.aiStudioAllowed) {
    throw new Error("AI Studio is locked on the Free plan. Upgrade to Growth (₹249/mo) for 500 monthly AI credits or Premium (₹899/mo) for Unlimited AI.");
  }
  if (!canUseAiForPlan(ent.planId, input.kind)) {
    throw new Error("This advanced AI tool requires the Premium plan (₹899/mo). Upgrade in Billing to unlock it.");
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: stateRow } = await supabaseAdmin.from("ai_service_state").select("blocked, reason").eq("id", "gateway").maybeSingle();
  if (stateRow?.blocked) {
    throw new Error(stateRow.reason || "AI service is temporarily paused. Please try again later.");
  }

  const creditCost = ent.isUnlimitedAi ? 0 : getAiCreditCost(input.kind, ent.creditConfig);
  if (!ent.isUnlimitedAi && ent.aiCreditsRemaining !== null && ent.aiCreditsRemaining < creditCost) {
    const resetLabel = new Date(ent.aiResetAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    throw new Error(
      `Your ${ent.aiCreditsMonthly} monthly AI credits are exhausted (resets ${resetLabel}). Upgrade to Premium (₹899/mo) for Unlimited AI.`,
    );
  }

  // Fair-use abuse protection & cost control (server-enforced on every AI request)
  const { withinRateLimit } = await import("./request.server");
  const bucket = ent.isUnlimitedAi ? "ai_unlimited_burst" : "ai_growth_burst";
  if (!(await withinRateLimit("ai", `${bucket}:${input.userId}`))) {
    throw new Error("Too many AI requests in a short burst (fair-use protection). Wait a few seconds and try again.");
  }

  if (ent.isUnlimitedAi) {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const { count: dayCalls } = await supabaseAdmin
      .from("ai_requests")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", input.userId)
      .gte("created_at", dayAgo);
    if ((dayCalls ?? 0) >= 500) {
      throw new Error("Daily AI fair-use threshold (500 requests / 24h) reached to protect your workspace. Try again tomorrow.");
    }
  }

  const { data: inserted, error } = await supabaseAdmin
    .from("ai_requests")
    .insert({
      owner_id: input.userId,
      kind: input.kind,
      input: input.payloadSummary as import("@/integrations/supabase/types").Json,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !inserted) {
    throw new Error("Could not initialize AI request.");
  }

  return {
    requestId: inserted.id,
    creditCost,
    entitlements: ent,
  };
}
