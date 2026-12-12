/** Pure demo helpers: date validation and bucket totals keep chart controls meaningful. */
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
