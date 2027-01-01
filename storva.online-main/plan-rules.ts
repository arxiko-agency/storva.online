export type PlanId = "free" | "starter" | "growth" | "pro" | "enterprise";
export type BillingInterval = "monthly" | "yearly";
export type Feature = "basic_ai" | "image_ai" | "marketing_ai" | "recommendations";

export interface PlanRow {
  id: string;
  name: string;
  price_monthly: number;
  price_yearly: number;
  product_limit: number | null;
  order_limit: number | null;
  storage_mb: number;
  ai_limit: number;
  trial_days: number;
  features: unknown;
  sort: number;
}

export const FEATURE_LABELS: Record<Feature, string> = {
  basic_ai: "AI Studio: titles, descriptions, SEO, categories & pricing",
  image_ai: "AI photo-to-listing detail extraction",
  marketing_ai: "AI marketing copy & social media captions",
  recommendations: "AI product recommendations & premium business tools",
};

export const AI_KIND_FEATURE: Record<string, Feature> = {
  title: "basic_ai",
  description: "basic_ai",
  seo: "basic_ai",
  category: "basic_ai",
  pricing: "basic_ai",
  image_extract: "image_ai",
  marketing: "marketing_ai",
  social: "marketing_ai",
  recommendations: "recommendations",
};

export const DEFAULT_GROWTH_AI_CREDITS = 500;

export const DEFAULT_AI_CREDIT_COSTS = {
  title: 1,
  description: 2,
  seo: 2,
  category: 1,
  pricing: 1,
  marketing: 1,
  social: 1,
  image_extract: 3,
  recommendations: 2,
  website_design: 3,
} as const;

export type AiCreditKind = keyof typeof DEFAULT_AI_CREDIT_COSTS;

export type AiCreditConfig = {
  growthMonthlyCredits: number;
  costs: Record<AiCreditKind, number>;
};

export const DEFAULT_AI_CREDIT_CONFIG: AiCreditConfig = {
  growthMonthlyCredits: DEFAULT_GROWTH_AI_CREDITS,
  costs: { ...DEFAULT_AI_CREDIT_COSTS },
};

export function getAiCreditCost(kind: string, config?: Partial<AiCreditConfig>): number {
  const custom = config?.costs?.[kind as AiCreditKind];
  if (typeof custom === "number" && Number.isFinite(custom) && custom >= 1) {
    return Math.round(custom);
  }
  return DEFAULT_AI_CREDIT_COSTS[kind as AiCreditKind] ?? 1;
}

export function planFeatures(plan: Pick<PlanRow, "features">): Feature[] {
  return Array.isArray(plan.features) ? (plan.features as Feature[]) : [];
}

export function hasFeature(plan: Pick<PlanRow, "features">, feature: Feature) {
  return planFeatures(plan).includes(feature);
}

/** True when the effective plan (after trial/expiry checks) is a paid tier. */
export function isPremiumPlan(planId: string | null | undefined): boolean {
  return !!planId && planId !== "free";
}

/** True for the ₹899 Premium ("pro") and Enterprise tiers. */
export function isTopTierPlan(planId: string | null | undefined): boolean {
  return planId === "pro" || planId === "enterprise";
}

/** AI Studio access starts on the ₹249/month Growth plan (and above); strictly locked on Free. */
export function hasAiStudioAccess(planId: string | null | undefined): boolean {
  return isPremiumPlan(planId);
}

/** Storefront Template Gallery (₹249 Growth tier templates) unlocks on Growth (₹249/mo) and above. */
export function hasGrowthTemplateAccess(planId: string | null | undefined): boolean {
  return isPremiumPlan(planId);
}

/** Unlimited AI Studio (fair-use rate protected, no monthly credit cap) is exclusive to ₹899 Premium+. */
export function hasUnlimitedAiAccess(planId: string | null | undefined): boolean {
  return isTopTierPlan(planId);
}

/** Advanced Analytics, funnels, traffic sources & full GST/CSV business exports start on the ₹249 Growth plan. */
export function hasAdvancedAnalyticsAccess(planId: string | null | undefined): boolean {
  return isPremiumPlan(planId);
}

/** Premium theme presets, custom animations & full AI redesign controls require ₹899 Premium+. */
export function hasPremiumCustomizationAccess(planId: string | null | undefined): boolean {
  return isTopTierPlan(planId);
}

export function canUseAiForPlan(planId: string | null | undefined, kind: string): boolean {
  if (!hasAiStudioAccess(planId)) return false;
  if (kind === "recommendations") return isTopTierPlan(planId);
  return true;
}

export function displayPlanName(planId: string | null | undefined, rawName?: string | null): string {
  if (planId === "pro") return "Premium";
  if (planId === "growth") return "Growth";
  if (planId === "free") return "Free";
  if (planId === "enterprise") return "Enterprise";
  return rawName || "Free";
}

export function effectivePlanFromSubscription(
  sub: {
    plan_id?: string | null;
    status?: string | null;
    trial_ends_at?: string | null;
    current_period_end?: string | null;
  } | null | undefined,
  nowMs = Date.now(),
): string {
  if (!sub || !sub.plan_id || sub.plan_id === "free") return "free";
  const status = (sub.status ?? "").toLowerCase();
  if (status === "trialing") {
    const end = sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : 0;
    return end > nowMs ? sub.plan_id : "free";
  }
  if (status === "active") {
    if (!sub.current_period_end) return sub.plan_id;
    return Date.parse(sub.current_period_end) > nowMs ? sub.plan_id : "free";
  }
  if (status === "cancelled") {
    const end = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
    return end > nowMs ? sub.plan_id : "free";
  }
  if (status === "past_due") {
    const end = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
    return end + PAST_DUE_GRACE_DAYS * 86400_000 > nowMs ? sub.plan_id : "free";
  }
  return "free";
}

export function nextMonthlyResetIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
}

export const BASIC_THEME_PRESETS = ["classic", "minimal_premium", "general_retail"] as const;

export function isBasicPreset(preset: string): boolean {
  return (BASIC_THEME_PRESETS as readonly string[]).includes(preset) || preset === "custom";
}

/** null limit = unlimited */
export function withinLimit(limit: number | null, used: number) {
  return limit === null || used < limit;
}

/** Monthly-equivalent price in paise, used to decide upgrade vs downgrade. */
export function monthlyEquivalent(plan: Pick<PlanRow, "price_monthly" | "price_yearly">, interval: BillingInterval) {
  return interval === "yearly" ? plan.price_yearly / 12 : plan.price_monthly;
}

/** Upgrades apply immediately; downgrades wait for the next renewal. */
export function isUpgrade(
  from: Pick<PlanRow, "price_monthly" | "price_yearly">,
  fromInterval: BillingInterval,
  to: Pick<PlanRow, "price_monthly" | "price_yearly">,
  toInterval: BillingInterval,
) {
  return monthlyEquivalent(to, toInterval) > monthlyEquivalent(from, fromInterval);
}

export function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
}

export function formatLimit(n: number | null, unit = "") {
  return n === null ? "Unlimited" : `${n.toLocaleString("en-IN")}${unit}`;
}

export function formatStorage(mb: number) {
  return mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${mb} MB`;
}

/** Days of grace after a failed renewal before falling back to Free. */
export const PAST_DUE_GRACE_DAYS = 7;
