import { describe, expect, it } from "vitest";
import { buildOverviewSeries } from "@/lib/overview";

describe("Phase 2 overview real-order series builder", () => {
  const now = new Date("2026-12-15T10:00:00Z"); // 15 Dec 2026 in IST

  it("builds 7 daily buckets for 7d period using real non-cancelled order totals and unique visitors", () => {
    const orders = [
      {
        id: "o1",
        status: "delivered",
        payment_method: "upi",
        payment_status: "paid",
        total: 1200,
        refunded_amount: 0,
        created_at: "2026-12-15T06:00:00Z",
      },
      {
        id: "o2",
        status: "pending",
        payment_method: "cod",
        payment_status: "pending",
        total: 800,
        refunded_amount: 0,
        created_at: "2026-12-15T07:00:00Z",
      },
      {
        id: "o3",
        status: "cancelled",
        payment_method: "upi",
        payment_status: "paid",
        total: 500,
        refunded_amount: 500,
        created_at: "2026-12-15T08:00:00Z",
      },
    ];
    const events = [
      { day: "2026-12-15", visitor: "v1" },
      { day: "2026-12-15", visitor: "v1" },
      { day: "2026-12-15", visitor: "v2" },
    ];

    const series = buildOverviewSeries("7d", orders, events, now);
    expect(series).toHaveLength(7);
    const today = series[6]!;
    expect(today.key).toBe("2026-12-15");
    expect(today.orders).toBe(2);
    expect(today.revenue).toBe(2000);
    expect(today.visitors).toBe(2);
    expect(series[0]?.revenue).toBe(0);
  });

  it("builds 30 buckets for 30d period and 12 monthly buckets for 12m period", () => {
    const series30 = buildOverviewSeries("30d", [], [], now);
    expect(series30).toHaveLength(30);

    const orders12m = [
      {
        id: "m1",
        status: "delivered",
        payment_method: "upi",
        payment_status: "paid",
        total: 3500,
        refunded_amount: 500,
        created_at: "2026-12-02T10:00:00Z",
      },
    ];
    const series12m = buildOverviewSeries("12m", orders12m, [], now);
    expect(series12m).toHaveLength(12);
    expect(series12m[11]?.key).toBe("2026-12");
    expect(series12m[11]?.revenue).toBe(3000);
    expect(series12m[11]?.orders).toBe(1);
  });
});
