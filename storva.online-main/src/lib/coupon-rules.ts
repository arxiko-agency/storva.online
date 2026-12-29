import type { BillingInterval } from "./plan-rules";

export type CouponDiscountType = "free_plan" | "percent" | "fixed";

export type CouponShape = {
  id: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  planId: string | null;
  billingInterval: BillingInterval | null;
  durationDays: number;
  isSingleUse: boolean;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  expiresAt: string | null;
  note: string;
  createdAt: string;
};

export function normalizeCouponCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}

export function generateCouponCode(prefix = "STORVA"): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = (len: number) =>
    Array.from({ length: len }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  const cleanPrefix = normalizeCouponCode(prefix).slice(0, 8) || "STORVA";
  return `${cleanPrefix}-${part(4)}-${part(4)}`;
}

export function computeCouponDiscountPaise(params: {
  originalAmountPaise: number;
  discountType: CouponDiscountType;
  discountValue: number;
}): {
  originalAmountPaise: number;
  discountAmountPaise: number;
  finalAmountPaise: number;
  isFreeActivation: boolean;
} {
  const original = Math.max(0, Math.round(params.originalAmountPaise));
  let discount = 0;

  if (params.discountType === "free_plan") {
    discount = original;
  } else if (params.discountType === "percent") {
    const pct = Math.max(0, Math.min(100, Number(params.discountValue) || 0));
    discount = Math.min(original, Math.round((original * pct) / 100));
  } else {
    const inr = Math.max(0, Number(params.discountValue) || 0);
    discount = Math.min(original, Math.round(inr * 100));
  }

  const finalAmount = Math.max(0, original - discount);
  return {
    originalAmountPaise: original,
    discountAmountPaise: discount,
    finalAmountPaise: finalAmount,
    isFreeActivation: finalAmount === 0,
  };
}

export function evaluateCouponEligibility(
  coupon: Pick<
    CouponShape,
    "isActive" | "expiresAt" | "usedCount" | "maxUses" | "isSingleUse" | "planId" | "billingInterval"
  >,
  targetPlanId: string,
  targetInterval: BillingInterval,
  nowMs = Date.now(),
): { ok: true } | { ok: false; reason: string } {
  if (!coupon.isActive) {
    return { ok: false, reason: "This coupon code has been deactivated." };
  }
  if (coupon.expiresAt) {
    const exp = Date.parse(coupon.expiresAt);
    if (Number.isFinite(exp) && exp <= nowMs) {
      return { ok: false, reason: "This coupon code has expired." };
    }
  }
  if (coupon.usedCount >= coupon.maxUses || (coupon.isSingleUse && coupon.usedCount >= 1)) {
    return { ok: false, reason: "This single-use coupon has already been redeemed." };
  }
  if (targetPlanId === "free") {
    return { ok: false, reason: "Coupons apply to paid plans (Growth, Premium, or Enterprise)." };
  }
  if (coupon.planId && coupon.planId !== targetPlanId) {
    return { ok: false, reason: `Valid only for the ${coupon.planId.toUpperCase()} plan.` };
  }
  if (coupon.billingInterval && coupon.billingInterval !== targetInterval) {
    return { ok: false, reason: `Valid only for ${coupon.billingInterval} billing.` };
  }
  return { ok: true };
}

export function formatCouponOffer(coupon: Pick<CouponShape, "discountType" | "discountValue" | "durationDays">): string {
  if (coupon.discountType === "free_plan") {
    return `100% Free (${coupon.durationDays}d access)`;
  }
  if (coupon.discountType === "percent") {
    const pct = Math.min(100, Math.max(0, coupon.discountValue));
    return pct === 100 ? `100% OFF (${coupon.durationDays}d)` : `${pct}% OFF`;
  }
  return `₹${Math.max(0, coupon.discountValue).toLocaleString("en-IN")} OFF`;
}

export function couponStatusLabel(coupon: Pick<CouponShape, "isActive" | "expiresAt" | "usedCount" | "maxUses" | "isSingleUse">, nowMs = Date.now()): "redeemed" | "expired" | "disabled" | "available" {
  if (coupon.usedCount >= coupon.maxUses || (coupon.isSingleUse && coupon.usedCount >= 1)) {
    return "redeemed";
  }
  if (coupon.expiresAt) {
    const exp = Date.parse(coupon.expiresAt);
    if (Number.isFinite(exp) && exp <= nowMs) return "expired";
  }
  if (!coupon.isActive) return "disabled";
  return "available";
}
