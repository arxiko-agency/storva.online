import { createServerFn } from "@tanstack/react-start";
import { plans as staticPlans, type Plan } from "./plans";
import { readAiCreditConfig } from "./entitlements.server";
import { formatINR, formatLimit, formatStorage } from "./plan-rules";

export const getPublicPlans = createServerFn({ method: "GET" }).handler(async (): Promise<Plan[]> => {
  try {
    const [{ supabaseAdmin }, creditConfig] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      readAiCreditConfig(),
    ]);
    const { data: rows } = await supabaseAdmin
      .from("plans")
      .select("id,name,price_monthly,price_yearly,product_limit,order_limit,storage_mb,ai_limit,trial_days,features,sort")
      .order("sort");

    if (!rows || rows.length === 0) return staticPlans;

    const byId = new Map(rows.map((r) => [r.id, r]));
    return staticPlans.map((base) => {
      const dbRow = byId.get(base.id);
      if (!dbRow) return base;

      const monthlyPaise = typeof dbRow.price_monthly === "number" ? dbRow.price_monthly : base.priceNumber * 100;
      const yearlyPaise = typeof dbRow.price_yearly === "number" ? dbRow.price_yearly : monthlyPaise * 10;
      const prodLimit = dbRow.product_limit === null ? 10000 : Number(dbRow.product_limit ?? base.productLimit);
      const ordLimit = dbRow.order_limit === null ? null : Number(dbRow.order_limit ?? 0);
      const storageMb = Number(dbRow.storage_mb ?? 100);
      const aiCreditsText =
        base.id === "free"
          ? "AI Studio locked"
          : base.id === "growth"
            ? `${(dbRow.ai_limit > 0 ? dbRow.ai_limit : creditConfig.growthMonthlyCredits).toLocaleString("en-IN")} AI credits / month`
            : "Unlimited AI Studio";

      return {
        ...base,
        price: formatINR(monthlyPaise),
        yearlyPrice: formatINR(yearlyPaise),
        priceNumber: Math.round(monthlyPaise / 100),
        productLimit: prodLimit,
        orderLimitText: ordLimit === null ? "Unlimited orders" : `${formatLimit(ordLimit)} orders / month`,
        storageText: `${formatStorage(storageMb)} media storage`,
        aiCreditsText,
        ...(typeof dbRow.trial_days === "number" && dbRow.trial_days > 0 ? { trialDays: dbRow.trial_days } : {}),
      };
    });
  } catch {
    return staticPlans;
  }
});
