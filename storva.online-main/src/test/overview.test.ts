import { describe, expect, it } from "vitest";
import { aggregateSales, dateRangeError } from "@/lib/overview";
describe("Overview date controls", () => {
  it("requires both custom dates", () =>
    expect(dateRangeError("2026-12-01", "")).toBe("Choose both a start date and an end date."));
  it("rejects an end before its start", () =>
    expect(dateRangeError("2026-12-11", "2026-12-01")).toBe(
      "End date must be on or after start date.",
    ));
  it("allows inclusive same-day ranges", () =>
    expect(dateRangeError("2026-12-11", "2026-12-11")).toBe(""));
});
describe("Sales granularity", () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    day: String(i + 1),
    date: `2026-12-0${i + 1}`,
    revenue: 100,
    orders: 2,
    visitors: 50,
    previous: 80,
  }));
  it("sums weekly buckets instead of discarding days", () => {
    const result = aggregateSales(rows, "Weekly");
    expect(result.map((r) => r.revenue)).toEqual([700, 100]);
    expect(result.map((r) => r.orders)).toEqual([14, 2]);
  });
  it("preserves daily values", () => expect(aggregateSales(rows, "Daily")).toEqual(rows));
  it("sums monthly visitors and comparison revenue", () => {
    expect(aggregateSales(rows, "Monthly")[0]?.visitors).toBe(400);
    expect(aggregateSales(rows, "Monthly")[0]?.previous).toBe(640);
  });
});
