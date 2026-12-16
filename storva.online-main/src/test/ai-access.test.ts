import { describe, expect, it } from "vitest";
import { effectivePlanFromSubscription, hasAiStudioAccess } from "@/lib/plan-rules";

const future = new Date(Date.now() + 86400_000).toISOString();
const past = new Date(Date.now() - 86400_000).toISOString();
const access = (sub: Parameters<typeof effectivePlanFromSubscription>[0]) =>
  hasAiStudioAccess(effectivePlanFromSubscription(sub));

describe("AI access follows the subscription row", () => {
  it("unlocks for active ₹249 Growth", () => expect(access({ plan_id: "growth", status: "active", current_period_end: future })).toBe(true));
  it("unlocks for active ₹899 Pro", () => expect(access({ plan_id: "pro", status: "active", current_period_end: future })).toBe(true));
  it("stays locked on Free", () => expect(access({ plan_id: "free", status: "active" })).toBe(false));
  it("locks when the paid period has ended", () => expect(access({ plan_id: "pro", status: "active", current_period_end: past })).toBe(false));
  it("stays locked when payment never completed", () => expect(access({ plan_id: "growth", status: "created" })).toBe(false));
});
