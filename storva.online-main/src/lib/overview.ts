import { summarizeOrdersRevenue, type RevenueOrderRow } from "./report-rules";

/** Pure overview helpers: date validation, legacy bucket totals, and real period series builders. */
export function dateRangeError(start: string, end: string) {
  if (!start || !end) return "Choose both a start date and an end date.";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
    Number.isNaN(Date.parse(start)) ||
    Number.isNaN(Date.parse(end))
  )
    return "Choose valid dates.";
  if (start > end) return "End date must be on or after start date.";
  return "";
}

export type SalesPoint = {
  day: string;
  date: string;
  revenue: number;
  orders: number;
  visitors: number;
  previous: number;
};

export function aggregateSales(rows: SalesPoint[], grain: string): SalesPoint[] {
  const size = grain === "Weekly" ? 7 : grain === "Monthly" ? 30 : 1;
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => {
    const slice = rows.slice(i * size, (i + 1) * size);
    const first = slice[0];
    return {
      day: first?.day ?? "",
      date: first?.date ?? "",
      revenue: slice.reduce((s, r) => s + r.revenue, 0),
      orders: slice.reduce((s, r) => s + r.orders, 0),
      visitors: slice.reduce((s, r) => s + r.visitors, 0),
      previous: slice.reduce((s, r) => s + r.previous, 0),
    };
  });
}

export type OverviewPeriod = "7d" | "30d" | "12m";

export type OverviewSeriesPoint = {
  key: string;
  label: string;
  revenue: number;
  orderValue: number;
  orders: number;
  visitors: number;
};

export type OverviewOrderInput = RevenueOrderRow & {
  created_at: string;
};

export type OverviewEventInput = {
  day?: string | null;
  created_at?: string | null;
  visitor?: string | null;
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstDateKey(input: string | Date): string {
  const ms = typeof input === "string" ? Date.parse(input) : input.getTime();
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function buildOverviewSeries(
  period: OverviewPeriod,
  orders: OverviewOrderInput[],
  events: OverviewEventInput[],
  now = new Date(),
): OverviewSeriesPoint[] {
  const todayIst = toIstDateKey(now);
  const [yStr, mStr, dStr] = todayIst.split("-");
  const baseDate = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));

  const bucketKeys: { key: string; label: string }[] = [];
  if (period === "12m") {
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() - i, 1));
      const key = dt.toISOString().slice(0, 7);
      const label = dt.toLocaleDateString("en-IN", {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      });
      bucketKeys.push({ key, label });
    }
  } else {
    const days = period === "7d" ? 7 : 30;
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(baseDate);
      dt.setUTCDate(dt.getUTCDate() - i);
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
      bucketKeys.push({ key, label });
    }
  }

  const ordersByBucket = new Map<string, OverviewOrderInput[]>();
  const visitorsByBucket = new Map<string, Set<string>>();

  for (const o of orders) {
    const dayKey = toIstDateKey(o.created_at);
    if (!dayKey) continue;
    const key = period === "12m" ? dayKey.slice(0, 7) : dayKey;
    const list = ordersByBucket.get(key) ?? [];
    list.push(o);
    ordersByBucket.set(key, list);
  }

  for (const ev of events) {
    const rawDay = ev.day ? ev.day.slice(0, 10) : ev.created_at ? toIstDateKey(ev.created_at) : "";
    if (!rawDay || !ev.visitor) continue;
    const key = period === "12m" ? rawDay.slice(0, 7) : rawDay;
    const set = visitorsByBucket.get(key) ?? new Set<string>();
    set.add(ev.visitor);
    visitorsByBucket.set(key, set);
  }

  return bucketKeys.map(({ key, label }) => {
    const bucketOrders = ordersByBucket.get(key) ?? [];
    const activeOrders = bucketOrders.filter(
      (o) => o.status !== "cancelled" && o.payment_status !== "failed",
    );
    const rev = summarizeOrdersRevenue(activeOrders);
    return {
      key,
      label,
      revenue: Math.max(0, rev.totalOrderValue - rev.refundedAmount),
      orderValue: rev.totalOrderValue,
      orders: activeOrders.length,
      visitors: visitorsByBucket.get(key)?.size ?? 0,
    };
  });
}
